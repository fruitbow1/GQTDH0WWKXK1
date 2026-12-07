"use strict";

importScripts("sha256.js");
const blockSize = 4096;
const storageSuffix = "-perf";
let disk;
let diskSize;

async function getDirectory() {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle("v86-web" + storageSuffix, { create: true });
}

function write(handle, at, bytes) {
  if (handle.write(bytes, { at }) !== bytes.length) throw new Error("Short disk write");
}

async function prepareSeed() {
  const response = await fetch("/GQTDH0WWKXK1/assets/android9-scratch-seed.bin");
  if (!response.ok) throw new Error("Could not load the guest data disk seed");
  const seed = new Uint8Array(await response.arrayBuffer());
  const view = new DataView(seed.buffer);
  const count = seed.length >= 12 ? view.getUint32(8, true) : 0;
  if (new TextDecoder().decode(seed.subarray(0, 8)) !== "V86DSK1\0" ||
      !count || count > 32768 || seed.length !== 12 + count * (8 + blockSize)) {
    throw new Error("Invalid guest data disk seed");
  }
  return { seed, view };
}

async function execute({ operation, name, size, prepared, file, offset, length, bytes }) {
  switch (operation) {
    case "import": {
      const entry = await (await getDirectory()).getFileHandle(name, { create: true });
      const handle = await entry.createSyncAccessHandle();
      const verify = file.size === 507539456 && /\.iso$/i.test(file.name);
      const hash = verify ? new Sha256() : null;
      try {
        const chunkSize = 8 * 1024 * 1024;
        for (let at = 0; at < file.size; at += chunkSize) {
          const chunk = new Uint8Array(await file.slice(at, at + chunkSize).arrayBuffer());
          if (!chunk.length) throw new Error("Short image read");
          write(handle, at, chunk);
          hash?.update(chunk);
        }
        handle.flush();
        return hash?.digest() ?? null;
      } finally { handle.close(); }
    }
    case "create": {
      const layout = prepared ? await prepareSeed() : null;
      const entry = await (await getDirectory()).getFileHandle(name, { create: true });
      const handle = await entry.createSyncAccessHandle();
      try {
        handle.truncate(0);
        handle.truncate(size);
        if (layout) {
          const seen = new Set();
          for (let at = 12; at < layout.seed.length; at += 8 + blockSize) {
            const target = Number(layout.view.getBigUint64(at, true));
            if (!Number.isSafeInteger(target) || target % blockSize ||
                target + blockSize > size || seen.has(target)) {
              throw new Error("Invalid guest data seed block");
            }
            seen.add(target);
            write(handle, target, layout.seed.subarray(at + 8, at + 8 + blockSize));
          }
        }
        handle.flush();
      } finally { handle.close(); }
      return;
    }
    case "open": {
      const entry = await (await getDirectory()).getFileHandle(name);
      const handle = await entry.createSyncAccessHandle();
      if (handle.getSize() !== size) {
        handle.close();
        throw new Error("The saved disk size has changed");
      }
      disk = handle;
      diskSize = size;
      return;
    }
    case "read":
      if (!disk || offset < 0 || length <= 0 || offset + length > diskSize) {
        throw new Error("Disk read outside the image");
      }
      bytes = new Uint8Array(length);
      if (disk.read(bytes, { at: offset }) !== length) throw new Error("Short disk read");
      return bytes;
    case "write":
      if (!disk || offset < 0 || offset + bytes.length > diskSize) {
        throw new Error("Disk write outside the image");
      }
      return write(disk, offset, bytes);
    case "flush": return disk.flush();
    case "close":
      if (disk) {
        try { disk.flush(); }
        finally { disk.close(); disk = undefined; }
      }
      return;
    default: throw new Error("Unknown browser disk operation");
  }
}

self.onmessage = ({ data }) => {
  const { id, operation, offset, length, bytes } = data;
  if (operation === "write") {
    try {
      if (!disk || offset < 0 || offset + bytes.length > diskSize) {
        throw new Error("Disk write outside the image");
      }
      write(disk, offset, bytes);
      self.postMessage({ id, value: undefined });
    } catch (error) {
      self.postMessage({ id, error: error.message });
    }
    return;
  }
  if (operation === "read") {
    try {
      if (!disk || offset < 0 || length <= 0 || offset + length > diskSize) {
        throw new Error("Disk read outside the image");
      }
      const out = new Uint8Array(length);
      if (disk.read(out, { at: offset }) !== length) throw new Error("Short disk read");
      self.postMessage({ id, value: out }, [out.buffer]);
    } catch (error) {
      self.postMessage({ id, error: error.message });
    }
    return;
  }
  execute(data).then(
    value => self.postMessage({ id, value }, value instanceof Uint8Array ? [value.buffer] : []),
    error => self.postMessage({ id, error: error.message }),
  );
};
