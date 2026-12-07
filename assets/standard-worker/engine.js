"use strict";

// The entire Standard v86 machine lives here. No SharedArrayBuffer is needed:
// the guest's Wasm memory, devices, and VGA renderer all stay in one Worker.
// Only screen pixels reach the transferred canvas; disk bytes use bounded RPC.
self.window = self;
if (location.protocol === "blob:") {
  importScripts("v86app://app/assets/libv86.js", "v86app://app/android4-touchkit.js");
} else {
  importScripts("../libv86.js", "../../android4-touchkit.js");
}

let vm = null;
let screen = null;
let canvas = null;
let context = null;
let touchkit = null;
const touchQueue = [];
let lastTouch = [0.5, 0.5];
let displayPaused = false;
let videoTimer = 0;
let reportTimer = 0;
let frameCount = 0;
let frameUploadMs = 0;
let maxFrameUploadMs = 0;
let scanoutMs = 0;
let maxScanoutMs = 0;
let lastFrameAt = 0;
let isGraphic = false;
let textDirty = true;
let textColumns = 80;
let textRows = 25;
let textForeground = new Uint32Array(80 * 25);
let textBackground = new Uint32Array(80 * 25);
let serial0 = [];
let serial1 = [];
let serialTimer = 0;
let requestId = 0;
const diskRequests = new Map();

function sendEvent(name, value) {
  postMessage({ type: "event", name, value });
}

function reportError(error) {
  postMessage({ type: "fatal", error: String(error?.message || error),
    stack: String(error?.stack || "").slice(0, 2000) });
}

function diskProxy(name, byteLength) {
  return {
    byteLength,
    onload: undefined,
    bootSector: null,
    load() { queueMicrotask(() => this.onload?.(Object.create(null))); },
    get(offset, length, callback, options) {
      requestDisk(name, "get", offset, length, null, callback, options?.signal);
    },
    get_and_cache(offset, length, callback, options) {
      this.get(offset, length, (bytes, error) => {
        if (!error && offset === 0 && length === 512) this.bootSector = bytes.slice();
        callback(bytes, error);
      }, options);
    },
    get_from_cache(offset, length) {
      return offset === 0 && length === 512 ? this.bootSector : null;
    },
    set(offset, bytes, callback) {
      requestDisk(name, "set", offset, bytes.length, bytes, callback);
    },
    get_buffer(callback) { callback(); },
    get_state() { return []; },
    set_state() {},
    destroy() {},
  };
}

function requestDisk(disk, operation, offset, length, bytes, callback, signal) {
  if (signal?.aborted) return;
  const id = ++requestId;
  const request = { type: "disk", id, disk, operation, offset, length };
  if (bytes) request.bytes = bytes.slice(); // Never detach guest Wasm memory.
  const abort = () => {
    diskRequests.delete(id);
    postMessage({ type: "disk-cancel", id });
  };
  diskRequests.set(id, { callback, signal, abort });
  signal?.addEventListener("abort", abort, { once: true });
  if (request.bytes) postMessage(request, [request.bytes.buffer]);
  else postMessage(request);
}

function completeDisk(message) {
  const pending = diskRequests.get(message.id);
  if (!pending) return;
  diskRequests.delete(message.id);
  pending.signal?.removeEventListener("abort", pending.abort);
  if (!pending.signal?.aborted) {
    pending.callback(message.bytes, message.error ? new Error(message.error) : undefined);
  }
}

function flushSerial() {
  if (serial0.length) postMessage({ type: "serial", port: 0, bytes: serial0.splice(0) });
  if (serial1.length) postMessage({ type: "serial", port: 1, bytes: serial1.splice(0) });
}

function drainTouchQueue() {
  while (touchQueue.length && touchkit?.ready) {
    if (!touchkit.send(...touchQueue[0])) return;
    touchQueue.shift();
  }
}

function queueTouch(x, y, down) {
  lastTouch = [x, y];
  const contact = [x, y, down === true];
  // Preserve the first press and final release. Coalesce only movement while
  // the guest PS/2 queue is full, so a fast tap cannot disappear entirely.
  if (contact[2] && touchQueue.length && touchQueue.at(-1)[2]) {
    if (touchQueue.length === 1) touchQueue.push(contact);
    else touchQueue[touchQueue.length - 1] = contact;
  } else if (!contact[2] && touchQueue.length && !touchQueue.at(-1)[2]) {
    touchQueue[touchQueue.length - 1] = contact;
  } else touchQueue.push(contact);
  if (touchQueue.length > 8) {
    if (!touchQueue[0][2]) {
      // A release for an accepted contact must stay ahead of later taps.
      touchQueue.splice(-2, 2);
    } else {
      const release = touchQueue.findIndex((packet, index) => index > 0 && !packet[2]);
      if (release >= 0) touchQueue.splice(0, release + 1);
      else touchQueue.splice(1, touchQueue.length - 2);
    }
  }
  drainTouchQueue();
}

