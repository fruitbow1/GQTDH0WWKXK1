"use strict";

// These files ship in the app bundle and share one local WKWebView origin.
const ASSETS = {
  wasm: "/assets/v86.wasm",
  android4Wasm: "/assets/android4-x86/v86-bulk-cache-clear.wasm",
  android4OptimizedWasm: "/assets/android4-x86/v86-partial-eviction-64.wasm",
  android4PageFaultWasm: "/assets/android4-x86/v86-fennec-pagefault-diag.wasm",
  virglWasm: "/assets/v64/v86.wasm",
  coldVirglWasm: "/assets/v64/v86-coldjit.wasm",
  cappedVirglWasm: "/assets/v64/v86-lowmem.wasm",
  budgetVirglWasm: "/assets/v64/v86-budget96.wasm",
  budget128VirglWasm: "/assets/v64/v86-budget128.wasm",
  recycleVirglWasm: "/assets/v64/v86-recycle.wasm",
  recycle96VirglWasm: "/assets/v64/v86-recycle96.wasm",
  pauseJitVirglWasm: "/assets/v64/v86-pause-jit.wasm",
  pauseRdtscJitVirglWasm: "/assets/v64/v86-pause-rdtsc-jit.wasm",
  virglCpuWorker: "/assets/v64/cpu-worker.js",
  virglUsb: "/assets/v64/v86-usb-pointer.js",
  scanoutDiagnostic: "/assets/v64/glbridge/scanout-canvas2d-diagnostic.js",
  bios: "/assets/seabios.bin",
  vgaBios: "/assets/vgabios.bin",
  linux: "/assets/linux.iso",
};
const ANDROID4_LEGACY_JNI_SOURCE_SHA256 = "75b9b34c784ec057678f735a12b49541d8bf2886a442ef29c9cbe1e93187b658";
const ANDROID4_SUPPORTED_ISO_SHA256 = new Set([
  ANDROID4_LEGACY_JNI_SOURCE_SHA256,
  "7596bbe252e29a2f840d47736eecda1b338fe93d3538931b354ddfb51b32035c",
]);

const $ = (id) => document.getElementById(id);
const ui = {
  statusPill: $("status-pill"), statusText: $("status-text"),
  message: $("machine-message"), progress: $("boot-progress"), progressBar: $("progress-bar"),
  speed: $("speed"), guestProfile: $("guest-profile"), placeholder: $("screen-placeholder"), start: $("start-button"),
  screenTab: $("screen-tab"), serialTab: $("serial-tab"),
  screenPanel: $("screen-panel"), serialPanel: $("serial-panel"),
  screenStage: $("screen-stage"), screenContainer: $("screen_container"), terminal: $("terminal"),
  serialLineForm: $("serial-line-form"), serialLineInput: $("serial-line-input"), serialLineSend: $("serial-line-send"),
  power: $("power-button"), powerLabel: $("power-label"), restart: $("restart-button"),
  command: $("command-input"), send: $("send-button"), consoleInput: $("console-input"),
  keyboard: $("keyboard-button"), pointer: $("pointer-button"), touch: $("touch-button"),
  hideKeyboard: $("hide-keyboard-button"), rightClick: $("right-click-button"),
  menu: $("menu-button"), controls: $("controls-panel"), closeControls: $("close-controls-button"),
  shell: document.querySelector(".app-shell"), fullscreen: $("fullscreen-button"),
  fullscreenGestureZone: $("fullscreen-gesture-zone"),
  fitDisplay: $("fit-display-button"),
  imageSection: $("image-section"), imageSelect: $("boot-image-select"), imageNote: $("image-note"),
  importImage: $("import-image-button"), deleteImage: $("delete-image-button"),
  findLocalImage: $("find-local-image-button"), localImagePicker: $("local-image-picker"),
  localImageSelect: $("local-image-select"), importLocalImage: $("import-local-image-button"),
  localImageNote: $("local-image-note"),
  scratchSection: $("scratch-section"), scratchNote: $("scratch-note"),
  scratchHeading: $("scratch-heading"), scratchHelp: $("scratch-help"),
  scratchCreate: $("scratch-create-button"), scratchAdopt: $("scratch-adopt-button"),
  scratchAttach: $("scratch-attach"),
  engineSelect: $("engine-select"), engineNote: $("engine-note"), displayPath: $("display-path"),
  standardWorkerSection: $("standard-worker-section"), standardWorker: $("standard-worker"),
  audioOutputSection: $("audio-output-section"), audioOutput: $("audio-output"),
  audioOutputNote: $("audio-output-note"),
  android4BootSection: $("android4-boot-section"), android4BootSelect: $("android4-boot-select"),
  android4BootNote: $("android4-boot-note"),
  android4DetailSection: $("android4-detail-section"), android4DetailSelect: $("android4-detail-select"),
  android4DetailNote: $("android4-detail-note"),
  android4TouchSection: $("android4-touch-section"), android4Touch: $("android4-touch"),
  android4TouchNote: $("android4-touch-note"),
  android4GlSection: $("android4-gl-section"), android4SoftwareGl: $("android4-software-gl"),
  android4GlNote: $("android4-gl-note"),
  android4EmuglSection: $("android4-emugl-section"), android4Emugl: $("android4-emugl"),
  android4EmuglNote: $("android4-emugl-note"),
  android4EmuglResolutionSection: $("android4-emugl-resolution-section"),
  android4EmuglResolution: $("android4-emugl-resolution"),
  android4LegacyJNISection: $("android4-legacy-jni-section"),
  android4LegacyJNI: $("android4-legacy-jni"),
  android4LegacyJNINote: $("android4-legacy-jni-note"),
  android4ShareSection: $("android4-share-section"),
  android4Houdini: $("android4-houdini"), android4HoudiniStatus: $("android4-houdini-status"),
  filesDriveSection: $("files-drive-section"), filesDriveAttach: $("files-drive-attach"),
  filesDriveNote: $("files-drive-note"),
  memorySection: $("memory-section"), memorySelect: $("memory-select"), memoryNote: $("memory-note"),
  legacyMemorySection: $("legacy-memory-section"), legacyMemorySelect: $("legacy-memory-select"),
  legacyMemoryNote: $("legacy-memory-note"),
  cpuSection: $("cpu-section"), cpuMode: $("cpu-mode"), cpuNote: $("cpu-note"),
  androidClockSection: $("android-clock-section"), androidClock: $("android-clock"),
  gpuLevelSection: $("gpu-level-section"), gpuLevel: $("gpu-level"),
  gpuLevelNote: $("gpu-level-note"),
  scanoutSection: $("scanout-section"), scanoutMode: $("scanout-mode"),
  scanoutNote: $("scanout-note"),
  networkMode: $("network-mode"), networkDetails: $("network-details"),
  networkAdapter: $("network-adapter"), networkCustom: $("network-custom"),
  networkRelay: $("network-relay"), networkNote: $("network-note"), networkStatus: $("network-status"),
  snapshotSection: $("snapshot-section"), snapshotNote: $("snapshot-note"),
  saveState: $("save-state-button"), restoreState: $("restore-state-button"), deleteState: $("delete-state-button"),
};

let emulator = null;
let machineState = "idle";
let viewMode = "screen";
let fullscreen = false;
let interactionMode = "keyboard";
let emulatorReady = false;
let guestReady = false;
let bootWatchToken = 0;
let lastInstructions = null;
let lastSampleTime = null;
let lastMips = null;
let serialText = "";
let serialPending = "";
let serialFrame = 0;
let escapeState = 0;
let composing = false;
let pointerGesture = null;
let mouseButtonDown = false;
let tapReleaseTimer = null;
let suppressMouseUntil = 0;
let keyboardTap = null;
let guestWidth = 720;
let guestHeight = 400;
const snapshotBridge = window.webkit?.messageHandlers?.snapshot;
const browserHost = window.V86BrowserHost;
const browserFullscreen = document.body.classList.contains("web-app");
const androidEdition = document.body.dataset.edition === "android";
const hostVideoDialog = $("host-video-dialog");
const hostVideoToggle = $("host-video-enabled");
const storageSuffix = /* V86_STORAGE_SUFFIX */ "";
const perfPreview = !!browserHost && (/* V86_WEB_PERF_TOOLS */ false || storageSuffix === "-perf");
const leanKitKatSha256 = "34dd4fc30b29297f57c24257848be20a836d02264a2bb3948bcbb159f2e2e599";
if (perfPreview) ANDROID4_SUPPORTED_ISO_SHA256.add(leanKitKatSha256);
const perfFlags = new URLSearchParams(location.search);
const guestPerfControls = {
  lowRam: $("perf-low-ram"), lean: $("perf-lean"),
  dalvikFast: $("perf-dalvik-fast"), gpuWorker: $("perf-gpu-worker"),
};
if (perfPreview && androidEdition) {
  document.body.classList.add("perf-preview");
  $("android-perf-section").hidden = false;
  for (const [key, control] of Object.entries(guestPerfControls)) {
    const storageKey = `v86app.android.perf.${key}${storageSuffix}`;
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved === "on" || saved === "off") control.checked = saved === "on";
    } catch (error) { console.warn("Could not load performance settings", error); }
    control.addEventListener("change", () => {
      try { localStorage.setItem(storageKey, control.checked ? "on" : "off"); }
      catch (error) { console.warn("Could not save performance settings", error); }
    });
  }
}
const hostVideoPreference = "v86app.android.hostVideo.v1" + storageSuffix;
let disconnectHostVideo = null;
if (androidEdition && hostVideoToggle && typeof hostVideoDialog?.showModal === "function") {
  $("host-video-setup").hidden = false;
  try { hostVideoToggle.checked = localStorage.getItem(hostVideoPreference) === "on"; }
  catch (_) { /* The setting can still be used for this session. */ }
  hostVideoToggle.addEventListener("change", () => {
    try { localStorage.setItem(hostVideoPreference, hostVideoToggle.checked ? "on" : "off"); }
    catch (_) { /* The current checkbox value is used at boot. */ }
    $("host-video-setup-note").textContent = hostVideoToggle.checked
      ? "Restart, install V86HostVideo.apk from Download → V86 Share, then choose the external player in notPipe."
      : "Restart Android to turn off host video playback.";
  });
  if (hostVideoToggle.checked) {
    $("host-video-setup-note").textContent = "Install V86HostVideo.apk from Download → V86 Share, then choose the external player in notPipe.";
  }
}
const imageBridge = window.webkit?.messageHandlers?.images ?? browserHost?.images;
const scratchBridge = window.webkit?.messageHandlers?.backingDisk ?? browserHost?.disks;
const androidKeyboardBridge = window.webkit?.messageHandlers?.androidKeyboard;
const androidShareBridge = window.webkit?.messageHandlers?.androidShare ?? window.V86BrowserShare;
const nativeShellBridge = window.webkit?.messageHandlers?.nativeShell;
const debugMetricsBridge = window.webkit?.messageHandlers?.debugMetrics;
const guestGpuAvailable = !!debugMetricsBridge || !!browserHost;
const debugAutobootSelected = !!debugMetricsBridge &&
  window.V86_DEBUG_AUTOBOOT_SELECTED === true;
const debugAttachFilesDrive = debugAutobootSelected &&
  window.V86_DEBUG_ATTACH_FILES_DRIVE === true;
let debugAttachFilesDriveOnNextBoot = false;
const debugGpuCopyCache = !!debugMetricsBridge && window.V86_DEBUG_GPU_COPY_CACHE === true;
const debugGpuCompactResolution = !!debugMetricsBridge &&
  window.V86_DEBUG_GPU_COMPACT_RESOLUTION === true;
const debugGpuHighResolution = !!debugMetricsBridge &&
  window.V86_DEBUG_GPU_HIGH_RESOLUTION === true;
const debugGpuPhoneResolution = !!debugMetricsBridge &&
  window.V86_DEBUG_GPU_PHONE_RESOLUTION === true;
const debugFennecPageFaultLaunch = !!debugMetricsBridge &&
  window.V86_DEBUG_FENNEC_PAGEFAULT_PROBE === true;
const debugMultitouchProbeEnabled = !!debugMetricsBridge &&
  window.V86_DEBUG_MULTITOUCH_PROBE === true;
window.V86_DEBUG_DIRECT_VIRGL_SCANOUT = !!debugMetricsBridge;
window.V86_DEBUG_SCANOUT_UPLOAD_MODE = "direct";
const debugSerialBridge = window.webkit?.messageHandlers?.debugSerial;
const debugLogcat = window.Android4DebugLogcat
  ? new window.Android4DebugLogcat.Android4DebugLogcat(line => emulator?.serial0_send(line))
  : null;
const debugWallpaperProbe = window.Android4DebugWallpaper
  ? new window.Android4DebugWallpaper.Android4DebugWallpaper(line => emulator?.serial0_send(line))
  : null;
let debugFennecProbeClaimed = false;
let debugWallpaperProbeClaimed = false;
let debugSerialSession = null;
let debugSerialPending = "";
let debugSerialTimer = 0;
let debugSerialFrames = [];
let debugSerialSending = false;
let debugSerialDropped = 0;
let debugSerialDroppedSession = null;
let debugSerialDisabled = false;
const debugPhoneSerialInbox = debugSerialBridge && window.DebugPhoneSerialInbox
  ? new window.DebugPhoneSerialInbox.DebugPhoneSerialInbox({
    bridge: debugSerialBridge,
    session: () => debugSerialSession,
    running: () => machineState === "running" && !!emulator?.is_running(),
    send: line => {
      const command = line.endsWith("\n") ? line.slice(0, -1) : line;
      if (command.startsWith("V86DEBUGKEY:")) {
        const codes = scanCodes[command.slice("V86DEBUGKEY:".length)];
        if (codes) emulator.keyboard_send_scancodes(codes);
        return;
      }
      if (command.startsWith("V86DEBUGTEXT:")) {
        const value = command.slice("V86DEBUGTEXT:".length);
        if (value && value.length <= 256) emulator.keyboard_send_text(value);
        return;
      }
      emulator.serial0_send(line);
    },
  }) : null;
if (debugPhoneSerialInbox) {
  setInterval(() => { void debugPhoneSerialInbox.poll(); }, 1500);
}
let debugMetricsTimer = null;
let debugMetricsSession = null;
let debugPageFaultTimer = null;
let debugPageFaultRing = null;
let debugPageFaultVm = null;
let debugPageFaultReadyLogged = false;
let debugPageFaultMissingLogged = false;
let debugGuestResetCount = 0;
let manualGuestRestart = false;
let jitPublishStats = { submitted: 0, completed: 0, bytes: 0, pending: 0,
  elapsedMs: 0, maxMs: 0 };
let snapshotBusy = false;
let snapshotStorageReady = false;
let snapshotInfo = { exists: false, size: 0 };
let deleteArmed = false;
let deleteTimer = null;
let importedImages = [];
let selectedImageId = null;
let android4SettingsWrite = Promise.resolve();
let machineSettingsWrite = Promise.resolve();
let otherLegacyMemoryMiB = 256;
let currentBootImageId = null;
let currentBootImageBuffer = null;
let currentBootScratchBuffer = null;
let currentBootShareId = null;
let currentBootFilesDriveSelected = false;
const standardV86 = window.V86;
let virtioV86 = null;
let virtioEngineLoad = null;
let virglV86 = null;
let virglEngineLoad = null;
let workerVirglV86 = null;
let workerVirglEngineLoad = null;
let webgpuBridgeLoad = null;
let selectedEngine = "standard";
const audioOutputPreferenceKey = "v86app.standard.audioOutput.v1" + storageSuffix;
let preferredAudioOutput = !androidEdition;
let audioPreferenceSaveFailed = false;
try {
  const savedAudio = window.localStorage.getItem(audioOutputPreferenceKey);
  if (savedAudio === "on" || savedAudio === "off") preferredAudioOutput = savedAudio === "on";
}
catch (error) { audioPreferenceSaveFailed = true; console.warn("Audio preference unavailable", error); }
ui.audioOutput.checked = preferredAudioOutput;
let currentBootEngine = null;
let currentBootAudioOutput = null;
let currentBootMemoryMiB = null;
let currentBootCpuMode = null;
let currentBootClockRate = 1;
let currentAndroid4BootProfile = "standard";
let currentAndroid4DisplayDetail = "balanced";
let currentAndroid4Touchscreen = false;
let currentAndroid4Houdini = false;
let currentAndroid4SoftwareGl = false;
let currentAndroid4LegacyJNI = false;
let currentAndroid4Emugl = false;
let currentAndroid4GpuGeometry = null;
let currentEmuGLDisplay = null;
let emuglAssetLoad = null;
let emuglV86 = null;
let android4Touchkit = null;
let android4MultiTouch = null;
let debugMultitouchProbeClaimed = false;
let debugMultitouchProbeToken = 0;
let guestKeyboardLink = null;
let guestKeyboardRequested = false;
let guestKeyboardToken = 0;
let automaticKeyboardFocused = false;
let guestKeyboardFocusPending = false;
let allowKeyboardFocusOnReply = false;
let guestKeyboardInset = 0;
let selectTouchWhenReady = false;
let usbTabletActive = false;
let currentBootGpuLevel = null;
const virglMemoryChoicesMiB = debugMetricsBridge
  ? [448, 512, 768, 1024, 1536, 2048]
  : [512, 768, 1024, 1536, 2048];
if (debugMetricsBridge) ui.memorySelect.add(new Option("448 MB (Debug test)", "448"), 0);
const legacyMemoryChoicesMiB = [256, 512, 768, 1024];
const publicRelayURL = "wss://relay.widgetry.org/";
const networkPreferenceKey = (androidEdition ? "v86app.android.network.v1" : "v86app.network.v1") + storageSuffix;
ui.networkMode.value = browserHost ? "off" : "public";
ui.networkAdapter.value = perfPreview && androidEdition ? "virtio" : "ne2k";
try {
  const savedNetwork = JSON.parse(window.localStorage.getItem(networkPreferenceKey) || "null");
  if (["off", "public", "custom"].includes(savedNetwork?.mode)) {
    ui.networkMode.value = savedNetwork.mode;
  }
  if (["ne2k", "virtio"].includes(savedNetwork?.adapter)) {
    ui.networkAdapter.value = savedNetwork.adapter;
  }
  if (typeof savedNetwork?.relay === "string") ui.networkRelay.value = savedNetwork.relay;
} catch (error) { console.warn("Network preference unavailable", error); }
let currentBootNetworkKey = null;
let currentBootScratchDisk = null;
let imageStorageReady = false;
let imageBusy = false;
let imageDeleteArmed = false;
let imageDeleteTimer = null;
let bootPending = false;
let scratchInfo = { imageId: null, exists: false, size: 0, url: "",
  prepared: false, legacyAvailable: false };
let scratchStorageReady = false;
let scratchBusy = false;
let scratchRequestToken = 0;
let pendingAndroid4DefaultsImageId = null;

function resetSpeedSample() {
  lastInstructions = null;
  lastSampleTime = null;
  lastMips = null;
  ui.speed.textContent = "— MIPS";
}

