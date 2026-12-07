"use strict";

(function(root) {
  function guestBootTuning({ lowRam = false, lean = false, virtioNet = false, ideSwap = false } = {}) {
    const properties = [
      ...(lowRam ? ["ro.config.low_ram=true"] : []),
      ...(lean ? [
        "ro.radio.noril=true",
        "ro.config.sync=no",
        "ro.sys.fw.bg_apps_limit=4",
        "hal.sensors=kbd",
        "persist.sys.root_access=3",
        "af.resampler.quality=2",
        "debug.sf.nobootanimation=1",
        "ro.zygote.disable_gl_preload=1",
        "config.disable_renderscript=1",
        "config.disable_bluetooth=1",
        "config.disable_location=1",
        "ro.lockscreen.disable.default=1",
      ] : []),
    ];
    const disableIdeSwap = (lowRam || lean) && !ideSwap;
    const awkRules = [
      ...(lean ? [
        '/^service (ril-daemon|drm|boota|deb)/{print;print "disabled";next}',
        '/class_start core/{p="setprop dalvik.vm.";b="\\nwrite /sys/block/";q="/queue/read_ahead_kb ";print p"heapstartsize 12m\\n"p"heapgrowthlimit 64m\\n"p"heapsize 192m\\n"p"heapmaxfree 8m\\n"p"dexopt-flags v=n,o=v"b"sr0"q"512"b"sda"q"256"}',
      ] : []),
      ...(disableIdeSwap ? ['/start (v86-emugl-swap|vs)$/{next}'] : []),
      ...(virtioNet ? ['$0 == "service v86-emugl-broker /v86emugl/emugl-broker" { print $0, vport; next }'] : []),
      "1",
    ].join(" ");
    return [
      "cd /android\n",
      properties.length ? `printf '%s\\n' "" ${properties.join(" ")}>>default.prop\n` : "",
      lean ? `{ mount -o remount,noatime,barrier=0,commit=60,noauto_da_alloc /android/data
rm -f sbin/adbd
if [ -d /proc/asound/card0 ];then s=1;echo 'PATH=/system/bin;m="alsa_amixer -c 0 set";alsa_ctl init 0;$m Master on;$m Master 100;$m PCM 100 unmute'>sb;else modprobe snd-dummy;fi
[ -e system/lib/arm/libhoudini.so ]&&h=1
f=system/framework/framework.jar;z(){ dd if=/dev/zero of=j bs=1 seek=$1 count=18 conv=notrunc;}
[ "\`dd if=$f bs=1 skip=3661835 count=7\`" = preload ]&&dd if=$f of=j bs=4096 skip=889 seek=889&&z 3644460&&z 3661799&&mount --bind j $f
for d in app priv-app;do mkdir 1$d 2$d;mount --bind system/$d 1$d;for f in 1$d/*;do n=\${f#*/};case $n in B[al]*|Calendar*|Cam*|Co*|De[sv]*|Di*|Em*|Exc*|Fu*|Gala*|Ho*|LI*|Liv*|M[am]*|MusicF*|On*|PacP*|P[hi]*|PrintSpooler*|Pro*|[QRUV]*|Shar*|S[op]*|TS*)continue;;esac;ln -s /$f 2$d/$n;done;mount --bind 2$d system/$d;done;} 2>/dev/null
` : "",
      virtioNet ? `modprobe virtio_net 2>/dev/null
v86_vport=/dev/vport1p1
for p in /sys/class/virtio-ports/vport*p1;do [ -e $p ]&&v86_vport=/dev/\${p##*/}&&break;done
` : "",
      lean || virtioNet || disableIdeSwap ? `awk ${virtioNet ? '-v vport="$v86_vport" ' : ""}'${awkRules}' init.rc>.r&&cat .r>init.rc${lean ? `&&awk -v s="$s" -v h="$h" '/init\\.sh/{if(s&&/sh$/)print "exec /system/bin/sh /sb";next}!h&&/enable_h/{print;print "disabled";next}1' init.x86.rc>.r&&cat .r>init.x86.rc` : ""};rm -f .r
` : "",
    ].join("");
  }

  const helperSector = 120603;
  const sectorSize = 2048;
  async function guestTuningPatch(readBytes, script) {
    const offset = helperSector * sectorSize;
    const original = await readBytes(offset, sectorSize);
    const helper = new TextEncoder().encode(script);
    if (original?.length !== sectorSize || original.some(byte => byte !== 0) ||
        helper.length > sectorSize || !script.endsWith("\n")) {
      throw new Error("Could not prepare the reserved KitKat performance helper sector.");
    }
    const bytes = new Uint8Array(sectorSize).fill(0x20);
    bytes.set(helper);
    return { offset, bytes };
  }

  root.android4GuestTuningPatch = guestTuningPatch;
  root.android4RunGuestTuning = `dd if=/dev/sr0 bs=${sectorSize} skip=${helperSector} count=1 2>/dev/null|sh\n`;
  root.android4GuestBootTuning = guestBootTuning;
  if (typeof module !== "undefined" && module.exports) module.exports = { guestBootTuning };
})(typeof window !== "undefined" ? window : globalThis);

;
"use strict";

const ANDROID4_TOUCH_INITRD_BYTES = 1365019;
const ANDROID4_TOUCH_INITRD_END = 48 * 2048 + ANDROID4_TOUCH_INITRD_BYTES;
const ANDROID4_TOUCH_PADDING_BYTES = 715 * 2048 - ANDROID4_TOUCH_INITRD_END;
const ANDROID4_HOUDINI_HELPER_SECTOR = 120600;
const ANDROID4_HOUDINI_HELPER_SECTORS = 2;
const ANDROID4_HOUDINI_HELPER_BYTES = 3551;
const ANDROID4_HOUDINI_HELPER_SHA256 = "c31b4fd0a68ae68423a851eb0ad71e212863d985594b5c7842abb1d3a8a78ffb";
const ANDROID4_SOFTWARE_OPENGL_HELPER_SECTOR = 120602;
const ANDROID4_TOUCH_INITRD_RECORDS = [
  {
    offset: 59754,
    hex: "7e0030000000000000301bd414000014d41b720904030402f0000000010000010a696e697472642e696d670052520501894e4d0f0100696e697472642e696d6750582401b4810000000081b40100000000000001e8030000000003e8e8030000000003e854461a010e720904030402f072081702011ef0720904030402f0",
  },
  {
    offset: 63608,
    hex: "360030000000000000301bd414000014d41b720904030402f000000001000001140069006e0069007400720064002e0069006d006700",
  },
];

const ANDROID4_IME_INSTALL = (swap) => `cat >/android/v86-ime <<'V86_IME_SCRIPT'
${swap ? "/system/xbin/swapon /dev/block/sda2\n" : ""}port=/dev/ttyS1
/system/xbin/stty -F "$port" 115200 raw -echo || exit 1
exec 3<>"$port" || exit 1
while IFS= read -r request <&3; do
    case "$request" in K*) id=\${request#K} ;; *) continue ;; esac
    case "$id" in ''|*[!0-9]*) continue ;; esac
    shown=0
    /system/bin/dumpsys input_method | /system/xbin/grep -q 'mShowRequested=true .*mInputShown=true' && shown=1
    printf 'K%s=%s\\n' "$id" "$shown" >&3
done
V86_IME_SCRIPT
cat >>/android/init.rc <<'V86_IME_SERVICE'

service v86-ime /system/bin/sh /v86-ime
    class main
    disabled
    oneshot

on property:sys.boot_completed=1
    start v86-ime
V86_IME_SERVICE
`;

const ANDROID4_TOUCH_CONFIG = `    dir=/android/data/system/devices/idc
    file="$dir/touchkitPS_2_eGalax_Touchscreen.idc"
    [ -e "$file" ] || [ -L "$file" ] || {
        mkdir -p "$dir" || return
        cat > "$file" <<'V86_TOUCH_IDC'
touch.deviceType = touchScreen
touch.orientationAware = 1
device.internal = 1
V86_TOUCH_IDC
    }
`;

// Installd migrates the old shared-storage layout on the first boot. Mount
// after Android has the final user 0 path so that migration cannot move it.
const ANDROID4_SHARE_INSTALL = `case "$V86SHARE" in sda|sdb)
cat >/android/v86-share <<'V86_SHARE_SCRIPT'
disk=/dev/block/$1
[ -b "$disk" ] || exit
share_dir=/data
for part in media 0 Download 'V86 Share'; do
    share_dir="$share_dir/$part"
    [ ! -L "$share_dir" ] || exit
    if [ ! -d "$share_dir" ]; then
        mkdir "$share_dir" && chown 1023:1023 "$share_dir" && chmod 0775 "$share_dir" || exit
    fi
done
[ -z "$(/system/xbin/busybox ls -A "$share_dir")" ] || exit
/system/xbin/busybox mount -t vfat -o ro,nodev,nosuid,noexec,utf8,uid=1023,gid=1023,fmask=0133,dmask=0022 "$disk" "$share_dir"
V86_SHARE_SCRIPT
cat >>/android/init.rc <<V86_SHARE_SERVICE

service v86-share /system/bin/sh /v86-share $V86SHARE
    class late_start
    disabled
    oneshot

on property:sys.boot_completed=1
    start v86-share
V86_SHARE_SERVICE
;; esac
`;

// Android init replaces the early /dev/sda2 node with /dev/block/sda2.
// The prepared disk's swap service runs after framework boot. Reuse the last
// existing boot-completed action when another helper already created one.
function android4SwapInitScript(reuseBootAction) {
  const action = reuseBootAction ? "    start vs\n" :
    "on property:sys.boot_completed=1\n    start vs\n";
  return `cat >>/android/init.rc <<'V86_SWAP_SERVICE'
${action}
service vs /system/xbin/swapon /dev/block/sda2
    disabled
    oneshot
V86_SWAP_SERVICE
`;
}

// Zygote normally preloads the boot renderer into every app. Keep the boot
// renderer for SurfaceFlinger, then let later apps select Mesa's software EGL.
// This property is written before Android init reads default.prop; the second
// property changes only after the framework has completed its first boot.
const ANDROID4_SOFTWARE_OPENGL_HELPER = `#!/bin/sh
set -eu
root=/android
grep -qx 'ro.zygote.disable_gl_preload=1' "$root/default.prop" ||
    printf '\\nro.zygote.disable_gl_preload=1\\n' >>"$root/default.prop"
cat >"$root/v86-app-gl" <<'V86_APP_GL_SCRIPT'
#!/system/bin/sh
setprop debug.egl.hw 1
V86_APP_GL_SCRIPT
if ! grep -q '^service v86-app-gl ' "$root/init.rc"; then
cat >>"$root/init.rc" <<'V86_APP_GL_SERVICE'

service v86-app-gl /system/bin/sh /v86-app-gl
    class late_start
    disabled
    oneshot

on property:sys.boot_completed=1
    start v86-app-gl
V86_APP_GL_SERVICE
fi
`;

// The original init sources /scripts/* before mounting /data and calls
// post_detect after the mount, before switch_root. KitKat exposes /data/media/0
// as /sdcard through its media_rw FUSE service.
function android4TouchInitScript({ keyboard, touch, share, swap, houdini, softwareOpenGL, fixAbi, dalvikFast, guestTuning }) {
  // This ISO reports its primary ABI as "none". PackageManager then rejects
  // even native x86 APKs. Set x86 before optional Houdini setup so an absent
  // donor archive cannot also prevent x86 installs. Suppress the stock ARM
  // fallback until the optional translator has actually mounted.
  const abi = fixAbi ?
    `printf '\\nro.product.cpu.abi=x86\\n${houdini ? "" : "ro.product.cpu.abi2=none\\n"}' >>/android/default.prop\n` : "";
  const armHelper = houdini ?
    `dd if=/dev/sr0 bs=2048 skip=${ANDROID4_HOUDINI_HELPER_SECTOR} count=${ANDROID4_HOUDINI_HELPER_SECTORS} 2>/dev/null|sh\n` : "";
  const armAbi = houdini && fixAbi ?
    "if awk '$2==\"/android/system/lib/arm\" { mounted=1 } END { exit !mounted }' /proc/mounts; then v86_arm_abi=armeabi-v7a; else v86_arm_abi=none; fi\nprintf '\\nro.product.cpu.abi2=%s\\n' \"$v86_arm_abi\" >>/android/default.prop\n" : "";
  const glHelper = softwareOpenGL ?
    `dd if=/dev/sr0 bs=2048 skip=${ANDROID4_SOFTWARE_OPENGL_HELPER_SECTOR} count=1 2>/dev/null|sh\n` : "";
  const dalvik = dalvikFast ?
    `printf '\ndalvik.vm.execution-mode=int:fast\n' >>/android/default.prop
` : "";
  return `post_detect()
{
${abi}${dalvik}${guestTuning ? window.android4RunGuestTuning : ""}${armHelper}${armAbi}${glHelper}${share ? ANDROID4_SHARE_INSTALL : ""}${touch ? ANDROID4_TOUCH_CONFIG : ""}${keyboard ? ANDROID4_IME_INSTALL(swap) : ""}${swap && !keyboard ? android4SwapInitScript(share || softwareOpenGL) : ""}}
`;
}

async function android4TouchInitramfsSuffix(options) {
  const encoder = new TextEncoder();
  const align = (length) => (length + 3) & ~3;
  const entry = (inode, mode, name, data) => {
    const nameBytes = encoder.encode(name + "\0");
    const fields = [inode, mode, 0, 0, 1, 0, data.length, 0, 0, 0, 0, nameBytes.length, 0];
    const header = encoder.encode("070701" + fields.map(value => value.toString(16).padStart(8, "0")).join(""));
    const dataOffset = align(header.length + nameBytes.length);
    const bytes = new Uint8Array(dataOffset + align(data.length));
    bytes.set(header);
    bytes.set(nameBytes, header.length);
    bytes.set(data, dataOffset);
    return bytes;
  };
  const script = entry(1, 0o100644, "scripts/9-v86-touch", encoder.encode(android4TouchInitScript(options)));
  const trailer = entry(0, 0, "TRAILER!!!", new Uint8Array(0));
  let archive = new Uint8Array(script.length + trailer.length);
  archive.set(script);
  archive.set(trailer, script.length);
  if (options.keyboard || options.share || options.houdini || options.softwareOpenGL || options.dalvikFast || options.guestTuning) {
    // Compress the combined hook to fit beside the original initramfs within
    // the last ISO sector. Linux unpacks both archive members at boot.
    const compressed = new Blob([archive]).stream().pipeThrough(new CompressionStream("gzip"));
    archive = new Uint8Array(await new Response(compressed).arrayBuffer());
  }
  const padding = align(ANDROID4_TOUCH_INITRD_BYTES) - ANDROID4_TOUCH_INITRD_BYTES;
  const suffix = new Uint8Array(padding + archive.length);
  suffix.set(archive, padding);
  return suffix;
}

