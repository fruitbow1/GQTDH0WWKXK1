"use strict";

(() => {
  const storageSuffix = /* V86_STORAGE_SUFFIX */ "";
  const catalogKey = "v86.web.catalog.v1" + storageSuffix;
  const supported = window.isSecureContext && navigator.storage?.getDirectory && navigator.locks;
  const info = document.querySelector("#browser-install-info");
  if (!supported) {
    const note = document.querySelector("#browser-storage-note");
    note.textContent = "Open over HTTPS or localhost to import and save guest images.";
    note.hidden = false;
    return;
  }

  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = ".iso,.img,.raw";
  picker.hidden = true;
  document.body.append(picker);

  function pickFile() {
    return new Promise(resolve => {
      const finish = () => {
        const file = picker.files[0] ?? null;
        picker.removeEventListener("change", finish);
        picker.removeEventListener("cancel", finish);
        resolve(file);
      };
      picker.value = "";
      picker.addEventListener("change", finish);
      picker.addEventListener("cancel", finish);
      picker.click();
    });
  }

  function createWorker() {
    const worker = new Worker("/pwa/storage-worker.js");
    const pending = new Map();
    let id = 0;
    let failure;
    function fail(error) {
      failure = error;
      worker.terminate();
      for (const { reject } of pending.values()) reject(error);
      pending.clear();
    }
    worker.onmessage = ({ data }) => {
      const request = pending.get(data.id);
      if (!request) return;
      pending.delete(data.id);
      if (data.error) request.reject(new Error(data.error));
      else request.resolve(data.value);
    };
    worker.onerror = () => fail(new Error("Browser storage worker stopped"));
    worker.onmessageerror = () => fail(new Error("Invalid browser storage reply"));
    return {
      call(operation, values = {}, transfer = []) {
        if (failure) return Promise.reject(failure);
        return new Promise((resolve, reject) => {
          const requestId = ++id;
          pending.set(requestId, { resolve, reject });
          try { worker.postMessage({ ...values, operation, id: requestId }, transfer); }
          catch (error) { pending.delete(requestId); reject(error); }
        });
      },
      stop() { fail(new Error("Browser disk was closed")); },
    };
  }

  async function withWorker(operation, values) {
    const worker = createWorker();
    try { return await worker.call(operation, values); }
    finally { worker.stop(); }
  }

  async function directory() {
    return (await navigator.storage.getDirectory()).getDirectoryHandle("v86-web" + storageSuffix, { create: true });
  }

  const readCatalog = () => JSON.parse(localStorage.getItem(catalogKey)) ?? { selectedId: null, images: [] };
  const saveCatalog = catalog => localStorage.setItem(catalogKey, JSON.stringify(catalog));
  const withCatalog = callback => navigator.locks.request(catalogKey, () => callback(readCatalog()));
  const mediaName = id => id + ".media";
  const diskName = id => id + ".raw";
  const validId = id => typeof id === "string" && /^[a-f0-9-]{36}$/.test(id);
  function findImage(catalog, id) {
    const item = validId(id) && catalog.images.find(image => image.id === id);
    if (!item) throw new Error("Boot image is missing");
    return item;
  }
  async function imageCatalog(catalog) {
    const store = await directory();
    const images = [];
    for (const item of catalog.images) {
      if (!validId(item.id)) continue;
      try {
        const handle = await store.getFileHandle(mediaName(item.id));
        const file = item.kind === "iso" ? await handle.getFile() : null;
        if (file && file.size !== item.size) continue;
        images.push({ ...item, file, url: "/import/" + item.id });
      } catch (error) {
        if (error.name !== "NotFoundError") throw error;
      }
    }
    const selectedId = images.some(item => item.id === catalog.selectedId) ? catalog.selectedId : null;
    return { images, selectedId };
  }

  const images = {
    async postMessage({ op, id, settings, compatibleSha256 }) {
      const file = op === "pick" ? await pickFile() : null;
      return withCatalog(async catalog => {
        if (op === "status" || (op === "pick" && !file)) return imageCatalog(catalog);
        if (op === "pick") {
          const extension = /\.(iso|img|raw)$/i.exec(file.name)?.[1]?.toLowerCase();
          if (!extension || !file.size || file.size % (extension === "iso" ? 2048 : 512)) {
            throw new Error("Select a sector-aligned ISO, IMG, or RAW file.");
          }
          const item = { id: crypto.randomUUID(), name: file.name, size: file.size,
            kind: extension === "iso" ? "iso" : "disk" };
          try {
            item.sha256 = await withWorker("import", { file, name: mediaName(item.id) });
            if (compatibleSha256 && !compatibleSha256.includes(item.sha256)) {
              throw new Error("Choose a supported Android KitKat fastboot ISO.");
            }
            catalog.images.push(item);
            if (!compatibleSha256) catalog.selectedId = item.id;
            saveCatalog(catalog);
          } catch (error) {
            await (await directory()).removeEntry(mediaName(item.id)).catch(() => {});
            throw error;
          }
          return imageCatalog(catalog);
        }
        if (op === "select" && id == null) {
          catalog.selectedId = null;
        } else {
          const item = findImage(catalog, id);
          switch (op) {
            case "select": catalog.selectedId = id; break;
            case "verifyAndroid4LegacyJNI": return { sha256: item.sha256 };
            case "saveAndroid4Settings": item.android4Settings = settings; break;
            case "saveMachineSettings": item.machineSettings = settings; break;
            case "delete":
              if (item.disk) throw new Error("This ISO has a saved disk.");
              await (await directory()).removeEntry(mediaName(id));
              catalog.images = catalog.images.filter(image => image.id !== id);
              if (catalog.selectedId === id) catalog.selectedId = null;
              break;
            default: throw new Error("Unsupported browser image operation");
          }
        }
        saveCatalog(catalog);
        if (op.startsWith("save")) return;
        return imageCatalog(catalog);
      });
    },
  };

  const disks = {
    postMessage({ op, imageId }) {
      return withCatalog(async catalog => {
        const item = findImage(catalog, imageId);
        if (op === "create" || op === "createAndroid") {
          if (!item.disk) {
            const prepared = op === "createAndroid";
            const size = prepared ? 1024 ** 3 : 2 * 1024 ** 3;
            await withWorker("create", { name: diskName(imageId), size, prepared });
            item.disk = { size, prepared };
            saveCatalog(catalog);
          }
        } else if (op !== "status") throw new Error("Unsupported browser disk operation");
        return { imageId, url: "/scratch/images/" + diskName(imageId),
          exists: !!item.disk, ...item.disk, legacyAvailable: false };
      });
    },
  };

  async function openDisk(id, raw, size) {
    if (!validId(id)) throw new Error("Invalid browser disk identity");
    const worker = createWorker();
    try { await worker.call("open", { name: raw ? mediaName(id) : diskName(id), size }); }
    catch (error) { worker.stop(); throw error; }
    return {
      read: (offset, length) => worker.call("read", { offset, length }),
      write(offset, bytes, transferOwnership = false) {
        const data = transferOwnership && bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
          ? bytes : bytes.slice();
        return worker.call("write", { offset, bytes: data }, [data.buffer]);
      },
      flush: () => worker.call("flush"),
      close: () => worker.call("close").finally(() => worker.stop()),
    };
  }

  if (matchMedia("(display-mode: standalone)").matches || navigator.standalone) info.hidden = true;
  else info.textContent = "On iPhone or iPad, use Safari → Share → Add to Home Screen to install.";
  window.V86BrowserHost = { images, disks, openDisk };
})();
