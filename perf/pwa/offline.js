"use strict";

(() => {
  const appRoot = new URL("../", document.currentScript.src);
  const localUrl = path => new URL(path, appRoot).href;
  if ([appRoot.pathname, appRoot.pathname + "install"].includes(location.pathname) &&
      location.hash === "#android") {
    location.replace(localUrl("android/"));
    return;
  }
  const setup = document.querySelector("#offline-setup");
  const retry = document.querySelector("#offline-retry");
  const status = document.querySelector("#offline-status");
  const progress = document.querySelector("#offline-progress");
  const shell = document.querySelector(".app-shell");
  const workers = navigator.serviceWorker;
  const updateCheck = document.querySelector("#web-update-check");
  const updateApply = document.querySelector("#web-update-apply");
  const updateStatus = document.querySelector("#web-update-status");
  if (!window.isSecureContext || !workers) {
    status.textContent = "Open this app in a browser that supports offline storage over HTTPS.";
    progress.hidden = true;
    return;
  }

  let opening = false;
  let repairing = false;
  let checking = false;
  let applying = false;
  let registration;
  let bootScripts = [];
  const observed = new WeakSet();
  const report = message => {
    status.textContent = message;
    retry.hidden = false;
    progress.hidden = true;
  };
  function appendScript(path) {
    const script = document.createElement("script");
    script.src = localUrl(path);
    bootScripts.push(script);
    return new Promise((resolve, reject) => {
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
  }
  async function openEmulator() {
    if (opening || !workers.controller) return;
    opening = true;
    progress.value = 100;
    retry.hidden = true;
    status.textContent = "Offline download ready. Opening V86 Linux…";
    try {
      await appendScript("assets/libv86.js");
      await appendScript("pwa/emulator.js");
      setup.hidden = true;
      shell.hidden = false;
      window.dispatchEvent(new Event("resize"));
      window.dispatchEvent(new Event("v86-offline-ready"));
    } catch {
      for (const script of bootScripts) script.remove();
      bootScripts = [];
      opening = false;
      report("Could not open a downloaded file. Reconnect and try again.");
    }
  }
  function check() {
    workers.controller?.postMessage({ type: "v86-offline-status" });
  }
  function repair() {
    if (repairing || !workers.controller) return;
    repairing = true;
    status.textContent = "Restoring the offline download…";
    workers.controller.postMessage({ type: "v86-offline-repair" });
  }
  function updateMessage(message) {
    if (!updateStatus) return;
    updateStatus.hidden = false;
    updateStatus.textContent = message;
  }
  function refreshUpdateControls() {
    if (!updateCheck || !updateApply) return;
    const waiting = registration?.waiting;
    updateCheck.disabled = checking || applying || !!registration?.installing;
    updateApply.hidden = !waiting;
    updateApply.disabled = applying;
    if (waiting && !applying) updateMessage("Update ready. Restart when you’re ready to apply it.");
  }
  workers.addEventListener("message", ({ data, source }) => {
    if (data?.type !== "v86-offline") return;
    if (opening) {
      if (source !== workers.controller && data.status === "downloading") {
        updateMessage(`Downloading update… ${Math.floor(data.loaded / data.total * 100)}%`);
      } else if (source !== workers.controller && data.status === "error") {
        updateMessage("The update download failed. Check your connection and try again.");
      }
      return;
    }
    if (workers.controller && source !== workers.controller) return;
    switch (data.status) {
      case "ready": void openEmulator(); break;
      case "downloading": {
        retry.hidden = true;
        progress.hidden = false;
        const percent = Math.floor(data.loaded / data.total * 100);
        progress.value = percent;
        status.textContent = `Downloading the emulator for offline use… ${percent}%`;
        break;
      }
      case "missing": repair(); break;
      case "error":
        repairing = false;
        report(data.message || "The offline download failed.");
        break;
    }
  });
  workers.addEventListener("controllerchange", check);

  function watch(worker) {
    if (!worker || observed.has(worker)) return;
    observed.add(worker);
    const changed = () => {
      if (worker.state === "redundant" && !opening && retry.hidden && !workers.controller) {
        report("The download stopped. Check your connection and available storage, then retry.");
      }
      if (worker.state === "redundant" && opening && !registration?.waiting && !registration?.installing) {
        updateMessage("The update download stopped. Check the connection and try again.");
      }
      if (worker.state === "activated") check();
      refreshUpdateControls();
    };
    worker.addEventListener("statechange", changed);
    changed();
  }
  function observeRegistration(value) {
    if (!value || registration === value) return;
    registration = value;
    registration.addEventListener("updatefound", () => {
      if (opening) updateMessage("Downloading update…");
      watch(registration.installing);
    });
    watch(registration.installing);
    refreshUpdateControls();
  }
  updateCheck?.addEventListener("click", async () => {
    if (checking || applying) return;
    checking = true;
    refreshUpdateControls();
    updateMessage("Checking for an update…");
    try {
      observeRegistration(await workers.getRegistration());
      if (!registration) throw new Error("Offline registration is missing.");
      if (!registration.waiting) await registration.update();
      if (registration.installing) updateMessage("Downloading update…");
      else if (!registration.waiting) updateMessage("You’re up to date.");
    } catch {
      updateMessage("Could not check for an update. Reconnect to the website and try again.");
    } finally {
      checking = false;
      refreshUpdateControls();
    }
  });
  updateApply?.addEventListener("click", async () => {
    const next = registration?.waiting;
    if (!next || applying) return;
    applying = true;
    refreshUpdateControls();
    updateMessage("Saving disk writes and applying the update…");
    let restore;
    let controllerChanged;
    let timeout;
    try {
      restore = await window.V86PrepareWebUpdate?.();
      await new Promise((resolve, reject) => {
        const previous = workers.controller;
        controllerChanged = () => {
          if (workers.controller && workers.controller !== previous) resolve();
        };
        workers.addEventListener("controllerchange", controllerChanged);
        timeout = setTimeout(() => reject(new Error("The update did not activate. Try again.")), 15000);
        next.postMessage({ type: "v86-offline-activate" });
      });
      location.reload();
    } catch (error) {
      applying = false;
      refreshUpdateControls();
      updateMessage(error.message);
      try { await restore?.(); }
      catch { updateMessage("Could not resume Android after an update error. Restart when ready."); }
    } finally {
      if (controllerChanged) workers.removeEventListener("controllerchange", controllerChanged);
      clearTimeout(timeout);
    }
  });
  async function start() {
    retry.hidden = true;
    progress.hidden = false;
    progress.removeAttribute("value");
    status.textContent = "Preparing the offline download…";
    void navigator.storage?.persist?.().catch(() => {});
    if (workers.controller) {
      check();
      void workers.getRegistration().then(observeRegistration).catch(() => {});
      return;
    }
    try {
      observeRegistration(await workers.register(localUrl("service-worker.js"), { updateViaCache: "none" }));
      watch(registration.waiting || registration.active);
      check();
    } catch {
      report("Could not start the offline download. Check the connection and retry.");
    }
  }
  retry.addEventListener("click", start);
  void start();
})();