const shellPrompt = /(?:login:|(?:^|\n)\s*(?:\/root%|root@[^\n ]+[:#%])\s*$)/m;
const scanCodes = {
  esc: [0x01, 0x81], backspace: [0x0e, 0x8e], tab: [0x0f, 0x8f],
  space: [0x39, 0xb9],
  f3: [0x3d, 0xbd], f5: [0x3f, 0xbf], f8: [0x42, 0xc2],
  ctrlc: [0x1d, 0x2e, 0xae, 0x9d], up: [0xe0, 0x48, 0xe0, 0xc8],
  down: [0xe0, 0x50, 0xe0, 0xd0], left: [0xe0, 0x4b, 0xe0, 0xcb],
  right: [0xe0, 0x4d, 0xe0, 0xcd], enter: [0x1c, 0x9c],
  winr: [0xe0, 0x5b, 0x13, 0x93, 0xe0, 0xdb],
  ctrlesc: [0x1d, 0x01, 0x81, 0x9d],
  altf4: [0x38, 0x3e, 0xbe, 0xb8],
  altf1: [0x38, 0x3b, 0xbb, 0xb8], altf7: [0x38, 0x41, 0xc1, 0xb8],
};
const serialKeys = {
  esc: "\x1b", backspace: "\x7f", tab: "\t", ctrlc: "\x03",
  up: "\x1b[A", down: "\x1b[B", enter: "\n",
};

function setStatus(state, label, message) {
  if (state !== "running" && machineState === "running") {
    releaseGuestInput();
    resetGuestKeyboard();
  }
  machineState = state;
  if (state === "error" || state === "idle") setFullscreen(false);
  syncFullscreenControls();
  ui.statusPill.className = `status-pill ${state}`;
  ui.statusText.textContent = label;
  if (message) ui.message.textContent = message;
  ui.message.classList.toggle("error", state === "error");
  const running = state === "running";
  const usable = running || state === "paused";
  ui.power.disabled = state === "loading";
  ui.powerLabel.textContent = running ? "Pause" : state === "paused" ? "Resume" : state === "error" ? "Retry" : "Start";
  ui.power.querySelector(".button-icon").textContent = running ? "Ⅱ" : "▶";
  ui.start.disabled = state === "loading";
  ui.start.textContent = state === "error" ? "Try again" : "Start";
  if (androidEdition) ui.start.hidden = state !== "error";
  ui.restart.disabled = !usable;
  ui.command.disabled = !running;
  ui.send.disabled = !running;
  ui.consoleInput.disabled = !running;
  ui.serialLineInput.disabled = !running;
  ui.serialLineSend.disabled = !running;
  ui.keyboard.disabled = !running;
  syncPointingControls();
  document.querySelectorAll(".key-button").forEach((button) => { button.disabled = !running; });
  if (!running && document.activeElement === ui.consoleInput) ui.consoleInput.blur();
  if (!running && document.activeElement === ui.serialLineInput) ui.serialLineInput.blur();
  if (state !== "loading") ui.progress.hidden = true;
  syncInputAdapters();
  syncSnapshotControls();
  syncImageControls();
  syncNetworkControls();
  syncDisplayPath();
  activateTouchWhenReady();
  syncFitDisplayOffer();
  publishNativeShell();
}

function publishNativeShell() {
  if (!nativeShellBridge) return;
  const choice = (control, visible = true) => ({
    value: control.value,
    enabled: visible && !control.disabled,
    visible,
    options: Array.from(control.options).filter(option => !option.hidden).map(option => ({
      value: option.value, label: option.textContent || option.value,
      enabled: !option.disabled,
    })),
  });
  const toggle = (control, visible = true) => ({
    value: control.checked,
    enabled: visible && !control.disabled,
    visible,
  });
  nativeShellBridge?.postMessage({
    state: machineState,
    label: ui.statusText.textContent,
    power: ui.powerLabel.textContent,
    powerEnabled: !ui.power.disabled,
    fullscreen,
    controlsOpen: !ui.controls.hidden,
    settings: {
      choices: {
        "boot-image-select": choice(ui.imageSelect, !ui.imageSection.hidden),
        "engine-select": choice(ui.engineSelect),
        "memory-select": choice(ui.memorySelect, !ui.memorySection.hidden),
        "legacy-memory-select": choice(ui.legacyMemorySelect, !ui.legacyMemorySection.hidden),
        "network-mode": choice(ui.networkMode),
        "network-adapter": choice(ui.networkAdapter, !ui.networkDetails.hidden),
      },
      toggles: {
        "scratch-attach": toggle(ui.scratchAttach, !ui.scratchSection.hidden),
        "android4-emugl": toggle(ui.android4Emugl, !ui.android4EmuglSection.hidden),
      },
      relay: {
        value: ui.networkRelay.value,
        enabled: !ui.networkCustom.hidden && !ui.networkRelay.disabled,
        visible: !ui.networkCustom.hidden,
      },
      networkFeedback: {
        note: ui.networkNote.textContent.slice(0, 800),
        error: ui.networkNote.classList.contains("error"),
        status: ui.networkStatus.textContent.slice(0, 300),
      },
    },
  });
}

// Native controls invoke the same actions as the browser shell. Keeping one
// action path means boot, pause, and settings behavior stay identical.
window.v86NativeShellAction = (action) => {
  if (action === "power") ui.power.click();
  else if (action === "menu") ui.menu.click();
};

// The native setup panel changes the existing controls, so image selection,
// validation, persistence, and next-boot behavior still have one owner.
window.v86NativeSettingChange = (key, value) => {
  const controls = {
    "boot-image-select": ui.imageSelect,
    "engine-select": ui.engineSelect,
    "memory-select": ui.memorySelect,
    "legacy-memory-select": ui.legacyMemorySelect,
    "network-mode": ui.networkMode,
    "network-adapter": ui.networkAdapter,
    "scratch-attach": ui.scratchAttach,
    "android4-emugl": ui.android4Emugl,
    "network-relay": ui.networkRelay,
  };
  if (!Object.hasOwn(controls, key)) return false;
  const control = controls[key];
  if (control.disabled) return false;
  if (control instanceof HTMLSelectElement) {
    if (typeof value !== "string" ||
        !Array.from(control.options).some(option => option.value === value &&
          !option.disabled && !option.hidden)) return false;
    control.value = value;
    control.dispatchEvent(new Event("change", { bubbles: true }));
  } else if (control instanceof HTMLInputElement && control.type === "checkbox") {
    if (typeof value !== "boolean") return false;
    control.checked = value;
    control.dispatchEvent(new Event("change", { bubbles: true }));
  } else if (control === ui.networkRelay) {
    if (typeof value !== "string" || value.length > 2048) return false;
    control.value = value;
    control.dispatchEvent(new Event("input", { bubbles: true }));
  } else return false;
  publishNativeShell();
  return true;
};

function announceGuestReady(source) {
  if (guestReady || machineState === "error") return;
  guestReady = true;
  if (machineState === "running") {
    const guidance = source === "serial"
      ? "Open the menu, select Serial, and use the input line to log in."
      : "Tap the display to type.";
    setStatus("running", "Ready", `Linux is ready on ${source}. ${guidance}`);
  }
}

function watchGuestBoot(vm) {
  // Graphical Android quick boot never reaches the VGA text shell prompt.
  if (currentAndroid4BootProfile !== "standard") return;
  if (typeof vm.wait_until_vga_screen_contains !== "function") return;
  const token = ++bootWatchToken;
  vm.wait_until_vga_screen_contains(shellPrompt, { timeout_msec: 120000 })
    .then((matched) => {
      if (matched && vm === emulator && token === bootWatchToken) announceGuestReady("display");
    })
    .catch((error) => console.warn("Could not inspect guest display", error));
}

// The Debug build keeps raw serial bytes in the app process so guest logcat
// survives a WebContent termination. At most 4 KB crosses the bridge at once.
function queueDebugSerialFrame(frame, byteCount = 0) {
  if (!debugSerialBridge || debugSerialDisabled) return;
  if (byteCount && debugSerialFrames.length >= 32) {
    debugSerialDropped = Math.min(1_000_000_000, debugSerialDropped + byteCount);
    debugSerialDroppedSession = frame.session;
    return;
  }
  debugSerialFrames.push(frame);
  void pumpDebugSerialFrames();
}

async function pumpDebugSerialFrames() {
  if (debugSerialSending || debugSerialDisabled) return;
  debugSerialSending = true;
  try {
    while (debugSerialFrames.length) {
      await debugSerialBridge.postMessage(debugSerialFrames.shift());
      if (debugSerialDropped && debugSerialFrames.length === 0) {
        debugSerialFrames.push({ op: "dropped", session: debugSerialDroppedSession,
          count: debugSerialDropped });
        debugSerialDropped = 0;
        debugSerialDroppedSession = null;
      }
    }
  } catch (error) {
    debugSerialDisabled = true;
    debugSerialFrames = [];
    console.warn("Debug serial capture stopped", error);
  } finally {
    debugSerialSending = false;
  }
}

function flushDebugSerialCapture() {
  if (debugSerialTimer) clearTimeout(debugSerialTimer);
  debugSerialTimer = 0;
  if (!debugSerialPending || !debugSerialSession) return;
  const bytes = debugSerialPending;
  debugSerialPending = "";
  for (let position = 0; position < bytes.length; position += 4096) {
    const part = bytes.slice(position, position + 4096);
    queueDebugSerialFrame({ op: "chunk", session: debugSerialSession, data: btoa(part) }, part.length);
  }
}

function startDebugSerialSession(image, engine, ramMiB, cpu) {
  if (!debugSerialBridge || debugSerialDisabled) return;
  flushDebugSerialCapture();
  if (debugSerialSession) {
    if (debugSerialDropped && debugSerialDroppedSession === debugSerialSession) {
      queueDebugSerialFrame({ op: "dropped", session: debugSerialSession,
        count: debugSerialDropped });
      debugSerialDropped = 0;
      debugSerialDroppedSession = null;
    }
    queueDebugSerialFrame({ op: "end", session: debugSerialSession });
  }
  debugSerialSession = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  queueDebugSerialFrame({ op: "start", session: debugSerialSession,
    image: image?.name || "Bundled Linux demo", engine, ramMiB, cpu });
}

function captureDebugSerialByte(byte) {
  if (!debugSerialBridge || !debugSerialSession || debugSerialDisabled) return;
  debugSerialPending += String.fromCharCode(byte & 0xff);
  if (debugSerialPending.length >= 4096) flushDebugSerialCapture();
  else if (!debugSerialTimer) debugSerialTimer = setTimeout(flushDebugSerialCapture, 1000);
}

function appendSerialByte(byte) {
  captureDebugSerialByte(byte);
  const char = String.fromCharCode(byte);
  if (escapeState === 1) { escapeState = char === "[" ? 2 : 0; return; }
  if (escapeState === 2) { if (char >= "@" && char <= "~") escapeState = 0; return; }
  if (char === "\x1b") { escapeState = 1; return; }
  if (char === "\r" || char === "\0") return;
  if (char === "\b") { serialPending = serialPending.slice(0, -1); return; }
  serialPending += char;
  if (!serialFrame) serialFrame = requestAnimationFrame(() => flushSerial());
}

function flushSerial(followOutput = false) {
  serialFrame = 0;
  if (!serialPending && !followOutput) return;
  if (serialPending) {
    serialText = (serialText + serialPending).slice(-120000);
    serialPending = "";
    debugLogcat?.observe(serialText);
    debugWallpaperProbe?.observe(serialText);
    if (!guestReady && shellPrompt.test(serialText.slice(-512))) announceGuestReady("serial");
    if (currentAndroid4Houdini) {
      const status = Array.from(serialText.slice(-512).matchAll(/^v86-arm: (.+)\n/gm)).at(-1)?.[1];
      if (status && status !== "begin" && status !== ui.android4HoudiniStatus.textContent) {
        ui.android4HoudiniStatus.hidden = false;
        ui.android4HoudiniStatus.textContent = status;
      }
    }
  }
  if (viewMode === "serial") {
    const nearBottom = followOutput ||
      ui.terminal.scrollHeight - ui.terminal.scrollTop - ui.terminal.clientHeight < 50;
    ui.terminal.textContent = serialText;
    if (nearBottom) ui.terminal.scrollTop = ui.terminal.scrollHeight;
  }
}

function syncViewport() {
  // The fullscreen keyboard can belong to the native view instead of WebKit.
  const height = Math.min(window.visualViewport?.height || Infinity, (window.innerHeight || Infinity) - guestKeyboardInset);
  document.documentElement.style.setProperty("--app-height", `${Math.round(height)}px`);
  requestAnimationFrame(() => {
    updateScreenScale();
    syncFitDisplayOffer();
  });
}

function fullscreenAvailableSize() {
  const style = getComputedStyle(ui.shell);
  const inset = edge => parseFloat(style.getPropertyValue(`--safe-${edge}`)) || 0;
  const bottomGap = parseFloat(style.getPropertyValue("--home-indicator-gap")) || 0;
  const topGap = parseFloat(style.getPropertyValue("--fullscreen-top-gap")) || 0;
  return {
    width: ui.shell.clientWidth || innerWidth,
    height: ui.shell.clientHeight || innerHeight,
    safeTop: inset("top") + topGap, safeRight: inset("right"),
    safeBottom: inset("bottom"), safeLeft: inset("left"), bottomGap,
  };
}

function syncFitDisplayOffer() {
  const eligible = currentAndroid4Emugl && fullscreen && viewMode === "screen" &&
    (machineState === "running" || machineState === "paused") && !bootPending &&
    !guestKeyboardInset && selectedAndroid4GpuResolution() === "phone" &&
    selectedAndroid4BootProfile() === currentAndroid4BootProfile &&
    selectedImageId === currentBootImageId && selectedEngine === currentBootEngine;
  const next = eligible ? selectedAndroid4GpuGeometry() : null;
  const offer = !!next && window.android4NeedsGpuRefit(currentAndroid4GpuGeometry, next);
  ui.fitDisplay.hidden = !offer;
  if (offer) ui.fitDisplay.title = `Restart the guest at ${next.width}×${next.height} to fit this screen`;
}

function fullscreenPortraitGeometry(detail = selectedAndroid4DisplayDetail()) {
  const viewport = fullscreenAvailableSize();
  const aspect = (viewport.width - viewport.safeLeft - viewport.safeRight) /
    (viewport.height - viewport.safeTop - viewport.safeBottom - viewport.bottomGap);
  const ratio = Math.max(0.33, Math.min(0.85, aspect || 0.46));
  const pixelTarget = { balanced: 170000, sharp: 240000, fastest: 132000 }[detail] ?? 170000;
  const heightLimit = Math.min(768, Math.sqrt(pixelTarget / ratio));
  const width = Math.floor(heightLimit * ratio / 8) * 8;
  return { width, height: Math.round(width / ratio / 2) * 2 };
}

function syncFullscreenControls() {
  ui.fullscreen.disabled = !emulatorReady || viewMode !== "screen" ||
    (machineState !== "running" && machineState !== "paused");
}

function setFullscreen(enabled) {
  if (enabled && ui.fullscreen.disabled) return;
  if (fullscreen === enabled) return;
  releaseGuestInput();
  fullscreen = enabled;
  ui.shell.classList.toggle("fullscreen", enabled);
  ui.fullscreen.textContent = enabled ? "Exit fullscreen" : "Fullscreen";
  closeControls();
  if (!enabled) {
    resetGuestKeyboard();
    ui.menu.focus({ preventScroll: true });
  } else {
    if (currentAndroid4Touchscreen) {
      selectTouchWhenReady = true;
      activateTouchWhenReady();
    }
    checkGuestKeyboard();
  }
  syncViewport();
  publishNativeShell();
}

const gpuScreenIds = ["emugl_gpu_canvas", "virtio_gpu_fallback_canvas", "virtio_gpu_canvas"];
const scaledEmulators = new WeakSet();
let lastScreenFit = "";

function shownGpuScreen(id) {
  const canvas = $(id);
  return canvas && canvas.style.display !== "none" ? canvas : null;
}

function updateScreenScale() {
  if (!emulator || !emulatorReady || viewMode !== "screen") return;
  const stage = ui.screenStage;
  const stageWidth = stage.clientWidth;
  const stageHeight = stage.clientHeight;
  if (!stageWidth || !stageHeight) return;

  // v86's adapter sets dimensions and its own transform. Keep it at 1×
  // for this machine and fit the outer container as the viewport changes.
  if (!scaledEmulators.has(emulator)) {
    scaledEmulators.add(emulator);
    lastScreenFit = "";
    emulator.screen_set_scale(1, 1);
  }
  const gpuScreen = gpuScreenIds.map(shownGpuScreen).find(Boolean);
  const children = ui.screenContainer.children;
  const visibleChildren = gpuScreen ? [] : Array.from(children).filter(element =>
    !element.hidden && element.style.display !== "none" &&
    (element.style.display !== "" || getComputedStyle(element).display !== "none"));
  const activeScreen = gpuScreen || visibleChildren.find(element => element.tagName === "CANVAS")
    || visibleChildren[0];
  const sourceWidth = activeScreen?.offsetWidth;
  const sourceHeight = activeScreen?.offsetHeight;
  const width = sourceWidth >= 100 ? sourceWidth : guestWidth;
  const height = sourceHeight >= 100 ? sourceHeight : guestHeight;
  const margin = fullscreen ? 0 : 12;
  const fit = `${gpuScreen?.id}:${width}:${height}:${stageWidth}:${stageHeight}:${margin}`;
  if (fit !== lastScreenFit) {
    lastScreenFit = fit;
    directTouch.cancel();
    ui.screenContainer.style.width = gpuScreen ? `${width}px` : "";
    ui.screenContainer.style.height = gpuScreen ? `${height}px` : "";
    const scale = Math.max(0.1, Math.min((stageWidth - margin) / width, (stageHeight - margin) / height));
    ui.screenContainer.style.transform = `scale(${scale})`;
  }
  gpuScreenObserver.takeRecords();
  lastGPUScreenSignature = gpuScreenSignature();
  syncDisplayPath();
}

function syncDisplayPath() {
  let path = "Not running";
  if (emulator && emulatorReady) {
    // This is an implementation detail of the pinned v64 plugin. A WebGPU
    // adapter alone does not establish that Linux used accelerated OpenGL.
    const gpu = currentBootEngine === "virgl"
      ? emulator.v86?.cpu?.devices?.graphics_adapter?.device?.virtio_gpu : null;
    const guestSubmitted3D = Number(gpu?.stats?.commands?.[0x207]) > 0 &&
      Number(gpu?.virgl?.submitted) > 0 && Number(gpu?.virgl?.completed) > 0 &&
      Number(gpu?.stats?.errors) === 0;
    path = currentAndroid4Emugl
      ? shownGpuScreen("emugl_gpu_canvas")
        ? currentEmuGLDisplay?.worker ? "Guest OpenGL · WebGL2 worker" : "Guest OpenGL · WebGL2"
        : "Guest GPU · waiting for first frame"
      : currentBootEngine === "virgl"
      ? currentBootGpuLevel === "2d" ? "VirtIO 2D · same v64 CPU · guest software drawing"
        : guestSubmitted3D && emulator.adapter_renderer
        ? "VirGL OpenGL 3.3 · WebGPU guest 3D active"
        : Number(gpu?.stats?.errors) > 0
          ? "VirtIO GPU · guest command errors"
        : emulator.adapter_renderer
          ? "VirtIO GPU · WebGPU ready; guest GL idle"
          : "VirtIO GPU · WebGPU renderer unavailable"
      : currentBootEngine === "nv40"
        ? emulator.adapter_renderer
          ? "GeForce 6800 · WebGPU adapter available; guest 3D unverified"
          : "GeForce 6800 · VGA setup; WebGPU renderer unavailable"
      : shownGpuScreen("virtio_gpu_canvas") ? "VirtIO 2D · WebGL2"
        : shownGpuScreen("virtio_gpu_fallback_canvas") ? "VirtIO 2D · Canvas2D"
          : currentBootEngine === "virtio" ? "VGA/VBE · VirtIO scanout inactive"
            : "VGA/VBE · guest software drawing";
    if (currentBootEngine === "virgl" &&
        (emulator?.v86?.gles_compositor || emulator?.gles_compositor)?.debugScanoutUploadMode === "canvas2d") {
      path += " · Canvas2D scanout staging";
    }
    if (gpu?.__v86DebugForceReadback) path += " · VirGL readback test";
  }
  const label = `Display path: ${path}`;
  if (ui.displayPath.textContent !== label) ui.displayPath.textContent = label;
}

if (perfPreview) window.v86PerfMetrics = () => ({
  audio: window.V86_KITKAT_AUDIO_METRICS ?? null,
  graphicsWorker: currentEmuGLDisplay?.worker === true,
  renderer: currentEmuGLDisplay?.host.rendererMetrics?.() ?? null,
  disk: currentBootScratchBuffer ? { ...currentBootScratchBuffer.stats } : null,
});

function syncInputAdapters() {
  if (!emulator || !emulatorReady) return;
  // keyboard_send_text goes through v86's adapter and requires it to stay on.
  // v86 ignores INPUT/TEXTAREA-origin events; our capture handlers also stop
  // propagation, so focused fields do not type twice into the guest.
  emulator.keyboard_set_enabled(!snapshotBusy && machineState === "running" && viewMode === "screen");
  // Pointer mode uses the bridge below, so v86's built-in touch adapter stays off.
  emulator.mouse_set_enabled(false);
}

function setMode(mode) {
  if (mode !== "screen" && mode !== "serial") return;
  viewMode = mode;
  const screen = mode === "screen";
  if (!screen) setFullscreen(false);
  syncFullscreenControls();
  ui.screenTab.classList.toggle("active", screen);
  ui.serialTab.classList.toggle("active", !screen);
  ui.screenTab.setAttribute("aria-selected", String(screen));
  ui.serialTab.setAttribute("aria-selected", String(!screen));
  ui.screenPanel.hidden = !screen;
  ui.serialPanel.hidden = screen;
  syncStandardScreenUpdates();
  if (!screen && document.activeElement === ui.consoleInput) ui.consoleInput.blur();
  if (screen && document.activeElement === ui.serialLineInput) ui.serialLineInput.blur();
  if (!screen && interactionMode !== "keyboard") {
    selectTouchWhenReady = interactionMode === "touch";
    setInteraction("keyboard");
  }
  syncPointingControls();
  activateTouchWhenReady();
  syncInputAdapters();
  if (screen) syncViewport();
  else {
    if (serialFrame) cancelAnimationFrame(serialFrame);
    flushSerial(true);
  }
  closeControls();
}

function syncStandardScreenUpdates() {
  if (currentBootEngine !== "standard") return;
  const adapter = emulator?.screen_adapter;
  if (viewMode === "screen" && machineState === "running") adapter?.continue?.();
  else adapter?.pause?.();
}

function setInteraction(mode, focusKeyboard = false) {
  if (mode === "pointer" && !canUsePointer()) return;
  if (mode === "touch" && !canUseTouch()) return;
  if (!["keyboard", "pointer", "touch"].includes(mode)) return;
  releaseGuestInput();
  if (mode !== "touch") resetGuestKeyboard();
  interactionMode = mode;
  ui.keyboard.classList.toggle("active", mode === "keyboard");
  ui.pointer.classList.toggle("active", mode === "pointer");
  ui.touch.classList.toggle("active", mode === "touch");
  ui.keyboard.setAttribute("aria-pressed", String(mode === "keyboard"));
  ui.pointer.setAttribute("aria-pressed", String(mode === "pointer"));
  ui.touch.setAttribute("aria-pressed", String(mode === "touch"));
  ui.screenStage.classList.toggle("pointer-mode", mode === "pointer");
  ui.screenStage.classList.toggle("touch-mode", mode === "touch");
  syncPointingControls();
  if (mode !== "keyboard") ui.consoleInput.blur();
  else if (focusKeyboard) focusConsoleInput();
  syncInputAdapters();
  if (mode === "touch") checkGuestKeyboard();
}

function openControls() {
  releaseGuestInput();
  resetGuestKeyboard();
  ui.consoleInput.blur();
  ui.controls.hidden = false;
  ui.menu.setAttribute("aria-expanded", "true");
  ui.menu.setAttribute("aria-label", "Close controls");
  publishNativeShell();
}
function closeControls() {
  ui.controls.hidden = true;
  ui.menu.setAttribute("aria-expanded", "false");
  ui.menu.setAttribute("aria-label", "Open controls");
  disarmDelete();
  disarmImageDelete();
  publishNativeShell();
}

function showError(message, { title = "Unable to boot",
                              detail = "Check the selected image and emulator files." } = {}) {
  flushDebugSerialCapture();
  ui.placeholder.classList.remove("hidden");
  ui.placeholder.querySelector("strong").textContent = title;
  ui.placeholder.querySelector("span").textContent = androidEdition ? message : detail;
  setStatus("error", "Error", message);
}

function loadClassicScript(src, message) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.async = false;
    script.src = src;
    script.onload = () => resolve(script);
    script.onerror = () => { script.remove(); reject(new Error(message)); };
    document.head.appendChild(script);
  });
}

async function loadEmuGLDiagnosticAssets() {
  if (emuglAssetLoad) return emuglAssetLoad;
  const prefix = "/assets/emugl-android4-diagnostic/";
  emuglAssetLoad = (async () => {
    const response = await fetch(`${prefix}asset-integrity.json`);
    if (!response.ok) throw new Error("Guest GPU diagnostic assets are unavailable.");
    const manifest = await response.json();
    if (manifest.schema !== "v86-android4-emugl-ios-diagnostic-v1" ||
        manifest.enabledByDefault !== false ||
        manifest.sourceIsoSha256 !== ANDROID4_LEGACY_JNI_SOURCE_SHA256 ||
        !Array.isArray(manifest.scripts) || manifest.scripts.length < 16) {
      throw new Error("Guest GPU diagnostic asset manifest is invalid.");
    }
    for (const name of manifest.scripts) {
      if (!/^[a-z0-9][a-z0-9._-]*\.js$/.test(name)) {
        throw new Error("Guest GPU diagnostic script name is invalid.");
      }
    }
    await Promise.all(manifest.scripts.map(name =>
      loadClassicScript(`${prefix}${name}`, `Could not load guest GPU asset ${name}.`)));
    if (typeof window.EmuGLSession?.createSharedSessionFactory !== "function" ||
        typeof window.EmuGLVirtioPort?.EmuGLVirtioHost !== "function" ||
        typeof window.createBrowserEmuGLOverlay !== "function" ||
        typeof window.attachEmuGLDisplay !== "function") {
      throw new Error("Guest GPU diagnostic did not initialize.");
    }
    await loadClassicScript(`${prefix}libv86-buffered-audio.js`, "Could not load the guest GPU emulator core.");
    const candidate = window.V86;
    window.V86 = standardV86;
    if (typeof candidate !== "function" || candidate === standardV86) {
      throw new Error("Guest GPU emulator core did not initialize.");
    }
    emuglV86 = candidate;
    return { prefix, manifest };
  })().catch(error => {
    emuglAssetLoad = null;
    window.V86 = standardV86;
    throw error;
  });
  return emuglAssetLoad;
}

function loadEngine(kind, cpuMode = "jit") {
  if (kind === "standard") return Promise.resolve(standardV86);
  if (kind === "virgl") {
    if (cpuMode === "worker") {
      if (workerVirglV86) return Promise.resolve(workerVirglV86);
      if (workerVirglEngineLoad) return workerVirglEngineLoad;
      if (!webgpuBridgeLoad) {
        webgpuBridgeLoad = loadClassicScript("/assets/v64/glbridge/libv86-webgpu.js",
          "Could not load the WebGPU renderer asset.")
          .then(() => debugMetricsBridge
            ? loadClassicScript(ASSETS.scanoutDiagnostic,
              "Could not load the Debug display diagnostic asset.")
            : undefined)
          .catch((error) => { webgpuBridgeLoad = null; throw error; });
      }
      workerVirglEngineLoad = webgpuBridgeLoad.then(() =>
        loadClassicScript("/assets/v64/libv86-worker.js", "Could not load the CPU worker emulator asset.")
      ).then(() => {
        const candidate = window.V86;
        window.V86 = standardV86;
        if (typeof candidate !== "function") throw new Error("CPU worker emulator did not load.");
        workerVirglV86 = candidate;
        return candidate;
      }).catch((error) => { workerVirglEngineLoad = null; window.V86 = standardV86; throw error; });
      return workerVirglEngineLoad;
    }
    if (virglV86) return Promise.resolve(virglV86);
    if (virglEngineLoad) return virglEngineLoad;
    if (!webgpuBridgeLoad) {
      webgpuBridgeLoad = loadClassicScript("/assets/v64/glbridge/libv86-webgpu.js",
        "Could not load the WebGPU renderer asset.")
        .then(() => debugMetricsBridge
          ? loadClassicScript(ASSETS.scanoutDiagnostic,
            "Could not load the Debug display diagnostic asset.")
          : undefined)
        .catch((error) => { webgpuBridgeLoad = null; throw error; });
    }
    virglEngineLoad = webgpuBridgeLoad.then(() =>
      loadClassicScript("/assets/v64/libv86.js", "Could not load the VirGL emulator asset.")
    ).then(() => {
      const candidate = window.V86;
      window.V86 = standardV86;
      if (typeof candidate !== "function" || candidate === standardV86 ||
          typeof window.V86SVGARenderer !== "function") {
        throw new Error("The VirGL emulator or WebGPU renderer did not initialize.");
      }
      virglV86 = candidate;
      return candidate;
    }).catch((error) => { virglEngineLoad = null; window.V86 = standardV86; throw error; });
    return virglEngineLoad;
  }
  if (kind !== "virtio") return Promise.reject(new Error("Unknown display engine."));
  if (virtioV86) return Promise.resolve(virtioV86);
  if (virtioEngineLoad) return virtioEngineLoad;
  virtioEngineLoad = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/assets/libv86-virtio.js";
    script.onload = () => {
      const candidate = window.V86;
      window.V86 = standardV86;
      if (typeof candidate !== "function" || candidate === standardV86) {
        reject(new Error("Experimental v86 did not load"));
        return;
      }
      virtioV86 = candidate;
      resolve(candidate);
    };
    script.onerror = () => {
      window.V86 = standardV86;
      script.remove();
      reject(new Error("Could not load the experimental v86 asset"));
    };
    document.head.appendChild(script);
  }).catch((error) => { virtioEngineLoad = null; throw error; });
  return virtioEngineLoad;
}

function selectedNetworkConfiguration() {
  const mode = ui.networkMode.value;
  if (mode === "off") return { key: "off", device: null };
  const type = ui.networkAdapter.value === "ne2k" ? "ne2k" : "virtio";
  let relayURL = publicRelayURL;
  if (mode === "custom") {
    const value = ui.networkRelay.value.trim();
    if (!value || value.length > 2048) throw new Error("Enter a TLS relay URL under 2,048 characters.");
    let parsed;
    try { parsed = new URL(value); } catch (_) { throw new Error("Enter a valid TLS relay URL."); }
    if (parsed.protocol !== "wss:" || !parsed.hostname ||
        parsed.username || parsed.password || parsed.hash) {
      throw new Error("Use a wss:// Ethernet relay URL without credentials or a fragment.");
    }
    relayURL = parsed.href;
  }
  return { key: `${type}|${relayURL}`, device: { type, relay_url: relayURL } };
}

function saveNetworkPreference() {
  try {
    // Do not replace a working choice with a half-typed custom relay URL.
    selectedNetworkConfiguration();
    window.localStorage.setItem(networkPreferenceKey, JSON.stringify({
      mode: ui.networkMode.value,
      adapter: ui.networkAdapter.value,
      relay: ui.networkRelay.value.trim(),
    }));
  } catch (error) { console.warn("Could not save network preference", error); }
}

function selectedNetworkKey() {
  try { return selectedNetworkConfiguration().key; }
  catch (_) { return `invalid:${ui.networkRelay.value.trim()}`; }
}

function selectedVirglMemoryMiB() {
  const value = Number(ui.memorySelect.value);
  return virglMemoryChoicesMiB.includes(value) ? value : 1024;
}

function selectedLegacyMemoryMiB() {
  const value = Number(ui.legacyMemorySelect.value);
  return legacyMemoryChoicesMiB.includes(value) ? value : 256;
}

function selectedMemoryMiB() {
  return selectedEngine === "virgl" ? selectedVirglMemoryMiB()
    : selectedImage() ? selectedLegacyMemoryMiB() : 64;
}

function selectedCpuMode() {
  return debugMetricsBridge && ["coldjit", "conservative", "capped", "budgetjit", "budget128", "recycle", "recycle96", "pausejit", "pauserdtsc", "pauserdtscdelayed", "worker", "interpreter"].includes(ui.cpuMode.value)
    ? ui.cpuMode.value : "jit";
}

function android4CpuModeAvailable(profile = selectedAndroid4BootProfile()) {
  return selectedEngine === "standard" && profile !== "standard" &&
    (!!debugMetricsBridge || (androidEdition && !!browserHost &&
      selectedImage()?.size === 507539456 && ui.android4Emugl.checked));
}

function selectedAndroid4CpuMode(profile = selectedAndroid4BootProfile()) {
  if (profile === "standard") return "jit";
  return android4CpuModeAvailable(profile) && ui.cpuMode.value === "bulk-clear" ? "bulk-clear" : "bounded64";
}

function androidClockAvailable() {
  const image = selectedImage();
  return !!debugMetricsBridge && selectedEngine === "virgl" && selectedCpuMode() !== "worker" &&
    image?.kind === "iso" && /^android-x86-6\.0/i.test(image.name);
}

function selectedClockRate() {
  return androidClockAvailable() && ui.androidClock.value === "0.5" ? 0.5 : 1;
}

function selectedGpuLevel() {
  return debugMetricsBridge && selectedEngine === "virgl" && ui.gpuLevel.value === "2d"
    ? "2d" : "virgl";
}

function selectedScanoutMode() {
  return debugMetricsBridge && selectedEngine === "virgl" && selectedGpuLevel() === "virgl" &&
    ["canvas2d", "readback"].includes(ui.scanoutMode.value)
    ? ui.scanoutMode.value : "direct";
}

function applyScanoutDiagnostic() {
  const mode = selectedScanoutMode();
  window.V86_DEBUG_SCANOUT_UPLOAD_MODE = mode === "direct" ? "direct" : "canvas2d";
  if (currentBootEngine !== "virgl") return;
  const gpu = emulator?.v86?.cpu?.devices?.graphics_adapter?.device?.virtio_gpu;
  window.V86DebugSetVirglReadback?.(gpu, mode === "readback");
}