async function android4HoudiniHelperPatch(readBytes) {
  const offset = ANDROID4_HOUDINI_HELPER_SECTOR * 2048;
  const length = ANDROID4_HOUDINI_HELPER_SECTORS * 2048;
  const original = await readBytes(offset, length);
  if (original?.length !== length || original.some(byte => byte !== 0)) {
    throw new Error("Android ARM compatibility could not verify the reserved ISO sectors.");
  }
  const response = await fetch("/GQTDH0WWKXK1/android4-houdini.sh");
  if (!response.ok) throw new Error("Android ARM compatibility could not load its bundled boot helper.");
  const helper = new Uint8Array(await response.arrayBuffer());
  if (helper.length !== ANDROID4_HOUDINI_HELPER_BYTES || helper.at(-1) !== 0x0a) {
    throw new Error("Android ARM compatibility could not verify its bundled boot helper.");
  }
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest("SHA-256", helper);
    const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    if (hash !== ANDROID4_HOUDINI_HELPER_SHA256) {
      throw new Error("Android ARM compatibility could not verify its bundled boot helper.");
    }
  }
  // The helper exits before the sector padding. Pad with shell whitespace.
  const bytes = new Uint8Array(length).fill(0x20);
  bytes.set(helper);
  return { offset, bytes };
}

async function android4SoftwareOpenGLHelperPatch(readBytes) {
  const offset = ANDROID4_SOFTWARE_OPENGL_HELPER_SECTOR * 2048;
  const original = await readBytes(offset, 2048);
  if (original?.length !== 2048 || original.some(byte => byte !== 0)) {
    throw new Error("Android software OpenGL could not verify the reserved ISO sector.");
  }
  const helper = new TextEncoder().encode(ANDROID4_SOFTWARE_OPENGL_HELPER);
  if (helper.length > 2048) throw new Error("Android software OpenGL helper exceeds its reserved ISO sector.");
  const bytes = new Uint8Array(2048).fill(0x20);
  bytes.set(helper);
  return { offset, bytes };
}

async function prepareAndroid4TouchGuestPatches(readBytes, {
  keyboard = false, touch = true, share = false, swap = false, houdini = false,
  softwareOpenGL = false, fixAbi = false, dalvikFast = false, guestTuning = "",
} = {}) {
  const matches = (actual, expected) => actual?.length === expected.length &&
    expected.every((byte, index) => actual[index] === byte);
  // Both directory entries pin the original extent and file size. Validate
  // its gzip CRC32/ISIZE footer and the entire unused end of its final sector.
  const footer = Uint8Array.of(0xb8, 0x43, 0xaf, 0x7d, 0x00, 0x52, 0x2a, 0x00);
  const [tail, ...validRecords] = await Promise.all([
    readBytes(ANDROID4_TOUCH_INITRD_END - footer.length, footer.length + ANDROID4_TOUCH_PADDING_BYTES),
    ...ANDROID4_TOUCH_INITRD_RECORDS.map(async ({ offset, hex }) => {
      const expected = Uint8Array.from(hex.match(/../g), byte => Number.parseInt(byte, 16));
      return matches(await readBytes(offset, expected.length), expected);
    }),
  ]);
  if (!validRecords.every(Boolean) || tail?.length !== footer.length + ANDROID4_TOUCH_PADDING_BYTES ||
      !matches(tail.subarray(0, footer.length), footer) || tail.subarray(footer.length).some(byte => byte !== 0)) {
    throw new Error("Android touch could not verify the original ISO initramfs and its padding.");
  }

  const [suffix, armHelper, glHelper, perfHelper] = await Promise.all([
    android4TouchInitramfsSuffix({ keyboard, touch, share, swap, houdini, softwareOpenGL, fixAbi, dalvikFast, guestTuning }),
    houdini ? android4HoudiniHelperPatch(readBytes) : null,
    softwareOpenGL ? android4SoftwareOpenGLHelperPatch(readBytes) : null,
    guestTuning ? window.android4GuestTuningPatch(readBytes, guestTuning) : null,
  ]);
  if (suffix.length > ANDROID4_TOUCH_PADDING_BYTES) throw new Error("Android touch initramfs exceeds the reserved ISO sector.");
  const lengths = new Uint8Array(8);
  const fields = new DataView(lengths.buffer);
  const initrdSize = ANDROID4_TOUCH_INITRD_BYTES + suffix.length;
  fields.setUint32(0, initrdSize, true);
  fields.setUint32(4, initrdSize, false);
  return [
    ...ANDROID4_TOUCH_INITRD_RECORDS.map(({ offset }) => ({ offset: offset + 10, bytes: lengths })),
    { offset: ANDROID4_TOUCH_INITRD_END, bytes: suffix },
    ...(armHelper ? [armHelper] : []),
    ...(glHelper ? [glHelper] : []),
    ...(perfHelper ? [perfHelper] : []),
  ];
}

window.prepareAndroid4TouchGuestPatches = prepareAndroid4TouchGuestPatches;
window.android4ShareInitSnippet = ANDROID4_SHARE_INSTALL;

;
"use strict";

const ANDROID4_ISO_BYTES = 247463936;
const ANDROID4_LZO_ISO_BYTES = 507539456;
const ANDROID4_CONFIG_OFFSET = 120500 * 2048;
const ANDROID4_CONFIG_BYTES = 1138;
const ANDROID4_CONFIG_SHA256 = "df7c399604f73f59255164b9863e70a73ec1f11b2685f1940db90d0045301e30";
const ANDROID4_BOOT_HOTSET_SCHEMA = "v86-iso-boot-hotset-v1";
const ANDROID4_BOOT_TRACE_SCHEMA = "v86-iso-window-trace-v1";
const ANDROID4_MAX_HOTSET_BYTES = 32 * 1024 * 1024;
const ANDROID4_BOOT_HOTSET_SHA256 = new Set([
  "34dd4fc30b29297f57c24257848be20a836d02264a2bb3948bcbb159f2e2e599",
]);
// The verified fastboot ISO differs from the CheckJNI-off compatibility ISO
// by only these six bytes in one compressed SquashFS block. Native code pins
// the full source ISO SHA-256 before this overlay may be enabled.
const ANDROID4_LEGACY_JNI_PATCHES = [
  { offset: 296868448, expected: [0x05], bytes: [0x07] },
  { offset: 296868457, expected: [0x58, 0x37, 0x28, 0xd3, 0x00],
    bytes: [0x3d, 0x30, 0x29, 0xff, 0x02] },
];
const ANDROID4_CONFIG = `default vesamenu.c32
timeout 600

menu background android-x86.png
menu title Android-x86 Live & Installation CD 2014-09-04
menu color border 0 #ffffffff #00000000
menu color sel 7 #ffffff00 #ff000000
menu color title 0 #ffffffff #00000000
menu color tabmsg 0 #ffffffff #00000000
menu color unsel 0 #ffffffff #00000000
menu color hotsel 0 #ffffff00 #ff000000
menu color hotkey 7 #ffffff00 #00000000

label livem
	menu label Live CD - ^Run Android-x86 without installation
	kernel /kernel
	append initrd=/initrd.img root=/dev/ram0 androidboot.hardware=android_x86 video=-16 quiet SRC= DATA=

label vesa
	menu label Live CD - ^VESA mode
	kernel /kernel
	append initrd=/initrd.img root=/dev/ram0 androidboot.hardware=android_x86 video=-16 quiet nomodeset vga=788 SRC= DATA=

label debug
	menu label Live CD - ^Debug mode
	kernel /kernel
	append initrd=/initrd.img root=/dev/ram0 androidboot.hardware=android_x86 video=-16 vga=788 DEBUG=2 SRC= DATA=

label install
	menu label Installation - ^Install Android-x86 to harddisk
	kernel /kernel
	append initrd=/initrd.img root=/dev/ram0 androidboot.hardware=android_x86 video=-16 INSTALL=1 DEBUG=
`;

// ISO9660 and Joliet directory records for the same isolinux.cfg extent.
const ANDROID4_CONFIG_RECORDS = [
  {
    offset: 62156,
    hex: "8200b4d601000001d6b47204000000000472720904030402f0000000010000010c69736f6c696e75782e6366670052520501894e4d11010069736f6c696e75782e63666750582401b4810000000081b40100000000000001e8030000000003e8e8030000000003e854461a010e720904030402f0720904030402f0720904030402f0",
  },
  {
    offset: 65828,
    hex: "3a00b4d601000001d6b47204000000000472720904030402f0000000010000011800690073006f006c0069006e00750078002e00630066006700",
  },
];

function android4PerformanceBootAvailable(image) {
  return image?.kind === "iso" &&
    (image.size === ANDROID4_ISO_BYTES || image.size === ANDROID4_LZO_ISO_BYTES);
}

// Imported CD-ROMs are read repeatedly in small sectors during Android boot.
// Keep a small, bounded LRU of range responses instead of making a WebKit
// scheme request for every sector. The guest can only read from this buffer.
class BoundedImportedImageBuffer {
  #android4BootAvailable;
  #bootPatches = [];
  #bootPreflight = null;

  constructor(image, windowSize = 512 * 1024, cacheBytes = 64 * 1024 * 1024,
    { traceWindows = false } = {}) {
    this.#android4BootAvailable = android4PerformanceBootAvailable(image);
    this.name = image.name;
    this.url = image.url;
    this.file = image.file;
    this.byteLength = image.size;
    this.windowSize = windowSize;
    this.cacheByteBudget = Math.max(windowSize, cacheBytes);
    this.maxWindows = Math.max(1, Math.floor(cacheBytes / windowSize));
    this.windows = new Map();
    this.hotsetWindows = new Map();
    this.inFlight = new Map();
    this.windowTrace = traceWindows ? new Map() : null;
    this.traceSequence = 0;
    this.destroyed = false;
    this.onload = undefined;
    this.stats = {
      readCalls: 0, readBytes: 0, cacheHits: 0, cacheMisses: 0,
      rangeRequests: 0, rangeBytes: 0, rangeWaitMs: 0, maxRangeWaitMs: 0,
      readWaitMs: 0, maxReadWaitMs: 0,
      hotsetHits: 0, hotsetBytes: 0, hotsetWindows: 0,
    };
  }

  load() { queueMicrotask(() => this.onload?.(Object.create(null))); }

