"use strict";

// Debug builds can accept one guest serial line copied into the app's Caches
// directory. Native code validates the active VM session and removes the file
// before returning it. The page never polls while the guest is paused.
(function(root) {
  class DebugPhoneSerialInbox {
    constructor({ bridge, session, running, send, onError = console.warn }) {
      this.bridge = bridge;
      this.session = session;
      this.running = running;
      this.send = send;
      this.onError = onError;
      this.pending = false;
    }

    async poll() {
      if (this.pending || !this.bridge || !this.running()) return false;
      const session = this.session();
      if (!session) return false;
      this.pending = true;
      try {
        const result = await this.bridge.postMessage({ op: "takeCommand", session });
        if (!result?.taken || typeof result.line !== "string" ||
            this.session() !== session || !this.running()) return false;
        this.send(`${result.line}\n`);
        return true;
      } catch (error) {
        this.onError("Debug phone serial inbox poll failed", error);
        return false;
      } finally {
        this.pending = false;
      }
    }
  }

  const api = { DebugPhoneSerialInbox };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.DebugPhoneSerialInbox = api;
})(typeof window !== "undefined" ? window : globalThis);