function readJitSwitch(name) {
  const cpu = emulator?.v86?.cpu;
  const exports = cpu?.wm?.exports;
  if (!cpu?.wasm_memory || typeof exports?.jit_switch_text !== "function" ||
      typeof exports?.jit_switch_text_length !== "function" ||
      typeof exports?.jit_switch !== "function") return null;
  const start = exports.jit_switch_text(0) >>> 0;
  const length = exports.jit_switch_text_length(0) >>> 0;
  const names = new TextDecoder().decode(new Uint8Array(cpu.wasm_memory.buffer, start, length).slice())
    .split("\n").filter(Boolean).map((line) => line.split(" ")[0]);
  const id = names.indexOf(name);
  return id < 0 ? null : exports.jit_switch(id) >>> 0;
}

function sampleStandardCpuState(cpu) {
  if (!cpu?.instruction_pointer) return null;
  const ide = cpu.devices?.ide;
  const sampleDrive = (drive) => drive ? {
    status: drive.status_reg,
    command: drive.current_command,
    pending: drive.in_progress_io_ids?.size ?? null,
    dmaStatus: drive.channel?.dma_status ?? null,
  } : null;
  return {
    ip: cpu.instruction_pointer[0] >>> 0,
    previousIp: cpu.previous_ip[0] >>> 0,
    halted: !!cpu.in_hlt[0],
    interruptsEnabled: !!(cpu.flags[0] & 0x200),
    apicEnabled: !!cpu.apic_enabled[0],
    acpiEnabled: !!cpu.acpi_enabled[0],
    cdrom: sampleDrive(ide?.secondary?.master),
    hardDisk: sampleDrive(ide?.primary?.master),
    pendingIsoRanges: currentBootImageBuffer?.inFlight.size ?? null,
  };
}

const nv40DisplayDebugState = new WeakMap();

function sampleNV40DisplayState(cpu) {
  if (currentBootEngine !== "nv40") return null;
  const nv = cpu?.devices?.graphics_adapter?.device?.nv;
  const display = nv?.display;
  const vga = nv?.vga;
  const canvas = emulator?.screen_adapter?.get_graphics_canvas?.();
  let debugState = display && nv40DisplayDebugState.get(display);
  if (display && !debugState && typeof display.render === "function") {
    debugState = { renderCalls: 0, forcedMode: null, forcedProbe: null };
    const render = display.render;
    display.render = function(...args) {
      debugState.renderCalls++;
      return render.apply(this, args);
    };
    nv40DisplayDebugState.set(display, debugState);
  }
  const pixelSample = (buffer) => {
    const bytes = buffer?.data;
    if (!bytes?.length) return null;
    const pixels = Math.floor(bytes.length / 4);
    const stride = Math.max(1, Math.floor(pixels / 64));
    let nonBlack = 0, sampled = 0;
    for (let pixel = 0; pixel < pixels && sampled < 64; pixel += stride, sampled++) {
      const offset = pixel * 4;
      if (bytes[offset] || bytes[offset + 1] || bytes[offset + 2]) nonBlack++;
    }
    return { width: buffer.width, height: buffer.height, sampled, nonBlack };
  };
  const byteSample = (bytes) => {
    if (!bytes?.length) return null;
    const stride = Math.max(1, Math.floor(bytes.length / 64));
    let nonZero = 0, sampled = 0;
    for (let offset = 0; offset < bytes.length && sampled < 64; offset += stride, sampled++) {
      if (bytes[offset]) nonZero++;
    }
    return { sampled, nonZero };
  };
  const mode = display?.mode?.() ?? null;
  const vramColorSample = () => {
    if (!mode || !nv?.vram || (mode.bytes !== 4 && mode.bytes !== 2)) return null;
    const bytes = nv.vram();
    const pixelCount = mode.width * mode.height;
    let nonBlack = 0;
    const values = [];
    for (let i = 0; i < 64; i++) {
      const pixel = i * 7919 % pixelCount;
      const x = pixel % mode.width, y = Math.floor(pixel / mode.width);
      const offset = display.front + y * mode.pitch + x * mode.bytes;
      if (offset + mode.bytes > bytes.length) break;
      const color = Array.from(bytes.subarray(offset, offset + mode.bytes));
      const colored = mode.bytes === 4 ? color[0] || color[1] || color[2] : color[0] || color[1];
      if (colored) {
        nonBlack++;
        if (values.length < 8) values.push({ x, y, color });
      }
    }
    return { sampled: 64, nonBlack, values };
  };
  const gammaSample = () => {
    const gamma = display?.gamma;
    if (!gamma?.length) return null;
    let nonZero = 0, nonIdentity = 0;
    for (let i = 0; i < gamma.length; i++) {
      if (gamma[i]) nonZero++;
      if (gamma[i] !== Math.floor(i / 3)) nonIdentity++;
    }
    return { nonZero, nonIdentity,
      levels: [0, 1, 32, 64, 128, 192, 255].map(level =>
        Array.from(gamma.subarray(level * 3, level * 3 + 3))) };
  };
  const canvasSample = () => {
    if (!canvas?.width || !canvas?.height) return null;
    try {
      const context = canvas.getContext("2d");
      if (!context) return null;
      let nonBlack = 0;
      for (let y = 1; y <= 3; y++) for (let x = 1; x <= 3; x++) {
        const pixel = context.getImageData(
          Math.floor(canvas.width * x / 4), Math.floor(canvas.height * y / 4), 1, 1).data;
        if (pixel[0] || pixel[1] || pixel[2]) nonBlack++;
      }
      return { sampled: 9, nonBlack };
    } catch (_) {
      return null;
    }
  };
  const rawColors = vramColorSample();
  const displayBefore = pixelSample(display?.pixels);
  const modeKey = mode && `${mode.width}:${mode.height}:${mode.bytes}`;
  if (debugState && modeKey && debugState.forcedMode !== modeKey &&
      rawColors?.nonBlack > 0 && displayBefore?.nonBlack === 0) {
    debugState.forcedMode = modeKey;
    const canvasBefore = canvasSample();
    display.render();
    debugState.forcedProbe = {
      mode: modeKey, rawNonBlack: rawColors.nonBlack,
      displayBefore, displayAfter: pixelSample(display?.pixels),
      canvasBefore, canvasAfter: canvasSample(),
    };
  }
  return {
    mode,
    format: display?.crtc ? display.crtc[0x28] & 3 : null,
    crtc: display?.crtc ? {
      horizontalDisplayEnd: display.crtc[1], verticalDisplayEnd: display.crtc[0x12],
      offset: display.crtc[0x13], extendedOffset: display.crtc[0x19],
      format: display.crtc[0x28],
    } : null,
    front: display?.front ?? null,
    displayKey: display?.key ?? null,
    displayPixels: pixelSample(display?.pixels),
    rawColors,
    gamma: gammaSample(),
    renderCalls: debugState?.renderCalls ?? null,
    forcedRenderProbe: debugState?.forcedProbe ?? null,
    vgaGraphical: vga?.graphical_mode ?? null,
    vgaSvgaEnabled: vga?.svga_enabled ?? null,
    vgaSizeReported: vga?.size_reported ?? null,
    vgaWidth: vga?.screen_width ?? null,
    vgaHeight: vga?.screen_height ?? null,
    vgaPixels: pixelSample(vga?.pixels),
    vgaMemory: byteSample(vga?.vga_memory),
    vgaPixelIndices: byteSample(vga?.pixel_buffer),
    vramFront: byteSample(nv?.vram?.()?.subarray(display?.front || 0,
      Math.min((display?.front || 0) + 1024 * 1024, nv?.vram_size || 0))),
    sinkGraphical: emulator?.screen_adapter?.is_graphical?.() ?? null,
    canvasWidth: canvas?.width ?? null,
    canvasHeight: canvas?.height ?? null,
    canvasDisplay: canvas ? getComputedStyle(canvas).display : null,
    canvasPixels: canvasSample(),
    frameCount: cpu?.devices?.display?.frame_count ?? null,
  };
}

// Debug builds persist small VM counters on the native side so they survive a
// WebContent termination.
function sampleDebugMetrics(event = null, details = null) {
  if (!debugMetricsBridge || !debugMetricsSession) return;
  try {
    applyScanoutDiagnostic();
    const cpu = emulator?.v86?.cpu;
    const exports = cpu?.wm?.exports;
    const workerStats = emulator?.worker_controller?.device_info;
    const gpu = cpu?.devices?.graphics_adapter?.device?.virtio_gpu;
    const compositor = emulator?.v86?.gles_compositor || emulator?.gles_compositor;
    const emuglHost = currentEmuGLDisplay?.host;
    const emuglCopyStats = emuglHost?.createSession?.renderControl?.copyStats;
    const emuglSessions = Array.from(emuglHost?.sessions?.values?.() || []);
    const emuglTotals = emuglHost?.rendererMetrics?.();
    const recentPostWindowStart = performance.now() - 1000;
    const metrics = {
      session: debugMetricsSession,
      time: Date.now(),
      guestResetCount: debugGuestResetCount,
      state: machineState,
      engine: currentBootEngine,
      adapterRendererPresent: !!emulator?.adapter_renderer,
      adapterWebGPUDeviceReady: !!emulator?.adapter_renderer?.executor?.device,
      nv40Display: sampleNV40DisplayState(cpu),
      audioOutput: currentBootAudioOutput,
      audioMetrics: window.V86_KITKAT_AUDIO_METRICS,
      standardCpu: currentBootEngine === "standard" ? sampleStandardCpuState(cpu) : null,
      configuredRamMiB: currentBootMemoryMiB,
      cpuMode: currentBootCpuMode,
      clockRate: currentBootClockRate,
      android4PerformanceBoot: currentAndroid4BootProfile !== "standard",
      android4BootProfile: currentAndroid4BootProfile,
      android4Touchscreen: currentAndroid4Touchscreen,
      android4TouchReady: getActiveTouchDevice()?.ready === true,
      standardWorker: emulator?.workerMode === true,
      standardWorkerStats: emulator?.workerStats ?? null,
      fullscreen,
      android4KeyboardRequested: guestKeyboardRequested,
      android4KeyboardFocused: automaticKeyboardFocused,
      android4KeyboardInset: guestKeyboardInset,
      android4KeyboardLink: !!guestKeyboardLink,
      gpuLevel: currentBootGpuLevel,
      emuglGpuDiagnostic: currentAndroid4Emugl,
      emuglPosts: currentEmuGLDisplay?.host?.createSession?.renderControl?.presents ?? 0,
      emuglPresentWallMs: currentEmuGLDisplay?.host?.createSession?.renderControl?.presentWallMs ?? 0,
      emuglCopyCacheEnabled: debugGpuCopyCache,
      emuglCopyCacheCopies: emuglCopyStats?.copies ?? null,
      emuglCopyCacheSkips: emuglCopyStats?.skips ?? null,
      emuglCopyCacheBytes: emuglCopyStats?.bytes ?? null,
      emuglCopyCacheInvalidations: emuglCopyStats?.invalidations ?? null,
      emuglCanvasWidth: currentEmuGLDisplay?.canvas?.width ?? null,
      emuglCanvasHeight: currentEmuGLDisplay?.canvas?.height ?? null,
      emuglStreams: currentEmuGLDisplay?.host?.stats?.opens ?? 0,
      emuglGuestBytes: currentEmuGLDisplay?.host?.stats?.receivedBytes ?? 0,
      emuglActiveStreams: emuglSessions.length,
      emuglRecentPostFPS: emuglSessions.reduce((count, session) =>
        count + session.presentTimes.filter(time => time >= recentPostWindowStart).length, 0),
      emuglGLES2Draws: emuglSessions.reduce((count, session) => count + session.gles2.draws, 0),
      emuglDecodeWallMs: emuglSessions.reduce((time, session) => time + session.decodeWallMs, 0),
      emuglTextureUploadMiB: emuglSessions.reduce((bytes, session) =>
        bytes + session.textureUploadBytes, 0) / 1048576,
      emuglTotalDraws: emuglTotals?.draws ?? null,
      emuglTotalReadbacks: emuglTotals?.readbacks ?? null,
      emuglTotalReadbackMiB: emuglTotals ? emuglTotals.readbackBytes / 1048576 : null,
      emuglTotalTextureUploadMiB: emuglTotals ? emuglTotals.textureUploadBytes / 1048576 : null,
      emuglTotalDecodeWallMs: emuglTotals?.decodeWallMs ?? null,
      emuglGLES2ShaderCompileCount: emuglTotals?.gles2ShaderCompileCount ?? null,
      emuglGLES2ShaderCompileWallMs: emuglTotals?.gles2ShaderCompileWallMs ?? null,
      emuglGLES2ShaderCompileMaxWallMs: emuglTotals?.gles2ShaderCompileMaxWallMs ?? null,
      emuglGLES2ShaderLinkCount: emuglTotals?.gles2ShaderLinkCount ?? null,
      emuglGLES2ShaderLinkWallMs: emuglTotals?.gles2ShaderLinkWallMs ?? null,
      emuglGLES2ShaderLinkMaxWallMs: emuglTotals?.gles2ShaderLinkMaxWallMs ?? null,
      selectedScanoutMode: selectedScanoutMode(),
      scanoutUploadMode: compositor?.debugScanoutUploadMode || "direct",
      canvas2dScanoutUploads: compositor?.stats?.canvas2dUploads || 0,
      canvas2dScanoutFallbacks: compositor?.stats?.canvas2dFallbacks || 0,
      compositorUploads: compositor?.stats?.uploads || 0,
      compositorCompositions: compositor?.stats?.compositions || 0,
      virglDirectPresentCapable: gpu?.virgl?.direct_present ?? null,
      virglDirectScanoutActive: gpu?.scanouts?.[0]?.direct || 0,
      virglReadbackForced: !!gpu?.__v86DebugForceReadback,
      virglReadPictureCalls: gpu?.__v86DebugReadPictureCalls || 0,
      jitBudgetMiB: ["budgetjit", "recycle96", "pausejit", "pauserdtsc", "pauserdtscdelayed", "worker"].includes(currentBootCpuMode) ? 96
        : ["budget128", "recycle"].includes(currentBootCpuMode) ? 128 : null,
      jitTotalGuardMiB: ["recycle", "recycle96", "pausejit", "pauserdtsc", "pauserdtscdelayed", "worker"].includes(currentBootCpuMode) ? 160 : null,
      mips: lastMips,
      actualRamMiB: (cpu?.memory_size?.[0] ?? workerStats?.memory_size ?? 0) / 1048576 || null,
      wasmMiB: cpu?.wasm_memory?.buffer?.byteLength / 1048576 || null,
      jitReady: typeof exports?.x64_page_stat === "function" ? exports.x64_page_stat(12) : workerStats?.jit_ready ?? null,
      jitGeneratedMiB: typeof exports?.x64_page_stat === "function" ? exports.x64_page_stat(24) / 1048576 : (workerStats?.jit_generated_bytes ?? null) === null ? null : workerStats.jit_generated_bytes / 1048576,
      jitLiveMiB: ["recycle", "recycle96", "pausejit", "pauserdtsc", "pauserdtscdelayed"].includes(currentBootCpuMode) && typeof exports?.x64_page_stat === "function"
        ? exports.x64_page_stat(46) / 1048576 : (workerStats?.jit_live_bytes ?? null) === null ? null : workerStats.jit_live_bytes / 1048576,
      jitRecycleEvictions: ["recycle", "recycle96", "pausejit", "pauserdtsc", "pauserdtscdelayed"].includes(currentBootCpuMode) && typeof exports?.x64_page_stat === "function"
        ? exports.x64_page_stat(47) : workerStats?.jit_recycle_evictions ?? null,
      jitCompiles: typeof exports?.x64_page_stat === "function" ? exports.x64_page_stat(0) : workerStats?.jit_compiles ?? null,
      jitNativeRetired: typeof exports?.x64_page_stat === "function" ? exports.x64_page_stat(1) : workerStats?.jit_native_retired ?? null,
      jitInterpretedSteps: typeof exports?.x64_page_stat === "function" ? exports.x64_page_stat(4) : workerStats?.jit_interpreted_steps ?? null,
      jitInstructionsCompiled: typeof exports?.x64_page_stat === "function" ? exports.x64_page_stat(9) : null,
      jitLegacyCompiles: typeof exports?.x64_page_stat === "function" ? exports.x64_page_stat(37) : workerStats?.jit_legacy_compiles ?? null,
      jitLegacyActive: typeof exports?.x64_page_stat === "function" ? exports.x64_page_stat(40) : null,
      jitPublishSubmitted: jitPublishStats.submitted,
      jitPublishCompleted: jitPublishStats.completed,
      jitPublishMiB: jitPublishStats.bytes / 1048576,
      jitPublishPending: jitPublishStats.pending,
      jitPublishMeanMs: jitPublishStats.completed
        ? jitPublishStats.elapsedMs / jitPublishStats.completed : null,
      jitPublishMaxMs: jitPublishStats.maxMs,
      jitRecompiles: typeof exports?.x64_page_stat === "function" ? exports.x64_page_stat(8) : null,
      jitInvalidations: typeof exports?.x64_page_stat === "function" ? exports.x64_page_stat(5) : null,
      jitPagesEver: typeof exports?.x64_page_stat === "function" ? exports.x64_page_stat(21) : null,
      jitEvictions: typeof exports?.x64_page_stat === "function" ? exports.x64_page_stat(11) : null,
      jitRecompileMissThreshold: readJitSwitch("x64_recompile_misses"),
      jitLegacyHeatThreshold: readJitSwitch("x64_legacy_heat"),
      jitTableFree: typeof exports?.jit_get_wasm_table_index_free_list_count === "function"
        ? exports.jit_get_wasm_table_index_free_list_count() : null,
      gpu3dSubmits: gpu?.stats?.commands?.[0x207] || 0,
      gpuFlushes: gpu?.stats?.flushes || 0,
      gpuErrors: gpu?.stats?.errors || 0,
      gpuScanoutResource: gpu?.scanouts?.[0]?.resource_id || 0,
      gpuCompletedBatches: gpu?.virgl?.completed || 0,
      isoReadCalls: currentBootImageBuffer?.stats.readCalls ?? null,
      isoReadMiB: currentBootImageBuffer
        ? currentBootImageBuffer.stats.readBytes / 1048576 : null,
      isoCacheHits: currentBootImageBuffer?.stats.cacheHits ?? null,
      isoCacheMisses: currentBootImageBuffer?.stats.cacheMisses ?? null,
      isoHotsetHits: currentBootImageBuffer?.stats.hotsetHits ?? null,
      isoHotsetMiB: currentBootImageBuffer
        ? currentBootImageBuffer.stats.hotsetBytes / 1048576 : null,
      isoHotsetWindows: currentBootImageBuffer?.stats.hotsetWindows ?? null,
      isoRangeRequests: currentBootImageBuffer?.stats.rangeRequests ?? null,
      isoRangeMiB: currentBootImageBuffer
        ? currentBootImageBuffer.stats.rangeBytes / 1048576 : null,
      isoMeanRangeMs: currentBootImageBuffer?.stats.rangeRequests
        ? currentBootImageBuffer.stats.rangeWaitMs / currentBootImageBuffer.stats.rangeRequests : null,
      isoMaxRangeMs: currentBootImageBuffer?.stats.maxRangeWaitMs ?? null,
      diskReadCalls: currentBootScratchBuffer?.stats.readCalls ?? null,
      diskReadMiB: currentBootScratchBuffer
        ? currentBootScratchBuffer.stats.readBytes / 1048576 : null,
      diskRangeRequests: currentBootScratchBuffer?.stats.rangeRequests ?? null,
      diskMeanRangeMs: currentBootScratchBuffer?.stats.rangeRequests
        ? currentBootScratchBuffer.stats.rangeWaitMs / currentBootScratchBuffer.stats.rangeRequests : null,
      diskMaxRangeMs: currentBootScratchBuffer?.stats.maxRangeWaitMs ?? null,
      diskWriteCalls: currentBootScratchBuffer?.stats.writeCalls ?? null,
      diskWriteMiB: currentBootScratchBuffer
        ? currentBootScratchBuffer.stats.writeBytes / 1048576 : null,
      diskWriteChunks: currentBootScratchBuffer?.stats.writeChunks ?? null,
      diskMeanWriteChunkMs: currentBootScratchBuffer?.stats.writeChunks
        ? currentBootScratchBuffer.stats.writeChunkWaitMs / currentBootScratchBuffer.stats.writeChunks : null,
      diskMaxWriteChunkMs: currentBootScratchBuffer?.stats.maxWriteChunkWaitMs ?? null,
    };
    if (event) {
      metrics.event = event;
      metrics.serialTail = (serialText + serialPending).slice(-1500);
      metrics.vgaTextTail = emulator?.screen_adapter?.get_text_screen?.()?.join("\n").slice(-1500) || "";
      if (details) Object.assign(metrics, details);
    }
    debugMetricsBridge.postMessage(metrics);
  } catch (error) { console.warn("Could not sample VM debug metrics", error); }
}

function installDebugResetProbe(vm) {
  if (!debugMetricsBridge || !vm?.v86?.cpu || typeof vm.v86.cpu.reboot_internal !== "function") return;
  const cpu = vm.v86.cpu;
  if (cpu.__debugResetProbeInstalled) return;
  const original = cpu.reboot_internal;
  cpu.reboot_internal = function(...args) {
    if (vm === emulator) {
      debugGuestResetCount++;
      debugLogcat?.arm(!!debugSerialBridge && currentAndroid4Emugl &&
        (debugFennecProbeClaimed || debugFennecPageFaultLaunch),
        debugFennecProbeClaimed, window.V86_DEBUG_FENNEC_SOFTWARE_PROBE === true);
      debugWallpaperProbe?.arm(!!debugSerialBridge && currentAndroid4Emugl && debugWallpaperProbeClaimed);
      const manual = manualGuestRestart;
      sampleDebugMetrics(manual ? "manual_restart" : "guest_reset", {
        resetStack: String(new Error().stack || "").slice(0, 1200),
      });
      resetSpeedSample();
      if (!manual && machineState === "running") {
        guestReady = false;
        bootWatchToken++;
        setStatus("running", "Running", `Guest restarted itself (${debugGuestResetCount}). Booting from selected media…`);
        watchGuestBoot(vm);
      }
    }
    return original.apply(this, args);
  };
  cpu.__debugResetProbeInstalled = true;
}

function installDebugJitPublishProbe(vm) {
  if (!debugMetricsBridge || !vm?.v86?.cpu || typeof vm.v86.cpu.publish_code !== "function") return;
  const cpu = vm.v86.cpu;
  if (cpu.__debugJitPublishProbeInstalled) return;
  const original = cpu.publish_code;
  const stats = jitPublishStats;
  cpu.publish_code = function(...args) {
    const started = performance.now();
    stats.submitted++;
    stats.bytes += args[2] >>> 0;
    stats.pending++;
    const finish = () => {
      const elapsed = performance.now() - started;
      stats.completed++;
      stats.pending--;
      stats.elapsedMs += elapsed;
      stats.maxMs = Math.max(stats.maxMs, elapsed);
    };
    try {
      return original.apply(this, args).then(
        (value) => { finish(); return value; },
        (error) => { finish(); throw error; }
      );
    } catch (error) { finish(); throw error; }
  };
  cpu.__debugJitPublishProbeInstalled = true;
}

function startDebugMetrics() {
  if (!debugMetricsBridge) return;
  if (debugMetricsTimer) clearInterval(debugMetricsTimer);
  debugMetricsSession = Date.now();
  sampleDebugMetrics();
  // Debug-only one-second samples expose frame stalls and shader bursts.
  debugMetricsTimer = setInterval(sampleDebugMetrics, currentAndroid4Emugl ? 1000 : 15000);
}

function sampleDebugPageFaults() {
  if (!debugPageFaultRing || !debugMetricsSession || !debugMetricsBridge ||
      debugPageFaultVm !== emulator || machineState !== "running") return;
  try {
    const time = Date.now();
    const exports = debugPageFaultVm?.v86?.cpu?.wm?.exports;
    const sample = debugPageFaultRing.sample(exports);
    if (!sample.available) {
      if (emulatorReady && !debugPageFaultMissingLogged) {
        debugPageFaultMissingLogged = true;
        debugMetricsBridge.postMessage({ event: "page_fault_probe_exports_unavailable",
          session: debugMetricsSession, time });
      }
      return;
    }
    if (!debugPageFaultReadyLogged) {
      debugPageFaultReadyLogged = true;
      debugMetricsBridge.postMessage({ event: "page_fault_probe_ready",
        session: debugMetricsSession, time, wasm: ASSETS.android4PageFaultWasm });
    }
    if (!sample.records.length && !sample.overwritten && !sample.reset) return;
    debugMetricsBridge.postMessage({
      event: "page_fault_records", session: debugMetricsSession, time,
      ringCount: sample.count, overwritten: sample.overwritten,
      ringReset: sample.reset,
      records: sample.records.map(record => ({ ...record, time, session: debugMetricsSession })),
    });
  } catch (error) { console.warn("Could not read Debug page-fault ring", error); }
}

function stopDebugPageFaultProbe() {
  if (debugPageFaultTimer) clearInterval(debugPageFaultTimer);
  debugPageFaultTimer = null;
  debugPageFaultRing = null;
  debugPageFaultVm = null;
  debugPageFaultReadyLogged = false;
  debugPageFaultMissingLogged = false;
}

function startDebugPageFaultProbe(vm, enabled) {
  stopDebugPageFaultProbe();
  if (!enabled) return;
  const Reader = window.Android4DebugPageFaultRing?.Android4DebugPageFaultRing;
  if (typeof Reader !== "function") throw new Error("Debug page-fault reader is unavailable.");
  debugPageFaultVm = vm;
  debugPageFaultRing = new Reader();
  debugPageFaultTimer = setInterval(sampleDebugPageFaults, 1000);
}

function encodeDiskBytes(bytes) {
  if (typeof bytes.toBase64 === "function") return bytes.toBase64();
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary);
}

// v86 accepts a buffer object directly as hda. Patched PIO completion waits
// for this buffer's native write callback; the callback does not fsync storage.
class NativeBackedDiskBuffer {
  static writeChunkBytes = 256 * 1024;

  constructor(info) {
    this.byteLength = info.size;
    this.url = info.url;
    this.imageId = info.imageId;
    this.onload = undefined;
    this.onprogress = undefined;
    this.failed = false;
    this.destroyed = false;
    this.bootSector = null;
    this.browserDisk = info.browserDisk;
    this.pendingWrites = null;
    this.closePromise = null;
    this.writeQueue = Promise.resolve();
    this.stats = {
      readCalls: 0, readBytes: 0, rangeRequests: 0, rangeWaitMs: 0,
      maxRangeWaitMs: 0, writeCalls: 0, writeBytes: 0,
      writeChunks: 0, writeChunkWaitMs: 0, maxWriteChunkWaitMs: 0,
      flushCount: 0, flushWaitMs: 0, maxFlushWaitMs: 0,
    };
  }

  load() { queueMicrotask(() => this.onload?.(Object.create(null))); }

  fail(error) {
    if (this.failed || this.destroyed || this.closePromise) return;
    this.failed = true;
    console.error("Scratch disk I/O failed", error);
    showError(`Scratch disk I/O failed: ${error?.message || String(error)}`);
    void emulator?.stop?.();
  }

