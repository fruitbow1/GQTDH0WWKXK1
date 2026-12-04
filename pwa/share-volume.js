"use strict";

// A read-only FAT16 disk assembled from metadata and Blob slices. The browser
// does not read APK contents into JS or copy a second set of files on each boot.
(() => {
  const sector = 512;
  const entriesPerSector = 16;
  const label = new TextEncoder().encode("V86 SHARE  ");
  const nameOffsets = [1, 3, 5, 7, 9, 14, 16, 18, 20, 22, 24, 28, 30];
  const encoder = new TextEncoder();
  const zeros = new Uint8Array(1024 * 1024);
  const maxBytes = 512 * 1024 * 1024;
  const maxFiles = 128;
  const folded = name => name.toLowerCase();

  function checkedName(name) {
    const normalized = name.normalize("NFC");
    if (!normalized.length || normalized.length > 255 || /[. ]$/.test(normalized) ||
        /[\u0000-\u001f\uffff"*/:<>?\\|]/.test(normalized)) {
      throw new Error(`Android Share cannot use the filename “${name}”.`);
    }
    return normalized;
  }

  function checkCapacity(files) {
    if (files.length > maxFiles) throw new Error(`Android Share supports up to ${maxFiles} files.`);
    const size = files.reduce((sum, file) => sum + file.size, 0);
    if (!Number.isSafeInteger(size) || size > maxBytes) {
      throw new Error("Android Share supports up to 512 MiB of files.");
    }
  }

  function computeLayout(inputs, partitioned) {
    const rootEntries = Math.max(512,
      Math.ceil((1 + inputs.reduce((sum, item) => sum + item.lfnEntries + 1, 0)) /
        entriesPerSector) * entriesPerSector);
    for (const sectorsPerCluster of [8, 16, 32, 64]) {
      const clusterBytes = sectorsPerCluster * sector;
      const usedClusters = inputs.reduce((count, item) => count + Math.ceil(item.file.size / clusterBytes), 0);
      const minClusters = partitioned ? Math.max(4096, 32 * 1024 * 1024 / clusterBytes) : 4096;
      const clusters = Math.max(minClusters, usedClusters);
      if (clusters > 0xffee) continue;
      const fatSectors = Math.ceil((clusters + 2) * 2 / sector);
      const metadataSectors = 1 + 2 * fatSectors + rootEntries / entriesPerSector;
      const totalSectors = metadataSectors + clusters * sectorsPerCluster;
      return { rootEntries, sectorsPerCluster, clusterBytes, usedClusters, clusters, fatSectors,
        metadataSectors, totalSectors, startSector: partitioned ? 2048 : 0 };
    }
    throw new Error("The selected files do not fit the FAT16 share.");
  }

  function writeBootSector(bytes, layout) {
    const { startSector, totalSectors, sectorsPerCluster, rootEntries, fatSectors } = layout;
    if (startSector) {
      const mbr = new DataView(bytes.buffer, 0, sector);
      mbr.setUint32(440, 0x56385348, true);
      bytes.set([0, 0xfe, 0xff, 0xff, 0x0e, 0xfe, 0xff, 0xff], 446);
      mbr.setUint32(454, startSector, true);
      mbr.setUint32(458, totalSectors, true);
      mbr.setUint16(510, 0xaa55, true);
    }
    const boot = bytes.subarray(startSector * sector, (startSector + 1) * sector);
    const view = new DataView(boot.buffer, boot.byteOffset, sector);
    boot.set([0xeb, 0x3c, 0x90]);
    boot.set(encoder.encode("V86SHARE"), 3);
    view.setUint16(11, sector, true);
    boot[13] = sectorsPerCluster;
    view.setUint16(14, 1, true);
    boot[16] = 2;
    view.setUint16(17, rootEntries, true);
    if (totalSectors <= 0xffff) view.setUint16(19, totalSectors, true);
    else view.setUint32(32, totalSectors, true);
    boot[21] = 0xf8;
    view.setUint16(22, fatSectors, true);
    view.setUint16(24, 63, true);
    view.setUint16(26, 255, true);
    view.setUint32(28, startSector, true);
    boot[36] = 0x80;
    boot[38] = 0x29;
    view.setUint32(39, 0x56383653, true);
    boot.set(label, 43);
    boot.set(encoder.encode("FAT16   "), 54);
    boot.set([0xfa, 0xf4, 0xeb, 0xfd], 62);
    view.setUint16(510, 0xaa55, true);
  }

  function addPadding(parts, length) {
    while (length > 0) {
      const take = Math.min(zeros.length, length);
      parts.push(zeros.subarray(0, take));
      length -= take;
    }
  }

  function create(files, { partitioned = false } = {}) {
    checkCapacity(files.map(entry => entry.file));
    const names = new Set();
    const inputs = files.map(({ name, file }) => {
      const canonical = checkedName(name);
      const key = folded(canonical);
      if (names.has(key)) throw new Error(`Android Share already contains “${canonical}”.`);
      names.add(key);
      return { name: canonical, file, lfnEntries: Math.ceil(canonical.length / nameOffsets.length) };
    });
    const layout = computeLayout(inputs, partitioned);
    const metadata = new Uint8Array((layout.startSector + layout.metadataSectors) * sector);
    writeBootSector(metadata, layout);
    const fatOffset = (layout.startSector + 1) * sector;
    const fatLength = layout.fatSectors * sector;
    const fat = new DataView(metadata.buffer, fatOffset, fatLength);
    fat.setUint16(0, 0xfff8, true);
    fat.setUint16(2, 0xffff, true);
    const dir = metadata.subarray(fatOffset + fatLength * 2);
    const directory = new DataView(dir.buffer, dir.byteOffset, dir.length);
    dir.set(label);
    dir[11] = 0x08;
    directory.setUint16(24, 0x21, true);
    const parts = [metadata];
    let sequence = 0;
    let offset = 32;
    let cluster = 2;
    for (const entry of inputs) {
      const { name, lfnEntries, file } = entry;
      const extension = (name.includes(".") ? name.split(".").at(-1) : "")
        .toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3);
      let alias;
      do {
        alias = `V86${(++sequence).toString(16).toUpperCase().padStart(5, "0")}`;
      } while (names.has(folded(alias + (extension ? "." + extension : ""))));
      const shortName = encoder.encode(alias + extension.padEnd(3));
      const checksum = shortName.reduce((sum, byte) => (((sum >>> 1) | (sum << 7)) + byte) & 0xff, 0);
      for (let ordinal = lfnEntries; ordinal > 0; ordinal--) {
        dir[offset] = ordinal | (ordinal === lfnEntries ? 0x40 : 0);
        dir[offset + 11] = 0x0f;
        dir[offset + 13] = checksum;
        for (const [index, field] of nameOffsets.entries()) {
          const at = (ordinal - 1) * nameOffsets.length + index;
          directory.setUint16(offset + field, at < name.length ? name.charCodeAt(at) :
            at === name.length ? 0 : 0xffff, true);
        }
        offset += 32;
      }
      const clusters = Math.ceil(file.size / layout.clusterBytes);
      dir.set(shortName, offset);
      dir[offset + 11] = 0x21;
      for (const field of [16, 18, 24]) directory.setUint16(offset + field, 0x21, true);
      directory.setUint16(offset + 26, clusters ? cluster : 0, true);
      directory.setUint32(offset + 28, file.size, true);
      offset += 32;
      const end = cluster + clusters;
      for (; cluster < end; cluster++) fat.setUint16(cluster * 2, cluster + 1 === end ? 0xffff : cluster + 1, true);
      parts.push(file);
      addPadding(parts, clusters * layout.clusterBytes - file.size);
    }
    metadata.copyWithin(fatOffset + fatLength, fatOffset, fatOffset + fatLength);
    addPadding(parts, (layout.clusters - layout.usedClusters) * layout.clusterBytes);
    return new Blob(parts, { type: "application/octet-stream" });
  }

  const api = { create, checkedName, checkCapacity, folded };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else window.V86ShareVolume = api;
})();
