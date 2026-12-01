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