  async enableAndroid4PerformanceBoot({ persistData = false, portrait = false, touch = false, keyboard = false,
    geometry, shareDevice = null, houdini = false, softwareOpenGL = false,
    legacyJNI = false, serialConsole = false, fixAbi = false, dalvikFast = false, guestTuning = "" } = {}) {
    if (this.destroyed) throw new Error("The ISO was closed before Android fast boot could start.");
    if (!this.#android4BootAvailable) {
      throw new Error("Android fast boot requires a verified Android-x86 4.4-r1 no-SSE3 ISO.");
    }
    if (shareDevice !== null && shareDevice !== "sda" && shareDevice !== "sdb") {
      throw new Error("Invalid Android Share disk slot.");
    }
    if (typeof houdini !== "boolean") throw new Error("Invalid Android ARM compatibility option.");
    if (typeof softwareOpenGL !== "boolean") throw new Error("Invalid Android software OpenGL option.");
    if (typeof legacyJNI !== "boolean") throw new Error("Invalid Android legacy app compatibility option.");
    if (typeof fixAbi !== "boolean") throw new Error("Invalid Android CPU ABI option.");
    if (legacyJNI && this.byteLength !== ANDROID4_LZO_ISO_BYTES) {
      throw new Error("Legacy app compatibility requires the verified Android 4 fastboot ISO.");
    }
    if (houdini && persistData !== true) throw new Error("Android ARM compatibility requires a prepared data disk.");
    if (houdini && shareDevice === "sda") throw new Error("Android ARM compatibility reserves sda for its data disk.");
    let videoMode = portrait ? "384x780" : "640x480";
    if (geometry !== undefined) {
      if (!portrait) throw new Error("Custom Android boot geometry requires portrait mode.");
      const { width, height } = window.android4PortraitGeometry(geometry);
      videoMode = `${width}x${height}`;
    }
    if (this.#bootPreflight && (this.#bootPreflight.persistData !== persistData ||
        this.#bootPreflight.videoMode !== videoMode || this.#bootPreflight.touch !== touch ||
        this.#bootPreflight.keyboard !== keyboard || this.#bootPreflight.shareDevice !== shareDevice ||
        this.#bootPreflight.houdini !== houdini || this.#bootPreflight.softwareOpenGL !== softwareOpenGL ||
        this.#bootPreflight.legacyJNI !== legacyJNI ||
        this.#bootPreflight.serialConsole !== serialConsole || this.#bootPreflight.fixAbi !== fixAbi ||
        this.#bootPreflight.dalvikFast !== dalvikFast || this.#bootPreflight.guestTuning !== guestTuning)) {
      throw new Error("Android fast boot options cannot change after preparation starts.");
    }
    const preflight = this.#bootPreflight ??= {
      persistData, videoMode, touch, keyboard, shareDevice, houdini, softwareOpenGL, legacyJNI,
      serialConsole, fixAbi, dalvikFast, guestTuning,
      preparation: this.#prepareAndroid4BootPatches({ persistData, videoMode, touch, keyboard, shareDevice,
        houdini, softwareOpenGL, legacyJNI, serialConsole, fixAbi, dalvikFast, guestTuning }),
    };
    try {
      await preflight.preparation;
    } catch (error) {
      if (this.#bootPreflight === preflight) this.#bootPreflight = null;
      throw error;
    }
  }

  async #prepareAndroid4BootPatches({ persistData, videoMode, touch, keyboard, shareDevice,
    houdini, softwareOpenGL, legacyJNI, serialConsole, fixAbi, dalvikFast, guestTuning }) {
    const readRecord = async ({ offset, hex }) => {
      const expected = Uint8Array.from(hex.match(/../g), (byte) => Number.parseInt(byte, 16));
      const actual = await this.#readBytes(offset, expected.length);
      return actual.every((byte, index) => byte === expected[index]);
    };
    const [sector, ...validRecords] = await Promise.all([
      this.#readBytes(ANDROID4_CONFIG_OFFSET, 2048),
      ...ANDROID4_CONFIG_RECORDS.map(readRecord),
    ]);
    const encoder = new TextEncoder();
    const expectedConfig = encoder.encode(ANDROID4_CONFIG);
    const config = sector.subarray(0, ANDROID4_CONFIG_BYTES);
    if (!validRecords.every(Boolean) || expectedConfig.length !== config.length ||
        !config.every((byte, index) => byte === expectedConfig[index]) ||
        sector.subarray(config.length).some((byte) => byte !== 0)) {
      throw new Error("Android fast boot could not verify the original ISO boot menu.");
    }
    // Custom WebKit schemes can lack SubtleCrypto. The full byte check above
    // verifies the same pinned file independently of WebCrypto availability.
    if (globalThis.crypto?.subtle) {
      const digest = await globalThis.crypto.subtle.digest("SHA-256", config);
      const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
      if (hash !== ANDROID4_CONFIG_SHA256) {
        throw new Error("Android fast boot could not verify the original ISO boot menu.");
      }
    }
    const guestPatches = persistData || touch || shareDevice || houdini || softwareOpenGL || fixAbi || dalvikFast || guestTuning ?
      await window.prepareAndroid4TouchGuestPatches(this.#readBytes.bind(this), {
        touch, keyboard, share: shareDevice !== null, swap: persistData, houdini, softwareOpenGL,
        fixAbi, dalvikFast, guestTuning,
    }) : [];
    const legacyJNIPatches = legacyJNI ? await this.#prepareLegacyJNIPatches() : [];
    if (this.destroyed) throw new Error("The ISO was closed before Android fast boot could start.");

    const dataDevice = persistData === true ? "/dev/sda1" : "";
    const fastKernel = guestTuning ? " ROOT=/dev/sr0 lpj=5000000 pnpbios=off" : "";
    const shareOption = shareDevice ? ` V86SHARE=${shareDevice}` : "";
    const consoleOption = serialConsole ? " console=ttyS0,115200n8 androidboot.console=ttyS0" : "";
    const menu = encoder.encode(ANDROID4_CONFIG.replace("default vesamenu.c32\ntimeout 600\n", "default livem\nprompt 0\n")
      .replace("quiet SRC= DATA=\n", `quiet SRC= DATA=${dataDevice} UVESA_MODE=${videoMode}${fastKernel}${shareOption}${consoleOption}\n`));
    const menuSector = new Uint8Array(sector.length);
    menuSector.set(menu);
    const lengths = new Uint8Array(8);
    const fields = new DataView(lengths.buffer);
    fields.setUint32(0, menu.length, true);
    fields.setUint32(4, menu.length, false);
    this.#bootPatches = [
      ...ANDROID4_CONFIG_RECORDS.map(({ offset }) => ({ offset: offset + 10, bytes: lengths })),
      { offset: ANDROID4_CONFIG_OFFSET, bytes: menuSector },
      ...guestPatches,
      ...legacyJNIPatches,
    ];
    for (const cache of [this.windows, this.hotsetWindows]) {
      for (const [index, bytes] of cache) this.#applyBootPatches(index * this.windowSize, bytes);
    }
  }

  async #prepareLegacyJNIPatches() {
    const patches = [];
    for (const patch of ANDROID4_LEGACY_JNI_PATCHES) {
      const actual = await this.#readBytes(patch.offset, patch.expected.length);
      if (!patch.expected.every((byte, index) => actual[index] === byte)) {
        throw new Error("Legacy app compatibility could not verify the Android 4 ISO bytes.");
      }
      patches.push({ offset: patch.offset, bytes: Uint8Array.from(patch.bytes) });
    }
    return patches;
  }

  #applyBootPatches(start, bytes) {
    for (const patch of this.#bootPatches) {
      const first = Math.max(start, patch.offset);
      const last = Math.min(start + bytes.length, patch.offset + patch.bytes.length);
      if (first < last) bytes.set(patch.bytes.subarray(first - patch.offset, last - patch.offset), first - start);
    }
  }

  #prefetchSequential(last) {
    if (last <= 0 || (!this.windows.has(last - 1) && !this.hotsetWindows.has(last - 1))) return;
    const next = last + 1;
    if (next * this.windowSize < this.byteLength && !this.windows.has(next) &&
        !this.hotsetWindows.has(next) && !this.inFlight.has(next)) {
      void this.readWindow(next).catch(() => {});
    }
  }

  get_from_cache(offset, length) {
    if (!length) return new Uint8Array(0);
    const first = Math.floor(offset / this.windowSize);
    const last = Math.floor((offset + length - 1) / this.windowSize);
    if (first === last) {
      const hot = this.hotsetWindows.get(first);
      const bytes = hot || this.windows.get(first);
      const within = offset - first * this.windowSize;
      if (!bytes || within + length > bytes.length) return null;
      if (hot) this.stats.hotsetHits++;
      else {
        this.windows.delete(first);
        this.windows.set(first, bytes);
      }
      return bytes.subarray(within, within + length);
    }
    for (let index = first; index <= last; index++) {
      if (!this.hotsetWindows.has(index) && !this.windows.has(index)) return null;
    }
    const result = new Uint8Array(length);
    for (let index = first; index <= last; index++) {
      const hot = this.hotsetWindows.get(index);
      const bytes = hot || this.windows.get(index);
      if (hot) this.stats.hotsetHits++;
      else {
        this.windows.delete(index);
        this.windows.set(index, bytes);
      }
      const windowStart = index * this.windowSize;
      const copyStart = Math.max(offset, windowStart);
      const copyEnd = Math.min(offset + length, windowStart + bytes.length);
      result.set(bytes.subarray(copyStart - windowStart, copyEnd - windowStart), copyStart - offset);
    }
    return result;
  }

  async readWindow(index) {
    const hot = this.hotsetWindows.get(index);
    if (hot) {
      this.stats.cacheHits++;
      this.stats.hotsetHits++;
      return hot;
    }
    const cached = this.windows.get(index);
    if (cached) {
      this.stats.cacheHits++;
      this.windows.delete(index);
      this.windows.set(index, cached);
      return cached;
    }
    this.stats.cacheMisses++;
    const pending = this.inFlight.get(index);
    if (pending) return pending;

    const start = index * this.windowSize;
    const length = Math.min(this.windowSize, this.byteLength - start);
    const begun = performance.now();
    this.stats.rangeRequests++;
    if (this.windowTrace) {
      let trace = this.windowTrace.get(index);
      if (!trace) {
        trace = { requests: 0, fetches: 0, first: null };
        this.windowTrace.set(index, trace);
      }
      trace.fetches++;
    }
    const fetchWindow = this.file
      ? this.file.slice(start, start + length).arrayBuffer().then(buffer => {
          if (buffer.byteLength !== length) throw new Error("Local ISO returned an incorrect length");
          return new Uint8Array(buffer);
        })
      : new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("GET", this.url, true);
      xhr.responseType = "arraybuffer";
      xhr.setRequestHeader("Range", `bytes=${start}-${start + length - 1}`);
      xhr.onload = () => {
        const bytes = xhr.response && new Uint8Array(xhr.response);
        if (xhr.status !== 206 || bytes?.length !== length) {
          reject(new Error(`ISO read returned HTTP ${xhr.status} or an incorrect length`));
        } else {
          resolve(bytes);
        }
      };
      xhr.onerror = () => reject(new Error("ISO read failed"));
      xhr.onabort = () => reject(new Error("ISO read was cancelled"));
      xhr.send();
    });
    const request = fetchWindow.then((bytes) => {
      const elapsed = performance.now() - begun;
      this.stats.rangeBytes += bytes.length;
      this.stats.rangeWaitMs += elapsed;
      this.stats.maxRangeWaitMs = Math.max(this.stats.maxRangeWaitMs, elapsed);
      if (this.#bootPatches.length) this.#applyBootPatches(start, bytes);
      if (!this.destroyed) {
        this.windows.set(index, bytes);
        while (this.windows.size > this.maxWindows) {
          this.windows.delete(this.windows.keys().next().value);
        }
      }
      return bytes;
    }).finally(() => this.inFlight.delete(index));
    this.inFlight.set(index, request);
    return request;
  }

  #traceDemand(offset, length) {
    if (!this.windowTrace) return;
    const first = Math.floor(offset / this.windowSize);
    const last = Math.floor((offset + length - 1) / this.windowSize);
    for (let index = first; index <= last; index++) {
      let trace = this.windowTrace.get(index);
      if (!trace) {
        trace = { requests: 0, fetches: 0, first: null };
        this.windowTrace.set(index, trace);
      }
      if (trace.first === null) trace.first = this.traceSequence++;
      trace.requests++;
    }
  }

  async #readBytes(offset, length, recordDemand = true) {
    const first = Math.floor(offset / this.windowSize);
    const last = Math.floor((offset + length - 1) / this.windowSize);
    if (recordDemand) this.#traceDemand(offset, length);
    this.#prefetchSequential(last);
    const result = new Uint8Array(length);
    for (let index = first; index <= last; index += 4) {
      const indices = Array.from({ length: Math.min(4, last - index + 1) },
        (_, n) => index + n);
      const windows = await Promise.all(indices.map((i) => this.readWindow(i)));
      for (let n = 0; n < indices.length; n++) {
        const windowStart = indices[n] * this.windowSize;
        const copyStart = Math.max(offset, windowStart);
        const copyEnd = Math.min(offset + length, windowStart + windows[n].length);
        result.set(windows[n].subarray(copyStart - windowStart, copyEnd - windowStart),
          copyStart - offset);
      }
    }
    return result;
  }

  bootTrace(sourceSha256 = null) {
    if (!this.windowTrace) throw new Error("ISO window tracing is disabled");
    return {
      schema: ANDROID4_BOOT_TRACE_SCHEMA,
      sourceSha256,
      sourceBytes: this.byteLength,
      windowSize: this.windowSize,
      windows: Array.from(this.windowTrace, ([index, trace]) => ({ index, ...trace })),
    };
  }

  async installBootHotset(manifest, payload, sourceSha256) {
    if (this.destroyed) throw new Error("The ISO was closed before its boot hotset could load");
    const bytes = payload instanceof Uint8Array ? payload : new Uint8Array(payload);
    if (!manifest || manifest.schema !== ANDROID4_BOOT_HOTSET_SCHEMA ||
        manifest.sourceSha256 !== sourceSha256 || manifest.sourceBytes !== this.byteLength ||
        manifest.windowSize !== this.windowSize || manifest.payloadBytes !== bytes.byteLength ||
        !Array.isArray(manifest.windows) || !manifest.windows.length ||
        bytes.byteLength > ANDROID4_MAX_HOTSET_BYTES ||
        bytes.byteLength > this.cacheByteBudget - this.windowSize) {
      throw new Error("The Android boot hotset does not match this verified ISO");
    }
    if (manifest.payloadSha256 && globalThis.crypto?.subtle) {
      const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
      const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
      if (actual !== manifest.payloadSha256) throw new Error("The Android boot hotset failed verification");
    }
    const windows = new Map();
    let at = 0;
    for (const index of manifest.windows) {
      if (!Number.isSafeInteger(index) || index < 0 || windows.has(index)) {
        throw new Error("The Android boot hotset window index is invalid");
      }
      const start = index * this.windowSize;
      const length = Math.min(this.windowSize, this.byteLength - start);
      if (length <= 0 || at + length > bytes.byteLength) {
        throw new Error("The Android boot hotset window is outside the ISO");
      }
      const window = bytes.subarray(at, at + length);
      if (this.#bootPatches.length) this.#applyBootPatches(start, window);
      windows.set(index, window);
      this.windows.delete(index);
      at += length;
    }
    if (at !== bytes.byteLength) throw new Error("The Android boot hotset has trailing bytes");
    this.hotsetWindows = windows;
    this.maxWindows = Math.max(1,
      Math.floor(Math.max(this.windowSize, this.cacheByteBudget - bytes.byteLength) / this.windowSize));
    while (this.windows.size > this.maxWindows) {
      this.windows.delete(this.windows.keys().next().value);
    }
    this.stats.hotsetBytes = bytes.byteLength;
    this.stats.hotsetWindows = windows.size;
  }

  get(offset, length, callback, options) {
    if (this.destroyed || options?.signal?.aborted) return;
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) ||
        offset < 0 || length < 0 || offset + length > this.byteLength) {
      callback(undefined, new Error("ISO read is outside the imported image"));
      return;
    }
    this.stats.readCalls++;
    this.stats.readBytes += length;
    if (!length) { callback(new Uint8Array(0)); return; }
    this.#traceDemand(offset, length);
    const cached = this.get_from_cache(offset, length);
    if (cached) {
      this.stats.cacheHits++;
      callback(cached);
      return;
    }

    const begun = performance.now();
    this.#readBytes(offset, length, false).then((bytes) => {
      const elapsed = performance.now() - begun;
      this.stats.readWaitMs += elapsed;
      this.stats.maxReadWaitMs = Math.max(this.stats.maxReadWaitMs, elapsed);
      if (!this.destroyed && !options?.signal?.aborted) callback(bytes);
    }, (error) => {
      if (!this.destroyed && !options?.signal?.aborted) callback(undefined, error);
    });
  }

  get_and_cache(offset, length, callback, options) {
    this.get(offset, length, callback, options);
  }

  set(_offset, _bytes, callback) {
    callback(undefined, new Error("Imported CD-ROM is read-only"));
  }

  get_buffer(callback) { callback(); }
  get_state() { return []; }
  set_state() { this.windows.clear(); }
  destroy() {
    this.destroyed = true;
    this.windows.clear();
    this.hotsetWindows.clear();
    this.windowTrace?.clear();
  }
}

async function installAndroid4BootHotset(buffer, sourceSha256) {
  if (!(buffer instanceof BoundedImportedImageBuffer) ||
      !ANDROID4_BOOT_HOTSET_SHA256.has(sourceSha256)) return false;
  const prefix = `/GQTDH0WWKXK1/assets/android4-boot-hotsets/${sourceSha256}`;
  const [manifestResponse, payloadResponse] = await Promise.all([
    fetch(`${prefix}.json`, { cache: "force-cache" }),
    fetch(`${prefix}.bin`, { cache: "force-cache" }),
  ]);
  if (!manifestResponse.ok || !payloadResponse.ok) {
    throw new Error(`Android boot hotset returned HTTP ${manifestResponse.status}/${payloadResponse.status}`);
  }
  const [manifest, payload] = await Promise.all([
    manifestResponse.json(), payloadResponse.arrayBuffer(),
  ]);
  await buffer.installBootHotset(manifest, payload, sourceSha256);
  return true;
}

window.BoundedImportedImageBuffer = BoundedImportedImageBuffer;
window.android4PerformanceBootAvailable = android4PerformanceBootAvailable;
window.installAndroid4BootHotset = installAndroid4BootHotset;

;
"use strict";

window.android4PortraitGeometry = function (geometry = { width: 384, height: 780 }) {
  const width = geometry?.width;
  const height = geometry?.height;
  // The VBE row uses eight-pixel character cells, and Standard v86 caps Y at 1600.
  if (!Number.isInteger(width) || width < 8 || width % 8 !== 0 ||
      !Number.isInteger(height) || height <= width || height > 1600) {
    throw new RangeError("Android portrait mode needs a width divisible by eight and a taller height of at most 1600 pixels.");
  }
  return { width, height };
};

