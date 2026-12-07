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
