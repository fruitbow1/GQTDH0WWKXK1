"use strict";

let consume;
let host;
let lastSample = 0;
function showError(error) {
  self.postMessage({ type: "error", message: error?.message || String(error) });
}

self.onmessage = ({ data }) => {
  try {
    if (data.type === "start" && !host) {
      importScripts(...data.scripts);
      const machine = {
        add_listener(_event, listener) { consume = listener; },
        remove_listener() { consume = undefined; },
        bus: { send(_event, bytes) { self.postMessage({ type: "reply", bytes }, [bytes.buffer]); } },
      };
      ({ host } = self.createEmuGLRenderer(machine, data.canvas, {
        ...data.options, onError: showError,
        onPresent: count => {
          // The worker canvas presents directly. The UI only needs a first-frame signal.
          if (count === 1) self.postMessage({ type: "present", count });
        },
      }));
      self.postMessage({ type: "ready" });
    } else if (data.type === "commands" && consume) {
      consume(data.bytes);
      self.postMessage({ type: "processed", length: data.bytes.byteLength });
      const now = performance.now();
      if (now - lastSample >= 1000 && consume) {
        lastSample = now;
        self.postMessage({ type: "metrics", value: host.rendererMetrics() });
      }
    }
  } catch (error) { showError(error); }
};
