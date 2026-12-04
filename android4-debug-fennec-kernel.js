"use strict";

// One-shot Debug probe for a Fennec Compositor crash. Guest output is already
// captured by the native Debug serial recorder; keep the serial report bounded.
(function(root) {
  const shellPrompt = /(?:root@x86:\/|x86:\/|console:\/)\s*#\s*$/;
  const probeCommand = String.raw`(
    n=0;
    while [ "$(getprop sys.boot_completed)" != 1 ] && [ "$n" -lt 180 ]; do
      sleep 1; n=$((n+1));
    done;
    echo V86_FENNEC_KERNEL_BOOT=$(getprop sys.boot_completed);
    if [ "$(getprop sys.boot_completed)" = 1 ]; then
      if [ -f /proc/sys/debug/exception-trace ]; then
        echo 1 > /proc/sys/debug/exception-trace;
        echo V86_FENNEC_EXCEPTION_TRACE=$(cat /proc/sys/debug/exception-trace);
      else
        echo V86_FENNEC_EXCEPTION_TRACE=unavailable;
      fi;
      if [ -f /proc/sys/kernel/print-fatal-signals ]; then
        echo 1 > /proc/sys/kernel/print-fatal-signals;
        echo V86_FENNEC_PRINT_FATAL=$(cat /proc/sys/kernel/print-fatal-signals);
      else
        echo V86_FENNEC_PRINT_FATAL=unavailable;
      fi;
      am force-stop org.mozilla.fennec_fdroid;
      am start -n org.mozilla.fennec_fdroid/.App;
      p=; n=0;
      while [ -z "$p" ] && [ "$n" -lt 20 ]; do
        set -- $(ps | grep org.mozilla.fennec_fdroid | head -n 1);
        p=$2;
        [ -n "$p" ] || sleep 1;
        n=$((n+1));
      done;
      echo V86_FENNEC_KERNEL_PID=$p;
      if [ -n "$p" ]; then
        maps=/data/local/tmp/v86-fennec-kernel-maps.txt;
        n=0; tid=;
        while [ -d "/proc/$p" ] && [ "$n" -lt 50 ]; do
          if [ -r "/proc/$p/maps" ] && grep -q libxul.so "/proc/$p/maps"; then
            cat "/proc/$p/maps" > "$maps";
          fi;
          if [ -z "$tid" ]; then
            for t in /proc/$p/task/*; do
              [ -r "$t/comm" ] || continue;
              [ "$(cat "$t/comm")" = Compositor ] && tid=$t;
            done;
            [ -n "$tid" ] && echo V86_FENNEC_COMPOSITOR_TASK=$tid;
          fi;
          sleep 1; n=$((n+1));
        done;
        echo V86_FENNEC_KERNEL_MONITOR_SECONDS=$n;
        echo V86_FENNEC_KERNEL_MAPS=$maps;
        if [ -f "$maps" ]; then
          grep -E 'libxul|libEGL|libGLES|libmozglue|libc[.]so' "$maps" | head -n 24;
        fi;
      fi;
      dmesg | tail -n 160 > /data/local/tmp/v86-fennec-kernel-dmesg.txt;
      echo V86_FENNEC_KERNEL_DMESG=/data/local/tmp/v86-fennec-kernel-dmesg.txt;
      tail -n 80 /data/local/tmp/v86-fennec-kernel-dmesg.txt;
      for d in /data/data/org.mozilla.fennec_fdroid/files/mozilla/*.default*/minidumps
        "/data/data/org.mozilla.fennec_fdroid/files/mozilla/Crash Reports/pending"; do
        [ -d "$d" ] || continue;
        echo V86_FENNEC_DUMPS_DIR=$d;
        found=0;
        for f in "$d"/*.dmp "$d"/*.extra; do
          [ -f "$f" ] || continue;
          echo V86_FENNEC_DUMP=$f;
          found=$((found+1));
          [ "$found" -ge 5 ] && break;
        done;
      done;
      echo V86_FENNEC_KERNEL_DONE;
    fi
  ) </dev/null >/dev/ttyS0 2>&1
`.replace(/\s*\n\s*/g, " ").trim() + "\n";

  class Android4DebugFennecKernel {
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

  const api = { Android4DebugFennecKernel, probeCommand };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Android4DebugFennecKernel = api;
})(typeof window !== "undefined" ? window : globalThis);
