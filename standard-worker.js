"use strict";

// Experimental Standard v86 host. It preserves the V86 methods used by the
// app while putting the guest CPU, devices, and VGA scanout on a Web Worker.
// The imported ISO and native scratch-disk buffers stay on the main frame.
window.StandardWorkerV86 = class StandardWorkerV86 {
  #worker;
  #workerURL;
  #canvas;
  #screenContainer;
  #previousDisplay = [];
  #media = new Map();
  #diskRequests = new Map();
  #listeners = new Map();
  #commands = new Map();
  #sequence = 0;
  #running = false;
  #destroyed = false;
  #instructions = 0;
  #workerStats = null;
  #textRows = [];

  constructor(options, { touchscreen = false } = {}) {
    if (!HTMLCanvasElement.prototype.transferControlToOffscreen || typeof Worker !== "function") {
      throw new Error("This WebKit build cannot run Standard v86 in a display Worker.");
    }
    const container = options.screen_container;
    if (!(container instanceof HTMLElement)) throw new Error("A display container is required.");
    this.#screenContainer = container;
    for (const child of container.children) {
      this.#previousDisplay.push([child, child.style.display]);
      child.style.display = "none";
    }
    try {
      this.#canvas = document.createElement("canvas");
      this.#canvas.width = 720;
      this.#canvas.height = 400;
      this.#canvas.style.display = "block";
      this.#canvas.style.imageRendering = "pixelated";
      container.append(this.#canvas);
      const offscreen = this.#canvas.transferControlToOffscreen();

      // Expose only API-level device information to the main frame. Android's
      // direct PS/2 touch controller is installed in the Worker with the VM.
      this.touchkit = {
        ready: false,
        send: (x, y, down) => {
          if (!this.touchkit.ready || this.#destroyed) return false;
          this.#send("touch", [x, y, down]);
          return true;
        },
        release: () => { if (!this.#destroyed) this.#send("touch-release"); },
        close: () => { if (!this.#destroyed) this.#send("touch-release"); },
      };
      this.screen_adapter = {
        get_text_screen: () => this.#textRows,
        pause: () => this.#send("display-paused", [true]),
        continue: () => this.#send("display-paused", [false]),
      };
      this.bus = { send: (name, payload) => this.#send("bus", [name, payload]) };
      const workerOptions = { ...options };
      const relay = workerOptions.net_device?.relay_url || workerOptions.network_relay_url;
      this.network_adapter = relay ? {
        socket: { readyState: undefined },
        connect: () => this.#send("network-connect"),
      } : null;
      delete workerOptions.screen_container;
      for (const name of ["cdrom", "hda", "hdb", "fda", "fdb"]) {
        const device = workerOptions[name];
        if (device && typeof device.get === "function") {
          if (!Number.isSafeInteger(device.byteLength) || device.byteLength < 0) {
            throw new Error(`The ${name} buffer has an invalid size.`);
          }
          this.#media.set(name, device);
          delete workerOptions[name];
        } else if (device?.url) {
          workerOptions[name] = { ...device, url: new URL(device.url, location.href).href };
        }
      }
      workerOptions.wasm_path = new URL(workerOptions.wasm_path, location.href).href;
      for (const name of ["bios", "vga_bios"]) {
        if (workerOptions[name]?.url) {
          workerOptions[name] = { ...workerOptions[name],
            url: new URL(workerOptions[name].url, location.href).href };
        }
      }
      const disks = Object.fromEntries(Array.from(this.#media,
        ([name, buffer]) => [name, { byteLength: buffer.byteLength }]));
      const engineURL = new URL("/assets/standard-worker/engine.js", location.href);
      if (location.protocol === "v86app:") {
        this.#workerURL = URL.createObjectURL(new Blob([
          `importScripts(${JSON.stringify(engineURL.href)});`,
        ], { type: "text/javascript" }));
      }
      this.#worker = new Worker(this.#workerURL || engineURL);
      this.#worker.onmessage = event => this.#receive(event.data);
      this.#worker.onerror = event => this.#fatal(event.message || "Standard Worker failed to load");
      this.#worker.postMessage({ type: "start", canvas: offscreen,
        options: workerOptions, disks, touchscreen }, [offscreen]);
    } catch (error) {
      // WebKit can reject a transferred canvas or Worker start. Restore the
      // original display before app.js reports the failed boot.
      this.#destroyed = true;
      this.#worker?.terminate();
      if (this.#workerURL) URL.revokeObjectURL(this.#workerURL);
      this.#canvas?.remove();
      for (const [child, display] of this.#previousDisplay) child.style.display = display;
      throw error;
    }
  }

  get canvas() { return this.#canvas; }
  get workerMode() { return true; }
  get workerStats() { return this.#workerStats; }

  add_listener(name, callback) {
    let callbacks = this.#listeners.get(name);
    if (!callbacks) this.#listeners.set(name, callbacks = new Set());
    callbacks.add(callback);
  }

  remove_listener(name, callback) { this.#listeners.get(name)?.delete(callback); }

  #emit(name, value) {
    for (const callback of this.#listeners.get(name) || []) {
      try { callback(value); } catch (error) { console.error("Worker VM listener failed", error); }
    }
  }

  #fatal(error) {
    if (this.#destroyed) return;
    const reason = String(error?.message || error);
    for (const { reject } of this.#commands.values()) reject(new Error(reason));
    this.#commands.clear();
    this.#emit("download-error", { file_name: `Standard Worker: ${reason}` });
    this.#cleanup();
  }

  #cleanup() {
    if (this.#destroyed) return;
    this.#destroyed = true;
    this.#running = false;
    this.touchkit.ready = false;
    for (const abort of this.#diskRequests.values()) abort.abort();
    this.#diskRequests.clear();
    this.#worker.terminate();
    if (this.#workerURL) URL.revokeObjectURL(this.#workerURL);
    this.#canvas.remove();
    for (const [child, display] of this.#previousDisplay) child.style.display = display;
    this.#listeners.clear();
  }

  #receive(message) {
    if (this.#destroyed) return;
    switch (message?.type) {
      case "event":
        if (message.name === "emulator-started") this.#running = true;
        if (message.name === "emulator-stopped") this.#running = false;
        this.#emit(message.name, message.value);
        break;
      case "serial": {
        const event = `serial${message.port}-output-byte`;
        for (const byte of message.bytes) this.#emit(event, byte);
        break;
      }
      case "touch-ready":
        this.touchkit.ready = !!message.ready;
        this.#emit("touch-ready", this.touchkit.ready);
        break;
      case "metrics":
        this.#instructions = Number(message.instructions) || 0;
        this.#textRows = message.text.split("\n");
        if (this.network_adapter) {
          this.network_adapter.socket.readyState = message.networkReadyState;
        }
        this.#workerStats = {
          frames: message.frames,
          frameUploadMs: message.frameUploadMs,
          maxFrameUploadMs: message.maxFrameUploadMs,
          scanoutMs: message.scanoutMs,
          maxScanoutMs: message.maxScanoutMs,
          lastFrameAt: message.lastFrameAt,
          webSocketAvailable: message.webSocketAvailable,
          wasmMiB: message.wasmMiB,
        };
        break;
      case "disk": this.#handleDisk(message); break;
      case "disk-cancel":
        this.#diskRequests.get(message.id)?.abort();
        this.#diskRequests.delete(message.id);
        break;
      case "command-result": {
        const command = this.#commands.get(message.id);
        if (!command) break;
        this.#commands.delete(message.id);
        if (message.error) command.reject(new Error(message.error));
        else command.resolve(message.result);
        break;
      }
      case "fatal": this.#fatal(message.error); break;
    }
  }

  #handleDisk(message) {
    const buffer = this.#media.get(message.disk);
    const answer = (bytes, error) => {
      this.#diskRequests.delete(message.id);
      if (this.#destroyed) return;
      if (error || message.operation === "set") {
        this.#worker.postMessage({ type: "disk-result", id: message.id,
          error: error ? String(error?.message || error) : undefined });
      } else if (bytes) {
        // The ISO cache may own the returned view. Copy only this requested
        // range so transferring it never detaches the main-frame cache.
        const copy = bytes.slice();
        this.#worker.postMessage({ type: "disk-result", id: message.id,
          bytes: copy }, [copy.buffer]);
      } else {
        this.#worker.postMessage({ type: "disk-result", id: message.id,
          error: "The disk read returned no bytes." });
      }
    };
    if (!buffer) { answer(null, new Error("Missing disk buffer")); return; }
    if (message.operation === "get") {
      const abort = new AbortController();
      this.#diskRequests.set(message.id, abort);
      buffer.get(message.offset, message.length, answer, { signal: abort.signal });
    } else if (message.operation === "set") {
      if (message.disk === "cdrom" || typeof buffer.set !== "function" || !message.bytes) {
        answer(null, new Error("The image is read-only."));
      } else {
        buffer.set(message.offset, message.bytes, answer);
      }
    } else answer(null, new Error("Invalid disk operation"));
  }

  #call(name, args = [], transfers = []) {
    if (this.#destroyed) return Promise.reject(new Error("The Worker VM was closed."));
    const id = ++this.#sequence;
    const result = new Promise((resolve, reject) => this.#commands.set(id, { resolve, reject }));
    this.#worker.postMessage({ type: "command", id, name, args }, transfers);
    return result;
  }

  #send(name, args = []) {
    if (this.#destroyed) return;
    this.#worker.postMessage({ type: "command", id: 0, name, args });
  }

  is_running() { return this.#running; }
  get_instruction_counter() { return this.#instructions; }
  async wait_until_vga_screen_contains(expected, options) {
    const timeout = options?.timeout_msec || 0;
    const end = timeout ? performance.now() + timeout : Infinity;
    const matches = (line, pattern) => pattern?.test ? pattern.test(line) : line.startsWith(pattern);
    while (!this.#destroyed && performance.now() < end) {
      const rows = this.#textRows.map(row => row.trimEnd());
      if (Array.isArray(expected)) {
        while (rows.length && !rows.at(-1)) rows.pop();
        for (let start = 0; start <= rows.length - expected.length; start++) {
          if (expected.every((pattern, index) => matches(rows[start + index], pattern))) return true;
        }
      } else if (rows.some(row => matches(row, expected))) return true;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return false;
  }
  screen_set_scale() {}
  keyboard_set_enabled(enabled) { this.#send("keyboard-enabled", [!!enabled]); }
  mouse_set_enabled() {}
  keyboard_send_scancodes(codes, delay) { this.#send("keyboard-codes", [codes, delay]); }
  keyboard_send_text(text, delay) { this.#send("keyboard-text", [text, delay]); }
  serial0_send(text) { this.#send("serial0", [text]); }
  serial_send_bytes(port, bytes) { this.#send("serial-bytes", [port, bytes]); }
  run() { return this.#call("run"); }
  stop() { return this.#call("stop"); }
  restart() { this.#send("restart"); }
  save_state() { return this.#call("save-state"); }
  restore_state(state) {
    if (!(state instanceof ArrayBuffer)) {
      return Promise.reject(new TypeError("Worker state must be an ArrayBuffer."));
    }
    // Transfer ownership rather than duplicating a large memory snapshot in
    // WKWebView. The caller's buffer is detached once the command is sent.
    return this.#call("restore-state", [state], [state]);
  }
  async captureScreenshot() {
    return this.#call("capture-screenshot");
  }

  async destroy() {
    if (this.#destroyed) return;
    try {
      if (this.#running) await this.stop();
      await this.#call("destroy");
    } finally { this.#cleanup(); }
  }
};