function color(value) {
  return `#${(value >>> 0).toString(16).padStart(6, "0").slice(-6)}`;
}

function drawText() {
  if (!textDirty || isGraphic || !screen) return;
  textDirty = false;
  const rows = screen.get_text_screen();
  context.fillStyle = "#000000";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.font = "14px monospace";
  context.textBaseline = "top";
  for (let row = 0; row < Math.min(textRows, rows.length); row++) {
    const line = rows[row];
    for (let col = 0; col < Math.min(textColumns, line.length); col++) {
      const index = row * textColumns + col;
      const background = textBackground[index];
      if (background) {
        context.fillStyle = color(background);
        context.fillRect(col * 9, row * 16, 9, 16);
      }
      const character = line[col];
      if (character && character !== " ") {
        context.fillStyle = color(textForeground[index] || 0xdddddd);
        context.fillText(character, col * 9, row * 16);
      }
    }
  }
}

function installDisplayAdapter() {
  screen = vm.screen_adapter;
  const oldSetMode = screen.set_mode;
  screen.set_mode = function(graphical) {
    oldSetMode.call(this, graphical);
    isGraphic = graphical;
    if (!graphical) {
      canvas.width = textColumns * 9;
      canvas.height = textRows * 16;
      textDirty = true;
    }
  };
  const oldTextSize = screen.set_size_text;
  screen.set_size_text = function(columns, rows) {
    oldTextSize.call(this, columns, rows);
    textColumns = columns;
    textRows = rows;
    textForeground = new Uint32Array(columns * rows);
    textBackground = new Uint32Array(columns * rows);
    if (!isGraphic) {
      canvas.width = columns * 9;
      canvas.height = rows * 16;
      sendEvent("screen-set-size", [canvas.width, canvas.height, 0]);
    }
    textDirty = true;
  };
  const oldPutChar = screen.put_char;
  screen.put_char = function(row, col, chr, blinking, background, foreground) {
    oldPutChar.call(this, row, col, chr, blinking, background, foreground);
    const index = row * textColumns + col;
    textForeground[index] = foreground;
    textBackground[index] = background;
    textDirty = true;
  };
  const oldClear = screen.clear_screen;
  screen.clear_screen = function() { oldClear.call(this); textDirty = true; };
  const oldGraphicSize = screen.set_size_graphical;
  screen.set_size_graphical = function(width, height) {
    oldGraphicSize.call(this, width, height);
    canvas.width = width;
    canvas.height = height;
    sendEvent("screen-set-size", [width, height, 32]);
  };
  screen.update_buffer = function(layers) {
    const started = performance.now();
    for (const layer of layers) {
      context.putImageData(layer.image_data,
        layer.screen_x - layer.buffer_x, layer.screen_y - layer.buffer_y,
        layer.buffer_x, layer.buffer_y, layer.buffer_width, layer.buffer_height);
    }
    const elapsed = performance.now() - started;
    frameCount++;
    frameUploadMs += elapsed;
    maxFrameUploadMs = Math.max(maxFrameUploadMs, elapsed);
    lastFrameAt = performance.now();
  };
  // DummyScreenAdapter has no render loop. Keep the VGA scanout inside the
  // Worker, where it cannot block the host touch/keyboard event loop.
  videoTimer = setInterval(() => {
    if (!vm?.is_running()) return;
    drainTouchQueue();
    if (displayPaused) return;
    if (isGraphic) {
      const started = performance.now();
      vm.v86.cpu.devices.vga?.screen_fill_buffer();
      const elapsed = performance.now() - started;
      scanoutMs += elapsed;
      maxScanoutMs = Math.max(maxScanoutMs, elapsed);
    }
    else drawText();
  }, 16);
  textDirty = true;
  drawText();
}