// Use the bundled SeaVGABIOS 1920×1080 RGB565 slot for the selected portrait
// resolution. Only this VM receives the modified copy of the option ROM.
window.createAndroid4PortraitVgaBios = function (source, geometry) {
  const { width, height } = window.android4PortraitGeometry(geometry);
  const bios = new Uint8Array(source.slice(0));
  const modeOffset = 0x526a;
  const originalMode = [0x90, 0x01, 0x06, 0, 0x80, 0x07, 0x38, 0x04, 16, 8, 16, 0, 0, 0xa0];
  if (bios.length !== 0x8e00 || bios[0] !== 0x55 || bios[1] !== 0xaa ||
      bios[2] * 512 !== bios.length || bios.at(-1) !== 0 ||
      bios.reduce((sum, value) => sum + value, 0) % 256 !== 0 ||
      !originalMode.every((value, index) => bios[modeOffset + index] === value)) {
    throw new Error("Android portrait mode could not verify the bundled VGA firmware.");
  }

  const mode = new DataView(bios.buffer, modeOffset);
  mode.setUint16(4, width, true);
  mode.setUint16(6, height, true);
  // The last byte is unused ROM padding. Restore the option ROM checksum.
  bios[bios.length - 1] = -bios.reduce((sum, value) => sum + value, 0) & 0xff;
  return bios.buffer;
};

;
"use strict";

// Resolution variants for the verified Android 4 EmuGL ISO. The packaged GPU
// payload and saved data disk stay unchanged; only the boot mode is replaced.
(function(root) {
  const MENU_OFFSET = 120500 * 2048;
  const MENU_BYTES = 2048;
  const MENU_SHA256 = "952393f65f2dff98bdeff389edc5b8865198f6922eda5180e252246e28dd5efb";
  const MENU_RECORD_OFFSETS = [62166, 65838];
  const MENU_RECORD_SHA256 = "eb200ffd6122666bf2e13a6e081540dd3869f53b70ccc5b338c53c7d4ddbae15";
  const ORIGINAL_MODE = new TextEncoder().encode("UVESA_MODE=360x640");
  const COMPACT_MODE = new TextEncoder().encode("UVESA_MODE=288x512");
  const PHONE_MODE = new TextEncoder().encode("UVESA_MODE=392x848");
  const HIGH_MODE = new TextEncoder().encode("UVESA_MODE=720x1280");

  function android4AdaptiveGpuGeometry(viewport) {
    const width = Number(viewport?.width);
    const height = Number(viewport?.height);
    if (!(width > 0) || !(height > 0)) return { width: 360, height: 640 };
    const availableWidth = Math.max(1, width - (viewport.safeLeft || 0) - (viewport.safeRight || 0));
    const availableHeight = Math.max(1, height - (viewport.safeTop || 0) -
      (viewport.safeBottom || 0) - (viewport.bottomGap || 0));
    // Keep the 16-bit framebuffer near the proven 360x640 pixel cost. A wider
    // device gets a shorter guest screen instead of a much larger one.
    const ratio = Math.max(0.42, Math.min(0.85, availableWidth / availableHeight));
    const guestHeight = Math.max(600, Math.min(680,
      Math.floor(Math.sqrt(260000 / ratio) / 8) * 8));
    const guestWidth = Math.max(288, Math.floor(guestHeight * ratio / 8) * 8);
    return { width: guestWidth, height: guestHeight };
  }

  function android4NeedsGpuRefit(currentKey, next) {
    const current = /^(\d+)x(\d+)$/.exec(currentKey || "");
    if (!current || !supportedGeometry(next)) return false;
    // Safe-area and keyboard animations can shift the rounded mode by 8px.
    // Offer a restart only for a material change in the available shape.
    return Math.abs(Number(current[1]) - next.width) >= 24 ||
      Math.abs(Number(current[2]) - next.height) >= 32;
  }

  function supportedGeometry(geometry) {
    if ([
      [360, 640], [288, 512], [392, 848], [720, 1280],
    ].some(([width, height]) => sameGeometry(geometry, width, height))) return true;
    return Number.isInteger(geometry?.width) && Number.isInteger(geometry?.height) &&
      geometry.width >= 288 && geometry.width % 8 === 0 &&
      geometry.height >= 600 && geometry.height <= 680 && geometry.height % 8 === 0 &&
      geometry.width < geometry.height && geometry.width * geometry.height <= 310000;
  }

  function sameGeometry(value, width, height) {
    return value?.width === width && value?.height === height;
  }

  function findOnce(bytes, needle) {
    let found = -1;
    for (let at = 0; at <= bytes.length - needle.length; at++) {
      if (!needle.every((byte, index) => bytes[at + index] === byte)) continue;
      if (found !== -1) throw new Error("Android GPU boot menu repeats its resolution");
      found = at;
    }
    if (found < 0) throw new Error("Android GPU boot menu resolution is unexpected");
    return found;
  }

  function menuLength(bytes) {
    const end = bytes.indexOf(0);
    if (end <= 0 || bytes.subarray(end).some(byte => byte !== 0)) {
      throw new Error("Android GPU boot menu sector has unexpected padding");
    }
    return end;
  }

  function recordLength(bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.length !== 8) {
      throw new Error("Android GPU boot menu length record is unavailable");
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const little = view.getUint32(0, true);
    if (view.getUint32(4, false) !== little) {
      throw new Error("Android GPU boot menu length record is inconsistent");
    }
    return little;
  }

  function encodedLength(length) {
    const bytes = new Uint8Array(8);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, length, true);
    view.setUint32(4, length, false);
    return bytes;
  }

  function createAndroid4GpuResolutionVariant(overlay, geometry) {
    if (!root.webkit?.messageHandlers?.debugMetrics && !root.V86BrowserHost) {
      throw new Error("Android GPU resolution is unavailable in this host");
    }
    if (!supportedGeometry(geometry)) {
      throw new Error("Unsupported Android GPU test resolution");
    }
    const patchClass = root.EmuGLBrowserPatchBuffer;
    const original = overlay?.buffer;
    const menuManifest = overlay?.manifest?.patches?.find(item => item.offset === MENU_OFFSET);
    if (typeof patchClass !== "function" || !(original instanceof patchClass) ||
        !sameGeometry(overlay.manifest.sourcePreparation?.geometry, 360, 640) ||
        menuManifest?.bytes !== MENU_BYTES || menuManifest.sha256 !== MENU_SHA256 ||
        menuManifest.file !== "boot-menu-sector.bin" ||
        original.patches.filter(item => item.offset === MENU_OFFSET).length !== 1) {
      throw new Error("Android GPU boot menu is not the verified 360x640 overlay");
    }
    const menu = original.patches.find(item => item.offset === MENU_OFFSET);
    if (!(menu.bytes instanceof Uint8Array) || menu.bytes.length !== MENU_BYTES) {
      throw new Error("Android GPU boot menu sector is unavailable");
    }
    const at = findOnce(menu.bytes, ORIGINAL_MODE);
    if (sameGeometry(geometry, 360, 640)) return original;
    const targetMode = sameGeometry(geometry, 288, 512) ? COMPACT_MODE
      : sameGeometry(geometry, 392, 848) ? PHONE_MODE
      : sameGeometry(geometry, 720, 1280) ? HIGH_MODE
      : new TextEncoder().encode(`UVESA_MODE=${geometry.width}x${geometry.height}`);
    const oldLength = menuLength(menu.bytes);
    const newLength = oldLength + targetMode.length - ORIGINAL_MODE.length;
    if (newLength > MENU_BYTES) {
      throw new Error("Android GPU boot menu sector has no room for the resolution");
    }
    const revisedMenu = new Uint8Array(MENU_BYTES);
    revisedMenu.set(menu.bytes.subarray(0, at));
    revisedMenu.set(targetMode, at);
    revisedMenu.set(menu.bytes.subarray(at + ORIGINAL_MODE.length, oldLength),
      at + targetMode.length);
    const replacements = new Map([[MENU_OFFSET, revisedMenu]]);
    if (newLength !== oldLength) {
      for (const offset of MENU_RECORD_OFFSETS) {
        const manifestRecord = overlay.manifest.patches.find(item => item.offset === offset);
        const record = original.patches.find(item => item.offset === offset);
        if (manifestRecord?.bytes !== 8 ||
            manifestRecord.sha256 !== MENU_RECORD_SHA256 || !record ||
            recordLength(record.bytes) !== oldLength) {
          throw new Error("Android GPU boot menu length records do not match the verified sector");
        }
        replacements.set(offset, encodedLength(newLength));
      }
    }
    const patches = original.patches.map(item => replacements.has(item.offset)
      ? { offset: item.offset, bytes: replacements.get(item.offset) } : item);
    // Replace the verified menu patch over the same appended ISO base. A
    // nested wrapper would add work to every CD-ROM read during the A/B run.
    return new patchClass(original.base, patches);
  }

  root.createAndroid4GpuResolutionVariant = createAndroid4GpuResolutionVariant;
  root.android4AdaptiveGpuGeometry = android4AdaptiveGpuGeometry;
  root.android4NeedsGpuRefit = android4NeedsGpuRefit;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { createAndroid4GpuResolutionVariant, android4AdaptiveGpuGeometry,
      android4NeedsGpuRefit };
  }
})(typeof window !== "undefined" ? window : globalThis);

;
"use strict";