  get(offset, length, callback, options) {
    if (this.failed || this.destroyed || this.closePromise) return;
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || length <= 0 ||
        length > 16 * 1024 * 1024 || offset < 0 || offset + length > this.byteLength) {
      this.fail(new Error("Scratch disk read is invalid or too large"));
      return;
    }
    const signal = options?.signal;
    if (signal?.aborted) return;
    this.stats.readCalls++;
    this.stats.readBytes += length;
    this.pendingWrites = null;
    if (this.browserDisk) {
      this.writeQueue.then(async () => {
        if (signal?.aborted || this.destroyed) return null;
        const begun = performance.now();
        const bytes = await this.browserDisk.read(offset, length);
        const elapsed = performance.now() - begun;
        this.stats.rangeRequests++;
        this.stats.rangeWaitMs += elapsed;
        this.stats.maxRangeWaitMs = Math.max(this.stats.maxRangeWaitMs, elapsed);
        return bytes;
      }).then(bytes => {
        if (bytes && !signal?.aborted && !this.destroyed) callback(bytes);
      }).catch(error => this.fail(error));
      return;
    }
    const result = length > 1024 * 1024 ? new Uint8Array(length) : null;
    let received = 0;
    const readNext = () => {
      if (signal?.aborted || this.failed || this.destroyed) return;
      if (received === length) { callback(result); return; }
      const chunkLength = Math.min(1024 * 1024, length - received);
      const chunkOffset = offset + received;
      const request = new XMLHttpRequest();
      const begun = performance.now();
      this.stats.rangeRequests++;
      const abort = () => request.abort();
      try {
        request.open("GET", this.url, true);
        request.responseType = "arraybuffer";
        request.setRequestHeader("Range", `bytes=${chunkOffset}-${chunkOffset + chunkLength - 1}`);
      } catch (error) { this.fail(error); return; }
      signal?.addEventListener("abort", abort, { once: true });
      if (signal?.aborted) { request.abort(); return; }
      request.onload = () => {
        const elapsed = performance.now() - begun;
        this.stats.rangeWaitMs += elapsed;
        this.stats.maxRangeWaitMs = Math.max(this.stats.maxRangeWaitMs, elapsed);
        signal?.removeEventListener("abort", abort);
        if (signal?.aborted || this.destroyed) return;
        const bytes = request.response && new Uint8Array(request.response);
        if (request.status !== 206 || bytes?.length !== chunkLength) {
          this.fail(new Error(`Read returned HTTP ${request.status} or the wrong length`));
          return;
        }
        if (!result) { callback(bytes); return; }
        result.set(bytes, received);
        received += chunkLength;
        readNext();
      };
      request.onerror = () => {
        signal?.removeEventListener("abort", abort);
        if (!signal?.aborted) this.fail(new Error("Could not read from iPhone storage"));
      };
      try { request.send(); }
      catch (error) { signal?.removeEventListener("abort", abort); this.fail(error); }
    };
    // Keep reads behind queued native writes, including separately async DMA writes.
    this.writeQueue.then(readNext, (error) => this.fail(error));
  }

  get_and_cache(offset, length, callback, options) {
    this.get(offset, length, (bytes) => {
      // v86 reads the first sector synchronously when it derives IDE geometry.
      if (offset === 0 && length === 512) this.bootSector = bytes.slice();
      callback(bytes);
    }, options);
  }

  get_from_cache(offset, length) {
    return offset === 0 && length === 512 ? this.bootSector : null;
  }

  set(offset, data, callback) {
    if (this.failed || this.destroyed || this.closePromise) return;
    const bytes = data instanceof Uint8Array ? data.slice() : new Uint8Array(data).slice();
    if (!Number.isSafeInteger(offset) || offset < 0 || offset % 512 !== 0 ||
        bytes.length === 0 || bytes.length % 512 !== 0 || offset + bytes.length > this.byteLength) {
      this.fail(new Error("Write was not sector-aligned or was outside the scratch disk"));
      return;
    }
    this.stats.writeCalls++;
    this.stats.writeBytes += bytes.length;

    if (!this.pendingWrites) {
      const batch = [];
      this.pendingWrites = batch;
      // Publish the barrier immediately. Reboot and update both await it.
      this.writeQueue = this.writeQueue.then(() => {
        if (this.pendingWrites === batch) this.pendingWrites = null;
        return this.writeBatch(batch);
      }).catch(error => this.fail(error));
    }
    this.pendingWrites.push({ offset, bytes, callback });
  }

  async writeBatch(batch) {
    const chunkBytes = NativeBackedDiskBuffer.writeChunkBytes;
    for (let start = 0; start < batch.length && !this.failed; ) {
      const { offset, bytes: first } = batch[start];
      let length = first.length;
      let end = start + 1;
      while (end < batch.length && offset + length === batch[end].offset &&
          length + batch[end].bytes.length <= chunkBytes) {
        length += batch[end++].bytes.length;
      }

      let bytes = first;
      if (end > start + 1) {
        bytes = new Uint8Array(length);
        for (let index = start, position = 0; index < end; index++) {
          bytes.set(batch[index].bytes, position);
          position += batch[index].bytes.length;
        }
      }
      const bootSector = offset === 0 && this.bootSector ? bytes.slice(0, 512) : null;
      for (let position = 0; position < length && !this.failed; position += chunkBytes) {
        const chunk = bytes.subarray(position, position + chunkBytes);
        const begun = performance.now();
        if (this.browserDisk) {
          await this.browserDisk.write(offset + position, chunk, length <= chunkBytes);
        } else {
          await scratchBridge.postMessage({
            op: "write", imageId: this.imageId,
            offset: offset + position, data: encodeDiskBytes(chunk),
          });
        }
        const elapsed = performance.now() - begun;
        this.stats.writeChunks++;
        this.stats.writeChunkWaitMs += elapsed;
        this.stats.maxWriteChunkWaitMs = Math.max(this.stats.maxWriteChunkWaitMs, elapsed);
      }
      if (this.failed) return;
      if (bootSector) this.bootSector.set(bootSector);
      for (; start < end; start++) batch[start].callback();
    }
  }

  async flush() {
    await this.writeQueue;
    if (!this.browserDisk) return;
    const begun = performance.now();
    await this.browserDisk.flush();
    const elapsed = performance.now() - begun;
    this.stats.flushCount++;
    this.stats.flushWaitMs += elapsed;
    this.stats.maxFlushWaitMs = Math.max(this.stats.maxFlushWaitMs, elapsed);
  }

  get_buffer(callback) { callback(); }
  get_state() { return []; }
  set_state() {}
  destroy() {
    this.pendingWrites = null;
    this.closePromise ??= this.writeQueue.then(() => {
      this.destroyed = true;
      return this.browserDisk?.close();
    });
    return this.closePromise;
  }
}

function setBootPending(pending) {
  bootPending = pending;
  syncImageControls();
  syncScratchControls();
  syncNetworkControls();
  syncSnapshotControls();
  syncFitDisplayOffer();
}

async function prepareAndroidShare({ partitioned = false, includeHostVideo = false } = {}) {
  if (!androidShareBridge) return null;
  const share = await androidShareBridge.postMessage({ op: "prepare", partitioned,
    ...(includeHostVideo ? { includeHostVideo: true } : {}) });
  if (share?.fileCount === 0) return null;
  if (typeof share?.id !== "string" || typeof share.url !== "string" ||
      !Number.isSafeInteger(share.size) || share.size < 512 || share.size % 512 !== 0) {
    throw new Error("Invalid share disk received from iPhone storage.");
  }
  return share;
}

async function releaseAndroidShare(id) {
  if (!id) return;
  try { await androidShareBridge.postMessage({ op: "release", id }); }
  catch (error) { console.warn("Could not release Android Share", error); }
}

async function boot() {
  if (bootPending || imageBusy || snapshotBusy || scratchBusy) return;
  if (typeof standardV86 !== "function") { showError("v86 is missing from the app bundle."); return; }
  const debugFilesDriveForThisBoot = debugAttachFilesDriveOnNextBoot;
  debugAttachFilesDriveOnNextBoot = false;
  setBootPending(true);
  await Promise.all([android4SettingsWrite, machineSettingsWrite]);
  const bootEngine = selectedEngine;
  if (imageBridge && !imageStorageReady) await refreshImageStatus();
  const image = selectedImage();
  const android4BootProfile = selectedAndroid4BootProfile(image, bootEngine);
  const quickBoot = android4BootProfile !== "standard";
  const dalvikFast = quickBoot && (perfFlags.has("dalvik-fast") ||
    (!perfFlags.has("dalvik-jit") && perfPreview && androidEdition && Boolean(guestPerfControls.dalvikFast?.checked)));
  const gpuDiagnostic = guestGpuAvailable && bootEngine === "standard" &&
    android4BootProfile !== "standard" && ui.android4Emugl.checked;
  const useStandardWorker = bootEngine === "standard" &&
    ((!!debugMetricsBridge && ui.standardWorker.checked) ||
      (!gpuDiagnostic && !!browserHost && perfFlags.has("vga-worker") &&
        (!quickBoot || ui.networkMode.value === "off" || ui.networkAdapter.value === "ne2k") &&
        typeof HTMLCanvasElement.prototype.transferControlToOffscreen === "function"));
  const android4DisplayDetail = selectedAndroid4DisplayDetail();
  const pageFaultDiagnostic = window.Android4DebugPageFaultRing?.shouldUseDiagnosticCore({
    debugBridge: debugMetricsBridge, launchFlag: debugFennecPageFaultLaunch,
    engine: bootEngine, quickBoot: android4BootProfile !== "standard",
    gpuDiagnostic, android4Image: window.android4PerformanceBootAvailable(image),
  }) === true;
  const standardCpuMode = bootEngine === "standard"
    ? selectedAndroid4CpuMode(android4BootProfile) : "jit";
  const standardWasm = pageFaultDiagnostic ? ASSETS.android4PageFaultWasm
    : android4BootProfile !== "standard"
    ? standardCpuMode === "bounded64" ? ASSETS.android4OptimizedWasm
      : ASSETS.android4Wasm : ASSETS.wasm;
  const fitsPhone = android4BootProfile === "fullscreen";
  const portrait = gpuDiagnostic || android4BootProfile === "portrait" || fitsPhone;
  const geometry = gpuDiagnostic ? { width: 360, height: 640 }
    : fitsPhone ? fullscreenPortraitGeometry(android4DisplayDetail) : undefined;
  const displayGeometry = gpuDiagnostic ? selectedAndroid4GpuGeometry() : geometry;
  // The GPU guest still uses v86's PS/2 controller. Its separate overlay
  // installs the TouchKit input configuration before Android starts.
  const touchscreen = gpuDiagnostic || selectedAndroid4Touchscreen(android4BootProfile);
  const automaticKeyboard = !gpuDiagnostic && touchscreen &&
    !!androidKeyboardBridge && typeof CompressionStream === "function";
  const wantsScratch = image?.kind === "iso" &&
    (bootEngine === "standard" || bootEngine === "virgl" || bootEngine === "nv40") &&
    ui.scratchAttach.checked;
  if (wantsScratch && (!scratchStorageReady || scratchInfo.imageId !== image.id)) {
    await refreshScratchStatus(image.id);
  }
  if (wantsScratch && (!scratchStorageReady || !scratchInfo.exists ||
      scratchInfo.imageId !== image.id)) {
    setBootPending(false);
    showError("Create or assign this image's disk before attaching it.");
    return;
  }
  const attachScratch = !!wantsScratch;
  const hostVideo = androidEdition && !!browserHost && gpuDiagnostic && attachScratch &&
    hostVideoToggle?.checked && typeof window.V86HostVideo?.connect === "function";
  const bootScratchInfo = attachScratch ? { ...scratchInfo } : null;
  const genericFilesDrive = selectedGenericFilesDrive(image) ||
    (debugFilesDriveForThisBoot && debugFilesDriveEligible(image));
  if (genericFilesDrive && !attachScratch) {
    setBootPending(false);
    showError("Attach this image's saved disk before enabling the Files drive.");
    return;
  }
  const houdini = android4BootProfile !== "standard" && ui.android4Houdini.checked && bootScratchInfo?.prepared === true;
  const softwareOpenGL = android4BootProfile !== "standard" && ui.android4SoftwareGl.checked;
  const legacyJNI = android4BootProfile !== "standard" && ui.android4LegacyJNI.checked;
  let gpuIsoHash = null;
  let verifiedIsoHash = null;
  if (gpuDiagnostic) {
    try {
      if (useStandardWorker || !bootScratchInfo?.prepared || selectedMemoryMiB() !== 512 ||
          softwareOpenGL || !imageBridge || !image) {
        throw new Error("Use Standard v86, 512 MB RAM, an attached prepared data disk, and turn off Worker and software OpenGL for this GPU test.");
      }
      const proof = await imageBridge.postMessage({ op: "verifyAndroid4LegacyJNI", id: image.id });
      if (!ANDROID4_SUPPORTED_ISO_SHA256.has(proof?.sha256)) {
        throw new Error("The selected ISO differs from the verified GPU image.");
      }
      gpuIsoHash = verifiedIsoHash = proof.sha256;
      ui.android4EmuglNote.classList.remove("error");
    } catch (error) {
      setBootPending(false);
      ui.android4EmuglNote.textContent = `Guest GPU rendering could not start: ${error?.message || String(error)}`;
      ui.android4EmuglNote.classList.add("error");
      if (emulator && (machineState === "running" || machineState === "paused")) {
        ui.message.textContent = ui.android4EmuglNote.textContent;
        ui.message.classList.add("error");
      } else showError(ui.android4EmuglNote.textContent);
      return;
    }
  }
  if (legacyJNI) {
    try {
      if (!imageBridge || !image) throw new Error("The selected ISO cannot be verified.");
      // GPU setup has already checked the same immutable imported ISO.
      const proof = gpuIsoHash
        ? { sha256: gpuIsoHash }
        : await imageBridge.postMessage({ op: "verifyAndroid4LegacyJNI", id: image.id });
      if (!ANDROID4_SUPPORTED_ISO_SHA256.has(proof?.sha256)) {
        throw new Error("The selected ISO differs from the supported image.");
      }
      verifiedIsoHash = proof.sha256;
      ui.android4LegacyJNINote.classList.remove("error");
    } catch (error) {
      const message = `Legacy app compatibility could not start: ${error?.message || String(error)}`;
      setBootPending(false);
      ui.android4LegacyJNINote.textContent = message;
      ui.android4LegacyJNINote.classList.add("error");
      if (emulator && (machineState === "running" || machineState === "paused")) {
        ui.message.textContent = message;
        ui.message.classList.add("error");
      } else showError(message);
      return;
    }
  }
  if (bootEngine === "virgl") {
    let error = !image ? "Import a Linux image with Mesa VirGL before booting the OpenGL engine." : "";
    if (!error) {
      try {
        if (typeof navigator.gpu?.requestAdapter !== "function" ||
            !await navigator.gpu.requestAdapter()) {
          error = "WebGPU is unavailable in this WKWebView. VirGL needs iOS 26 or newer.";
        }
      } catch (_) { error = "WKWebView could not start a WebGPU adapter on this device."; }
    }
    if (error) {
      setBootPending(false);
      ui.engineNote.textContent = error;
      ui.engineNote.classList.add("error");
      ui.message.textContent = error;
      ui.message.classList.add("error");
      return;
    }
  }
  let network;
  try { network = selectedNetworkConfiguration(); }
  catch (error) {
    setBootPending(false);
    ui.networkNote.textContent = error.message;
    ui.networkNote.classList.add("error");
    return;
  }
  const legacyNet = perfPreview && quickBoot && !useStandardWorker && network.device?.type === "virtio";
  const guestTuning = quickBoot ? window.android4GuestBootTuning({
    lowRam: selectedMemoryMiB() <= 512 && !perfFlags.has("stock-memory") &&
      (perfFlags.has("low-ram") || (perfPreview && androidEdition && guestPerfControls.lowRam.checked)),
    lean: verifiedIsoHash === leanKitKatSha256 || perfFlags.has("lean-guest") ||
      (perfPreview && androidEdition && guestPerfControls.lean.checked),
    virtioNet: legacyNet,
    networkOff: !network.device,
    ideSwap: perfFlags.has("ide-swap"),
  }) : "";
  let emuglAssets;
  let bootImageBuffer;
  let bootShare = null;
  let vgaBios = { url: ASSETS.vgaBios };
  if (android4BootProfile !== "standard") {
    bootImageBuffer = new window.BoundedImportedImageBuffer(image);
    ui.android4BootNote.classList.remove("error");
    try {
      if (touchscreen && typeof window.Android4Touchkit !== "function") {
        throw new Error("The guest touchscreen adapter could not load.");
      }
      const hotsetPromise = !perfFlags.has("no-boot-hotset") &&
        (perfPreview || perfFlags.has("boot-hotset"))
        ? window.installAndroid4BootHotset(bootImageBuffer, verifiedIsoHash)
          .catch(error => console.warn("Android boot hotset unavailable; using ISO ranges", error))
        : Promise.resolve();
      const sharePromise = prepareAndroidShare({ includeHostVideo: hostVideo }).catch(error => {
        throw new Error(`Could not prepare Android Share: ${error?.message || String(error)}`);
      });
      const emuglPromise = gpuDiagnostic ? loadEmuGLDiagnosticAssets() : Promise.resolve(null);
      const vgaPromise = portrait ? fetch(ASSETS.vgaBios).then(async response => {
        if (!response.ok) throw new Error("Could not read the bundled VGA firmware for portrait mode.");
        return response.arrayBuffer();
      }) : Promise.resolve(null);
      const [, preparedShare, loadedEmuGL, portraitBiosBytes] = await Promise.all([
        hotsetPromise, sharePromise, emuglPromise, vgaPromise,
      ]);
      bootShare = preparedShare;
      emuglAssets = loadedEmuGL;
      await bootImageBuffer.enableAndroid4PerformanceBoot({
        persistData: bootScratchInfo?.prepared === true, portrait, geometry,
        // The EmuGL package pins the fastboot ISO's no-touch preimage. Its
        // appended guest setup supplies the input config for TouchKit instead.
        touch: gpuDiagnostic ? false : touchscreen, keyboard: automaticKeyboard,
        shareDevice: gpuDiagnostic ? null : bootShare ? (attachScratch ? "sdb" : "sda") : null,
        houdini, softwareOpenGL,
        legacyJNI: legacyJNI && verifiedIsoHash !== leanKitKatSha256,
        serialConsole: gpuDiagnostic || !!debugSerialBridge ||
          Boolean(browserHost && houdini),
        // The pinned GPU overlay verifies the original quick-boot hook. It
        // adds the same ABI fix after that verification in its boot variant.
        fixAbi: !gpuDiagnostic, dalvikFast: dalvikFast && !gpuDiagnostic,
        guestTuning: gpuDiagnostic ? "" : guestTuning,
      });
      if (gpuDiagnostic) {
        const assetPrefix = emuglAssets.prefix;
        const prefix = `${assetPrefix}${houdini ? "houdini-touch/" : "touch/"}`;
        const response = await fetch(`${prefix}manifest.json`);
        if (!response.ok) throw new Error("Guest GPU ISO overlay manifest is unavailable.");
        const manifest = await response.json();
        if (manifest.transport !== "virtio" || manifest.runtimeTouch !== true ||
            manifest.sourcePreparation?.touch !== false ||
            (manifest.sourcePreparation?.houdini === true) !== houdini ||
            (houdini && manifest.variant !== "houdini-virtio-forksafe-select")) {
          throw new Error("The guest GPU test requires the VirtIO graphics broker overlay.");
        }
        const readAsset = async name => {
          if (!/^[a-z0-9][a-z0-9._-]*$/.test(name)) {
            throw new Error("Invalid guest GPU overlay asset name.");
          }
          const asset = await fetch(`${prefix}${name}`);
          if (!asset.ok) throw new Error(`Could not load guest GPU overlay asset ${name}.`);
          return new Uint8Array(await asset.arrayBuffer());
        };
        const overlay = await window.createBrowserEmuGLOverlay(
          bootImageBuffer, manifest, readAsset,
          { verifiedOriginalIsoSha256: gpuIsoHash });
        const gpuOverlay = {
          ...overlay, buffer: await window.createAndroid4GpuShareVariant(
            overlay, bootShare ? (attachScratch ? "sdb" : "sda") : null,
            { soundBlaster: preferredAudioOutput, hostVideo, dalvikFast, guestTuning,
              netDriver: network.device?.type || "" }),
        };
        bootImageBuffer = gpuDiagnostic &&
          (displayGeometry.width !== 360 || displayGeometry.height !== 640)
          ? window.createAndroid4GpuResolutionVariant(gpuOverlay, displayGeometry)
          : gpuOverlay.buffer;
      }
      if (portraitBiosBytes) {
        vgaBios = { buffer: window.createAndroid4PortraitVgaBios(portraitBiosBytes, displayGeometry) };
      }
    } catch (error) {
      bootImageBuffer.destroy();
      await releaseAndroidShare(bootShare?.id);
      setBootPending(false);
      ui.android4BootNote.textContent = error?.message || String(error);
      ui.android4BootNote.classList.add("error");
      ui.message.textContent = ui.android4BootNote.textContent;
      ui.message.classList.add("error");
      return;
    }
  } else if (genericFilesDrive) {
    try {
      bootShare = await prepareAndroidShare({ partitioned: true });
      if (!bootShare) throw new Error("Add a file to the app's Android Share folder before booting.");
    } catch (error) {
      await releaseAndroidShare(bootShare?.id);
      setBootPending(false);
      showError(`Could not attach the Files drive: ${error?.message || String(error)}`);
      return;
    }
  }
  setFullscreen(false);
  if (fitsPhone && viewMode !== "screen") setMode("screen");
  if (emulator) {
    disconnectHostVideo?.();
    disconnectHostVideo = null;
    sampleDebugPageFaults();
    stopDebugPageFaultProbe();
    releaseGuestInput();
    resetGuestKeyboard();
    guestKeyboardLink?.close();
    guestKeyboardLink = null;
    android4Touchkit?.close();
    android4Touchkit = null;
    android4MultiTouch?.close();
    android4MultiTouch = null;
    debugMultitouchProbeToken++;
    try {
      if (currentBootScratchBuffer) {
        if (emulator.is_running()) await emulator.stop();
        await currentBootScratchBuffer.writeQueue;
      }
      currentEmuGLDisplay?.destroy();
      currentEmuGLDisplay = null;
      await emulator.destroy();
      currentBootImageBuffer?.destroy();
      await currentBootScratchBuffer?.destroy();
      await releaseAndroidShare(currentBootShareId);
    } catch (error) {
      bootImageBuffer?.destroy();
      await releaseAndroidShare(bootShare?.id);
      setBootPending(false);
      showError(`Could not close the current VM: ${error?.message || String(error)}`);
      return;
    }
  }
  $("virtio_gpu_canvas")?.remove();
  $("virtio_gpu_fallback_canvas")?.remove();
  $("emugl_gpu_canvas")?.remove();
  ui.screenContainer.classList.remove("browser-gpu-presenting");
  emulator = null;
  currentBootImageId = image?.id || null;
  currentBootImageBuffer = null;
  currentBootScratchBuffer = null;
  currentBootShareId = null;
  currentBootEngine = null;
  currentBootAudioOutput = null;
  currentBootMemoryMiB = null;
  currentBootCpuMode = null;
  currentBootClockRate = 1;
  currentAndroid4BootProfile = "standard";
  currentAndroid4DisplayDetail = "balanced";
  currentAndroid4Touchscreen = false;
  currentAndroid4Houdini = false;
  currentAndroid4SoftwareGl = false;
  currentAndroid4LegacyJNI = false;
  currentAndroid4Emugl = false;
  currentAndroid4GpuGeometry = null;
  debugLogcat?.arm(false);
  debugWallpaperProbe?.arm(false);
  ui.android4HoudiniStatus.hidden = !houdini;
  ui.android4HoudiniStatus.textContent = houdini ? "Waiting for Houdini setup to start." : "";
  selectTouchWhenReady = touchscreen;
  debugMultitouchProbeClaimed = false;
  if (interactionMode === "touch" || touchscreen) setInteraction("keyboard");
  usbTabletActive = false;
  currentBootGpuLevel = null;
  currentBootNetworkKey = null;
  currentBootScratchDisk = null;
  debugGuestResetCount = 0;
  jitPublishStats = { submitted: 0, completed: 0, bytes: 0, pending: 0,
    elapsedMs: 0, maxMs: 0 };
  serialText = "";
  serialPending = "";
  ui.terminal.textContent = "";
  resetSpeedSample();
  const memoryMiB = selectedMemoryMiB();
  // The GPU renderer uses a separate WebGL context, while v86's Sound Blaster
  // output is a WebAudio graph. They do not share a device or framebuffer, so
  // keep sound available for normal Guest GPU use. It was previously disabled
  // only for a matched graphics benchmark.
  const audioOutput = bootEngine === "standard" && !useStandardWorker &&
    preferredAudioOutput;
  const cpuMode = bootEngine === "virgl" ? selectedCpuMode() : standardCpuMode;
  const clockRate = selectedClockRate();
  const gpuLevel = bootEngine === "virgl" ? selectedGpuLevel() : null;
  const cpuDescription = cpuMode === "bounded64" ? " · Incremental JIT eviction"
    : cpuMode === "bulk-clear" ? " · Full JIT cache clear (control)"
    : cpuMode === "interpreter" ? " · Interpreter"
    : cpuMode === "capped" ? " · Capped JIT"
      : cpuMode === "budgetjit" ? " · 96 MB JIT budget"
        : cpuMode === "budget128" ? " · 128 MB JIT budget"
        : cpuMode === "recycle" ? " · Reusable JIT test"
        : cpuMode === "recycle96" ? " · Reusable 96 MB JIT test"
        : cpuMode === "pausejit" ? " · Single-core PAUSE JIT test"
        : cpuMode === "pauserdtsc" ? " · PAUSE + RDTSC JIT test"
        : cpuMode === "pauserdtscdelayed" ? " · Delayed 32-bit JIT test"
        : cpuMode === "worker" ? " · CPU worker test"
      : cpuMode === "coldjit" ? " · Selective JIT"
      : cpuMode === "conservative" ? " · Conservative JIT" : "";
  const diskDescription = attachScratch ? ` · ${scratchInfo.size / (1024 * 1024 * 1024)} GB disk` : "";
  ui.guestProfile.textContent = `${bootEngine === "virgl" ? "x86-64" : "i386"} · ${memoryMiB} MB RAM${cpuDescription}${useStandardWorker ? " · CPU Worker test" : ""}${bootEngine === "standard" && !audioOutput ? " · Audio off" : ""}${clockRate === 0.5 ? " · Half-speed guest clock" : ""}${gpuLevel === "2d" ? " · VirtIO 2D test" : ""}${bootEngine === "nv40" ? " · GeForce 6800 test" : ""}${diskDescription}`;
  if (android4BootProfile !== "standard") {
    const resolution = displayGeometry ? `${displayGeometry.width}×${displayGeometry.height}`
      : portrait ? "384×780" : "640×480";
    ui.guestProfile.textContent += ` · Quick boot ${resolution}`;
  }
  if (legacyJNI) ui.guestProfile.textContent += " · Legacy apps";
  if (gpuDiagnostic) ui.guestProfile.textContent += " · WebGL2 GPU test";
  ui.screenStage.classList.toggle("android4-portrait", portrait);
  guestReady = false;
  guestWidth = 720;
  guestHeight = 400;
  bootWatchToken++;
  emulatorReady = false;
  ui.placeholder.classList.add("hidden");
  ui.progress.hidden = false;
  ui.progressBar.style.width = "10%";
  setStatus("loading", "Loading", image ? `Loading ${image.name}…` : "Loading bundled Linux files…");
  closeControls();

  try {
    if (legacyNet && !emuglAssets) emuglAssets = await loadEmuGLDiagnosticAssets();
    const Engine = gpuDiagnostic || legacyNet ? emuglV86
      : useStandardWorker ? window.StandardWorkerV86
        : await loadEngine(bootEngine === "nv40" ? "virgl" : bootEngine, cpuMode);
    if (typeof Engine !== "function") throw new Error("The Standard Worker bridge is unavailable.");
    window.V86_DEBUG_SCANOUT_UPLOAD_MODE = selectedScanoutMode();
    let options = {
      wasm_path: bootEngine === "virgl"
        ? cpuMode === "capped" ? ASSETS.cappedVirglWasm
          : cpuMode === "coldjit" ? ASSETS.coldVirglWasm
            : cpuMode === "budgetjit" ? ASSETS.budgetVirglWasm
              : cpuMode === "budget128" ? ASSETS.budget128VirglWasm
                : cpuMode === "recycle" ? ASSETS.recycleVirglWasm
                  : cpuMode === "recycle96" ? ASSETS.recycle96VirglWasm
                    : cpuMode === "pausejit" ? ASSETS.pauseJitVirglWasm
                      : ["pauserdtsc", "pauserdtscdelayed", "worker"].includes(cpuMode) ? ASSETS.pauseRdtscJitVirglWasm : ASSETS.virglWasm
        : standardWasm,
      memory_size: memoryMiB * 1024 * 1024,
      screen_container: ui.screenContainer,
      bios: { url: ASSETS.bios },
      vga_bios: vgaBios,
      disable_jit: cpuMode === "interpreter",
      autostart: !gpuDiagnostic,
    };
    if (gpuDiagnostic) options.virtio_console = true;
    if (bootEngine === "standard" && !audioOutput) options.disable_speaker = true;
    if (bootEngine === "nv40") {
      if (typeof window.V86NV40Engine?.options !== "function") {
        throw new Error("The experimental GeForce adapter is missing from the app bundle.");
      }
      options = window.V86NV40Engine.options(options, { memoryMiB, vramMiB: 128 });
    } else if (bootEngine === "virgl") {
      if (clockRate !== 1) options.cpu_clock = { rate: clockRate };
      if (cpuMode === "conservative") options.jit_switches = { x64_recompile_misses: 4096 };
      if (["pauserdtscdelayed", "worker"].includes(cpuMode)) options.jit_switches = { x64_legacy_heat: 100000 };
      if (cpuMode === "worker") {
        options.cpu_worker = true;
        options.cpu_worker_url = ASSETS.virglCpuWorker;
      }
      options.cpu_type = "x86_64";
      options.acpi = true;
      options.graphics_adapter = "virtio_gpu";
      options.graphics_adapter_path = "/assets/v64/v86-virtio-gpu.js";
      options.graphics_adapter_test = { level: gpuLevel };
      options.vram_size = 32 * 1024 * 1024;
      options.usb = { controller: "uhci", tablet: true, plugin_path: ASSETS.virglUsb };
    } else {
      // Android 6's 32-bit kernel needs the ACPI tables supplied by v86.
      // Without them it faults in blk_mq_register_disk before userspace.
      // Keep the working Android 4 and Linux profiles on their existing setup.
      if (/^android-x86-6\.0/i.test(image?.name || "")) options.acpi = true;
      options.vga_memory_size = 8 * 1024 * 1024;
      if (bootEngine === "virtio") options.virtio_gpu = true;
    }
    if (network.device) options.net_device = network.device;
    else if (perfPreview && androidEdition) options.net_device = { type: "none" };
    // COM2 is the keyboard visibility link in standard touch mode, and the
    // Type-B multitouch uinput link in Guest GPU mode.
    if (automaticKeyboard || gpuDiagnostic) options.uart1 = true;
    if (hostVideo) options.uart2 = true;
    if (image?.kind === "iso") {
      currentBootImageBuffer = bootImageBuffer || new window.BoundedImportedImageBuffer(image);
      options.cdrom = currentBootImageBuffer;
    } else if (!image) {
      options.cdrom = { url: ASSETS.linux, async: false };
    } else if (!browserHost) {
      options.hda = { url: image.url, async: true, size: image.size };
    }
    const gpuWorkerRequested = !perfFlags.has("no-gpu-worker") && (perfFlags.has("gpu-worker") ||
      (perfPreview && androidEdition && guestPerfControls.gpuWorker.checked));
    const diskTarget = attachScratch || (browserHost && image?.kind === "disk")
      ? (bootScratchInfo || { imageId: image.id, size: image.size })
      : null;
    let workerDisplay = null;
    const [browserDisk, preparedWorkerDisplay] = await Promise.all([
      diskTarget && browserHost ? browserHost.openDisk(diskTarget.imageId, !attachScratch, diskTarget.size) : null,
      gpuDiagnostic && browserHost && gpuWorkerRequested && !debugGpuCopyCache
        ? window.prepareEmuGLWorkerDisplay(emuglAssets, {
            ...displayGeometry, normalizeCpuColorBufferY: true,
          }).catch(error => {
            console.warn("Guest GPU worker unavailable, using the main renderer", error);
            return null;
          })
        : null,
    ]);
    workerDisplay = preparedWorkerDisplay;
    if (diskTarget) {
      options.hda = new NativeBackedDiskBuffer({ ...diskTarget, browserDisk });
      currentBootScratchBuffer = options.hda;
    }
    if (bootShare) {
      const shareSlot = attachScratch ? "hdb" : "hda";
      options[shareSlot] = new window.BoundedImportedImageBuffer({
        name: genericFilesDrive ? "Files drive" : "Android Share",
        url: bootShare.url, size: bootShare.size, file: bootShare.file,
      }, 128 * 1024, 2 * 1024 * 1024);
    }
    if (attachScratch || bootShare) options.boot_order = 0x123; // Boot the imported CD-ROM first.
    window.V86_KITKAT_LEGACY_NET = legacyNet;
    window.V86_KITKAT_DISABLE_SB16 = perfPreview && androidEdition && !audioOutput;
    window.V86_KITKAT_AUDIO_LATENCY = androidEdition && !perfFlags.has("interactive-audio")
      ? "playback" : "interactive";
    window.V86_KITKAT_AUDIO_METRICS = null;
    try {
      emulator = useStandardWorker ? new Engine(options, { touchscreen }) : new Engine(options);
    } catch (error) {
      workerDisplay?.destroy();
      throw error;
    }
    if (hostVideo) {
      const vm = emulator;
      disconnectHostVideo = window.V86HostVideo.connect(vm, hostVideoDialog,
        () => emulator === vm && !bootPending && (machineState === "running" || machineState === "paused"),
        releaseGuestInput);
    }
    if (gpuDiagnostic) {
      let firstGpuPost = true;
      const displayOptions = {
        width: displayGeometry.width, height: displayGeometry.height,
        normalizeCpuColorBufferY: true,
        copyTextureCache: debugGpuCopyCache,
        onPresent: () => {
          if (!firstGpuPost) return;
          firstGpuPost = false;
          if (browserHost) ui.screenContainer.classList.add("browser-gpu-presenting");
          emulator?.screen_adapter?.pause?.();
          requestAnimationFrame(updateScreenScale);
          syncDisplayPath();
        },
        onError: error => {
          showError(`Guest GPU bridge failed: ${error?.message || String(error)}`, {
            title: "Graphics stopped",
            detail: "The guest graphics bridge stopped while the machine was running. Retry to restart it.",
          });
          if (emulator?.is_running()) {
            emulator.stop().catch(stopError =>
              console.warn("Could not stop the failed GPU guest", stopError));
          }
        },
      };
      try {
        currentEmuGLDisplay = workerDisplay
          ? workerDisplay.attach(emulator, ui.screenContainer, displayOptions)
          : window.attachEmuGLDisplay(emulator, ui.screenContainer, displayOptions);
      } catch (error) {
        workerDisplay?.destroy();
        throw error;
      }
    }
    directTouch.setCanvas(gpuDiagnostic ? currentEmuGLDisplay.canvas
      : emulator.canvas || ui.screenContainer.querySelector("canvas"));
    currentBootShareId = bootShare?.id ?? null;
    currentBootFilesDriveSelected = genericFilesDrive;
    if (automaticKeyboard) guestKeyboardLink = new window.Android4KeyboardLink(emulator, syncGuestKeyboard);
    startDebugSerialSession(image, bootEngine, memoryMiB, cpuMode);
    currentBootEngine = bootEngine;
    currentBootAudioOutput = bootEngine === "standard" ? audioOutput : null;
    currentBootMemoryMiB = memoryMiB;
    currentBootCpuMode = cpuMode;
    currentBootClockRate = clockRate;
    currentAndroid4BootProfile = android4BootProfile;
    currentAndroid4DisplayDetail = android4DisplayDetail;
    currentAndroid4Touchscreen = touchscreen;
    currentAndroid4Houdini = houdini;
    currentAndroid4SoftwareGl = softwareOpenGL;
    currentAndroid4LegacyJNI = legacyJNI;
    currentAndroid4Emugl = gpuDiagnostic;
    currentAndroid4GpuGeometry = gpuDiagnostic ? gpuGeometryKey(displayGeometry) : null;
    debugLogcat?.arm(!!debugSerialBridge && gpuDiagnostic &&
      (debugFennecProbeClaimed || debugFennecPageFaultLaunch),
      debugFennecProbeClaimed, window.V86_DEBUG_FENNEC_SOFTWARE_PROBE === true);
    debugWallpaperProbe?.arm(!!debugSerialBridge && gpuDiagnostic && debugWallpaperProbeClaimed);
    syncPointingControls();
    currentBootGpuLevel = gpuLevel;
    currentBootNetworkKey = network.key;
    currentBootScratchDisk = attachScratch;
    startDebugMetrics();
    startDebugPageFaultProbe(emulator, pageFaultDiagnostic);
    syncEngineControls();
    syncNetworkControls();
    emulator.add_listener("download-progress", (progress) => {
      if (machineState !== "loading") return;
      const ratio = progress.lengthComputable && progress.total ? progress.loaded / progress.total : 0;
      ui.progressBar.style.width = `${Math.min(95, Math.max(10, Math.round(ratio * 95)))}%`;
      const name = image && progress.file_name?.includes(image.url)
        ? image.name : progress.file_name ? progress.file_name.split("/").pop() : "Linux files";
      ui.message.textContent = `Loading ${name}…`;
    });
    emulator.add_listener("download-error", (details) => {
      const name = details && details.file_name ? details.file_name : "an emulator asset";
      showError(`Could not load ${name}. Check the selected image and app bundle.`);
    });
    emulator.add_listener("emulator-ready", () => {
      if (machineState === "error") return;
      if (touchscreen) {
        try {
          android4Touchkit = useStandardWorker ? emulator.touchkit
            : new window.Android4Touchkit(emulator, activateTouchWhenReady);
          if (gpuDiagnostic && typeof window.Android4MultiTouch === "function") {
            try {
              android4MultiTouch = new window.Android4MultiTouch(emulator, (ready) => {
                directTouch.cancel();
                if (!ready && interactionMode === "touch") selectTouchWhenReady = true;
                activateTouchWhenReady();
                if (ready) scheduleDebugMultitouchProbe(android4MultiTouch);
              });
            } catch (error) {
              console.warn("Guest multitouch service unavailable; retaining TouchKit", error);
            }
          }
        } catch (error) {
          if (!gpuDiagnostic) {
            showError(`Could not start guest touch: ${error?.message || String(error)}`);
            return;
          }
          console.warn("Guest GPU TouchKit unavailable; using pointer input", error);
          currentAndroid4Touchscreen = false;
          selectTouchWhenReady = false;
          syncPointingControls();
        }
      }
      emulatorReady = true;
      syncFullscreenControls();
      if (androidEdition) setFullscreen(true);
      installDebugResetProbe(emulator);
      installDebugJitPublishProbe(emulator);
      ui.progressBar.style.width = "100%";
      ui.message.textContent = "Booting Linux…";
      ui.placeholder.classList.add("hidden");
      updateScreenScale();
      syncInputAdapters();
      syncSnapshotControls();
      if (network.device?.relay_url.startsWith("wss://")) emulator.network_adapter?.connect?.();
      syncNetworkControls();
      if (gpuDiagnostic) {
        emulator.run().catch(error =>
          showError(`Guest GPU emulator could not start: ${error?.message || String(error)}`));
      }
    });
    if (useStandardWorker) emulator.add_listener("touch-ready", activateTouchWhenReady);
    emulator.add_listener("emulator-started", () => {
      if (machineState === "error") return;
      resetSpeedSample();
      const message = guestReady ? "Linux is ready. Use the selected console to type."
        : image ? `${image.name} is running. Watch the display for guest status.` : "Booting Linux…";
      setStatus("running", guestReady ? "Ready" : "Running", message);
      sampleDebugPageFaults();
      if (gpuDiagnostic && !getActiveTouchDevice()?.ready) setInteraction("pointer");
      // TouchKit can negotiate before emulator-started. Activate the pending
      // touch selection now that the running-state input gate is open.
      if (touchscreen) activateTouchWhenReady();
      syncStandardScreenUpdates();
      updateScreenScale();
      if (!guestReady) watchGuestBoot(emulator);
    });
    emulator.add_listener("emulator-stopped", () => {
      sampleDebugPageFaults();
      flushDebugSerialCapture();
      resetSpeedSample();
      if (machineState !== "error") setStatus("paused", "Paused", "The virtual machine is paused.");
    });
    emulator.add_listener("serial0-output-byte", appendSerialByte);
    if (bootEngine === "virgl") {
      const vm = emulator;
      vm.add_listener("usb-tablet-active", (active) => {
        if (vm === emulator) usbTabletActive = !!active;
      });
    }
    let enterFullscreenOnMode = fitsPhone;
    emulator.add_listener("screen-set-size", ([width, height, depth]) => {
      const matchesPhone = displayGeometry && depth > 0 &&
        width === displayGeometry.width && height === displayGeometry.height;
      if ((width >= 320 && height >= 200) || matchesPhone) {
        guestWidth = width;
        guestHeight = height;
        if (enterFullscreenOnMode && matchesPhone) {
          enterFullscreenOnMode = false;
          setFullscreen(true);
        }
        updateScreenScale();
      }
    });
  } catch (error) {
    // Constructor or GPU-port attachment may fail after the new VM and its
    // disk buffers have been assigned. Close every new resource before Retry.
    stopDebugPageFaultProbe();
    if (debugMetricsTimer) clearInterval(debugMetricsTimer);
    debugMetricsTimer = null;
    debugMetricsSession = null;
    const cleanup = async (step, action) => {
      try { await action(); }
      catch (cleanupError) { console.warn(`Could not ${step} the failed VM`, cleanupError); }
    };
    await cleanup("close host video for", () => disconnectHostVideo?.());
    disconnectHostVideo = null;
    await cleanup("stop", async () => {
      if (emulator?.is_running()) await emulator.stop();
    });
    await cleanup("flush disk for", async () => {
      if (currentBootScratchBuffer) await currentBootScratchBuffer.writeQueue;
    });
    await cleanup("close GPU bridge for", () => currentEmuGLDisplay?.destroy());
    await cleanup("destroy", async () => { if (emulator) await emulator.destroy(); });
    currentEmuGLDisplay = null;
    emulator = null;
    emulatorReady = false;
    (currentBootImageBuffer || bootImageBuffer)?.destroy();
    await cleanup("close disk for", () => currentBootScratchBuffer?.destroy());
    await releaseAndroidShare(currentBootShareId || bootShare?.id);
    currentBootImageBuffer = null;
    currentBootScratchBuffer = null;
    currentBootShareId = null;
    currentBootFilesDriveSelected = false;
    console.error("v86 failed to initialize", error);
    showError(`Boot failed: ${error && error.message ? error.message : String(error)}`);
  }
  setBootPending(false);
}