function start(message) {
  if (vm) throw new Error("Standard Worker VM is already started");
  canvas = message.canvas;
  context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("OffscreenCanvas 2D is unavailable");
  const options = message.options;
  for (const [name, description] of Object.entries(message.disks)) {
    options[name] = diskProxy(name, description.byteLength);
  }
  options.autostart = false;
  options.disable_speaker = true;
  options.disable_mouse = true;
  options.disable_keyboard = false; // Required by v86.keyboard_send_text.
  vm = new V86(options);
  for (const event of ["emulator-ready", "emulator-started", "emulator-stopped",
    "screen-set-size", "usb-tablet-active"]) {
    vm.add_listener(event, value => sendEvent(event, value));
  }
  vm.add_listener("download-progress", value => sendEvent("download-progress", {
    file_name: value?.file_name, loaded: value?.loaded, total: value?.total,
    lengthComputable: value?.lengthComputable,
  }));
  vm.add_listener("download-error", value => sendEvent("download-error", {
    file_name: value?.file_name || "Standard Worker asset",
  }));
  vm.add_listener("serial0-output-byte", byte => {
    serial0.push(byte);
    if (serial0.length >= 512) flushSerial();
  });
  vm.add_listener("serial1-output-byte", byte => {
    serial1.push(byte);
    if (serial1.length >= 128) flushSerial();
  });
  serialTimer = setInterval(flushSerial, 50);
  vm.add_listener("emulator-loaded", () => {
    try {
      installDisplayAdapter();
      if (message.touchscreen) {
        touchkit = new Android4Touchkit(vm, ready => {
          if (!ready) touchQueue.length = 0;
          else drainTouchQueue();
          postMessage({ type: "touch-ready", ready });
        });
      }
      postMessage({ type: "loaded" });
      vm.run();
      reportTimer = setInterval(() => {
        postMessage({ type: "metrics", instructions: vm.get_instruction_counter(),
          text: screen.get_text_screen().join("\n"),
          frames: frameCount, frameUploadMs, maxFrameUploadMs,
          scanoutMs, maxScanoutMs, lastFrameAt,
          networkReadyState: vm.network_adapter?.socket?.readyState,
          webSocketAvailable: typeof WebSocket === "function",
          wasmMiB: vm.v86.cpu.wasm_memory?.buffer?.byteLength / 1048576 || null });
      }, 1000);
    } catch (error) { reportError(error); }
  });
}

async function command(message) {
  const { id, name, args = [] } = message;
  try {
    if (!vm) throw new Error("The VM has not loaded");
    let result;
    let transfers = [];
    switch (name) {
      case "run": result = await vm.run(); break;
      case "stop": result = await vm.stop(); flushSerial(); break;
      case "restart": result = vm.restart(); break;
      case "destroy":
        clearInterval(videoTimer);
        clearInterval(reportTimer);
        clearInterval(serialTimer);
        flushSerial();
        touchkit?.close();
        result = await vm.destroy();
        vm = null;
        break;
      case "keyboard-codes": result = await vm.keyboard_send_scancodes(args[0], args[1]); break;
      case "keyboard-text": result = await vm.keyboard_send_text(args[0], args[1]); break;
      case "keyboard-enabled": result = vm.keyboard_set_enabled(args[0]); break;
      case "display-paused":
        displayPaused = !!args[0];
        if (!displayPaused) textDirty = true;
        break;
      case "serial0": result = vm.serial0_send(args[0]); break;
      case "serial-bytes": result = vm.serial_send_bytes(args[0], args[1]); break;
      case "network-connect": result = vm.network_adapter?.connect?.(); break;
      case "save-state":
        result = await vm.save_state();
        if (result instanceof ArrayBuffer) transfers = [result];
        break;
      case "restore-state": result = await vm.restore_state(args[0]); break;
      case "capture-screenshot":
        if (displayPaused) throw new Error("Resume the display before taking a screenshot.");
        result = await canvas.convertToBlob({ type: "image/png" });
        break;
      case "bus": result = vm.bus.send(args[0], args[1]); break;
      case "touch":
        queueTouch(args[0], args[1], args[2]);
        result = true;
        break;
      case "touch-release":
        queueTouch(lastTouch[0], lastTouch[1], false);
        result = true;
        break;
      default: throw new Error(`Unknown Worker VM command: ${name}`);
    }
    postMessage({ type: "command-result", id, result }, transfers);
  } catch (error) {
    postMessage({ type: "command-result", id, error: String(error?.message || error) });
  }
}

self.onmessage = event => {
  const message = event.data;
  try {
    if (message?.type === "start") start(message);
    else if (message?.type === "disk-result") completeDisk(message);
    else if (message?.type === "command") void command(message);
  } catch (error) { reportError(error); }
};
