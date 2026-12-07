"use strict";

const TOUCHKIT_COMMAND = 0x0a;
const TOUCHKIT_ACTIVE = 0x41;
const TOUCHKIT_MAX_COORDINATE = 2047;
const TOUCHKIT_PACKET_BYTES = 5;
const PS2_AUX_QUEUE_BYTES = 1024;

// The Android 4 ISO includes Linux's eGalax TouchKit driver. It recognizes
// an AUX command followed by a length and the ASCII "A" activation query.
class Android4Touchkit {
  #ps2;
  #onReadyChange;
  #restore = [];
  #probeStep = 0;
  #negotiated = false;
  #wasReady = false;
  #down = false;
  #releaseOnEnable = false;
  #x = 0;
  #y = 0;

  constructor(emulator, onReadyChange = () => {}) {
    this.#onReadyChange = onReadyChange;
    const cpu = emulator?.v86?.cpu;
    const ps2 = cpu?.devices?.ps2;
    const data = cpu?.io?.ports?.[0x60];
    const command = cpu?.io?.ports?.[0x64];
    if (!ps2 || data?.device !== ps2 || command?.device !== ps2 ||
        typeof data.write8 !== "function" || typeof command.write8 !== "function" ||
        typeof ps2.reset !== "function" || typeof ps2.send_mouse_packet !== "function" ||
        typeof ps2.mouse_stream_active !== "function" || typeof ps2.raise_irq !== "function" ||
        typeof ps2.mouse_buffer?.push !== "function") {
      throw new Error("Android direct touch could not attach to the Standard v86 PS/2 controller.");
    }
    this.#ps2 = ps2;

    const wrap = (target, name, hook) => {
      const original = target[name];
      const hadOwnMethod = Object.hasOwn(target, name);
      const replacement = function (...args) { return hook(original, this, args); };
      target[name] = replacement;
      this.#restore.push(() => {
        if (target[name] !== replacement) return;
        if (hadOwnMethod) target[name] = original;
        else delete target[name];
      });
    };
    wrap(data, "write8", (original, receiver, args) => {
      if (!this.#handleAuxCommand(args[0])) original.apply(receiver, args);
      this.#updateReady();
    });
    wrap(command, "write8", (original, receiver, args) => {
      original.apply(receiver, args);
      this.#updateReady();
    });
    wrap(ps2, "reset", (original, receiver, args) => {
      original.apply(receiver, args);
      this.#resetProtocol();
      this.#updateReady();
    });
    wrap(ps2, "send_mouse_packet", (original, receiver, args) => {
      // One AUX device cannot send both relative mouse and absolute packets.
      if (!this.#negotiated) original.apply(receiver, args);
    });
  }

  get ready() {
    return this.#negotiated && !!this.#ps2?.mouse_stream_active();
  }

  #resetProtocol() {
    this.#probeStep = 0;
    this.#negotiated = false;
    this.#down = false;
    this.#releaseOnEnable = false;
  }

  #handleAuxCommand(value) {
    const ps2 = this.#ps2;
    // Keep the stock i8042 priority for controller and command arguments.
    if (!ps2.next_is_mouse_command || ps2.read_command_register ||
        ps2.read_output_register || ps2.next_read_sample || ps2.next_read_resolution ||
        ps2.next_read_led || ps2.next_handle_scan_code_set || ps2.next_read_rate) return false;

    const probe = [TOUCHKIT_COMMAND, 1, TOUCHKIT_ACTIVE];
    if (value === probe[this.#probeStep]) {
      ps2.next_is_mouse_command = false;
      this.#probeStep++;
      if (this.#probeStep === probe.length) {
        this.#probeStep = 0;
        this.#negotiated = true;
        this.#queue([0xfa, ...probe]);
      } else {
        this.#queue([0xfa]);
      }
      return true;
    }
    this.#probeStep = 0;
    if (value === 0xff) this.#resetProtocol();
    if (!this.#negotiated) return false;

    if (value === 0xeb) { // Read the current contact.
      ps2.next_is_mouse_command = false;
      this.#queue([0xfa, ...this.#packet(this.#x, this.#y, this.#down)]);
      return true;
    }
    if (value === 0xe9) { // Standard PS/2 status, resolution and sample rate.
      ps2.next_is_mouse_command = false;
      const status = (ps2.enable_mouse_stream ? 0x20 : 0) | (ps2.scaling2 ? 0x10 : 0);
      this.#queue([0xfa, status, Math.log2(ps2.resolution), ps2.sample_rate]);
      return true;
    }
    return false;
  }

  #packet(x, y, down) {
    return [0x80 | Number(down), x >> 7, x & 0x7f, y >> 7, y & 0x7f];
  }

  #queue(bytes) {
    const ps2 = this.#ps2;
    for (const byte of bytes) ps2.mouse_buffer.push(byte);
    ps2.raise_irq();
  }

  #updateReady() {
    const ready = this.ready;
    if (!ready && this.#down) {
      this.#down = false;
      this.#releaseOnEnable = true;
    }
    if (ready && this.#releaseOnEnable) {
      this.#releaseOnEnable = false;
      this.#queue(this.#packet(this.#x, this.#y, false));
    }
    if (ready !== this.#wasReady) {
      this.#wasReady = ready;
      this.#onReadyChange(ready);
    }
  }

  send(x, y, down) {
    if (!this.ready || !Number.isFinite(x) || !Number.isFinite(y)) return false;
    const pressed = down === true;
    if (!pressed && !this.#down) return true;
    const queued = this.#ps2.mouse_buffer.length;
    // Drop stale drag samples and reserve room for release before sending a press.
    if (pressed && (queued > PS2_AUX_QUEUE_BYTES - 2 * TOUCHKIT_PACKET_BYTES ||
        (this.#down && queued >= TOUCHKIT_PACKET_BYTES))) return false;

    const coordinate = (fraction) => Math.round(Math.max(0, Math.min(1, fraction)) * TOUCHKIT_MAX_COORDINATE);
    this.#x = coordinate(x);
    this.#y = coordinate(y);
    this.#down = pressed;
    this.#queue(this.#packet(this.#x, this.#y, pressed));
    return true;
  }

  release() {
    if (!this.#down) return;
    if (this.ready) this.send(this.#x / TOUCHKIT_MAX_COORDINATE, this.#y / TOUCHKIT_MAX_COORDINATE, false);
    else this.#updateReady();
  }

  close() {
    this.release();
    this.#resetProtocol();
    this.#updateReady();
    for (const restore of this.#restore) restore();
    this.#restore = [];
    this.#ps2 = undefined;
  }
}

window.Android4Touchkit = Android4Touchkit;
