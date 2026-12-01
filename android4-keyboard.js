"use strict";

// Request only a keyboard visibility bit from the guest on its private COM2
// link. Keep it separate from the user-facing serial console on COM1.
window.Android4KeyboardLink = class Android4KeyboardLink {
  #emulator;
  #onVisibility;
  #sequence = 0;
  #request = 0;
  #sendTimer = 0;
  #replyTimer = 0;
  #retryUntil = 0;
  #line = "";

  constructor(emulator, onVisibility) {
    this.#emulator = emulator;
    this.#onVisibility = onVisibility;
    emulator.add_listener("serial1-output-byte", this.#receive);
  }

  check(delay = 220, retry = false) {
    // An accepted touch may reach the guest app before its IME binds. Keep
    // checking briefly while that tap takes effect, without polling at idle.
    if (retry) this.#retryUntil = performance.now() + 6500;
    this.#schedule(delay);
  }

  #schedule(delay) {
    clearTimeout(this.#sendTimer);
    this.#sendTimer = setTimeout(() => {
      if (this.#request) {
        this.#schedule(200);
        return;
      }
      this.#request = ++this.#sequence;
      this.#replyTimer = setTimeout(() => {
        this.#request = 0;
        this.#line = "";
        if (performance.now() < this.#retryUntil) this.#schedule(1200);
      }, 2400);
      this.#emulator.serial_send_bytes(1, new TextEncoder().encode(`K${this.#request}\n`));
    }, delay);
  }

  #receive = (byte) => {
    if (byte === 13) return;
    if (byte !== 10) {
      if (this.#line.length < 32) this.#line += String.fromCharCode(byte);
      return;
    }
    const reply = /^K(\d+)=([01])$/.exec(this.#line);
    this.#line = "";
    if (!this.#request || !reply || Number(reply[1]) !== this.#request) return;
    this.#request = 0;
    clearTimeout(this.#replyTimer);
    const shown = reply[2] === "1";
    if (shown) this.#retryUntil = 0;
    else if (performance.now() < this.#retryUntil) this.#schedule(1200);
    this.#onVisibility(shown);
  };

  cancel() {
    clearTimeout(this.#sendTimer);
    clearTimeout(this.#replyTimer);
    this.#request = 0;
    this.#retryUntil = 0;
    this.#line = "";
  }

  close() {
    this.cancel();
    this.#emulator.remove_listener("serial1-output-byte", this.#receive);
  }
};
