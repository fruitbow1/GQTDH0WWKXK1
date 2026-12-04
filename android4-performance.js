"use strict";

(function(root) {
  function guestBootTuning({ lowRam = false, lean = false, virtioNet = false, ideSwap = false } = {}) {
    const properties = [
      ...(lowRam ? ["ro.config.low_ram=true"] : []),
      ...(lean ? ["ro.radio.noril=true"] : []),
    ];
    const disableIdeSwap = (lowRam || lean) && !ideSwap;
    const awkRules = [
      ...(lean ? ['/^service (ril-daemon|bluetoothd) / { print; print "    disabled"; next }'] : []),
      ...(disableIdeSwap ? ['$1 == "start" && ($2 == "v86-emugl-swap" || $2 == "vs") { next }'] : []),
      ...(virtioNet ? ['$0 == "service v86-emugl-broker /v86emugl/emugl-broker" { print $0, vport; next }'] : []),
      "{ print }",
    ].join(" ");
    return [
      properties.length ? `printf '\\n%s\\n' ${properties.join(" ")} >>/android/default.prop\n` : "",
      virtioNet ? `modprobe virtio_net || echo 'v86-perf: VirtIO net module unavailable'
v86_vport=/dev/vport1p1
for v86_sys in /sys/class/virtio-ports/vport*p1; do
    [ -e "$v86_sys" ] && v86_vport="/dev/\${v86_sys##*/}" && break
done
` : "",
      lean || virtioNet || disableIdeSwap ? `v86_rc=/android/init.rc
awk ${virtioNet ? '-v vport="$v86_vport" ' : ""}'${awkRules}' "$v86_rc" >/android/.v86-lean.rc &&
    cat /android/.v86-lean.rc >"$v86_rc"
rm -f /android/.v86-lean.rc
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
