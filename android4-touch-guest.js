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
  const response = await fetch("/android4-houdini.sh");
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
