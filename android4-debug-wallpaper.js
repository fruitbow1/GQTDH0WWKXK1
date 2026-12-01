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