// Add the x86 ABI declaration and, when present, the read-only Files snapshot
// to the verified Android 4 GPU overlay. The packaged GPU hook replaces the
// ordinary fastboot post_detect, so its initrd must be composed afterward.
(function(root) {
  const INITRD_BYTES = 1365019;
  const INITRD_END = 48 * 2048 + INITRD_BYTES;
  const INITRD_GAP = 715 * 2048 - INITRD_END;
  const INITRD_RECORDS = [59764, 63618];
  const MENU_OFFSET = 120500 * 2048;
  const MENU_RECORDS = [62166, 65838];
  const MENU_BYTES = 2048;
  const MENU_SHA256 = "952393f65f2dff98bdeff389edc5b8865198f6922eda5180e252246e28dd5efb";
  const TAIL_SHA256 = {
    touch: "9f9eebbdb6f7c461fe618e8216841d1d3ba829679437e6cf26d8ae6bb64632a1",
    houdini: "9e145447f798acd029272ccf36293142ed8fc83d3ba6174be11e0110d553e9ca",
  };
  const HOUDINI_VARIANT = "houdini-virtio-forksafe-select";
  const encoder = new TextEncoder();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const align4 = value => (value + 3) & ~3;

  function exactlyOnePatch(overlay, offset, length) {
    const matching = overlay.buffer.patches.filter(patch => patch.offset === offset);
    if (matching.length !== 1 || matching[0].bytes.length !== length ||
        !overlay.manifest.patches.some(item => item.offset === offset && item.bytes === length)) {
      throw new Error(`Android GPU Share lacks verified ISO patch at ${offset}`);
    }
    return matching[0].bytes;
  }

  function lengthRecord(bytes, expected) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const size = view.getUint32(0, true);
    if (bytes.length !== 8 || view.getUint32(4, false) !== size || size !== expected) {
      throw new Error("Android GPU Share ISO9660 length record is inconsistent");
    }
  }

  function encodedLength(size) {
    const bytes = new Uint8Array(8);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, size, true);
    view.setUint32(4, size, false);
    return bytes;
  }

  function parseEntry(bytes, at) {
    if (decoder.decode(bytes.subarray(at, at + 6)) !== "070701" || at + 110 > bytes.length) {
      throw new Error("Android GPU Share initrd has an unexpected CPIO header");
    }
    const field = index => {
      const hex = decoder.decode(bytes.subarray(at + 6 + 8 * index, at + 14 + 8 * index));
      if (!/^[0-9a-fA-F]{8}$/.test(hex)) throw new Error("Invalid Android GPU Share CPIO field");
      return Number.parseInt(hex, 16);
    };
    const size = field(6), nameSize = field(11);
    if (nameSize < 2 || nameSize > 128 || size > 16 * 1024) {
      throw new Error("Android GPU Share CPIO entry exceeds its bound");
    }
    const nameStart = at + 110, dataStart = align4(nameStart + nameSize);
    const next = align4(dataStart + size);
    if (next > bytes.length || bytes[nameStart + nameSize - 1] !== 0) {
      throw new Error("Android GPU Share CPIO entry is truncated");
    }
    return { name: decoder.decode(bytes.subarray(nameStart, nameStart + nameSize - 1)),
      data: bytes.subarray(dataStart, dataStart + size), next };
  }

  function originalHook(archive) {
    const script = parseEntry(archive, 0);
    const trailer = parseEntry(archive, script.next);
    if (script.name !== "scripts/zz-v86-emugl" || trailer.name !== "TRAILER!!!" ||
        trailer.data.length !== 0 || archive.subarray(trailer.next).some(byte => byte !== 0)) {
      throw new Error("Android GPU Share initrd has unexpected files");
    }
    const text = decoder.decode(script.data);
    if (!text.startsWith("post_detect()\n{\n") || !text.endsWith("}\n") ||
        !text.includes("sh /android/v86emugl/setup.sh\n") || text.includes("v86-share")) {
      throw new Error("Android GPU Share post_detect hook is unexpected");
    }
    return text;
  }

  function cpioEntry(inode, mode, name, data) {
    const nameBytes = encoder.encode(`${name}\0`);
    const fields = [inode, mode, 0, 0, 1, 0, data.length, 0, 0, 0, 0, nameBytes.length, 0];
    const header = encoder.encode("070701" + fields.map(value => value.toString(16).padStart(8, "0")).join(""));
    const dataStart = align4(header.length + nameBytes.length);
    const result = new Uint8Array(dataStart + align4(data.length));
    result.set(header);
    result.set(nameBytes, header.length);
    result.set(data, dataStart);
    return result;
  }

  function archiveHook(text) {
    const script = cpioEntry(1, 0o100644, "scripts/zz-v86-emugl", encoder.encode(text));
    const trailer = cpioEntry(0, 0, "TRAILER!!!", new Uint8Array(0));
    const result = new Uint8Array(script.length + trailer.length);
    result.set(script);
    result.set(trailer, script.length);
    return result;
  }

  async function decompress(gzip) {
    const reader = new Blob([gzip]).stream()
      .pipeThrough(new DecompressionStream("gzip")).getReader();
    const chunks = [];
    let size = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 16 * 1024) throw new Error("Android GPU Share initrd hook exceeds its bound");
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const result = new Uint8Array(size);
    let at = 0;
    for (const chunk of chunks) { result.set(chunk, at); at += chunk.length; }
    return result;
  }

  async function compress(archive) {
    const packed = await new Response(new Blob([archive]).stream()
      .pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
    return new Uint8Array(packed);
  }

  async function createAndroid4GpuShareVariant(overlay, shareDevice,
    { soundBlaster = false, hostVideo = false, dalvikFast = false, guestTuning = "", netDriver = "" } = {}) {
    // The GPU path always has a prepared Android data disk at sda. The Files
    // snapshot, when present, is the second IDE disk, sdb, for the entire boot.
    if (shareDevice !== null && shareDevice !== "sdb") {
      throw new Error("Android GPU Share requires disk sdb");
    }
    const patchClass = root.EmuGLBrowserPatchBuffer;
    const original = overlay?.buffer;
    const manifest = overlay?.manifest;
    const houdini = manifest?.sourcePreparation?.houdini === true;
    const expectedTail = houdini ? TAIL_SHA256.houdini : TAIL_SHA256.touch;
    const tailManifest = manifest?.patches?.find(item => item.offset === INITRD_END);
    const menuManifest = manifest?.patches?.find(item => item.offset === MENU_OFFSET);
    if (typeof patchClass !== "function" || !(original instanceof patchClass) ||
        manifest?.transport !== "virtio" || manifest.runtimeTouch !== true ||
        manifest.sourcePreparation?.persistData !== true ||
        manifest.sourcePreparation?.shareDevice != null ||
        (houdini && manifest.variant !== HOUDINI_VARIANT) ||
        tailManifest?.sha256 !== expectedTail || tailManifest.bytes !== INITRD_GAP ||
        menuManifest?.sha256 !== MENU_SHA256 || menuManifest.bytes !== MENU_BYTES) {
      throw new Error("Android GPU Share requires the verified touch overlay");
    }
    const tail = exactlyOnePatch(overlay, INITRD_END, INITRD_GAP);
    const initrdRecord = exactlyOnePatch(overlay, INITRD_RECORDS[0], 8);
    const originalInitrdSize = new DataView(initrdRecord.buffer,
      initrdRecord.byteOffset, 8).getUint32(0, true);
    lengthRecord(initrdRecord, originalInitrdSize);
    lengthRecord(exactlyOnePatch(overlay, INITRD_RECORDS[1], 8), originalInitrdSize);
    const suffixSize = originalInitrdSize - INITRD_BYTES;
    if (suffixSize < 2 || suffixSize > INITRD_GAP || tail[0] !== 0 ||
        tail.subarray(suffixSize).some(byte => byte !== 0)) {
      throw new Error("Android GPU Share initrd tail is unexpected");
    }
    const packedOriginal = tail.subarray(1, suffixSize);
    const archive = packedOriginal[0] === 0x1f && packedOriginal[1] === 0x8b
      ? await decompress(packedOriginal) : packedOriginal;
    const hook = originalHook(archive);
    const shareInstall = shareDevice ? root.android4ShareInitSnippet : "";
    if (shareDevice && (typeof shareInstall !== "string" ||
        !shareInstall.includes("service v86-share /system/bin/sh /v86-share $V86SHARE"))) {
      throw new Error("Android GPU Share installer is unavailable");
    }
    // The stock guest reports ro.product.cpu.abi=none and refuses native x86
    // APKs. Set x86 before optional Houdini setup and suppress the stock ARM
    // fallback until its translator has actually mounted. A missing archive
    // must not make PackageManager install ARM libraries it cannot load.
    const abi = `printf '\\nro.product.cpu.abi=x86\\n${houdini ? "" : "ro.product.cpu.abi2=none\\n"}' >>/android/default.prop\n`;
    const armAbi = houdini ?
      "if awk '$2==\"/android/system/lib/arm\" { mounted=1 } END { exit !mounted }' /proc/mounts; then v86_arm_abi=armeabi-v7a; else v86_arm_abi=none; fi\nprintf '\\nro.product.cpu.abi2=%s\\n' \"$v86_arm_abi\" >>/android/default.prop\n" : "";
    // The ISA sound card has no PCI ID for the guest's module auto-detection.
    // Probe v86's fixed resources before Android starts its audio service.
    const audioDriver = soundBlaster ?
      "modprobe snd-sb16 isapnp=0 port=0x220 irq=5 dma8=1 dma16=5 || echo 'v86-audio: SB16 driver unavailable'\n" : "";
    // COM3 only carries requests. The host validates every frame and asks
    // before opening a stream. No host data is sent through this device.
    const videoPort = hostVideo ? `cat >>/android/init.rc <<'V86_VIDEO_PORT'

on property:sys.boot_completed=1
    chmod 0222 /dev/ttyS2
V86_VIDEO_PORT
` : "";
    const functionStart = "post_detect()\n{\n";
    const dalvik = dalvikFast ?
      `printf '\ndalvik.vm.execution-mode=int:fast\n' >>/android/default.prop
` : "";
    const perfHelper = guestTuning && await root.android4GuestTuningPatch(
      (offset, length) => new Promise((resolve, reject) =>
        original.get(offset, length, (bytes, error) => error ? reject(error) : resolve(bytes))),
      guestTuning,
    );
    const fastModules = perfHelper
      ? `load_modules(){ modprobe -a virtio_console atkbd psmouse${netDriver === "ne2k" ? " ne2k-pci" : netDriver === "virtio" ? " virtio_net" : ""} 2>/dev/null;}\nfind_network_dev_name(){ :;}\n`
      : "";
    const hookBody = perfHelper && houdini
      ? hook.slice(functionStart.length, -2).replace(
          "dd if=/dev/sr0 bs=2048 skip=120600 count=2 2>/dev/null|sh",
          '[ -n "$V86SHARE" -o -d data/v86-arm-kitkat-v1 ]&&dd if=/dev/sr0 bs=2048 skip=120600 count=2 2>/dev/null|sh',
        )
      : hook.slice(functionStart.length, -2);
    const merged = fastModules + functionStart + abi + dalvik + hookBody +
      armAbi + audioDriver + (perfHelper ? root.android4RunGuestTuning : "") + shareInstall + videoPort + "}\n";
    const packed = await compress(archiveHook(merged));
    const suffixLength = 1 + packed.length;
    if (suffixLength > INITRD_GAP) throw new Error("Android GPU Share hook exceeds the ISO sector");
    const revisedTail = new Uint8Array(INITRD_GAP);
    revisedTail.set(packed, 1);

    const replacements = new Map([
      [INITRD_END, revisedTail],
      ...INITRD_RECORDS.map(offset => [offset, encodedLength(INITRD_BYTES + suffixLength)]),
    ]);
    if (shareDevice || guestTuning) {
      const menu = exactlyOnePatch(overlay, MENU_OFFSET, MENU_BYTES);
      const oldMenuLength = menu.indexOf(0);
      if (oldMenuLength < 0 || menu.subarray(oldMenuLength).some(byte => byte !== 0)) {
        throw new Error("Android GPU Share boot menu is unexpected");
      }
      const oldMenu = decoder.decode(menu.subarray(0, oldMenuLength));
      const needle = " HWACCEL=1 console=ttyS0,115200n8";
      if (oldMenu.split(needle).length !== 2 || oldMenu.includes("V86SHARE=")) {
        throw new Error("Android GPU Share boot arguments are unexpected");
      }
      const extraArgs = [
        ...(guestTuning ? ["ROOT=/dev/sr0", "lpj=5000000", "pnpbios=off"] : []),
        ...(shareDevice ? ["V86SHARE=sdb"] : []),
      ].join(" ");
      const revisedText = oldMenu.replace(needle,
        ` HWACCEL=1 ${extraArgs} console=ttyS0,115200n8`);
      const revisedMenuBytes = encoder.encode(revisedText);
      if (revisedMenuBytes.length >= MENU_BYTES) throw new Error("Android GPU Share boot menu is too long");
      const revisedMenu = new Uint8Array(MENU_BYTES);
      revisedMenu.set(revisedMenuBytes);
      for (const offset of MENU_RECORDS) {
        lengthRecord(exactlyOnePatch(overlay, offset, 8), oldMenuLength);
      }
      replacements.set(MENU_OFFSET, revisedMenu);
      for (const offset of MENU_RECORDS) replacements.set(offset, encodedLength(revisedMenuBytes.length));
    }
    const patches = original.patches.map(item => replacements.has(item.offset)
      ? { offset: item.offset, bytes: replacements.get(item.offset) } : item);
    if (perfHelper) patches.push(perfHelper);
    return new patchClass(original.base, patches);
  }

  root.createAndroid4GpuShareVariant = createAndroid4GpuShareVariant;
  if (typeof module !== "undefined" && module.exports) module.exports = { createAndroid4GpuShareVariant };
})(typeof window !== "undefined" ? window : globalThis);

;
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

;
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

;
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

;
"use strict";

