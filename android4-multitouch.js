"use strict";

// COM2 carries a complete five-slot snapshot to a uinput helper in the GPU
// guest. The helper reports real Linux ABS_MT_* events to Android InputReader.
window.Android4MultiTouch = class Android4MultiTouch {
  #emulator;
  #onReadyChange;
  #line = "";
  #ready = false;
  #lastHeartbeat = 0;
  #watchdog;
  #contacts = new Map();
  #nextTracking = 1;
  #sequence = 0;

  constructor(emulator, onReadyChange = () => {}) {
    this.#emulator = emulator;
    this.#onReadyChange = onReadyChange;
    emulator.add_listener("serial1-output-byte", this.#receive);
    this.#watchdog = setInterval(() => {
      if (!this.#ready || Date.now() - this.#lastHeartbeat <= 10000) return;
      this.#ready = false;
      this.#contacts.clear();
      this.#onReadyChange(false);
    }, 2000);
  }

  get ready() { return this.#ready; }

  #receive = (byte) => {
    if (byte === 13) return;
    if (byte !== 10) {
      this.#line = this.#line.length < 32 ? this.#line + String.fromCharCode(byte) : "";
      return;
    }
    const line = this.#line;
    this.#line = "";
    if (line !== "MT1" && line !== "MTH") return;
    this.#lastHeartbeat = Date.now();
    if (line === "MTH" && this.#ready) return;
    // MT1 means the guest service started or restarted. MTH can also restore
    // readiness after a paused guest caused the host watchdog to expire.
    this.#contacts.clear();
    this.#ready = true;
    this.sendContacts([]);
    this.#onReadyChange(true);
  };

  sendContacts(contacts) {
    if (!this.#ready || !Array.isArray(contacts) || contacts.length > 5) return false;
    const present = new Set(contacts.map(contact => contact.id));
    if (present.size !== contacts.length || contacts.some(contact =>
      !Number.isFinite(contact.x) || !Number.isFinite(contact.y))) return false;
    for (const id of this.#contacts.keys()) {
      if (!present.has(id)) this.#contacts.delete(id);
    }
    for (const contact of contacts) {
      if (this.#contacts.has(contact.id)) continue;
      const used = new Set([...this.#contacts.values()].map(value => value.slot));
      const slot = [0, 1, 2, 3, 4].find(index => !used.has(index));
      if (slot === undefined) return false;
      const active = new Set([...this.#contacts.values()].map(value => value.tracking));
      while (active.has(this.#nextTracking)) {
        this.#nextTracking = this.#nextTracking === 65534 ? 1 : this.#nextTracking + 1;
      }
      this.#contacts.set(contact.id, { slot, tracking: this.#nextTracking });
      this.#nextTracking = this.#nextTracking === 65534 ? 1 : this.#nextTracking + 1;
    }
    const packet = new Uint8Array(35);
    packet[0] = 0xa5;
    packet[1] = 0x5a;
    packet[2] = this.#sequence++ & 0xff;
    for (let slot = 0; slot < 5; slot++) {
      const offset = 4 + slot * 6;
      packet[offset] = packet[offset + 1] = 0xff;
    }
    for (const contact of contacts) {
      const { slot, tracking } = this.#contacts.get(contact.id);
      const offset = 4 + slot * 6;
      const x = Math.round(Math.max(0, Math.min(1, contact.x)) * 2047);
      const y = Math.round(Math.max(0, Math.min(1, contact.y)) * 2047);
      packet[3] |= 1 << slot;
      packet[offset] = tracking & 0xff;
      packet[offset + 1] = tracking >> 8;
      packet[offset + 2] = x & 0xff;
      packet[offset + 3] = x >> 8;
      packet[offset + 4] = y & 0xff;
      packet[offset + 5] = y >> 8;
    }
    let checksum = 0;
    for (let index = 0; index < packet.length - 1; index++) checksum ^= packet[index];
    packet[packet.length - 1] = checksum;
    try {
      this.#emulator.serial_send_bytes(1, packet);
      return true;
    } catch (error) {
      console.warn("Android multitouch serial packet failed", error);
      return false;
    }
  }

  release() {
    if (this.#ready) this.sendContacts([]);
    else this.#contacts.clear();
  }

  close() {
    this.release();
    this.#emulator.remove_listener("serial1-output-byte", this.#receive);
    clearInterval(this.#watchdog);
    this.#ready = false;
    this.#line = "";
  }
};