async function togglePower() {
  if (machineState === "loading" || bootPending || snapshotBusy || imageBusy) return;
  if (!emulator || machineState === "idle" || machineState === "error") { await boot(); return; }
  try {
    if (machineState === "running") {
      releaseGuestInput();
      resetGuestKeyboard();
      await emulator.stop();
      await currentBootScratchBuffer?.writeQueue;
      await currentBootScratchBuffer?.flush();
    }
    else await emulator.run();
  } catch (error) { showError(`Could not change machine state: ${error.message || error}`); }
}

function sendGuestText(text) {
  if (!emulator || snapshotBusy || machineState !== "running" || !text) return;
  if (viewMode === "serial") emulator.serial0_send(text);
  else emulator.keyboard_send_text(text);
}

function sendSpecial(key) {
  if (!emulator || snapshotBusy || machineState !== "running" || !scanCodes[key]) return;
  if (viewMode === "serial" && serialKeys[key]) emulator.serial0_send(serialKeys[key]);
  else emulator.keyboard_send_scancodes(scanCodes[key]);
  if (automaticKeyboardFocused && (key === "enter" || key === "esc" || key === "tab")) checkGuestKeyboard();
}

function sendText() {
  if (ui.command.disabled || !ui.command.value) return;
  sendGuestText(ui.command.value + "\n");
  ui.command.value = "";
  ui.command.focus();
}

function sendSerialLine() {
  if (ui.serialLineInput.disabled || viewMode !== "serial" || snapshotBusy) return;
  sendGuestText(ui.serialLineInput.value + "\n");
  ui.serialLineInput.value = "";
}

function resetCapture() {
  // A single sentinel lets older iOS input events report Backspace on an empty field.
  ui.consoleInput.value = " ";
  try { ui.consoleInput.setSelectionRange(1, 1); } catch (_) { /* Keyboard not open yet. */ }
}

function flushCapture(event) {
  if (composing || event?.isComposing) return;
  const value = ui.consoleInput.value;
  if (!value) { sendSpecial("backspace"); resetCapture(); return; }
  const text = value.startsWith(" ") ? value.slice(1) : value;
  if (text) sendGuestText(text);
  resetCapture();
}

function focusConsoleInput() {
  if (machineState !== "running" || interactionMode !== "keyboard") return;
  if (viewMode === "serial") {
    ui.serialLineInput.focus({ preventScroll: true });
    return;
  }
  ui.consoleInput.focus({ preventScroll: true });
  resetCapture();
}

function canTrackGuestKeyboard() {
  return !!guestKeyboardLink && fullscreen && canUseTouch() && interactionMode === "touch" &&
    ui.controls.hidden && !document.hidden;
}

function checkGuestKeyboard(delay = 220, retry = false) {
  if (!canTrackGuestKeyboard()) return;
  if (retry) allowKeyboardFocusOnReply = true;
  guestKeyboardLink.check(delay, retry);
}

function resetGuestKeyboard() {
  guestKeyboardLink?.cancel();
  dismissGuestKeyboard();
  allowKeyboardFocusOnReply = false;
}

function dismissGuestKeyboard() {
  const wasPresenting = automaticKeyboardFocused || guestKeyboardFocusPending;
  guestKeyboardRequested = false;
  guestKeyboardToken++;
  guestKeyboardFocusPending = false;
  automaticKeyboardFocused = false;
  window.updateGuestKeyboardInset(0);
  if (wasPresenting) void androidKeyboardBridge.postMessage({ op: "dismiss" }).catch(() => {});
}

function syncGuestKeyboard(requested) {
  if (!canTrackGuestKeyboard()) return;
  if (!requested) {
    dismissGuestKeyboard();
    return;
  }
  const mayFocus = !guestKeyboardRequested || allowKeyboardFocusOnReply;
  guestKeyboardRequested = true;
  allowKeyboardFocusOnReply = false;
  if (mayFocus && !automaticKeyboardFocused && !guestKeyboardFocusPending) {
    const token = ++guestKeyboardToken;
    guestKeyboardFocusPending = true;
    void androidKeyboardBridge.postMessage({ op: "present", token })
      .then(focused => {
        if (token !== guestKeyboardToken) return;
        automaticKeyboardFocused = focused === true;
        if (automaticKeyboardFocused) checkGuestKeyboard(1100);
      })
      .catch(() => {})
      .finally(() => { if (token === guestKeyboardToken) guestKeyboardFocusPending = false; });
  } else if (automaticKeyboardFocused) {
    checkGuestKeyboard(1100);
  }
}

window.authorizeGuestKeyboard = (token) => token === guestKeyboardToken && guestKeyboardRequested && canTrackGuestKeyboard();

window.receiveGuestKeyboardInput = (token, kind, value) => {
  if (!window.authorizeGuestKeyboard(token)) return;
  if (kind === "text" && typeof value === "string") sendGuestText(value);
  else if (kind === "key" && (value === "backspace" || value === "enter")) sendSpecial(value);
};

window.updateGuestKeyboardInset = (inset) => {
  if (!Number.isFinite(inset) || inset < 0 || (inset > 0 && !guestKeyboardRequested)) return;
  const nextInset = Math.min(inset, Math.max(0, innerHeight - 1));
  if (nextInset === guestKeyboardInset) return;
  guestKeyboardInset = nextInset;
  syncViewport();
};

window.guestKeyboardEnded = (token) => {
  if (token !== guestKeyboardToken) return;
  guestKeyboardToken++;
  guestKeyboardFocusPending = false;
  automaticKeyboardFocused = false;
  window.updateGuestKeyboardInset(0);
};

