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
