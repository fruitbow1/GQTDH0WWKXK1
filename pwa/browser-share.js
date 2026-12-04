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
  const storageSuffix = /* V86_STORAGE_SUFFIX */ "";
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
        const response = await fetch(`/pwa/${videoInstaller}`);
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