// Map the visible, scaled Canvas to Linux touchscreen contacts. TouchKit's
// single-contact path remains as a fallback when the GPU guest has no uinput.
const TOUCH_DRAG_THRESHOLD_PX = 8;
window.DirectTouchInput = class DirectTouchInput {
  #stage;
  #canvas;
  #getDevice;
  #onContactEnd;
  #contact = null;
  #frame = 0;
  #multiContacts = new Map();
  #multiDevice = null;
  #multiFrame = 0;
  #multiGesture = false;

  constructor(stage, canvas, getDevice, onContactEnd = () => {}) {
    this.#stage = stage;
    this.#canvas = canvas;
    this.#getDevice = getDevice;
    this.#onContactEnd = onContactEnd;
    stage.addEventListener("pointerdown", (event) => this.#start(event));
    stage.addEventListener("pointermove", (event) => this.#move(event));
    stage.addEventListener("pointerup", (event) => this.#end(event));
    stage.addEventListener("pointercancel", (event) => this.#cancelPointer(event));
    stage.addEventListener("lostpointercapture", (event) => this.#cancelPointer(event));
  }

  setCanvas(canvas) {
    this.cancel();
    this.#canvas = canvas;
  }

  #start(event) {
    if (event.button !== 0) return;
    const device = this.#multiDevice || this.#getDevice();
    if (!device) return;
    const rect = this.#canvas.getBoundingClientRect();
    if (!rect.width || !rect.height || event.clientX < rect.left || event.clientX >= rect.right ||
        event.clientY < rect.top || event.clientY >= rect.bottom) return;

    if (typeof device.sendContacts === "function") {
      if (this.#contact || this.#multiContacts.has(event.pointerId) ||
          this.#multiContacts.size >= 5) return;
      const contact = { device, rect, id: event.pointerId,
        startX: event.clientX, startY: event.clientY, dragged: false };
      this.#position(contact, event);
      this.#multiContacts.set(event.pointerId, contact);
      if (!device.sendContacts(this.#multiSnapshot())) {
        this.#multiContacts.delete(event.pointerId);
        return;
      }
      this.#multiDevice = device;
      if (this.#multiContacts.size > 1) this.#multiGesture = true;
      this.#markMultiSent();
      event.preventDefault();
      try { this.#stage.setPointerCapture(event.pointerId); }
      catch (_) { this.cancel(); }
      return;
    }
    if (this.#contact || !event.isPrimary) return;

    const contact = { device, rect, id: event.pointerId,
      startX: event.clientX, startY: event.clientY, dragged: false };
    this.#position(contact, event);
    if (!device.send(contact.x, contact.y, true)) return;
    contact.sentX = contact.x;
    contact.sentY = contact.y;
    this.#contact = contact;
    event.preventDefault();
    try {
      this.#stage.setPointerCapture(event.pointerId);
    } catch (_) {
      this.cancel();
    }
  }

  #position(contact, event) {
    const rect = contact.rect;
    contact.x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    contact.y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
  }

  #sendMove(contact) {
    if (contact.x === contact.sentX && contact.y === contact.sentY) return false;
    if (!contact.device.send(contact.x, contact.y, true)) return false;
    contact.sentX = contact.x;
    contact.sentY = contact.y;
    return true;
  }

  #markDragged(contact, event) {
    if (contact.dragged) return;
    const dx = event.clientX - contact.startX;
    const dy = event.clientY - contact.startY;
    contact.dragged = dx * dx + dy * dy > TOUCH_DRAG_THRESHOLD_PX ** 2;
  }

  #multiSnapshot() {
    return [...this.#multiContacts.values()].map(contact =>
      ({ id: contact.id, x: contact.x, y: contact.y }));
  }

  #multiDirty() {
    return [...this.#multiContacts.values()].some(contact =>
      contact.x !== contact.sentX || contact.y !== contact.sentY);
  }

  #markMultiSent() {
    for (const contact of this.#multiContacts.values()) {
      contact.sentX = contact.x;
      contact.sentY = contact.y;
    }
  }

  #sendMultiMove() {
    if (!this.#multiDirty() || !this.#multiDevice?.sendContacts(this.#multiSnapshot())) return false;
    this.#markMultiSent();
    return true;
  }

  #queueMultiMove() {
    if (this.#multiFrame || !this.#multiDevice || !this.#multiDirty()) return;
    this.#multiFrame = requestAnimationFrame(() => {
      this.#multiFrame = 0;
      if (!this.#multiDevice) return;
      this.#sendMultiMove();
      this.#queueMultiMove();
    });
  }

  #queueMove(contact) {
    if (this.#frame || this.#contact !== contact ||
        (contact.x === contact.sentX && contact.y === contact.sentY)) return;
    this.#frame = requestAnimationFrame(() => {
      this.#frame = 0;
      if (this.#contact !== contact) return;
      if (this.#sendMove(contact)) contact.firstMoveSent = true;
      // The guest can still be reading the previous packet. Keep the latest
      // position pending until its queue has room, even if the finger stops.
      this.#queueMove(contact);
    });
  }

  #move(event) {
    const multiContact = this.#multiContacts.get(event.pointerId);
    if (multiContact) {
      event.preventDefault();
      this.#position(multiContact, event);
      this.#markDragged(multiContact, event);
      if (!multiContact.firstMoveSent && this.#sendMultiMove()) {
        multiContact.firstMoveSent = true;
        return;
      }
      this.#queueMultiMove();
      return;
    }
    const contact = this.#contact;
    if (!contact || event.pointerId !== contact.id) return;
    event.preventDefault();
    this.#position(contact, event);
    this.#markDragged(contact, event);
    // Send the first movement immediately. Coalesce subsequent moves so a
    // quick drag does not flood the guest PS/2 input queue.
    if (!contact.firstMoveSent && this.#sendMove(contact)) {
      contact.firstMoveSent = true;
      return;
    }
    this.#queueMove(contact);
  }

  #end(event) {
    const multiContact = this.#multiContacts.get(event.pointerId);
    if (multiContact) {
      event.preventDefault();
      this.#position(multiContact, event);
      this.#markDragged(multiContact, event);
      this.#sendMultiMove();
      this.#multiContacts.delete(event.pointerId);
      this.#multiDevice.sendContacts(this.#multiSnapshot());
      this.#markMultiSent();
      if (this.#stage.hasPointerCapture(event.pointerId)) {
        this.#stage.releasePointerCapture(event.pointerId);
      }
      if (!this.#multiContacts.size) {
        if (this.#multiFrame) cancelAnimationFrame(this.#multiFrame);
        this.#multiFrame = 0;
        this.#multiDevice = null;
        this.#onContactEnd(!multiContact.dragged && !this.#multiGesture);
        this.#multiGesture = false;
      }
      return;
    }
    const contact = this.#contact;
    if (!contact || event.pointerId !== contact.id) return;
    event.preventDefault();
    this.#position(contact, event);
    this.#markDragged(contact, event);
    this.#sendMove(contact);
    this.#finish(true);
    this.#onContactEnd(!contact.dragged);
  }

  #cancelPointer(event) {
    if (this.#multiContacts.has(event.pointerId)) {
      this.#multiContacts.delete(event.pointerId);
      this.#multiDevice.sendContacts(this.#multiSnapshot());
      this.#markMultiSent();
      if (this.#stage.hasPointerCapture(event.pointerId)) {
        this.#stage.releasePointerCapture(event.pointerId);
      }
      if (!this.#multiContacts.size) {
        if (this.#multiFrame) cancelAnimationFrame(this.#multiFrame);
        this.#multiFrame = 0;
        this.#multiDevice = null;
        this.#multiGesture = false;
      }
      return;
    }
    if (this.#contact?.id === event.pointerId) this.cancel();
  }

  cancel() {
    if (this.#multiDevice) {
      const ids = [...this.#multiContacts.keys()];
      this.#multiContacts.clear();
      if (this.#multiFrame) cancelAnimationFrame(this.#multiFrame);
      this.#multiFrame = 0;
      this.#multiDevice.release();
      this.#multiDevice = null;
      this.#multiGesture = false;
      for (const id of ids) {
        if (this.#stage.hasPointerCapture(id)) this.#stage.releasePointerCapture(id);
      }
    }
    this.#finish(false);
  }

  #finish(atFinalPosition) {
    if (!this.#contact) return;
    const { device, id, x, y } = this.#contact;
    this.#contact = null;
    if (this.#frame) cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    if (atFinalPosition) device.send(x, y, false);
    else device.release();
    if (this.#stage.hasPointerCapture(id)) this.#stage.releasePointerCapture(id);
  }
};

// Native uses a reserved strip. In the browser the hold can start on the
// guest display, so ordinary multi-touch still reaches Android.
window.ThreeFingerHoldGesture = class ThreeFingerHoldGesture {
  #zone;
  #enabled;
  #onHold;
  #contact = null;
  #timer = 0;

  constructor(zone, enabled, onHold, { durationMs = 850, driftPx = 20, consumeTouches = true } = {}) {
    this.#zone = zone;
    this.#enabled = enabled;
    this.#onHold = onHold;
    this.durationMs = durationMs;
    this.driftPx = driftPx;
    this.consumeTouches = consumeTouches;
    zone.addEventListener("touchstart", (event) => this.#start(event), { passive: false });
    zone.addEventListener("touchmove", (event) => this.#move(event), { passive: false });
    zone.addEventListener("touchend", (event) => this.#end(event), { passive: false });
    zone.addEventListener("touchcancel", (event) => this.#end(event), { passive: false });
  }

  #consume(event) {
    if (!this.consumeTouches) return;
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();
  }

  #start(event) {
    if (!this.#enabled()) { this.cancel(); return; }
    // Count fingers that began in this safe strip. Other fingers may already
    // be interacting with Android and must not trigger the exit gesture.
    const activeTouches = event.targetTouches || event.touches;
    if (activeTouches.length !== 3) {
      this.cancel();
      if (activeTouches.length > 1) this.#consume(event);
      return;
    }
    this.#consume(event);
    const touches = Array.from(activeTouches);
    this.cancel();
    this.#contact = new Map(touches.map(touch => [touch.identifier,
      { x: touch.clientX, y: touch.clientY }]));
    this.#timer = setTimeout(() => {
      if (!this.#contact || !this.#enabled()) return;
      this.cancel();
      this.#onHold();
    }, this.durationMs);
  }

  #move(event) {
    if (!this.#enabled()) { this.cancel(); return; }
    if (!this.#contact) return;
    this.#consume(event);
    const touches = Array.from(event.targetTouches || event.touches);
    if (touches.length !== 3 || touches.some(touch => {
      const start = this.#contact.get(touch.identifier);
      return !start || Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > this.driftPx;
    })) this.cancel();
  }

  #end(event) {
    if (!this.#enabled()) { this.cancel(); return; }
    if (this.#contact) this.#consume(event);
    this.cancel();
  }

  cancel() {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = 0;
    this.#contact = null;
  }
};

;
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
      const engineURL = new URL("/GQTDH0WWKXK1/assets/standard-worker/engine.js", location.href);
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

;
"use strict";

// Opt-in v64 GeForce 6800 GT configuration. The host app decides when to load
// this file and which guest media or saved disk to attach.
(function(root) {
  const MiB = 1024 * 1024;
  const assets = Object.freeze({
    core: "/GQTDH0WWKXK1/assets/v64/libv86.js",
    wasm: "/GQTDH0WWKXK1/assets/v64/v86.wasm",
    webgpu: "/GQTDH0WWKXK1/assets/v64/glbridge/libv86-webgpu.js",
    plugin: "/GQTDH0WWKXK1/assets/v64/nv40/v86-geforce-6800.js",
    rom: "/GQTDH0WWKXK1/assets/v64/nv40/vgabios-geforce6800.bin",
    bios: "/GQTDH0WWKXK1/assets/seabios.bin",
  });

  function options(base, settings = {}) {
    if (!base || typeof base !== "object" || Array.isArray(base)) {
      throw new TypeError("NV40 base options must be an object");
    }
    const vramMiB = settings.vramMiB === undefined ? 128 : settings.vramMiB;
    if (vramMiB !== 128 && vramMiB !== 256) {
      throw new RangeError("NV40 VRAM must be 128 or 256 MiB");
    }
    const memoryMiB = settings.memoryMiB;
    if (memoryMiB !== undefined && (!Number.isInteger(memoryMiB) ||
        memoryMiB < 256 || memoryMiB > 1024)) {
      throw new RangeError("NV40 guest RAM must be 256–1024 MiB");
    }
    const result = {
      ...base,
      wasm_path: assets.wasm,
      bios: { url: assets.bios },
      vga_bios: { url: assets.rom },
      graphics_adapter: "geforce_6800",
      graphics_adapter_path: assets.plugin,
      cpu_type: "x86",
      acpi: false,
      vram_size: vramMiB * MiB,
      memory_size: (memoryMiB === undefined ?
        base.memory_size || 512 * MiB : memoryMiB * MiB),
    };
    // These are options for other display/CPU experiments and must not leak
    // into the independent NV40 machine profile.
    delete result.vga_memory_size;
    delete result.graphics_adapter_test;
    delete result.cpu_worker;
    delete result.cpu_worker_url;
    return result;
  }

  const api = Object.freeze({ assets, options });
  root.V86NV40Engine = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);

;
"use strict";

// Debug builds can keep a narrow Android log stream in the native serial log.
// Run logcat in the background so the guest shell remains available.
(function(root) {
  const shellPrompt = /(?:root@x86:\/|x86:\/|console:\/)\s*#\s*$/;
  const command = "logcat -b main -b system -v time -s AndroidRuntime:E libc:F libEGL:E DEBUG:I ActivityManager:I Gecko:W GeckoThread:W '*:S' </dev/null >/dev/ttyS0 2>&1 &\n";
  const probeCommand =
    "( n=0; while [ \"$(getprop sys.boot_completed)\" != 1 ] && [ \"$n\" -lt 180 ]; do sleep 1; n=$((n+1)); done; " +
    "echo V86_FENNEC_PROBE_BOOT=$(getprop sys.boot_completed) DNS=$(getprop net.dns1); " +
    "if [ \"$(getprop sys.boot_completed)\" = 1 ]; then " +
    "echo V86_FENNEC_PROBE_START; " +
    "am start -n org.mozilla.fennec_fdroid/.App & sleep 25; " +
    "echo V86_FENNEC_PROBE_AFTER; logcat -d -b main -b system -t 80; " +
    "for f in /data/tombstones/tombstone_*; do [ -f \"$f\" ] || continue; " +
    "if grep -q org.mozilla.fennec_fdroid \"$f\"; then echo V86_FENNEC_TOMBSTONE=$f; " +
    "head -n 85 \"$f\"; fi; done; fi ) </dev/null >/dev/ttyS0 2>&1 &\n";
  const softwareProbeCommand =
    "( n=0; while [ \"$(getprop sys.boot_completed)\" != 1 ] && [ \"$n\" -lt 180 ]; do sleep 1; n=$((n+1)); done; " +
    "echo V86_FENNEC_SOFTWARE_BOOT=$(getprop sys.boot_completed) DNS=$(getprop net.dns1); " +
    "if [ \"$(getprop sys.boot_completed)\" = 1 ]; then " +
    "am force-stop org.mozilla.fennec_fdroid; p=0; " +
    "for d in /data/data/org.mozilla.fennec_fdroid/files/mozilla/*.default " +
    "/data/data/org.mozilla.fennec_fdroid/files/mozilla/*.default-release; do " +
    "[ -d \"$d\" ] || continue; " +
    "printf '%s\\n' 'user_pref(\"layers.acceleration.disabled\", true);' " +
    "'user_pref(\"gfx.webrender.force-disabled\", true);' >> \"$d/user.js\"; " +
    "chmod 644 \"$d/user.js\"; echo V86_FENNEC_SOFTWARE_PROFILE=\"$d\"; p=$((p+1)); done; " +
    "echo V86_FENNEC_SOFTWARE_PROFILE_COUNT=$p; " +
    "am start -n org.mozilla.fennec_fdroid/.App; sleep 10; " +
    "echo V86_FENNEC_SOFTWARE_PROCESS_EARLY; ps | grep org.mozilla.fennec_fdroid; sleep 50; " +
    "echo V86_FENNEC_SOFTWARE_PROCESS_AFTER; ps | grep org.mozilla.fennec_fdroid; " +
    "logcat -d -b main -b system -t 80; " +
    "for f in /data/tombstones/tombstone_*; do [ -f \"$f\" ] || continue; " +
    "if grep -q org.mozilla.fennec_fdroid \"$f\"; then echo V86_FENNEC_TOMBSTONE=$f; " +
    "head -n 85 \"$f\"; fi; done; " +
    "for f in \"/data/data/org.mozilla.fennec_fdroid/files/mozilla/Crash Reports/pending/\"*.extra; do " +
    "[ -f \"$f\" ] && echo V86_FENNEC_EXTRA=\"$f\"; done; fi ) </dev/null >/dev/ttyS0 2>&1 &\n";

  class Android4DebugLogcat {
    constructor(send) {
      this.send = send;
      this.armed = false;
      this.started = false;
      this.probeArmed = false;
      this.probeStarted = false;
      this.softwareProbe = false;
    }
    arm(enabled, probe = false, softwareProbe = false) {
      this.armed = !!enabled;
      this.started = false;
      this.probeArmed = this.armed && !!probe;
      this.softwareProbe = this.probeArmed && !!softwareProbe;
    }
    observe(serialTail) {
      if (!this.armed || this.started || !shellPrompt.test(serialTail.slice(-256))) {
        return false;
      }
      this.started = true;
      this.send(command);
      if (this.probeArmed && !this.probeStarted) {
        this.probeStarted = true;
        this.send(this.softwareProbe ? softwareProbeCommand : probeCommand);
      }
      return true;
    }
  }

  const api = { Android4DebugLogcat, command, probeCommand, softwareProbeCommand };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Android4DebugLogcat = api;
})(typeof window !== "undefined" ? window : globalThis);

;
"use strict";

// A one-shot iPhone Debug probe opens Android's wallpaper picker and stops.
// The host captures a screenshot before choosing any wallpaper coordinates.
(function(root) {
  const shellPrompt = /(?:root@x86:\/|x86:\/|console:\/)\s*#\s*$/;
  const cleanupCommand =
    "am force-stop org.mozilla.fennec_fdroid; cleaned=0; " +
    "for d in /data/data/org.mozilla.fennec_fdroid/files/mozilla/*.default " +
    "/data/data/org.mozilla.fennec_fdroid/files/mozilla/*.default-release; do " +
    "f=\"$d/user.js\"; [ -f \"$f\" ] || continue; " +
    "grep -v -e '^user_pref(\"layers[.]acceleration[.]disabled\", true);$' " +
    "-e '^user_pref(\"gfx[.]webrender[.]force-disabled\", true);$' \"$f\" > \"$f.v86tmp\"; " +
    "r=$?; if [ \"$r\" -le 1 ]; then cat \"$f.v86tmp\" > \"$f\"; " +
    "cleaned=$((cleaned+1)); else echo V86_WALLPAPER_CLEANUP_ERROR=\"$d\"; fi; " +
    "rm -f \"$f.v86tmp\"; done; echo V86_WALLPAPER_CLEANUP_COUNT=$cleaned; ";
  const probeCommand =
    "( n=0; while [ \"$(getprop sys.boot_completed)\" != 1 ] && [ \"$n\" -lt 180 ]; do sleep 1; n=$((n+1)); done; " +
    "echo V86_WALLPAPER_PROBE_BOOT=$(getprop sys.boot_completed); " +
    "if [ \"$(getprop sys.boot_completed)\" = 1 ]; then " +
    "echo V86_WALLPAPER_FENNEC_DUMPS; " +
    "n=0; for f in /data/data/org.mozilla.fennec_fdroid/files/mozilla/*.default/minidumps/*.dmp " +
    "'/data/data/org.mozilla.fennec_fdroid/files/mozilla/Crash Reports/pending/'*.dmp; do " +
    "[ -f \"$f\" ] || continue; echo V86_WALLPAPER_FENNEC_DUMP=\"$f\"; " +
    "n=$((n+1)); [ \"$n\" -ge 5 ] && break; done; echo V86_WALLPAPER_FENNEC_DUMPS_END; " +
    cleanupCommand +
    "am start -n com.cyanogenmod.trebuchet/com.android.launcher3.WallpaperPickerActivity; " +
    "sleep 8; echo V86_WALLPAPER_PICKER_READY; fi ) </dev/null >/dev/ttyS0 2>&1\n";

  class Android4DebugWallpaper {
    constructor(send) {
      this.send = send;
      this.armed = false;
      this.started = false;
    }
    arm(enabled) { this.armed = !!enabled; }
    observe(serialTail) {
      if (!this.armed || this.started || !shellPrompt.test(serialTail.slice(-256))) {
        return false;
      }
      this.started = true;
      this.send(probeCommand);
      return true;
    }
  }

  const api = { Android4DebugWallpaper, cleanupCommand, probeCommand };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Android4DebugWallpaper = api;
})(typeof window !== "undefined" ? window : globalThis);

;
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

;
"use strict";

// Reads the Debug-only v86 fault ring without touching guest memory. Each
// record is validated by its one-based sequence before it is reported.
(function(root) {
  const SIZE = 64;
  const FIELDS = 12;

  function shouldUseDiagnosticCore({ debugBridge, launchFlag, engine, quickBoot,
                                     gpuDiagnostic, android4Image }) {
    return !!debugBridge && launchFlag === true && engine === "standard" &&
      !!quickBoot && !!gpuDiagnostic && !!android4Image;
  }

  function unsigned(value) {
    if (!Number.isInteger(value) || value < -0x80000000 || value > 0xffffffff) {
      throw new Error("Malformed page-fault diagnostic value");
    }
    return value >>> 0;
  }

  class Android4DebugPageFaultRing {
    constructor() {
      this.lastSequence = 0;
    }

    sample(exports) {
      const empty = { available: false, count: null, records: [], overwritten: 0, reset: false };
      if (typeof exports?.v86_diag_page_fault_count !== "function" ||
          typeof exports?.v86_diag_page_fault_get !== "function") return empty;

      try {
        const count = unsigned(exports.v86_diag_page_fault_count());
        const previous = this.lastSequence;
        // A small backwards jump means the guest core restarted. A true u32
        // wrap jumps backwards by almost the entire counter range.
        const reset = count < previous && previous - count < 0x80000000;
        const firstUnread = reset ? 0 : previous;
        const unseen = (count - firstUnread) >>> 0;
        const readable = Math.min(unseen, SIZE);
        const records = [];
        for (let offset = readable - 1; offset >= 0; offset--) {
          const sequence = (count - offset) >>> 0;
          if (!sequence || unsigned(exports.v86_diag_page_fault_get(sequence, 0)) !== sequence) {
            continue;
          }
          const fields = [sequence];
          for (let field = 1; field < FIELDS; field++) {
            fields.push(unsigned(exports.v86_diag_page_fault_get(sequence, field)));
          }
          const flags = fields[6];
          records.push({
            seq: sequence, cr2: fields[1], eip: fields[2], cr3: fields[3],
            esp: fields[4], errorCode: fields[5], flags,
            stackWord: fields[7], instructionLow: fields[8],
            instructionHigh: fields[9], linearEip: fields[10], ebp: fields[11],
            instructionFetch: !!(flags & 1), jit: !!(flags & 2),
            stackWordValid: !!(flags & 4), instructionLowValid: !!(flags & 8),
            instructionHighValid: !!(flags & 16),
          });
        }
        this.lastSequence = count;
        return { available: true, count, records,
          overwritten: Math.max(0, unseen - SIZE), reset };
      } catch (_) {
        return empty;
      }
    }
  }

  const api = { Android4DebugPageFaultRing, shouldUseDiagnosticCore, SIZE, FIELDS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Android4DebugPageFaultRing = api;
})(typeof window !== "undefined" ? window : globalThis);

;
"use strict";

(() => {
  const storageSuffix = "-perf";
  const catalogKey = "v86.web.catalog.v1" + storageSuffix;
  const supported = window.isSecureContext && navigator.storage?.getDirectory && navigator.locks;
  const info = document.querySelector("#browser-install-info");
  if (!supported) {
    const note = document.querySelector("#browser-storage-note");
    note.textContent = "Open over HTTPS or localhost to import and save guest images.";
    note.hidden = false;
    return;
  }

  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = ".iso,.img,.raw";
  picker.hidden = true;
  document.body.append(picker);

  function pickFile() {
    return new Promise(resolve => {
      const finish = () => {
        const file = picker.files[0] ?? null;
        picker.removeEventListener("change", finish);
        picker.removeEventListener("cancel", finish);
        resolve(file);
      };
      picker.value = "";
      picker.addEventListener("change", finish);
      picker.addEventListener("cancel", finish);
      picker.click();
    });
  }

  function createWorker() {
    const worker = new Worker("/GQTDH0WWKXK1/pwa/storage-worker.js");
    const pending = new Map();
    let id = 0;
    let failure;
    function fail(error) {
      failure = error;
      worker.terminate();
      for (const { reject } of pending.values()) reject(error);
      pending.clear();
    }
    worker.onmessage = ({ data }) => {
      const request = pending.get(data.id);
      if (!request) return;
      pending.delete(data.id);
      if (data.error) request.reject(new Error(data.error));
      else request.resolve(data.value);
    };
    worker.onerror = () => fail(new Error("Browser storage worker stopped"));
    worker.onmessageerror = () => fail(new Error("Invalid browser storage reply"));
    return {
      call(operation, values = {}, transfer = []) {
        if (failure) return Promise.reject(failure);
        return new Promise((resolve, reject) => {
          const requestId = ++id;
          pending.set(requestId, { resolve, reject });
          try { worker.postMessage({ ...values, operation, id: requestId }, transfer); }
          catch (error) { pending.delete(requestId); reject(error); }
        });
      },
      stop() { fail(new Error("Browser disk was closed")); },
    };
  }

  async function withWorker(operation, values) {
    const worker = createWorker();
    try { return await worker.call(operation, values); }
    finally { worker.stop(); }
  }

  async function directory() {
    return (await navigator.storage.getDirectory()).getDirectoryHandle("v86-web" + storageSuffix, { create: true });
  }

  const readCatalog = () => JSON.parse(localStorage.getItem(catalogKey)) ?? { selectedId: null, images: [] };
  const saveCatalog = catalog => localStorage.setItem(catalogKey, JSON.stringify(catalog));
  const withCatalog = callback => navigator.locks.request(catalogKey, () => callback(readCatalog()));
  const mediaName = id => id + ".media";
  const diskName = id => id + ".raw";
  const validId = id => typeof id === "string" && /^[a-f0-9-]{36}$/.test(id);
  function findImage(catalog, id) {
    const item = validId(id) && catalog.images.find(image => image.id === id);
    if (!item) throw new Error("Boot image is missing");
    return item;
  }
  async function imageCatalog(catalog) {
    const store = await directory();
    const images = [];
    for (const item of catalog.images) {
      if (!validId(item.id)) continue;
      try {
        const handle = await store.getFileHandle(mediaName(item.id));
        const file = item.kind === "iso" ? await handle.getFile() : null;
        if (file && file.size !== item.size) continue;
        images.push({ ...item, file, url: "/import/" + item.id });
      } catch (error) {
        if (error.name !== "NotFoundError") throw error;
      }
    }
    const selectedId = images.some(item => item.id === catalog.selectedId) ? catalog.selectedId : null;
    return { images, selectedId };
  }

  const images = {
    async postMessage({ op, id, settings, compatibleSha256 }) {
      const file = op === "pick" ? await pickFile() : null;
      return withCatalog(async catalog => {
        if (op === "status" || (op === "pick" && !file)) return imageCatalog(catalog);
        if (op === "pick") {
          const extension = /\.(iso|img|raw)$/i.exec(file.name)?.[1]?.toLowerCase();
          if (!extension || !file.size || file.size % (extension === "iso" ? 2048 : 512)) {
            throw new Error("Select a sector-aligned ISO, IMG, or RAW file.");
          }
          const item = { id: crypto.randomUUID(), name: file.name, size: file.size,
            kind: extension === "iso" ? "iso" : "disk" };
          try {
            item.sha256 = await withWorker("import", { file, name: mediaName(item.id) });
            if (compatibleSha256 && !compatibleSha256.includes(item.sha256)) {
              throw new Error("Choose a supported Android KitKat fastboot ISO.");
            }
            catalog.images.push(item);
            if (!compatibleSha256) catalog.selectedId = item.id;
            saveCatalog(catalog);
          } catch (error) {
            await (await directory()).removeEntry(mediaName(item.id)).catch(() => {});
            throw error;
          }
          return imageCatalog(catalog);
        }
        if (op === "select" && id == null) {
          catalog.selectedId = null;
        } else {
          const item = findImage(catalog, id);
          switch (op) {
            case "select": catalog.selectedId = id; break;
            case "verifyAndroid4LegacyJNI": return { sha256: item.sha256 };
            case "saveAndroid4Settings": item.android4Settings = settings; break;
            case "saveMachineSettings": item.machineSettings = settings; break;
            case "delete":
              if (item.disk) throw new Error("This ISO has a saved disk.");
              await (await directory()).removeEntry(mediaName(id));
              catalog.images = catalog.images.filter(image => image.id !== id);
              if (catalog.selectedId === id) catalog.selectedId = null;
              break;
            default: throw new Error("Unsupported browser image operation");
          }
        }
        saveCatalog(catalog);
        if (op.startsWith("save")) return;
        return imageCatalog(catalog);
      });
    },
  };

  const disks = {
    postMessage({ op, imageId }) {
      return withCatalog(async catalog => {
        const item = findImage(catalog, imageId);
        if (op === "create" || op === "createAndroid") {
          if (!item.disk) {
            const prepared = op === "createAndroid";
            const size = prepared ? 1024 ** 3 : 2 * 1024 ** 3;
            await withWorker("create", { name: diskName(imageId), size, prepared });
            item.disk = { size, prepared };
            saveCatalog(catalog);
          }
        } else if (op !== "status") throw new Error("Unsupported browser disk operation");
        return { imageId, url: "/scratch/images/" + diskName(imageId),
          exists: !!item.disk, ...item.disk, legacyAvailable: false };
      });
    },
  };

  async function openDisk(id, raw, size) {
    if (!validId(id)) throw new Error("Invalid browser disk identity");
    const worker = createWorker();
    try { await worker.call("open", { name: raw ? mediaName(id) : diskName(id), size }); }
    catch (error) { worker.stop(); throw error; }
    return {
      read: (offset, length) => worker.call("read", { offset, length }),
      write(offset, bytes, transferOwnership = false) {
        const data = transferOwnership && bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
          ? bytes : bytes.slice();
        return worker.call("write", { offset, bytes: data }, [data.buffer]);
      },
      flush: () => worker.call("flush"),
      close: () => worker.call("close").finally(() => worker.stop()),
    };
  }

  if (matchMedia("(display-mode: standalone)").matches || navigator.standalone) info.hidden = true;
  else info.textContent = "On iPhone or iPad, use Safari → Share → Add to Home Screen to install.";
  window.V86BrowserHost = { images, disks, openDisk };
})();

;
"use strict";

// A read-only FAT16 disk assembled from metadata and Blob slices. The browser
// does not read APK contents into JS or copy a second set of files on each boot.
(() => {
  const sector = 512;
  const entriesPerSector = 16;
  const label = new TextEncoder().encode("V86 SHARE  ");
  const nameOffsets = [1, 3, 5, 7, 9, 14, 16, 18, 20, 22, 24, 28, 30];
  const encoder = new TextEncoder();
  const zeros = new Uint8Array(1024 * 1024);
  const maxBytes = 512 * 1024 * 1024;
  const maxFiles = 128;
  const folded = name => name.toLowerCase();

  function checkedName(name) {
    const normalized = name.normalize("NFC");
    if (!normalized.length || normalized.length > 255 || /[. ]$/.test(normalized) ||
        /[\u0000-\u001f\uffff"*/:<>?\\|]/.test(normalized)) {
      throw new Error(`Android Share cannot use the filename “${name}”.`);
    }
    return normalized;
  }

  function checkCapacity(files) {
    if (files.length > maxFiles) throw new Error(`Android Share supports up to ${maxFiles} files.`);
    const size = files.reduce((sum, file) => sum + file.size, 0);
    if (!Number.isSafeInteger(size) || size > maxBytes) {
      throw new Error("Android Share supports up to 512 MiB of files.");
    }
  }

  function computeLayout(inputs, partitioned) {
    const rootEntries = Math.max(512,
      Math.ceil((1 + inputs.reduce((sum, item) => sum + item.lfnEntries + 1, 0)) /
        entriesPerSector) * entriesPerSector);
    for (const sectorsPerCluster of [8, 16, 32, 64]) {
      const clusterBytes = sectorsPerCluster * sector;
      const usedClusters = inputs.reduce((count, item) => count + Math.ceil(item.file.size / clusterBytes), 0);
      const minClusters = partitioned ? Math.max(4096, 32 * 1024 * 1024 / clusterBytes) : 4096;
      const clusters = Math.max(minClusters, usedClusters);
      if (clusters > 0xffee) continue;
      const fatSectors = Math.ceil((clusters + 2) * 2 / sector);
      const metadataSectors = 1 + 2 * fatSectors + rootEntries / entriesPerSector;
      const totalSectors = metadataSectors + clusters * sectorsPerCluster;
      return { rootEntries, sectorsPerCluster, clusterBytes, usedClusters, clusters, fatSectors,
        metadataSectors, totalSectors, startSector: partitioned ? 2048 : 0 };
    }
    throw new Error("The selected files do not fit the FAT16 share.");
  }

  function writeBootSector(bytes, layout) {
    const { startSector, totalSectors, sectorsPerCluster, rootEntries, fatSectors } = layout;
    if (startSector) {
      const mbr = new DataView(bytes.buffer, 0, sector);
      mbr.setUint32(440, 0x56385348, true);
      bytes.set([0, 0xfe, 0xff, 0xff, 0x0e, 0xfe, 0xff, 0xff], 446);
      mbr.setUint32(454, startSector, true);
      mbr.setUint32(458, totalSectors, true);
      mbr.setUint16(510, 0xaa55, true);
    }
    const boot = bytes.subarray(startSector * sector, (startSector + 1) * sector);
    const view = new DataView(boot.buffer, boot.byteOffset, sector);
    boot.set([0xeb, 0x3c, 0x90]);
    boot.set(encoder.encode("V86SHARE"), 3);
    view.setUint16(11, sector, true);
    boot[13] = sectorsPerCluster;
    view.setUint16(14, 1, true);
    boot[16] = 2;
    view.setUint16(17, rootEntries, true);
    if (totalSectors <= 0xffff) view.setUint16(19, totalSectors, true);
    else view.setUint32(32, totalSectors, true);
    boot[21] = 0xf8;
    view.setUint16(22, fatSectors, true);
    view.setUint16(24, 63, true);
    view.setUint16(26, 255, true);
    view.setUint32(28, startSector, true);
    boot[36] = 0x80;
    boot[38] = 0x29;
    view.setUint32(39, 0x56383653, true);
    boot.set(label, 43);
    boot.set(encoder.encode("FAT16   "), 54);
    boot.set([0xfa, 0xf4, 0xeb, 0xfd], 62);
    view.setUint16(510, 0xaa55, true);
  }

  function addPadding(parts, length) {
    while (length > 0) {
      const take = Math.min(zeros.length, length);
      parts.push(zeros.subarray(0, take));
      length -= take;
    }
  }

  function create(files, { partitioned = false } = {}) {
    checkCapacity(files.map(entry => entry.file));
    const names = new Set();
    const inputs = files.map(({ name, file }) => {
      const canonical = checkedName(name);
      const key = folded(canonical);
      if (names.has(key)) throw new Error(`Android Share already contains “${canonical}”.`);
      names.add(key);
      return { name: canonical, file, lfnEntries: Math.ceil(canonical.length / nameOffsets.length) };
    });
    const layout = computeLayout(inputs, partitioned);
    const metadata = new Uint8Array((layout.startSector + layout.metadataSectors) * sector);
    writeBootSector(metadata, layout);
    const fatOffset = (layout.startSector + 1) * sector;
    const fatLength = layout.fatSectors * sector;
    const fat = new DataView(metadata.buffer, fatOffset, fatLength);
    fat.setUint16(0, 0xfff8, true);
    fat.setUint16(2, 0xffff, true);
    const dir = metadata.subarray(fatOffset + fatLength * 2);
    const directory = new DataView(dir.buffer, dir.byteOffset, dir.length);
    dir.set(label);
    dir[11] = 0x08;
    directory.setUint16(24, 0x21, true);
    const parts = [metadata];
    let sequence = 0;
    let offset = 32;
    let cluster = 2;
    for (const entry of inputs) {
      const { name, lfnEntries, file } = entry;
      const extension = (name.includes(".") ? name.split(".").at(-1) : "")
        .toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3);
      let alias;
      do {
        alias = `V86${(++sequence).toString(16).toUpperCase().padStart(5, "0")}`;
      } while (names.has(folded(alias + (extension ? "." + extension : ""))));
      const shortName = encoder.encode(alias + extension.padEnd(3));
      const checksum = shortName.reduce((sum, byte) => (((sum >>> 1) | (sum << 7)) + byte) & 0xff, 0);
      for (let ordinal = lfnEntries; ordinal > 0; ordinal--) {
        dir[offset] = ordinal | (ordinal === lfnEntries ? 0x40 : 0);
        dir[offset + 11] = 0x0f;
        dir[offset + 13] = checksum;
        for (const [index, field] of nameOffsets.entries()) {
          const at = (ordinal - 1) * nameOffsets.length + index;
          directory.setUint16(offset + field, at < name.length ? name.charCodeAt(at) :
            at === name.length ? 0 : 0xffff, true);
        }
        offset += 32;
      }
      const clusters = Math.ceil(file.size / layout.clusterBytes);
      dir.set(shortName, offset);
      dir[offset + 11] = 0x21;
      for (const field of [16, 18, 24]) directory.setUint16(offset + field, 0x21, true);
      directory.setUint16(offset + 26, clusters ? cluster : 0, true);
      directory.setUint32(offset + 28, file.size, true);
      offset += 32;
      const end = cluster + clusters;
      for (; cluster < end; cluster++) fat.setUint16(cluster * 2, cluster + 1 === end ? 0xffff : cluster + 1, true);
      parts.push(file);
      addPadding(parts, clusters * layout.clusterBytes - file.size);
    }
    metadata.copyWithin(fatOffset + fatLength, fatOffset, fatOffset + fatLength);
    addPadding(parts, (layout.clusters - layout.usedClusters) * layout.clusterBytes);
    return new Blob(parts, { type: "application/octet-stream" });
  }

  const api = { create, checkedName, checkCapacity, folded };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else window.V86ShareVolume = api;
})();

;
"use strict";

(() => {
  const panel = document.querySelector("#browser-share-section");
  if (!panel || !window.V86BrowserHost || !window.V86ShareVolume || !window.indexedDB) return;
  const { create, checkedName, checkCapacity, folded } = window.V86ShareVolume;
  const add = document.querySelector("#browser-share-add");
  const list = document.querySelector("#browser-share-files");
  const status = document.querySelector("#browser-share-status");
  const picker = document.querySelector("#browser-share-picker");
  const storeName = "files";
  const storageSuffix = "-perf";
  let database;
  let busy = false;
  const videoInstaller = "V86HostVideo.apk";

  function openDatabase() {
    return database ??= new Promise((resolve, reject) => {
      const request = indexedDB.open("v86-web-shared-files" + storageSuffix, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: "key" });
      request.onsuccess = () => {
        const result = request.result;
        result.onversionchange = () => { result.close(); database = null; };
        resolve(result);
      };
      request.onerror = () => { database = null; reject(request.error); };
    });
  }

  async function transaction(mode, write) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      let files;
      let failure;
      const request = store.getAll();
      request.onsuccess = () => {
        files = request.result;
        if (write) {
          try { write(store, files); }
          catch (error) { failure = error; tx.abort(); }
        }
      };
      tx.oncomplete = () => resolve(files);
      tx.onabort = () => reject(failure ?? tx.error ?? new Error("Could not save shared files."));
    });
  }

  function showFiles(files) {
    list.replaceChildren();
    for (const { key, name, file } of files) {
      const row = document.createElement("li");
      const title = document.createElement("span");
      title.textContent = `${name} · ${(file.size / 1024 ** 2).toFixed(1)} MiB`;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "panel-button";
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", `Remove ${name} from shared copies`);
      remove.onclick = () => change(() =>
        transaction("readwrite", store => store.delete(key)), "Shared copy removed. Restart the guest to refresh.");
      row.append(title, remove);
      list.append(row);
    }
    list.hidden = !files.length;
  }

  async function change(update, message) {
    if (busy) return;
    busy = true;
    add.disabled = true;
    status.textContent = "Updating shared files…";
    try {
      await update();
      showFiles(await transaction("readonly"));
      status.textContent = message;
    } catch (error) {
      status.textContent = `Could not update shared files. ${error.message}`;
    } finally { busy = false; add.disabled = false; }
  }

  add.addEventListener("click", () => picker.click());
  picker.addEventListener("change", () => {
    const picked = Array.from(picker.files);
    picker.value = "";
    if (!picked.length) return;
    void change(() => transaction("readwrite", (store, previous) => {
      const additions = new Map();
      for (const file of picked) {
        const name = checkedName(file.name);
        const key = folded(name);
        if (additions.has(key)) throw new Error(`Choose one copy of “${name}”.`);
        additions.set(key, { name, key, file });
      }
      const combined = previous.filter(entry => !additions.has(entry.key)).concat([...additions.values()]);
      checkCapacity(combined.map(entry => entry.file));
      for (const entry of additions.values()) store.put(entry);
    }), "Files saved on this device. Start or restart the guest to attach them.");
  });
  panel.hidden = false;
  transaction("readonly").then(showFiles, error => {
    status.textContent = `Shared files are unavailable. ${error.message}`;
  });

  window.V86BrowserShare = {
    async postMessage({ op, partitioned, includeHostVideo }) {
      // The stored Blobs remain alive through this boot's immutable disk view.
      // Closing the VM drops the view. A later boot sees the edited file list.
      if (op === "release") return;
      if (op !== "prepare") throw new Error("Unsupported browser share operation.");
      let files = await transaction("readonly");
      if (includeHostVideo) {
        const response = await fetch(`/GQTDH0WWKXK1/pwa/${videoInstaller}`);
        if (!response.ok) throw new Error("The host video player installer is unavailable.");
        const file = await response.blob();
        if (file.size === 0 || file.size > 32 * 1024) throw new Error("Invalid host video player installer.");
        const key = folded(videoInstaller);
        files = files.filter(entry => entry.key !== key).concat({ name: videoInstaller, key, file });
      }
      if (!files.length) return { fileCount: 0 };
      const file = create(files, { partitioned });
      const id = crypto.randomUUID();
      return { id, size: file.size, url: "/share/" + id + ".img", file, fileCount: files.length };
    },
  };
})();

;
"use strict";

(function(root) {
  const prefix = "V86VID1:";
  const maxLine = prefix.length + Math.ceil(4096 * 4 / 3);
  const decoder = new TextDecoder("utf-8", { fatal: true });

  function decodeVideoFrame(line) {
    if (!line.startsWith(prefix) || line.length > maxLine) return null;
    const encoded = line.slice(prefix.length);
    if (!/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
    try {
      const bytes = Uint8Array.from(atob(encoded.replaceAll("-", "+").replaceAll("_", "/")),
        character => character.charCodeAt(0));
      if (bytes.length > 4096) return null;
      const input = decoder.decode(bytes);
      if (/[\u0000-\u0020\u007f\\]/.test(input)) return null;
      const url = new URL(input);
      const host = url.hostname.replace(/\.$/, "");
      if (url.protocol !== "https:" || url.username || url.password ||
          !/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/.test(host) ||
          /(?:\.|^)(?:localhost|local|internal|home\.arpa)$/.test(host)) return null;
      // Media may use query parameters for authorization. Do not log, display,
      // or persist the full URL.
      return url;
    } catch (_) {
      return null;
    }
  }

  function receiveVideoFrames(onVideo) {
    let line = "";
    let tooLong = false;
    return byte => {
      if (byte === 13) return;
      if (byte === 10) {
        const frame = tooLong ? null : decodeVideoFrame(line);
        line = "";
        tooLong = false;
        if (frame) onVideo(frame);
      } else if (!tooLong) {
        if (line.length === maxLine || byte < 32 || byte > 126) {
          line = "";
          tooLong = true;
        } else line += String.fromCharCode(byte);
      }
    };
  }

  function connect(vm, dialog, canPlayGuestVideo, releaseGuestInput) {
    const video = dialog.querySelector("video");
    const status = dialog.querySelector("[role=status]");
    const start = dialog.querySelector("[data-play-video]");
    const back = dialog.querySelector("[data-back-to-android]");
    let pending = null;
    let paused = null;
    let returning = false;
    let disconnected = false;

    const receive = receiveVideoFrames(url => {
      if (dialog.open || returning || !canPlayGuestVideo()) return;
      releaseGuestInput();
      pending = url;
      video.hidden = true;
      start.hidden = false;
      status.textContent = `Play video from ${url.host} on this device?`;
      dialog.showModal();
    });
    const clearVideo = () => {
      pending = null;
      if (video.hasAttribute("src")) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
    };
    const close = () => {
      // The close event can be delivered after a pending guest restart.
      if (dialog.open) return;
      clearVideo();
      const stop = paused;
      paused = null;
      if (stop) {
        returning = true;
        stop.then(() => {
          if (!disconnected && canPlayGuestVideo() && !vm.is_running()) return vm.run();
        }).catch(() => console.warn("Could not resume Android after host video playback."))
          .finally(() => { returning = false; });
      }
    };
    const failed = () => {
      if (dialog.open && video.hasAttribute("src")) {
        status.textContent = "This stream could not play here. Return to Android to try its player.";
      }
    };
    const playing = () => {
      if (!dialog.open || !video.hasAttribute("src") || !canPlayGuestVideo()) return;
      status.textContent = "";
      if (!paused && vm.is_running()) {
        paused = vm.stop().catch(() => console.warn("Could not pause Android for host video playback."));
      }
    };
    start.onclick = () => {
      if (!pending || !canPlayGuestVideo()) { dialog.close(); return; }
      video.src = pending.href;
      pending = null;
      status.textContent = "Opening video…";
      video.hidden = false;
      start.hidden = true;
      video.play().catch(failed);
    };
    back.onclick = () => dialog.close();
    dialog.addEventListener("close", close);
    video.addEventListener("error", failed);
    video.addEventListener("playing", playing);
    vm.add_listener("serial2-output-byte", receive);
    return () => {
      disconnected = true;
      vm.remove_listener("serial2-output-byte", receive);
      dialog.removeEventListener("close", close);
      video.removeEventListener("error", failed);
      video.removeEventListener("playing", playing);
      start.onclick = null;
      back.onclick = null;
      if (dialog.open) dialog.close();
      clearVideo();
    };
  }

  const api = { decodeVideoFrame, receiveVideoFrames, connect };
  if (typeof module === "object" && module.exports) module.exports = api;
  root.V86HostVideo = api;
})(globalThis);

;
"use strict";

// These files ship in the app bundle and share one local WKWebView origin.
const ASSETS = {
  wasm: "/GQTDH0WWKXK1/assets/v86.wasm",
  android4Wasm: "/GQTDH0WWKXK1/assets/android4-x86/v86-bulk-cache-clear.wasm",
  android4OptimizedWasm: "/GQTDH0WWKXK1/assets/android4-x86/v86-partial-eviction-64.wasm",
  android4PageFaultWasm: "/GQTDH0WWKXK1/assets/android4-x86/v86-fennec-pagefault-diag.wasm",
  virglWasm: "/GQTDH0WWKXK1/assets/v64/v86.wasm",
  coldVirglWasm: "/GQTDH0WWKXK1/assets/v64/v86-coldjit.wasm",
  cappedVirglWasm: "/GQTDH0WWKXK1/assets/v64/v86-lowmem.wasm",
  budgetVirglWasm: "/GQTDH0WWKXK1/assets/v64/v86-budget96.wasm",
  budget128VirglWasm: "/GQTDH0WWKXK1/assets/v64/v86-budget128.wasm",
  recycleVirglWasm: "/GQTDH0WWKXK1/assets/v64/v86-recycle.wasm",
  recycle96VirglWasm: "/GQTDH0WWKXK1/assets/v64/v86-recycle96.wasm",
  pauseJitVirglWasm: "/GQTDH0WWKXK1/assets/v64/v86-pause-jit.wasm",
  pauseRdtscJitVirglWasm: "/GQTDH0WWKXK1/assets/v64/v86-pause-rdtsc-jit.wasm",
  virglCpuWorker: "/GQTDH0WWKXK1/assets/v64/cpu-worker.js",
  virglUsb: "/GQTDH0WWKXK1/assets/v64/v86-usb-pointer.js",
  scanoutDiagnostic: "/GQTDH0WWKXK1/assets/v64/glbridge/scanout-canvas2d-diagnostic.js",
  bios: "/GQTDH0WWKXK1/assets/seabios.bin",
  vgaBios: "/GQTDH0WWKXK1/assets/vgabios.bin",
  linux: "/GQTDH0WWKXK1/assets/linux.iso",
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
const storageSuffix = "-perf";
const perfPreview = !!browserHost && (false || storageSuffix === "-perf");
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
  const prefix = "/GQTDH0WWKXK1/assets/emugl-android4-diagnostic/";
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
        webgpuBridgeLoad = loadClassicScript("/GQTDH0WWKXK1/assets/v64/glbridge/libv86-webgpu.js",
          "Could not load the WebGPU renderer asset.")
          .then(() => debugMetricsBridge
            ? loadClassicScript(ASSETS.scanoutDiagnostic,
              "Could not load the Debug display diagnostic asset.")
            : undefined)
          .catch((error) => { webgpuBridgeLoad = null; throw error; });
      }
      workerVirglEngineLoad = webgpuBridgeLoad.then(() =>
        loadClassicScript("/GQTDH0WWKXK1/assets/v64/libv86-worker.js", "Could not load the CPU worker emulator asset.")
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
      webgpuBridgeLoad = loadClassicScript("/GQTDH0WWKXK1/assets/v64/glbridge/libv86-webgpu.js",
        "Could not load the WebGPU renderer asset.")
        .then(() => debugMetricsBridge
          ? loadClassicScript(ASSETS.scanoutDiagnostic,
            "Could not load the Debug display diagnostic asset.")
          : undefined)
        .catch((error) => { webgpuBridgeLoad = null; throw error; });
    }
    virglEngineLoad = webgpuBridgeLoad.then(() =>
      loadClassicScript("/GQTDH0WWKXK1/assets/v64/libv86.js", "Could not load the VirGL emulator asset.")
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
    script.src = "/GQTDH0WWKXK1/assets/libv86-virtio.js";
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
      options.graphics_adapter_path = "/GQTDH0WWKXK1/assets/v64/v86-virtio-gpu.js";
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