function formatSnapshotSize(size) {
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function selectedImage() {
  return importedImages.find((item) => item.id === selectedImageId) || null;
}

function canSelectAndroid4BootProfile(image = selectedImage(), engine = selectedEngine) {
  return engine === "standard" && window.android4PerformanceBootAvailable(image);
}

function selectedAndroid4BootProfile(image = selectedImage(), engine = selectedEngine) {
  const profile = ui.android4BootSelect.value;
  return canSelectAndroid4BootProfile(image, engine) && ["performance", "portrait", "fullscreen"].includes(profile)
    ? profile : "standard";
}

function selectedAndroid4DisplayDetail() {
  const detail = ui.android4DetailSelect.value;
  return ["balanced", "sharp", "fastest"].includes(detail) ? detail : "balanced";
}

function selectedAndroid4GpuResolution() {
  const value = ui.android4EmuglResolution.value;
  return ["phone", "smooth", "sharp"].includes(value) ? value : "phone";
}

function selectedAndroid4GpuGeometry() {
  // Native launch flags override the saved menu choice for A/B tests.
  if (debugGpuHighResolution) return { width: 720, height: 1280 };
  if (debugGpuPhoneResolution) return { width: 392, height: 848 };
  if (debugGpuCompactResolution) return { width: 288, height: 512 };
  switch (selectedAndroid4GpuResolution()) {
    case "smooth": return { width: 360, height: 640 };
    case "sharp": return { width: 720, height: 1280 };
    default: return window.android4AdaptiveGpuGeometry(fullscreenAvailableSize());
  }
}

function gpuGeometryKey(geometry) {
  return `${geometry.width}x${geometry.height}`;
}

function selectedAndroid4Touchscreen(profile = selectedAndroid4BootProfile()) {
  return profile !== "standard" && ui.android4Touch.checked;
}

function saveAndroid4Settings() {
  const image = selectedImage();
  if (!imageBridge || !window.android4PerformanceBootAvailable(image)) return;
  if (pendingAndroid4DefaultsImageId === image.id) pendingAndroid4DefaultsImageId = null;
  const settings = {
    profile: ui.android4BootSelect.value,
    displayDetail: selectedAndroid4DisplayDetail(),
    memoryMiB: selectedLegacyMemoryMiB(),
    directTouch: ui.android4Touch.checked,
    attachDisk: ui.scratchAttach.checked,
    houdini: ui.android4Houdini.checked,
    softwareOpenGL: ui.android4SoftwareGl.checked,
    legacyJNI: ui.android4LegacyJNI.checked,
    gpuRendering: ui.android4Emugl.checked,
    gpuResolution: selectedAndroid4GpuResolution(),
  };
  if (androidEdition && browserHost) settings.cpuMode = selectedAndroid4CpuMode();
  android4SettingsWrite = android4SettingsWrite
    .then(() => imageBridge.postMessage({ op: "saveAndroid4Settings", id: image.id, settings }))
    .catch(error => {
      if (selectedImageId !== image.id) return;
      ui.android4BootNote.textContent = `Could not save boot settings: ${error?.message || String(error)}`;
      ui.android4BootNote.classList.add("error");
    });
}

function saveMachineSettings() {
  const image = selectedImage();
  if (!imageBridge || image?.kind !== "iso" ||
      window.android4PerformanceBootAvailable(image)) return;
  const settings = {
    memoryMiB: selectedLegacyMemoryMiB(),
    attachDisk: ui.scratchAttach.checked,
    displayEngine: selectedEngine,
  };
  machineSettingsWrite = machineSettingsWrite
    .then(() => imageBridge.postMessage({ op: "saveMachineSettings", id: image.id, settings }))
    .catch(error => {
      if (selectedImageId !== image.id) return;
      ui.scratchNote.textContent = `Could not save machine settings: ${error?.message || String(error)}`;
      ui.scratchNote.classList.add("error");
    });
}

function genericFilesDrivePreferenceKey(imageId) {
  return `v86app.filesDrive.v1.${imageId}`;
}

function selectedGenericFilesDrive(image = selectedImage()) {
  return !!androidShareBridge && image?.kind === "iso" &&
    !window.android4PerformanceBootAvailable(image) && ui.filesDriveAttach.checked;
}

function debugFilesDriveEligible(image) {
  return debugAttachFilesDrive && !!androidShareBridge && image?.kind === "iso" &&
    !usesPreparedGuestData(image) && !/^android/i.test(image.name || "");
}

function restoreGenericFilesDrive(image) {
  let enabled = false;
  if (image?.kind === "iso" && !window.android4PerformanceBootAvailable(image)) {
    try {
      enabled = window.localStorage.getItem(genericFilesDrivePreferenceKey(image.id)) === "on";
    } catch (error) { console.warn("Could not read Files drive preference", error); }
  }
  ui.filesDriveAttach.checked = enabled;
}

function saveGenericFilesDrive() {
  const image = selectedImage();
  if (image?.kind !== "iso" || window.android4PerformanceBootAvailable(image)) return;
  try {
    window.localStorage.setItem(genericFilesDrivePreferenceKey(image.id),
      ui.filesDriveAttach.checked ? "on" : "off");
  } catch (error) { console.warn("Could not save Files drive preference", error); }
}

function usesPreparedGuestData(image = selectedImage()) {
  return window.android4PerformanceBootAvailable(image) ||
    /^android-x86-[0-9]/i.test(image?.name || "");
}

function scratchEligible() {
  return !!scratchBridge && ["standard", "virgl", "nv40"].includes(selectedEngine) &&
    selectedImage()?.kind === "iso";
}

function selectedScratchDisk() {
  return scratchEligible() && scratchStorageReady && scratchInfo.exists &&
    scratchInfo.imageId === selectedImageId && ui.scratchAttach.checked;
}

function canAdoptLegacyDisk() {
  return machineState === "idle" && !emulator && !bootPending;
}

function syncScratchControls() {
  if (!ui.scratchSection) return;
  const eligible = scratchEligible();
  const savesAndroidData = usesPreparedGuestData();
  ui.scratchSection.hidden = !eligible;
  ui.scratchHeading.textContent = savesAndroidData ? "Saved guest data" : "Experimental scratch disk";
  ui.scratchCreate.textContent = savesAndroidData ? "Create guest data disk" : "Create a disk for this ISO";
  ui.scratchHelp.hidden = savesAndroidData;
  ui.scratchCreate.disabled = !eligible || bootPending || scratchBusy || imageBusy || snapshotBusy ||
    !scratchStorageReady || scratchInfo.imageId !== selectedImageId || scratchInfo.exists;
  ui.scratchAdopt.hidden = !scratchStorageReady || !scratchInfo.legacyAvailable || scratchInfo.exists;
  ui.scratchAdopt.disabled = !eligible || bootPending || scratchBusy || imageBusy || snapshotBusy ||
    !scratchStorageReady || scratchInfo.imageId !== selectedImageId || scratchInfo.exists ||
    !scratchInfo.legacyAvailable || !canAdoptLegacyDisk();
  ui.scratchAttach.disabled = !eligible || bootPending || scratchBusy || imageBusy || snapshotBusy ||
    !scratchStorageReady || scratchInfo.imageId !== selectedImageId || !scratchInfo.exists;
  if (!eligible || scratchBusy || ui.scratchNote.classList.contains("error")) return;
  if (!scratchStorageReady) {
    ui.scratchNote.textContent = "Checking storage…";
  } else if (!scratchInfo.exists) {
    ui.scratchNote.textContent = scratchInfo.legacyAvailable
      ? `An existing shared disk was found. If it holds ${selectedImage()?.name || "this ISO"}'s data, ` +
        `assign it at Start Linux before booting. Assignment moves the disk without reformatting it. ` +
        `Otherwise create a separate disk for this ISO.`
      : savesAndroidData ? "Create a disk to keep guest apps and settings across boots."
        : "This ISO has no disk yet. Create a blank disk, then partition and format it in the guest installer.";
  } else {
    const attached = currentBootScratchDisk && currentBootImageId === selectedImageId && emulator &&
      machineState !== "idle" && machineState !== "error";
    const prefix = scratchInfo.prepared ? savesAndroidData ? "Guest data disk ready" : "Guest data and swap disk ready"
      : "Blank disk already exists; format it in the guest";
    ui.scratchNote.textContent = `${prefix}${attached ? " · attached to the current VM" : ""}. ` +
      (selectedScratchDisk() !== !!currentBootScratchDisk && emulator
        ? "Reboot to apply this selection."
        : selectedScratchDisk() ? browserHost ? "Writes are saved in this browser." : "Writes go to iPhone storage."
          : "Attach it on the next boot to use it.");
  }
}

function applyScratchInfo(info) {
  if (!info || typeof info.imageId !== "string" || typeof info.exists !== "boolean" ||
      typeof info.legacyAvailable !== "boolean" ||
      info.url !== `/scratch/images/${info.imageId}.raw` ||
      (info.exists && (!Number.isSafeInteger(info.size) || info.size <= 0 ||
        info.size % 512 !== 0))) {
    throw new Error("Invalid scratch disk status");
  }
  scratchInfo = info.exists
    ? { imageId: info.imageId, exists: true, size: info.size, url: info.url,
        prepared: info.prepared === true, legacyAvailable: info.legacyAvailable }
    : { imageId: info.imageId, exists: false, size: 0, url: info.url,
        prepared: false, legacyAvailable: info.legacyAvailable };
  scratchStorageReady = true;
  if (!scratchInfo.exists) ui.scratchAttach.checked = false;
  if (pendingAndroid4DefaultsImageId === info.imageId &&
      info.imageId === selectedImageId && scratchInfo.prepared &&
      selectedEngine === "standard" && guestGpuAvailable &&
      selectedImage()?.size === 507539456) {
    ui.android4BootSelect.value = "fullscreen";
    ui.android4DetailSelect.value = "balanced";
    ui.android4Touch.checked = true;
    ui.android4Emugl.checked = true;
    ui.android4EmuglResolution.value = "phone";
    ui.legacyMemorySelect.value = "512";
    ui.scratchAttach.checked = true;
    saveAndroid4Settings();
  }
  ui.scratchNote.classList.remove("error");
  syncScratchControls();
  syncEngineControls();
  syncImageControls();
}

async function refreshScratchStatus(imageId = selectedImageId) {
  if (!scratchBridge) return;
  const token = ++scratchRequestToken;
  scratchStorageReady = false;
  scratchInfo = { imageId: null, exists: false, size: 0, url: "",
    prepared: false, legacyAvailable: false };
  syncScratchControls();
  syncImageControls();
  if (!imageId || selectedImage()?.kind !== "iso") return;
  try {
    const info = await scratchBridge.postMessage({ op: "status", imageId });
    if (token !== scratchRequestToken || imageId !== selectedImageId) return;
    if (info.imageId !== imageId) throw new Error("Status belongs to another image");
    applyScratchInfo(info);
  } catch (error) {
    if (token !== scratchRequestToken || imageId !== selectedImageId) return;
    scratchStorageReady = false;
    ui.scratchNote.textContent = `Scratch disk unavailable: ${error?.message || String(error)}`;
    ui.scratchNote.classList.add("error");
    syncScratchControls();
  }
}

async function createScratchDisk() {
  if (!scratchBridge || bootPending || !scratchEligible() || !scratchStorageReady ||
      scratchInfo.exists || scratchBusy || scratchInfo.imageId !== selectedImageId) return;
  const imageId = selectedImageId;
  const preparedGuestData = usesPreparedGuestData();
  scratchBusy = true;
  ui.scratchNote.classList.remove("error");
  ui.scratchNote.textContent = preparedGuestData
    ? "Preparing the guest data and swap disk…"
    : "Creating a blank disk for this ISO…";
  syncScratchControls();
  try {
    const info = await scratchBridge.postMessage({
      op: preparedGuestData ? "createAndroid" : "create", imageId,
    });
    if (imageId !== selectedImageId) return;
    if (info.imageId !== imageId) throw new Error("Disk belongs to another image");
    applyScratchInfo(info);
    ui.scratchAttach.checked = true;
    saveAndroid4Settings();
    saveMachineSettings();
    syncEngineControls();
  } catch (error) {
    ui.scratchNote.textContent = `Could not create disk: ${error?.message || String(error)}`;
    ui.scratchNote.classList.add("error");
  } finally {
    scratchBusy = false;
    syncScratchControls();
  }
}

async function adoptLegacyDisk() {
  if (!scratchBridge || bootPending || !scratchEligible() || !scratchStorageReady || scratchBusy ||
      scratchInfo.imageId !== selectedImageId || scratchInfo.exists ||
      !scratchInfo.legacyAvailable || !canAdoptLegacyDisk()) return;
  const imageId = selectedImageId;
  scratchBusy = true;
  ui.scratchNote.classList.remove("error");
  ui.scratchNote.textContent = `Assigning the existing disk to ${selectedImage()?.name || "this ISO"}…`;
  syncScratchControls();
  try {
    const info = await scratchBridge.postMessage({ op: "adoptLegacy", imageId });
    if (imageId !== selectedImageId) return;
    if (info.imageId !== imageId) throw new Error("Disk belongs to another image");
    applyScratchInfo(info);
  } catch (error) {
    ui.scratchNote.textContent = `Could not assign disk: ${error?.message || String(error)}`;
    ui.scratchNote.classList.add("error");
  } finally {
    scratchBusy = false;
    syncScratchControls();
  }
}

function disarmImageDelete() {
  if (imageDeleteTimer) clearTimeout(imageDeleteTimer);
  imageDeleteTimer = null;
  imageDeleteArmed = false;
  ui.deleteImage.textContent = "Remove image";
}

function imageNoteText() {
  const image = selectedImage();
  const needsReboot = emulator && selectedImageId !== currentBootImageId;
  if (!image) return needsReboot
    ? "Bundled demo selected. Reboot to switch."
    : "Bundled 32-bit Linux demo selected.";
  const description = `${image.name} · ${image.kind === "iso" ? "ISO" : "raw disk"} · ${formatSnapshotSize(image.size)}`;
  if (emulator && currentBootImageId === image.id &&
      machineState !== "idle" && machineState !== "error") {
    return `${description}. Boot another image before removing this one.`;
  }
  if (scratchInfo.imageId === image.id && scratchInfo.exists) {
    return `${description}. Its saved data disk is kept with this ISO; removal is disabled.`;
  }
  return needsReboot ? `${description}. Reboot to switch.`
    : `${description}. ${image.kind === "iso" ? "CD-ROM media is read-only."
      : browserHost ? "Disk writes are saved in this browser." : "Disk writes are temporary in this version."}`;
}

function syncImageControls() {
  syncEngineControls();
  ui.imageSection.hidden = !imageBridge;
  if (!imageBridge) { publishNativeShell(); return; }
  const inUse = selectedImageId !== null && selectedImageId === currentBootImageId && emulator &&
    machineState !== "idle" && machineState !== "error";
  const hasSavedDisk = scratchInfo.imageId === selectedImageId && scratchInfo.exists;
  const diskStatusPending = !!scratchBridge && selectedImage()?.kind === "iso" &&
    !scratchStorageReady;
  ui.imageSelect.disabled = bootPending || imageBusy || scratchBusy || snapshotBusy || !imageStorageReady;
  ui.importImage.disabled = bootPending || imageBusy || scratchBusy || snapshotBusy || !imageStorageReady;
  ui.findLocalImage.disabled = bootPending || imageBusy || scratchBusy || snapshotBusy || !imageStorageReady;
  ui.localImageSelect.disabled = bootPending || imageBusy || scratchBusy || snapshotBusy || !imageStorageReady;
  ui.importLocalImage.disabled = bootPending || imageBusy || scratchBusy || snapshotBusy ||
    !imageStorageReady || !ui.localImageSelect.value;
  ui.deleteImage.disabled = bootPending || imageBusy || scratchBusy || snapshotBusy || !imageStorageReady ||
    !selectedImageId || inUse || hasSavedDisk || diskStatusPending;
  if (!imageBusy && !imageDeleteArmed && imageStorageReady && !ui.imageNote.classList.contains("error")) {
    ui.imageNote.textContent = imageNoteText();
  }
  publishNativeShell();
}

function syncEngineControls() {
  const imageChanged = !!emulator && selectedImageId !== currentBootImageId;
  const engineChanged = !!emulator && selectedEngine !== currentBootEngine;
  const standardWorkerChanged = !!debugMetricsBridge && !!emulator && selectedEngine === "standard" &&
    currentBootEngine === "standard" && ui.standardWorker.checked !== !!emulator.workerMode;
  const standardWorkerSelected = selectedEngine === "standard" &&
    ((!!debugMetricsBridge && ui.standardWorker.checked) || (!!browserHost && emulator?.workerMode));
  const selectedGpuDiagnostic = guestGpuAvailable && selectedEngine === "standard" &&
    selectedAndroid4BootProfile() !== "standard" && ui.android4Emugl.checked;
  const selectedAudioOutput = selectedEngine === "standard" && !standardWorkerSelected &&
    preferredAudioOutput;
  const audioChanged = !!emulator && !standardWorkerChanged && selectedEngine === "standard" &&
    currentBootEngine === "standard" && selectedAudioOutput !== currentBootAudioOutput;
  const profile = selectedAndroid4BootProfile();
  const android4CpuDiagnostic = android4CpuModeAvailable(profile);
  const virglCpuDiagnostic = !!debugMetricsBridge && selectedEngine === "virgl";
  for (const option of ui.cpuMode.options) {
    const allowed = option.value === "jit" ||
      (android4CpuDiagnostic ? ["bounded64", "bulk-clear"].includes(option.value)
        : virglCpuDiagnostic && !["bounded64", "bulk-clear"].includes(option.value));
    option.disabled = !allowed;
    option.hidden = !allowed;
  }
  if (ui.cpuMode.selectedOptions[0]?.disabled) ui.cpuMode.value = "jit";
  const android4BootChanged = !!emulator && profile !== currentAndroid4BootProfile;
  const android4DetailChanged = !!emulator && profile === "fullscreen" &&
    selectedAndroid4DisplayDetail() !== currentAndroid4DisplayDetail;
  const emuglSelected = selectedGpuDiagnostic;
  const touchChanged = !!emulator &&
    (emuglSelected || selectedAndroid4Touchscreen(profile)) !== currentAndroid4Touchscreen;
  const softwareGlChanged = !!emulator && profile !== "standard" &&
    ui.android4SoftwareGl.checked !== currentAndroid4SoftwareGl;
  const houdiniChanged = !!emulator && profile !== "standard" &&
    ui.android4Houdini.checked !== currentAndroid4Houdini;
  const emuglChanged = !!emulator && emuglSelected !== currentAndroid4Emugl;
  const gpuResolutionChanged = !!emulator && emuglSelected && currentAndroid4Emugl &&
    gpuGeometryKey(selectedAndroid4GpuGeometry()) !== currentAndroid4GpuGeometry;
  const legacyJNIChanged = !!emulator && profile !== "standard" &&
    ui.android4LegacyJNI.checked !== currentAndroid4LegacyJNI;
  const filesDriveChanged = !!emulator && selectedGenericFilesDrive() !== currentBootFilesDriveSelected;
  const scratchChanged = !!emulator && selectedScratchDisk() !== !!currentBootScratchDisk;
  const memoryChanged = !!emulator && selectedEngine === currentBootEngine &&
    selectedMemoryMiB() !== currentBootMemoryMiB;
  const cpuChanged = !!emulator && selectedEngine === currentBootEngine &&
    (selectedEngine === "virgl"
      ? (selectedCpuMode() !== currentBootCpuMode || selectedClockRate() !== currentBootClockRate)
      : android4CpuDiagnostic && profile === currentAndroid4BootProfile &&
        selectedAndroid4CpuMode(profile) !== currentBootCpuMode);
  const gpuChanged = !!emulator && selectedEngine === "virgl" && currentBootEngine === "virgl" &&
    selectedGpuLevel() !== currentBootGpuLevel;
  const networkChanged = !!emulator && selectedNetworkKey() !== currentBootNetworkKey;
  const changes = Number(imageChanged) + Number(engineChanged) + Number(standardWorkerChanged) +
    Number(audioChanged) + Number(memoryChanged) + Number(android4BootChanged) +
    Number(android4DetailChanged && !android4BootChanged) +
    Number(cpuChanged) + Number(gpuChanged) + Number(networkChanged) + Number(scratchChanged) +
    Number(filesDriveChanged) +
    Number(touchChanged && !android4BootChanged) + Number(softwareGlChanged && !android4BootChanged) +
    Number(houdiniChanged && !android4BootChanged) +
    Number(legacyJNIChanged && !android4BootChanged) + Number(emuglChanged && !android4BootChanged) +
    Number(gpuResolutionChanged && !emuglChanged && !android4BootChanged);
  ui.restart.textContent = changes > 1 ? "Boot selected setup"
    : imageChanged ? "Boot selected image" : engineChanged ? "Boot selected engine"
      : standardWorkerChanged ? "Boot selected CPU"
      : audioChanged ? "Boot selected audio"
      : android4BootChanged ? "Boot selected profile"
      : android4DetailChanged ? "Boot selected display"
      : touchChanged ? "Boot selected input"
      : softwareGlChanged ? "Boot selected app graphics"
      : houdiniChanged ? "Boot selected ARM translation"
      : emuglChanged ? "Boot selected guest GPU"
      : gpuResolutionChanged ? "Boot selected resolution"
      : legacyJNIChanged ? "Boot selected app compatibility"
      : filesDriveChanged ? "Boot selected Files drive"
      : memoryChanged ? "Boot selected RAM" : cpuChanged ? "Boot selected CPU"
        : gpuChanged ? "Boot selected graphics"
        : networkChanged ? "Boot selected network" : scratchChanged ? "Boot selected storage"
          : "Restart";
  ui.engineSelect.disabled = bootPending || imageBusy || snapshotBusy;
  ui.standardWorkerSection.hidden = !debugMetricsBridge || selectedEngine !== "standard";
  ui.standardWorker.disabled = bootPending || imageBusy || snapshotBusy;
  ui.audioOutputSection.hidden = selectedEngine !== "standard";
  ui.audioOutput.checked = selectedAudioOutput;
  ui.audioOutput.disabled = bootPending || imageBusy || snapshotBusy || standardWorkerSelected;
  ui.audioOutputNote.textContent = standardWorkerSelected
    ? "The Standard CPU Worker runs without audio output. Turn off Worker to choose sound playback."
    : audioPreferenceSaveFailed
      ? "The audio choice could not be saved on this device. Restart to apply it to this session."
      : audioChanged ? "Restart to apply the selected audio output."
        : "Play guest sound through this device. Restart to apply.";
  ui.android4BootSection.hidden = !canSelectAndroid4BootProfile();
  ui.android4BootSelect.disabled = bootPending || imageBusy || snapshotBusy;
  ui.android4DetailSection.hidden = profile !== "fullscreen";
  ui.android4DetailSelect.disabled = bootPending || imageBusy || snapshotBusy;
  ui.android4DetailNote.textContent = android4DetailChanged && !android4BootChanged
    ? "Restart to apply the selected display detail."
    : "Balanced draws fewer pixels for smoother motion. Sharper improves detail; Fastest makes text smaller. Applied on the next boot.";
  ui.android4TouchSection.hidden = profile === "standard" || emuglSelected;
  ui.android4GlSection.hidden = profile === "standard";
  ui.android4EmuglSection.hidden = !guestGpuAvailable || selectedEngine !== "standard" || profile === "standard";
  ui.android4EmuglResolutionSection.hidden = !emuglSelected;
  ui.android4LegacyJNISection.hidden = profile === "standard";
  ui.android4ShareSection.hidden = !androidShareBridge || profile === "standard";
  ui.filesDriveSection.hidden = !androidShareBridge || selectedImage()?.kind !== "iso" ||
    window.android4PerformanceBootAvailable(selectedImage());
  ui.filesDriveAttach.disabled = bootPending || imageBusy || snapshotBusy;
  ui.filesDriveNote.textContent = browserHost
    ? "Select files above. Attach a saved disk before using this read-only Files drive at the next boot."
    : !selectedScratchDisk()
    ? "Attach this image's saved disk first. Files from On My iPhone → V86 Linux → Android Share can then appear on a separate read-only FAT16 drive."
    : filesDriveChanged ? "Reboot to attach or detach the read-only Files drive."
      : "Put files in On My iPhone → V86 Linux → Android Share. They appear on a separate read-only FAT16 drive after boot. Leave this off during operating system installation.";
  ui.android4Touch.disabled = bootPending || imageBusy || snapshotBusy;
  ui.android4SoftwareGl.disabled = bootPending || imageBusy || snapshotBusy;
  ui.android4Emugl.disabled = bootPending || imageBusy || snapshotBusy;
  ui.android4EmuglResolution.disabled = bootPending || imageBusy || snapshotBusy;
  ui.android4LegacyJNI.disabled = bootPending || imageBusy || snapshotBusy;
  ui.android4Houdini.disabled = bootPending || imageBusy || snapshotBusy ||
    (!ui.android4Houdini.checked && (!selectedScratchDisk() || !scratchInfo.prepared));
  ui.android4TouchNote.textContent = touchChanged && !android4BootChanged
    ? "Restart to apply the selected input."
    : "Tap and swipe directly on the guest display. Standard mode uses one finger; supported GPU mode can use multiple fingers when its touch service is ready.";
  ui.android4GlNote.textContent = softwareGlChanged && !android4BootChanged
    ? "Restart to apply app OpenGL compatibility. It uses CPU rendering and may be slower."
    : "Helps apps that need OpenGL, such as older browsers. Uses the CPU and may be slower. The guest display keeps its standard renderer. Restart to apply.";
  if (!ui.android4EmuglNote.classList.contains("error")) {
    ui.android4EmuglNote.textContent = emuglChanged && !android4BootChanged
      ? "Restart to apply the selected guest GPU path."
      : "Routes supported guest graphics through WebGL2. Requires the verified fastboot ISO, 512 MB RAM, and its saved data disk. ARM translation uses the existing runtime on that disk. Supported GPU guests can use multiple fingers when the touch service is ready. Sound playback is available; restart to apply.";
  }
  if (!ui.android4LegacyJNINote.classList.contains("error")) {
    ui.android4LegacyJNINote.textContent = legacyJNIChanged && !android4BootChanged
      ? "Restart to apply legacy native app compatibility."
      : "Helps some older apps open. Requires the verified fastboot image. Restart to apply.";
  }
  if (!ui.android4BootNote.classList.contains("error")) {
    ui.android4BootNote.textContent = android4BootChanged
      ? "Restart to apply the selected boot profile."
      : "Quick boot starts the selected guest directly. Choose ISO defaults for the boot picker.";
    if (profile !== "standard" && selectedScratchDisk() && scratchInfo.prepared) {
      ui.android4BootNote.textContent += " The guest will use the attached disk for its apps and settings.";
    }
  }
  ui.memorySection.hidden = selectedEngine !== "virgl";
  ui.memorySelect.disabled = bootPending || imageBusy || snapshotBusy;
  ui.legacyMemorySection.hidden = selectedEngine === "virgl" || !selectedImage();
  ui.legacyMemorySelect.disabled = bootPending || imageBusy || snapshotBusy;
  ui.legacyMemoryNote.textContent = memoryChanged && selectedEngine !== "virgl"
    ? "Reboot to apply the selected RAM."
    : canSelectAndroid4BootProfile()
      ? "The verified fastboot image defaults to 512 MB. Higher guest RAM leaves less room for the emulator."
      : "Imported 32-bit images default to 256 MB. Some guests need 512 MB or more; higher RAM can exceed iOS memory limits.";
  ui.cpuSection.hidden = !virglCpuDiagnostic && !android4CpuDiagnostic;
  ui.cpuMode.disabled = bootPending || imageBusy || snapshotBusy;
  ui.androidClockSection.hidden = !androidClockAvailable();
  ui.androidClock.disabled = bootPending || imageBusy || snapshotBusy;
  ui.cpuNote.textContent = cpuChanged ? "Reboot to apply this CPU mode."
    : android4CpuDiagnostic
      ? "Evicts compiled code in smaller batches when the cache fills. Restart to apply."
      : "Debug test: JIT budgets stop new compiled pages at 96 or 128 MB; existing hot pages keep running. Later guest code may be slower.";
  ui.gpuLevelSection.hidden = !debugMetricsBridge || selectedEngine !== "virgl";
  ui.gpuLevel.disabled = bootPending || imageBusy || snapshotBusy;
  ui.gpuLevelNote.textContent = gpuChanged ? "Reboot to apply the selected guest graphics device."
    : "2D keeps the same v64 CPU, RAM, and disk. The guest draws in software; use this to isolate VirGL overhead and display faults.";
  ui.scanoutSection.hidden = !debugMetricsBridge || selectedEngine !== "virgl" || selectedGpuLevel() !== "virgl";
  ui.scanoutMode.disabled = bootPending || imageBusy || snapshotBusy;
  ui.scanoutNote.textContent = ui.scanoutMode.value === "readback"
    ? "Routes VirGL scanout through GPU readback and Canvas2D upload. Slower; changes live."
    : ui.scanoutMode.value === "canvas2d"
      ? "Canvas2D stages 2D screen pixels; VirGL direct scanout stays active. Changes live."
      : "Direct WebGPU scanout upload. Changes live.";
  const memoryPressureNote = selectedVirglMemoryMiB() >= 1536
    ? " Higher RAM may cause iOS to close the WebKit guest on memory-constrained devices." : "";
  ui.memoryNote.textContent = (memoryChanged
    ? "Reboot to apply the selected RAM."
    : `1 GB is tested with Alpine. Large guests may still exceed iOS memory; ` +
      `${debugMetricsBridge ? "448, " : ""}512 and 768 MB are experimental.`) + memoryPressureNote;
  const rebootNote = engineChanged ? " Reboot to apply." : "";
  ui.engineNote.classList.remove("error");
  ui.engineNote.textContent = selectedEngine === "virgl"
    ? `OpenGL needs WebGPU and a Linux guest with Mesa VirGL. Run glxinfo -B to verify the guest renderer.${rebootNote}`
    : selectedEngine === "nv40"
      ? `Experimental 32-bit GeForce 6800 device. A guest driver and WebGPU are needed for 3D; VGA setup works without them.${rebootNote}`
    : selectedEngine === "virtio"
      ? `VirtIO GPU needs a guest driver. It uses WebGL2 for host display updates; Linux drawing and 3D stay in software.${rebootNote}`
      : `Standard v86 uses VGA/VBE display.${rebootNote}`;
  syncScratchControls();
  publishNativeShell();
}

function syncNetworkStatus() {
  if (!emulator || !currentBootNetworkKey || currentBootNetworkKey === "off") {
    if (ui.networkStatus.textContent) {
      ui.networkStatus.textContent = "";
      publishNativeShell();
    }
    return;
  }
  const state = emulator.network_adapter?.socket?.readyState;
  const status = state === 1 ? "Current VM: network relay connected."
    : state === 0 ? "Current VM: connecting to relay…"
      : state === 2 || state === 3 ? "Current VM: relay disconnected; v86 will retry."
        : "Current VM: waiting for guest network traffic.";
  if (ui.networkStatus.textContent !== status) {
    ui.networkStatus.textContent = status;
    publishNativeShell();
  }
}

function syncNetworkControls() {
  const mode = ui.networkMode.value;
  const online = mode !== "off";
  const changed = !!emulator && selectedNetworkKey() !== currentBootNetworkKey;
  ui.networkDetails.hidden = !online;
  ui.networkCustom.hidden = mode !== "custom";
  const busy = bootPending || imageBusy || snapshotBusy;
  ui.networkMode.disabled = busy;
  ui.networkAdapter.disabled = busy;
  ui.networkRelay.disabled = busy;
  ui.networkNote.classList.remove("error");
  try {
    selectedNetworkConfiguration();
    const note = mode === "off" ? "Networking is off."
      : mode === "public" ? "Guest traffic uses relay.widgetry.org; use HTTPS for private data. The bundled demo cannot network; use a guest with a network driver and DHCP."
        : "Guest traffic uses your TLS relay. The bundled demo cannot network; use a guest with a network driver and DHCP.";
    ui.networkNote.textContent = note + (changed ? " Reboot to apply." : "");
  } catch (error) {
    ui.networkNote.textContent = error.message;
    ui.networkNote.classList.add("error");
  }
  syncNetworkStatus();
  syncEngineControls();
}

function applyImageCatalog(catalog) {
  if (!catalog || !Array.isArray(catalog.images)) throw new Error("Invalid image catalog");
  const previousImageId = selectedImageId;
  const previousWasAndroid4 = window.android4PerformanceBootAvailable(selectedImage());
  importedImages = catalog.images.filter((item) =>
    typeof item?.id === "string" && typeof item?.name === "string" &&
    (item.kind === "iso" || item.kind === "disk") &&
    Number.isSafeInteger(item.size) && item.size > 0 &&
    typeof item.url === "string" && item.url.startsWith("/import/"));
  selectedImageId = importedImages.some((item) => item.id === catalog.selectedId)
    ? catalog.selectedId : null;
  if (androidEdition) {
    const supported = importedImages.filter(item => ANDROID4_SUPPORTED_ISO_SHA256.has(item.sha256));
    importedImages = supported;
    selectedImageId = (supported.find(item => item.id === selectedImageId) ??
      supported.find(item => item.disk?.prepared) ?? supported[0])?.id ?? null;
  }
  if (machineState === "idle") {
    ui.message.textContent = selectedImage()
      ? `${selectedImage().name} is selected. Tap Start to boot.`
      : "Bundled Linux image · offline";
  }
  if (selectedImageId !== previousImageId) {
    if (!previousWasAndroid4) otherLegacyMemoryMiB = selectedLegacyMemoryMiB();
    const image = selectedImage();
    const isAndroid4 = window.android4PerformanceBootAvailable(image);
    const settings = isAndroid4 ? image.android4Settings : null;
    pendingAndroid4DefaultsImageId = isAndroid4 && !settings ? image.id : null;
    const machineSettings = !isAndroid4 ? image?.machineSettings : null;
    restoreGenericFilesDrive(image);
    if (isAndroid4) selectedEngine = "standard";
    else if (["standard", "virtio", "virgl", "nv40"].includes(machineSettings?.displayEngine)) {
      selectedEngine = machineSettings.displayEngine;
    }
    ui.engineSelect.value = selectedEngine;
    ui.scratchAttach.checked = (settings || machineSettings)?.attachDisk === true;
    ui.android4BootSelect.value = ["performance", "portrait", "fullscreen"].includes(settings?.profile) ? settings.profile : "standard";
    ui.android4DetailSelect.value = ["balanced", "sharp", "fastest"].includes(settings?.displayDetail)
      ? settings.displayDetail : "balanced";
    ui.android4Touch.checked = settings?.directTouch !== false;
    ui.android4Houdini.checked = settings?.houdini === true;
    ui.android4SoftwareGl.checked = settings?.softwareOpenGL === true;
    ui.android4LegacyJNI.checked = settings?.legacyJNI === true;
    ui.android4Emugl.checked = guestGpuAvailable && image?.size === 507539456 &&
      settings?.gpuRendering !== false;
    ui.android4EmuglResolution.value = ["phone", "smooth", "sharp"].includes(settings?.gpuResolution)
      ? settings.gpuResolution : "phone";
    if (androidEdition && browserHost) {
      ui.cpuMode.value = settings?.cpuMode === "bulk-clear" ? "bulk-clear" : "jit";
    }
    ui.android4LegacyJNINote.classList.remove("error");
    ui.legacyMemorySelect.value = String(isAndroid4
      ? legacyMemoryChoicesMiB.includes(settings?.memoryMiB) ? settings.memoryMiB : 512
      : legacyMemoryChoicesMiB.includes(machineSettings?.memoryMiB)
        ? machineSettings.memoryMiB : otherLegacyMemoryMiB);
    ui.android4BootNote.classList.remove("error");
  }
  if (selectedImage()?.android4Settings) pendingAndroid4DefaultsImageId = null;
  ui.imageSelect.replaceChildren();
  if (!androidEdition) ui.imageSelect.add(new Option("Bundled Linux demo", ""));
  for (const image of importedImages) {
    ui.imageSelect.add(new Option(`${image.name} (${formatSnapshotSize(image.size)})`, image.id));
  }
  ui.imageSelect.value = selectedImageId || "";
  imageStorageReady = true;
  ui.imageNote.classList.remove("error");
  syncImageControls();
  syncSnapshotControls();
  if (selectedImageId !== previousImageId || !scratchStorageReady) {
    void refreshScratchStatus();
  }
}

async function refreshImageStatus() {
  if (!imageBridge) return;
  try {
    applyImageCatalog(await imageBridge.postMessage({ op: "status" }));
  } catch (error) {
    imageStorageReady = false;
    ui.imageNote.textContent = `Image storage unavailable: ${error?.message || String(error)}`;
    ui.imageNote.classList.add("error");
    syncImageControls();
  }
}

async function pickImage() {
  if (!imageBridge || bootPending || imageBusy || snapshotBusy || !imageStorageReady) return;
  disarmImageDelete();
  imageBusy = true;
  ui.imageNote.classList.remove("error");
  ui.imageNote.textContent = browserHost ? "Choose an image to import into browser storage…" : "Opening Files…";
  syncImageControls();
  syncSnapshotControls();
  try {
    applyImageCatalog(await imageBridge.postMessage({ op: "pick",
      ...(androidEdition ? { compatibleSha256: [...ANDROID4_SUPPORTED_ISO_SHA256] } : {}),
    }));
  } catch (error) {
    ui.imageNote.textContent = `Import failed: ${error?.message || String(error)}`;
    ui.imageNote.classList.add("error");
    if (androidEdition) throw error;
  } finally {
    imageBusy = false;
    syncImageControls();
    syncSnapshotControls();
  }
}

async function listLocalImages() {
  if (!imageBridge || bootPending || imageBusy || scratchBusy || snapshotBusy || !imageStorageReady) return;
  imageBusy = true;
  ui.localImageNote.classList.remove("error");
  ui.localImageNote.textContent = "Checking the V86 Linux folder…";
  syncImageControls();
  try {
    const result = await imageBridge.postMessage({ op: "listLocalFiles" });
    if (!Array.isArray(result?.files)) throw new Error("The app folder could not be listed.");
    ui.localImageSelect.replaceChildren(new Option("Choose an image…", ""));
    for (const file of result.files) {
      if (typeof file.name !== "string" || !Number.isFinite(file.size)) continue;
      ui.localImageSelect.add(new Option(`${file.name} (${formatSnapshotSize(file.size)})`, file.name));
    }
    ui.localImageSelect.value = "";
    ui.localImagePicker.hidden = false;
    ui.localImageNote.textContent = result.files.length
      ? "Select a file, then tap Import selected image. The copy in Files will remain."
      : "No ISO, IMG, or RAW files found. Copy one to On My iPhone → V86 Linux, then tap Choose from app folder again.";
  } catch (error) {
    ui.localImageNote.textContent = `Folder check failed: ${error?.message || String(error)}`;
    ui.localImageNote.classList.add("error");
  } finally {
    imageBusy = false;
    syncImageControls();
  }
}

async function importSelectedLocalImage() {
  const name = ui.localImageSelect.value;
  if (!name || !imageBridge || bootPending || imageBusy || scratchBusy || snapshotBusy || !imageStorageReady) return;
  imageBusy = true;
  ui.localImageNote.classList.remove("error");
  ui.localImageNote.textContent = `Importing ${name}…`;
  syncImageControls();
  try {
    applyImageCatalog(await imageBridge.postMessage({ op: "importLocalFile", name }));
    ui.localImagePicker.hidden = true;
    ui.localImageSelect.replaceChildren();
    ui.localImageNote.textContent = `${name} imported and selected. The original remains in Files.`;
  } catch (error) {
    ui.localImageNote.textContent = `Import failed: ${error?.message || String(error)}`;
    ui.localImageNote.classList.add("error");
  } finally {
    imageBusy = false;
    syncImageControls();
    syncSnapshotControls();
  }
}

async function selectImage(id) {
  if (!imageBridge || bootPending || imageBusy || snapshotBusy || !imageStorageReady) return;
  disarmImageDelete();
  imageBusy = true;
  syncImageControls();
  try {
    await Promise.all([android4SettingsWrite, machineSettingsWrite]);
    applyImageCatalog(await imageBridge.postMessage({ op: "select", id }));
  } catch (error) {
    ui.imageSelect.value = selectedImageId || "";
    ui.imageNote.textContent = `Selection failed: ${error?.message || String(error)}`;
    ui.imageNote.classList.add("error");
  } finally {
    imageBusy = false;
    syncImageControls();
    syncSnapshotControls();
  }
}

async function deleteImage() {
  if (!imageBridge || bootPending || imageBusy || snapshotBusy || !imageStorageReady || !selectedImageId ||
      (scratchInfo.imageId === selectedImageId && scratchInfo.exists) ||
      (selectedImageId === currentBootImageId && emulator &&
       machineState !== "idle" && machineState !== "error")) return;
  if (!imageDeleteArmed) {
    imageDeleteArmed = true;
    ui.deleteImage.textContent = "Confirm remove";
    ui.imageNote.textContent = `Tap Confirm remove to delete ${selectedImage()?.name || "this image"}.`;
    imageDeleteTimer = setTimeout(() => {
      disarmImageDelete();
      syncImageControls();
    }, 10000);
    return;
  }
  const id = selectedImageId;
  disarmImageDelete();
  imageBusy = true;
  ui.imageNote.textContent = "Removing imported image…";
  syncImageControls();
  try {
    applyImageCatalog(await imageBridge.postMessage({ op: "delete", id }));
  } catch (error) {
    ui.imageNote.textContent = `Remove failed: ${error?.message || String(error)}`;
    ui.imageNote.classList.add("error");
  } finally {
    imageBusy = false;
    syncImageControls();
    syncSnapshotControls();
  }
}

function disarmDelete() {
  if (deleteTimer) clearTimeout(deleteTimer);
  deleteTimer = null;
  deleteArmed = false;
  ui.deleteState.textContent = "Delete";
}

function syncSnapshotControls() {
  ui.snapshotSection.hidden = !snapshotBridge;
  if (!snapshotBridge) return;
  const usable = emulatorReady && (machineState === "running" || machineState === "paused");
  const compatibleImage = selectedImageId === null && currentBootImageId === null &&
    selectedEngine === "standard" && currentBootEngine === "standard" &&
    selectedNetworkKey() === "off" && currentBootNetworkKey === "off";
  const unsupportedNote = "VM snapshots support the bundled demo with standard v86 and networking off only.";
  if (!snapshotBusy && !imageBusy) {
    if (!compatibleImage) {
      ui.snapshotNote.textContent = unsupportedNote;
    } else if (ui.snapshotNote.textContent === unsupportedNote) {
      ui.snapshotNote.textContent = snapshotInfo.exists
        ? `Saved session · ${formatSnapshotSize(snapshotInfo.size)}` : "No saved session yet.";
    }
  }
  ui.saveState.disabled = snapshotBusy || imageBusy || !snapshotStorageReady || !usable || !compatibleImage;
  ui.restoreState.disabled = snapshotBusy || imageBusy || !snapshotStorageReady || !usable || !snapshotInfo.exists || !compatibleImage;
  ui.deleteState.disabled = snapshotBusy || !snapshotStorageReady || !snapshotInfo.exists;
  ui.power.disabled = bootPending || snapshotBusy || imageBusy || machineState === "loading";
  ui.start.disabled = bootPending || snapshotBusy || imageBusy || machineState === "loading";
  ui.restart.disabled = bootPending || snapshotBusy || imageBusy || !usable;
  ui.command.disabled = snapshotBusy || machineState !== "running";
  ui.send.disabled = ui.command.disabled;
  ui.consoleInput.disabled = ui.command.disabled;
  ui.serialLineInput.disabled = ui.command.disabled;
  ui.serialLineSend.disabled = ui.command.disabled;
  ui.keyboard.disabled = ui.command.disabled;
  syncPointingControls();
  document.querySelectorAll(".key-button").forEach((button) => { button.disabled = ui.command.disabled; });
}

async function refreshSnapshotStatus() {
  if (!snapshotBridge) return;
  try {
    const status = await snapshotBridge.postMessage({ op: "status" });
    snapshotInfo = { exists: status?.exists === true, size: Number(status?.size) || 0 };
    snapshotStorageReady = true;
    ui.snapshotNote.classList.remove("error");
    ui.snapshotNote.textContent = snapshotInfo.exists
      ? `Saved session · ${formatSnapshotSize(snapshotInfo.size)}` : "No saved session yet.";
  } catch (error) {
    snapshotStorageReady = false;
    snapshotInfo = { exists: false, size: 0 };
    ui.snapshotNote.textContent = `Storage unavailable: ${error?.message || String(error)}`;
    ui.snapshotNote.classList.add("error");
  }
  syncSnapshotControls();
}

function chunkToBase64(bytes) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

async function saveSnapshot() {
  if (!snapshotBridge || snapshotBusy || imageBusy || !snapshotStorageReady || !emulatorReady || !emulator ||
      selectedImageId !== null || currentBootImageId !== null ||
      selectedEngine !== "standard" || currentBootEngine !== "standard" ||
      selectedNetworkKey() !== "off" || currentBootNetworkKey !== "off") return;
  disarmDelete();
  const wasRunning = machineState === "running";
  releaseMouseButton();
  snapshotBusy = true;
  syncInputAdapters();
  syncSnapshotControls();
  ui.snapshotNote.classList.remove("error");
  ui.snapshotNote.textContent = "Capturing guest memory…";
  let saved = false;
  let uploadStarted = false;
  try {
    if (wasRunning) await emulator.stop();
    const state = await emulator.save_state();
    const bytes = state instanceof ArrayBuffer
      ? new Uint8Array(state) : new Uint8Array(state.buffer, state.byteOffset, state.byteLength);
    await snapshotBridge.postMessage({ op: "begin", size: bytes.byteLength });
    uploadStarted = true;
    const chunkSize = 128 * 1024;
    const chunkCount = Math.ceil(bytes.byteLength / chunkSize);
    for (let index = 0; index < chunkCount; index++) {
      const chunk = bytes.subarray(index * chunkSize, Math.min((index + 1) * chunkSize, bytes.byteLength));
      await snapshotBridge.postMessage({ op: "chunk", index, data: chunkToBase64(chunk) });
      if (index % 8 === 0 || index + 1 === chunkCount) {
        ui.snapshotNote.textContent = `Saving ${Math.round((index + 1) / chunkCount * 100)}%…`;
      }
    }
    await snapshotBridge.postMessage({ op: "finish" });
    uploadStarted = false;
    snapshotInfo = { exists: true, size: bytes.byteLength };
    saved = true;
  } catch (error) {
    if (uploadStarted) {
      try { await snapshotBridge.postMessage({ op: "abort" }); }
      catch (abortError) { console.warn("Could not clear incomplete save", abortError); }
    }
    ui.snapshotNote.textContent = `Save failed: ${error?.message || String(error)}`;
    ui.snapshotNote.classList.add("error");
  } finally {
    if (wasRunning) {
      try { await emulator.run(); }
      catch (error) { ui.snapshotNote.textContent = `Saved state, but resume failed: ${error?.message || String(error)}`; ui.snapshotNote.classList.add("error"); }
    }
    snapshotBusy = false;
    syncInputAdapters();
    syncSnapshotControls();
    if (saved && !ui.snapshotNote.classList.contains("error")) {
      ui.snapshotNote.textContent = `Saved session · ${formatSnapshotSize(snapshotInfo.size)}`;
    }
  }
}

async function restoreSnapshot() {
  if (!snapshotBridge || snapshotBusy || imageBusy || !snapshotStorageReady || !snapshotInfo.exists || !emulatorReady || !emulator ||
      selectedImageId !== null || currentBootImageId !== null ||
      selectedEngine !== "standard" || currentBootEngine !== "standard" ||
      selectedNetworkKey() !== "off" || currentBootNetworkKey !== "off") return;
  disarmDelete();
  const wasRunning = machineState === "running";
  releaseMouseButton();
  snapshotBusy = true;
  syncInputAdapters();
  syncSnapshotControls();
  ui.snapshotNote.classList.remove("error");
  ui.snapshotNote.textContent = "Loading saved session…";
  let restored = false;
  try {
    const response = await fetch("/snapshot/current.bin", { cache: "no-store" });
    if (!response.ok) throw new Error(`Snapshot returned HTTP ${response.status}`);
    const state = await response.arrayBuffer();
    if (wasRunning) await emulator.stop();
    await emulator.restore_state(state);
    guestReady = true;
    await emulator.run();
    restored = true;
  } catch (error) {
    ui.snapshotNote.textContent = `Restore failed: ${error?.message || String(error)}`;
    ui.snapshotNote.classList.add("error");
  } finally {
    if (!restored && wasRunning) {
      try { await emulator.run(); } catch (error) { console.error("Could not resume VM after restore failure", error); }
    }
    snapshotBusy = false;
    syncInputAdapters();
    syncSnapshotControls();
    if (restored) ui.snapshotNote.textContent = `Restored session · ${formatSnapshotSize(snapshotInfo.size)}`;
  }
}

async function deleteSnapshot() {
  if (!snapshotBridge || snapshotBusy || !snapshotStorageReady || !snapshotInfo.exists) return;
  if (!deleteArmed) {
    deleteArmed = true;
    ui.deleteState.textContent = "Confirm";
    ui.snapshotNote.classList.remove("error");
    ui.snapshotNote.textContent = "Tap Confirm to delete this saved session.";
    deleteTimer = setTimeout(() => {
      disarmDelete();
      if (snapshotInfo.exists && !snapshotBusy) {
        ui.snapshotNote.textContent = `Saved session · ${formatSnapshotSize(snapshotInfo.size)}`;
      }
    }, 10000);
    return;
  }
  disarmDelete();
  snapshotBusy = true;
  syncSnapshotControls();
  try {
    await snapshotBridge.postMessage({ op: "clear" });
    snapshotInfo = { exists: false, size: 0 };
    ui.snapshotNote.classList.remove("error");
    ui.snapshotNote.textContent = "Saved session deleted.";
  } catch (error) {
    ui.snapshotNote.textContent = `Delete failed: ${error?.message || String(error)}`;
    ui.snapshotNote.classList.add("error");
  } finally {
    snapshotBusy = false;
    syncSnapshotControls();
  }
}

// v86 exposes keyboard methods publicly. Its public API has no mouse injection
// method, so this adapter is the only place that uses v86's version-coupled bus.
function mouseBus(name, payload) {
  if (!emulator?.bus?.send || snapshotBusy || machineState !== "running") return;
  emulator.bus.send(name, payload);
}
function sendMousePosition(clientX, clientY, dx = 0, dy = 0) {
  const rect = ui.screenContainer.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  if ((dx || dy) && currentBootEngine !== "virgl") mouseBus("mouse-delta", [dx, -dy]);
  mouseBus("mouse-absolute", [
    Math.max(0, Math.min(rect.width, clientX - rect.left)),
    Math.max(0, Math.min(rect.height, clientY - rect.top)), rect.width, rect.height,
  ]);
}
function mouseClick(left, right = false) {
  mouseBus("mouse-click", [left, false, right]);
}
function releaseMouseButton() {
  if (pointerGesture?.holdTimer) clearTimeout(pointerGesture.holdTimer);
  if (tapReleaseTimer) { clearTimeout(tapReleaseTimer); tapReleaseTimer = null; }
  pointerGesture = null;
  if (mouseButtonDown) { mouseClick(false); mouseButtonDown = false; }
}

function releaseGuestInput() {
  releaseMouseButton();
  directTouch.cancel();
}

function getActiveTouchDevice() {
  return android4MultiTouch?.ready ? android4MultiTouch : android4Touchkit;
}

function scheduleDebugMultitouchProbe(adapter) {
  if (!debugMultitouchProbeEnabled || debugMultitouchProbeClaimed || !adapter?.ready) return;
  debugMultitouchProbeClaimed = true;
  const token = ++debugMultitouchProbeToken;
  const contacts = (first, second) => [
    { id: 101, x: first, y: .3 }, { id: 202, x: second, y: .7 },
  ];
  const delayMs = 90000;
  debugMetricsBridge.postMessage({ event: "multitouch_probe_ready", delayMs });
  setTimeout(async () => {
    const valid = () => token === debugMultitouchProbeToken &&
      adapter === android4MultiTouch && adapter.ready && machineState === "running";
    if (!valid()) return;
    const step = (snapshot) => valid() && adapter.sendContacts(snapshot);
    const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
    try {
      if (!step(contacts(.25, .75))) return;
      await wait(300);
      if (!step(contacts(.3, .7))) return;
      await wait(300);
      if (!step([{ id: 202, x: .7, y: .7 }])) return;
      await wait(300);
      debugMetricsBridge.postMessage({ event: "multitouch_probe_sent" });
    } finally {
      if (adapter === android4MultiTouch && adapter.ready) adapter.release();
    }
  }, delayMs);
}

function canUsePointer() {
  return (!currentAndroid4Touchscreen || !getActiveTouchDevice()?.ready) &&
    !snapshotBusy && machineState === "running" &&
    viewMode === "screen" && !!emulator?.bus?.send;
}

function canUseTouch() {
  return currentAndroid4Touchscreen && !snapshotBusy && machineState === "running" &&
    viewMode === "screen" && getActiveTouchDevice()?.ready === true;
}

function syncPointingControls() {
  ui.pointer.hidden = currentAndroid4Touchscreen && getActiveTouchDevice()?.ready === true;
  ui.pointer.disabled = !canUsePointer();
  ui.touch.hidden = !currentAndroid4Touchscreen || getActiveTouchDevice()?.ready !== true;
  ui.touch.disabled = !canUseTouch();
  ui.rightClick.disabled = ui.pointer.disabled || interactionMode !== "pointer";
}

function activateTouchWhenReady() {
  if (!getActiveTouchDevice()?.ready) directTouch.cancel();
  if (!getActiveTouchDevice()?.ready && currentAndroid4Emugl && interactionMode === "touch") {
    setInteraction("pointer");
  }
  if (selectTouchWhenReady && canUseTouch()) {
    selectTouchWhenReady = false;
    setInteraction("touch");
  } else syncPointingControls();
}

const directTouch = new window.DirectTouchInput(ui.screenStage, ui.screenContainer.querySelector("canvas"),
  () => interactionMode === "touch" && ui.controls.hidden && canUseTouch() ? getActiveTouchDevice() : null,
  (wasTap) => { if (wasTap) checkGuestKeyboard(600, true); });
let suppressFullscreenZoneClickUntil = 0;
const fullscreenExitGesture = new window.ThreeFingerHoldGesture(
  browserFullscreen ? ui.screenStage : ui.fullscreenGestureZone,
  () => (fullscreen || androidEdition) && ui.controls.hidden,
  () => {
    suppressFullscreenZoneClickUntil = Date.now() + 1000;
    if (androidEdition) openControls();
    else setFullscreen(false);
  }, { consumeTouches: !browserFullscreen });
function clickMouseBriefly(left, right = false) {
  releaseMouseButton();
  mouseClick(left, right);
  // The legacy PS/2 and VMware adapters queue each button change. The
  // VirGL USB tablet does the same once configured by the guest.
  if (["standard", "virtio", "nv40"].includes(currentBootEngine) ||
      (usbTabletActive && !document.pointerLockElement)) {
    mouseClick(false);
    return;
  }
  mouseButtonDown = true;
  // Allow time for adapters without a confirmed button queue.
  tapReleaseTimer = setTimeout(() => {
    tapReleaseTimer = null;
    if (mouseButtonDown) { mouseClick(false); mouseButtonDown = false; }
  }, 150);
}
function pointerAvailable() {
  return interactionMode === "pointer" && canUsePointer();
}
function averageTouchY(touches) {
  return Array.from(touches).reduce((sum, touch) => sum + touch.clientY, 0) / touches.length;
}

const wheelStepPixels = 25;
const standardWheelStartPixels = 12;

ui.screenStage.addEventListener("touchstart", (event) => {
  if (!pointerAvailable()) return;
  event.preventDefault();
  suppressMouseUntil = Date.now() + 900;
  if (event.touches.length >= 2) {
    releaseMouseButton();
    pointerGesture = { kind: "multi", start: performance.now(), lastY: averageTouchY(event.touches), wheel: 0, moved: false };
    return;
  }
  const touch = event.touches[0];
  if (!touch) return;
  releaseMouseButton();
  sendMousePosition(touch.clientX, touch.clientY);
  const gesture = { kind: "single", id: touch.identifier, start: performance.now(),
    startX: touch.clientX, startY: touch.clientY, lastX: touch.clientX, lastY: touch.clientY, moved: false, holdTimer: null };
  gesture.holdTimer = setTimeout(() => {
    if (pointerGesture !== gesture || gesture.moved) return;
    mouseClick(true);
    mouseButtonDown = true;
  }, 450);
  pointerGesture = gesture;
}, { passive: false });

ui.screenStage.addEventListener("touchmove", (event) => {
  if (!pointerAvailable() || !pointerGesture) return;
  event.preventDefault();
  if (pointerGesture.kind === "multi") {
    const gesture = pointerGesture;
    const y = averageTouchY(event.touches);
    gesture.wheel += y - gesture.lastY;
    gesture.lastY = y;
    let step = currentBootEngine === "standard" && !gesture.moved ? standardWheelStartPixels : wheelStepPixels;
    while (Math.abs(gesture.wheel) >= step) {
      const direction = Math.sign(gesture.wheel);
      mouseBus("mouse-wheel", [direction, 0]);
      gesture.wheel -= direction * step;
      gesture.moved = true;
      step = wheelStepPixels;
    }
    return;
  }
  const touch = Array.from(event.touches).find((item) => item.identifier === pointerGesture.id);
  if (!touch) return;
  const dx = touch.clientX - pointerGesture.lastX;
  const dy = touch.clientY - pointerGesture.lastY;
  pointerGesture.lastX = touch.clientX;
  pointerGesture.lastY = touch.clientY;
  if (Math.hypot(touch.clientX - pointerGesture.startX, touch.clientY - pointerGesture.startY) > 7) {
    pointerGesture.moved = true;
    if (pointerGesture.holdTimer) clearTimeout(pointerGesture.holdTimer);
    pointerGesture.holdTimer = null;
  }
  sendMousePosition(touch.clientX, touch.clientY, dx, dy);
}, { passive: false });

ui.screenStage.addEventListener("touchend", (event) => {
  if (!pointerAvailable() || !pointerGesture) return;
  event.preventDefault();
  suppressMouseUntil = Date.now() + 900;
  const gesture = pointerGesture;
  if (gesture.kind === "multi") {
    if (event.touches.length === 0) {
      if (!gesture.moved && performance.now() - gesture.start < 600) {
        clickMouseBriefly(false, true);
      }
      pointerGesture = null;
    }
    return;
  }
  if (!Array.from(event.changedTouches).some((touch) => touch.identifier === gesture.id)) return;
  if (mouseButtonDown) releaseMouseButton();
  else {
    if (!gesture.moved && performance.now() - gesture.start < 600) {
      clickMouseBriefly(true);
    } else releaseMouseButton();
  }
}, { passive: false });
ui.screenStage.addEventListener("touchcancel", () => { releaseMouseButton(); }, { passive: false });

ui.screenStage.addEventListener("mousemove", (event) => {
  if (!pointerAvailable() || Date.now() < suppressMouseUntil) return;
  sendMousePosition(event.clientX, event.clientY, event.movementX || 0, event.movementY || 0);
});
ui.screenStage.addEventListener("mousedown", (event) => {
  if (!pointerAvailable() || Date.now() < suppressMouseUntil) return;
  sendMousePosition(event.clientX, event.clientY);
  if (event.button === 0) { mouseClick(true); mouseButtonDown = true; }
  if (event.button === 2) { mouseClick(false, true); mouseButtonDown = true; }
  event.preventDefault();
});
window.addEventListener("mouseup", (event) => {
  if (!pointerAvailable() || Date.now() < suppressMouseUntil) return;
  if (event.button === 0 || event.button === 2) releaseMouseButton();
});
ui.screenStage.addEventListener("contextmenu", (event) => {
  if (pointerAvailable() || (interactionMode === "touch" && canUseTouch())) event.preventDefault();
});
ui.screenStage.addEventListener("wheel", (event) => {
  if (!pointerAvailable()) return;
  mouseBus("mouse-wheel", [Math.sign(-event.deltaY), 0]);
  event.preventDefault();
}, { passive: false });
window.addEventListener("blur", releaseGuestInput);
function resumeGuestAudio() {
  const context = emulator?.speaker_adapter?.audio_context;
  if (machineState === "running" && (context?.state === "suspended" || context?.state === "interrupted")) {
    void context.resume().catch(() => {});
  }
}
document.addEventListener("pointerdown", resumeGuestAudio, { capture: true, passive: true });
document.addEventListener("touchstart", resumeGuestAudio, { capture: true, passive: true });
document.addEventListener("pointerup", resumeGuestAudio, { capture: true, passive: true });
document.addEventListener("keydown", resumeGuestAudio, { capture: true, passive: true });
if (browserHost) {
  window.V86PrepareWebUpdate = async () => {
    if (bootPending || imageBusy || scratchBusy || snapshotBusy || machineState === "loading") {
      throw new Error("Wait for the current operation to finish before updating.");
    }
    const vm = emulator;
    const resume = vm?.is_running();
    const restore = async () => {
      setBootPending(false);
      if (resume && !vm.is_running()) await vm.run();
    };
    setBootPending(true);
    try {
      if (resume) await vm.stop();
      await currentBootScratchBuffer?.writeQueue;
      if (currentBootScratchBuffer?.failed) throw new Error("Could not finish writing the guest disk.");
      await currentBootScratchBuffer?.flush();
    } catch (error) {
      await restore();
      throw error;
    }
    return restore;
  };
}
window.addEventListener("pagehide", () => { releaseGuestInput(); resetGuestKeyboard(); flushDebugSerialCapture(); });

ui.power.addEventListener("click", togglePower);
if (androidEdition) ui.start.addEventListener("click", () => void startAndroidEdition(true));
else ui.start.addEventListener("click", togglePower);
ui.restart.addEventListener("click", async () => {
  if (!emulator || bootPending || snapshotBusy || imageBusy ||
      (machineState !== "running" && machineState !== "paused")) return;
  if (perfPreview && androidEdition && selectedImageId !== currentBootImageId) {
    await startAndroidEdition();
    return;
  }
  if (androidShareBridge && (selectedAndroid4BootProfile() !== "standard" ||
      selectedGenericFilesDrive() || currentBootFilesDriveSelected)) {
    await boot(); return;
  }
  if (selectedImageId !== currentBootImageId || selectedEngine !== currentBootEngine ||
      selectedAndroid4BootProfile() !== currentAndroid4BootProfile ||
      (selectedAndroid4BootProfile() === "fullscreen" &&
        selectedAndroid4DisplayDetail() !== currentAndroid4DisplayDetail) ||
      ((guestGpuAvailable && selectedEngine === "standard" &&
        selectedAndroid4BootProfile() !== "standard" && ui.android4Emugl.checked
        ? true : selectedAndroid4Touchscreen()) !== currentAndroid4Touchscreen) ||
      (selectedAndroid4BootProfile() !== "standard" &&
        ui.android4SoftwareGl.checked !== currentAndroid4SoftwareGl) ||
      (guestGpuAvailable && selectedEngine === "standard" &&
        selectedAndroid4BootProfile() !== "standard" &&
        ui.android4Emugl.checked !== currentAndroid4Emugl) ||
      (currentAndroid4Emugl && ui.android4Emugl.checked &&
        gpuGeometryKey(selectedAndroid4GpuGeometry()) !== currentAndroid4GpuGeometry) ||
      (selectedAndroid4BootProfile() !== "standard" &&
        ui.android4LegacyJNI.checked !== currentAndroid4LegacyJNI) ||
      selectedGenericFilesDrive() !== currentBootFilesDriveSelected ||
      selectedNetworkKey() !== currentBootNetworkKey ||
      selectedScratchDisk() !== !!currentBootScratchDisk ||
      (selectedEngine === "standard" &&
        (!ui.standardWorker.checked && preferredAudioOutput) !== currentBootAudioOutput) ||
      selectedMemoryMiB() !== currentBootMemoryMiB ||
      selectedClockRate() !== currentBootClockRate ||
      (selectedEngine === "standard" && selectedAndroid4BootProfile() !== "standard" &&
        selectedAndroid4CpuMode() !== currentBootCpuMode) ||
      (selectedEngine === "virgl" &&
        (selectedCpuMode() !== currentBootCpuMode || selectedGpuLevel() !== currentBootGpuLevel))) {
    await boot(); return;
  }
  if (currentBootEngine === "virgl" &&
      ["recycle", "recycle96", "pausejit", "pauserdtsc", "pauserdtscdelayed"].includes(currentBootCpuMode)) {
    // The lifetime JIT guard survives a guest reset while its compiled pages
    // are discarded. A fresh VM restores the budget for this diagnostic mode.
    await boot(); return;
  }
  if (currentAndroid4Emugl) {
    // The guest broker and WebGL resources belong to one VM lifetime. A fresh
    // boot closes every stream and releases its buffers before reconnecting.
    await boot(); return;
  }
  releaseGuestInput();
  resetGuestKeyboard();
  guestReady = false;
  bootWatchToken++;
  setStatus("running", "Running", "Restarting Linux…");
  try {
    manualGuestRestart = true;
    try { emulator.restart(); }
    finally { manualGuestRestart = false; }
    if (!emulator.is_running()) await emulator.run();
    setStatus("running", "Running", "Linux restarted. Watch the display for boot status.");
    watchGuestBoot(emulator);
  } catch (error) { showError(`Could not restart Linux: ${error?.message || String(error)}`); }
  closeControls();
});
ui.send.addEventListener("click", sendText);
ui.serialLineForm.addEventListener("submit", (event) => {
  event.preventDefault();
  sendSerialLine();
});
ui.serialLineInput.addEventListener("keydown", (event) => event.stopPropagation());
ui.serialLineInput.addEventListener("keyup", (event) => event.stopPropagation());
ui.command.addEventListener("keydown", (event) => {
  if (event.key === "Enter") { event.preventDefault(); sendText(); }
  event.stopPropagation();
});
ui.command.addEventListener("keyup", (event) => event.stopPropagation());
ui.command.addEventListener("focus", syncInputAdapters);
ui.command.addEventListener("blur", syncInputAdapters);

function syncHideKeyboardButton() {
  ui.hideKeyboard.hidden = document.activeElement !== ui.consoleInput &&
    document.activeElement !== ui.serialLineInput;
}
ui.consoleInput.addEventListener("focus", () => { resetCapture(); syncHideKeyboardButton(); syncInputAdapters(); });
ui.consoleInput.addEventListener("blur", () => {
  syncHideKeyboardButton();
  syncInputAdapters();
});
ui.serialLineInput.addEventListener("focus", syncHideKeyboardButton);
ui.serialLineInput.addEventListener("blur", syncHideKeyboardButton);
ui.consoleInput.addEventListener("beforeinput", (event) => {
  if (event.isComposing || composing) return;
  if (event.inputType === "deleteContentBackward") { event.preventDefault(); sendSpecial("backspace"); resetCapture(); }
  if (event.inputType === "insertParagraph" || event.inputType === "insertLineBreak") { event.preventDefault(); sendSpecial("enter"); resetCapture(); }
  // iOS may queue several keyboard edits before an input handler resets the
  // hidden field. Consume normal text before insertion so no letters are lost.
  if ((event.inputType === "insertText" || event.inputType === "insertFromPaste") &&
      event.cancelable && event.data) {
    event.preventDefault();
    sendGuestText(event.data);
  }
});
ui.consoleInput.addEventListener("input", flushCapture);
ui.consoleInput.addEventListener("compositionstart", () => { composing = true; });
ui.consoleInput.addEventListener("compositionend", () => { composing = false; setTimeout(() => flushCapture(), 0); });
ui.consoleInput.addEventListener("keydown", (event) => {
  event.stopPropagation();
  if (composing) return;
  const special = { Enter: "enter", Backspace: "backspace", Tab: "tab", Escape: "esc", ArrowUp: "up", ArrowDown: "down" }[event.key];
  if (special) { event.preventDefault(); sendSpecial(special); resetCapture(); }
  else if (event.ctrlKey && event.key.toLowerCase() === "c") { event.preventDefault(); sendSpecial("ctrlc"); }
});
ui.consoleInput.addEventListener("keyup", (event) => event.stopPropagation());
ui.consoleInput.addEventListener("keypress", (event) => event.stopPropagation());

ui.screenStage.addEventListener("click", () => { if (interactionMode === "keyboard") focusConsoleInput(); });
ui.screenStage.addEventListener("touchstart", (event) => {
  if (interactionMode !== "keyboard" || event.touches.length !== 1) { keyboardTap = null; return; }
  const touch = event.touches[0];
  keyboardTap = { id: touch.identifier, x: touch.clientX, y: touch.clientY };
}, { passive: true });
ui.screenStage.addEventListener("touchmove", (event) => {
  if (!keyboardTap) return;
  const touch = Array.from(event.touches).find((item) => item.identifier === keyboardTap.id);
  if (!touch || Math.hypot(touch.clientX - keyboardTap.x, touch.clientY - keyboardTap.y) > 8) keyboardTap = null;
}, { passive: true });
ui.screenStage.addEventListener("touchend", (event) => {
  if (!keyboardTap || interactionMode !== "keyboard") return;
  if (Array.from(event.changedTouches).some((touch) => touch.identifier === keyboardTap.id)) focusConsoleInput();
  keyboardTap = null;
}, { passive: true });
ui.screenStage.addEventListener("touchcancel", () => { keyboardTap = null; }, { passive: true });
ui.terminal.addEventListener("click", focusConsoleInput);
ui.keyboard.addEventListener("click", () => { selectTouchWhenReady = false; setInteraction("keyboard", true); });
ui.pointer.addEventListener("click", () => setInteraction("pointer"));
ui.touch.addEventListener("click", () => setInteraction("touch"));
ui.hideKeyboard.addEventListener("click", () => {
  ui.consoleInput.blur();
  ui.serialLineInput.blur();
});
ui.saveState.addEventListener("click", saveSnapshot);
ui.restoreState.addEventListener("click", restoreSnapshot);
ui.deleteState.addEventListener("click", deleteSnapshot);
ui.importImage.addEventListener("click", pickImage);
ui.findLocalImage.addEventListener("click", listLocalImages);
ui.localImageSelect.addEventListener("change", syncImageControls);
ui.importLocalImage.addEventListener("click", importSelectedLocalImage);
ui.imageSelect.addEventListener("change", () => selectImage(ui.imageSelect.value || null));
ui.deleteImage.addEventListener("click", deleteImage);
ui.scratchCreate.addEventListener("click", createScratchDisk);
ui.scratchAdopt.addEventListener("click", adoptLegacyDisk);
ui.scratchAttach.addEventListener("change", () => {
  saveAndroid4Settings();
  saveMachineSettings();
  syncEngineControls();
  syncScratchControls();
});
ui.android4BootSelect.addEventListener("change", () => {
  ui.android4BootNote.classList.remove("error");
  saveAndroid4Settings();
  syncEngineControls();
  syncScratchControls();
});
ui.android4DetailSelect.addEventListener("change", () => { saveAndroid4Settings(); syncEngineControls(); });
ui.android4Touch.addEventListener("change", () => { saveAndroid4Settings(); syncEngineControls(); });
ui.android4SoftwareGl.addEventListener("change", () => { saveAndroid4Settings(); syncEngineControls(); });
ui.android4Emugl.addEventListener("change", () => {
  ui.android4EmuglNote.classList.remove("error");
  saveAndroid4Settings();
  syncEngineControls();
});
ui.android4EmuglResolution.addEventListener("change", () => {
  saveAndroid4Settings();
  syncEngineControls();
});
ui.android4LegacyJNI.addEventListener("change", () => {
  ui.android4LegacyJNINote.classList.remove("error");
  saveAndroid4Settings();
  syncEngineControls();
});
ui.android4Houdini.addEventListener("change", () => { saveAndroid4Settings(); syncEngineControls(); });
ui.filesDriveAttach.addEventListener("change", () => {
  saveGenericFilesDrive();
  syncEngineControls();
});
ui.engineSelect.addEventListener("change", () => {
  selectedEngine = ["standard", "virtio", "virgl", "nv40"].includes(ui.engineSelect.value)
    ? ui.engineSelect.value : "standard";
  saveMachineSettings();
  syncEngineControls();
  syncScratchControls();
  syncSnapshotControls();
});
ui.standardWorker.addEventListener("change", () => {
  syncEngineControls();
  syncSnapshotControls();
});
ui.audioOutput.addEventListener("change", () => {
  preferredAudioOutput = ui.audioOutput.checked;
  try {
    window.localStorage.setItem(audioOutputPreferenceKey, preferredAudioOutput ? "on" : "off");
    audioPreferenceSaveFailed = false;
  } catch (error) {
    audioPreferenceSaveFailed = true;
    console.warn("Could not save audio preference", error);
  }
  syncEngineControls();
});
ui.memorySelect.addEventListener("change", syncEngineControls);
ui.legacyMemorySelect.addEventListener("change", () => {
  saveAndroid4Settings();
  saveMachineSettings();
  syncEngineControls();
});
ui.cpuMode.addEventListener("change", () => {
  if (androidEdition && browserHost) saveAndroid4Settings();
  syncEngineControls();
});
ui.androidClock.addEventListener("change", syncEngineControls);
ui.gpuLevel.addEventListener("change", syncEngineControls);
ui.scanoutMode.addEventListener("change", () => {
  applyScanoutDiagnostic();
  if (currentBootEngine === "virgl") emulator?.screen_adapter?.invalidate?.();
  sampleDebugMetrics("scanout_upload_mode", { selectedScanoutMode: selectedScanoutMode() });
  syncEngineControls();
  syncDisplayPath();
});
for (const control of [ui.networkMode, ui.networkAdapter, ui.networkRelay]) {
  control.addEventListener(control === ui.networkRelay ? "input" : "change", () => {
    saveNetworkPreference();
    syncNetworkControls();
    syncSnapshotControls();
  });
}
ui.menu.addEventListener("click", () => { if (ui.controls.hidden) openControls(); else closeControls(); });
ui.fullscreen.addEventListener("click", () => setFullscreen(!fullscreen));
ui.fullscreenGestureZone.addEventListener("click", () => {
  if (!fullscreen || Date.now() < suppressFullscreenZoneClickUntil) return;
  openControls();
});
ui.fullscreenGestureZone.addEventListener("keydown", (event) => {
  if (!fullscreen) return;
  if (event.key === "Escape") { event.preventDefault(); setFullscreen(false); }
  else if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    openControls();
  }
});
if (browserFullscreen) document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || event.target.closest?.("input, textarea, select")) return;
  if (!ui.controls.hidden) closeControls();
  else if (androidEdition) openControls();
  else if (fullscreen) setFullscreen(false);
});
ui.fitDisplay.addEventListener("click", async () => {
  if (ui.fitDisplay.hidden || bootPending) return;
  ui.fitDisplay.hidden = true;
  await boot();
});
ui.closeControls.addEventListener("click", closeControls);
ui.screenTab.addEventListener("click", () => setMode("screen"));
ui.serialTab.addEventListener("click", () => setMode("serial"));
ui.rightClick.addEventListener("click", () => clickMouseBriefly(false, true));
document.querySelectorAll(".key-button").forEach((button) => {
  button.addEventListener("click", () => {
    sendSpecial(button.dataset.key);
    if (interactionMode === "keyboard" && !button.dataset.key.startsWith("altf")) focusConsoleInput();
  });
});
function gpuScreenSignature() {
  return [$("emugl_gpu_canvas"), $("virtio_gpu_canvas"), $("virtio_gpu_fallback_canvas")]
    .filter(Boolean)
    .map((canvas) => `${canvas.id}:${canvas.style.display}:${canvas.width}x${canvas.height}:${canvas.style.width}x${canvas.style.height}`)
    .join("|");
}
let lastGPUScreenSignature = "";
const gpuScreenObserver = new MutationObserver(() => {
  const signature = gpuScreenSignature();
  if (signature === lastGPUScreenSignature) return;
  lastGPUScreenSignature = signature;
  syncDisplayPath();
  requestAnimationFrame(updateScreenScale);
});
const screenResizeObserver = new ResizeObserver(() => {
  updateScreenScale();
  syncFitDisplayOffer();
});
const observedGPUScreens = new Set();
function trackGPUScreens() {
  const current = [$("emugl_gpu_canvas"), $("virtio_gpu_canvas"), $("virtio_gpu_fallback_canvas")].filter(Boolean);
  for (const canvas of observedGPUScreens) {
    if (!current.includes(canvas)) screenResizeObserver.unobserve(canvas);
  }
  observedGPUScreens.clear();
  gpuScreenObserver.disconnect();
  for (const canvas of current) {
    observedGPUScreens.add(canvas);
    screenResizeObserver.observe(canvas);
    gpuScreenObserver.observe(canvas, { attributes: true, attributeFilter: ["style", "width", "height"] });
  }
  lastGPUScreenSignature = gpuScreenSignature();
  syncDisplayPath();
  requestAnimationFrame(updateScreenScale);
}
new MutationObserver(trackGPUScreens).observe(ui.screenContainer, { childList: true });
screenResizeObserver.observe(ui.screenStage);
screenResizeObserver.observe(ui.screenContainer);
screenResizeObserver.observe(document.documentElement);
window.visualViewport?.addEventListener("resize", syncViewport);
window.addEventListener("resize", syncViewport);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { releaseGuestInput(); resetGuestKeyboard(); }
  resetSpeedSample();
});
syncViewport();
syncNetworkControls();
refreshSnapshotStatus();
const initialImageStatus = refreshImageStatus();
let androidEditionStarting = false;
async function startAndroidEdition(allowPicker = false) {
  if (androidEditionStarting) return;
  androidEditionStarting = true;
  ui.start.hidden = true;
  const heading = ui.placeholder.querySelector("strong");
  const detail = ui.placeholder.querySelector("span");
  try {
    if (!imageBridge || !scratchBridge) throw new Error("Browser storage is unavailable.");
    if (allowPicker && !selectedImage()) {
      detail.textContent = "Copying the KitKat ISO to this device…";
      await pickImage();
    }
    const image = selectedImage();
    if (!image) {
      detail.textContent = "Import the Android KitKat fastboot ISO once to start offline.";
      ui.start.textContent = "Import KitKat ISO";
      ui.start.hidden = false;
      return;
    }
    heading.textContent = "Starting Android";
    detail.textContent = "Opening saved Android data…";
    await refreshScratchStatus(image.id);
    if (!scratchInfo.exists) await createScratchDisk();
    if (!scratchStorageReady || !scratchInfo.prepared || scratchInfo.imageId !== image.id) {
      throw new Error(ui.scratchNote.textContent || "The saved Android disk is unavailable.");
    }
    selectedEngine = ui.engineSelect.value = "standard";
    ui.legacyMemorySelect.value = "512";
    ui.scratchAttach.checked = true;
    ui.android4BootSelect.value = "fullscreen";
    ui.android4Emugl.checked = true;
    ui.android4SoftwareGl.checked = false;
    ui.android4Houdini.checked = true;
    ui.android4LegacyJNI.checked = true;
    await boot();
    if (machineState === "idle") throw new Error(ui.message.textContent);
  } catch (error) {
    showError(error.message, { title: "Couldn't start Android" });
    if (!selectedImage()) ui.start.textContent = "Import KitKat ISO";
  } finally {
    androidEditionStarting = false;
  }
}
if (androidEdition) window.addEventListener("v86-offline-ready", () => {
  void initialImageStatus.then(() => startAndroidEdition());
}, { once: true });
if (debugAutobootSelected) {
  void (async () => {
    const deadline = performance.now() + 90000;
    while (performance.now() < deadline) {
      if (machineState !== "idle" || emulator) {
        debugMetricsBridge.postMessage({ event: "debug_autoboot_selected_skipped",
          time: Date.now(), state: machineState });
        return;
      }
      const image = selectedImage();
      // The disk status callback can also finish applying saved Android 4
      // settings, including the attach-disk and GPU choices.
      const diskStatusReady = !scratchBridge || image?.kind !== "iso" ||
        (scratchStorageReady && scratchInfo.imageId === image.id);
      if (image?.kind === "iso" && !usesPreparedGuestData(image) &&
          scratchEligible() && diskStatusReady && image.machineSettings?.attachDisk === true &&
          !scratchInfo.exists && !scratchBusy) {
        // The selected generic ISO explicitly asks for a disk. Create its
        // blank sparse disk through the same native bridge as the UI button.
        await createScratchDisk();
        continue;
      }
      const wantsDisk = image?.kind === "iso" && scratchEligible() &&
        ui.scratchAttach.checked;
      const diskReady = diskStatusReady && (!wantsDisk || scratchInfo.exists);
      if (imageStorageReady && image && diskReady &&
          !bootPending && !imageBusy && !scratchBusy && !snapshotBusy &&
          !ui.power.disabled) {
        const attachFilesDrive = debugFilesDriveEligible(image);
        if (attachFilesDrive && !wantsDisk) {
          showError("Attach this image's saved disk before using the debug Files drive.");
          debugMetricsBridge.postMessage({ event: "debug_autoboot_files_drive_no_disk",
            time: Date.now(), imageName: image.name });
          return;
        }
        debugAttachFilesDriveOnNextBoot = attachFilesDrive;
        debugMetricsBridge.postMessage({ event: "debug_autoboot_selected_triggered",
          time: Date.now(), imageName: image.name, attachDisk: wantsDisk,
          filesDrive: attachFilesDrive, gpuRendering: ui.android4Emugl.checked });
        ui.power.click();
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    ui.message.textContent = "Debug auto-start timed out waiting for the selected image and disk.";
    console.warn(ui.message.textContent);
    debugMetricsBridge.postMessage({ event: "debug_autoboot_selected_timeout",
      time: Date.now(), imageReady: imageStorageReady,
      imageSelected: !!selectedImage(), diskReady: scratchStorageReady &&
        scratchInfo.imageId === selectedImageId,
      state: machineState });
  })().catch(error => {
    debugMetricsBridge.postMessage({ event: "debug_autoboot_selected_error",
      time: Date.now(), reason: String(error) });
  });
}
if (debugFennecPageFaultLaunch && debugSerialBridge) {
  void (async () => {
    const claim = await debugSerialBridge.postMessage({
      op: "claimFennecProbe", session: "fennec-pagefault-probe",
    });
    if (claim?.claimed !== true) return;
    await initialImageStatus;
    const image = selectedImage();
    // Android 4's saved settings are completed when its attached disk status
    // arrives; wait for that before choosing the one-shot GPU boot.
    if (image && window.android4PerformanceBootAvailable(image)) {
      await refreshScratchStatus(image.id);
    }
    if (machineState === "idle" && image &&
        window.android4PerformanceBootAvailable(image) &&
        selectedEngine === "standard" &&
        selectedAndroid4BootProfile(image) !== "standard" &&
        ui.android4Emugl.checked && ui.scratchAttach.checked && scratchInfo.prepared) {
      await boot();
    } else {
      debugMetricsBridge.postMessage({ event: "page_fault_probe_boot_skipped",
        time: Date.now(), reason: "Saved Android 4 GPU image and disk are required" });
    }
  })().catch(error => console.warn("Could not start one-shot page-fault diagnostic", error));
}
if (window.V86_DEBUG_FENNEC_PROBE && debugSerialBridge) {
  void (async () => {
    const claim = await debugSerialBridge.postMessage({ op: "claimFennecProbe", session: "fennec-probe" });
    if (claim?.claimed !== true) return;
    debugFennecProbeClaimed = true;
    await initialImageStatus;
    const image = selectedImage();
    if (machineState === "idle" && image && window.android4PerformanceBootAvailable(image)) {
      await boot();
    }
  })().catch(error => console.warn("Could not start one-shot Fennec diagnostic", error));
}
if (window.V86_DEBUG_WALLPAPER_PROBE && debugSerialBridge) {
  void (async () => {
    const claim = await debugSerialBridge.postMessage({ op: "claimWallpaperProbe", session: "wallpaper-probe" });
    if (claim?.claimed !== true) return;
    debugWallpaperProbeClaimed = true;
    await initialImageStatus;
    const image = selectedImage();
    if (machineState === "idle" && image && window.android4PerformanceBootAvailable(image)) {
      await boot();
    }
  })().catch(error => console.warn("Could not start one-shot wallpaper diagnostic", error));
}
refreshScratchStatus();
publishNativeShell();

setInterval(() => {
  syncNetworkStatus();
  if (!emulator || machineState !== "running") return;
  if (currentBootEngine === "virgl") syncDisplayPath();
  try {
    const now = performance.now();
    const count = emulator.get_instruction_counter();
    if (lastInstructions !== null && now - lastSampleTime <= 5000) {
      const delta = (count - lastInstructions) >>> 0;
      const mips = delta / ((now - lastSampleTime) * 1000);
      lastMips = Number.isFinite(mips) ? mips : null;
      ui.speed.textContent = Number.isFinite(mips) ? `${mips.toFixed(1)} MIPS` : "— MIPS";
    }
    lastInstructions = count;
    lastSampleTime = now;
  } catch (error) { console.warn("Performance counter unavailable", error); }
}, 1000);
