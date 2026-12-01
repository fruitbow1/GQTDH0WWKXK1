"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { Android4DebugPageFaultRing, shouldUseDiagnosticCore } =
  require("./android4-debug-pagefault-ring.js");

function fakeRing(count, sequences) {
  const slots = new Map(sequences.map(sequence => [sequence % 64, sequence >>> 0]));
  return {
    v86_diag_page_fault_count: () => count,
    v86_diag_page_fault_get(sequence, field) {
      if (slots.get(sequence % 64) !== (sequence >>> 0)) return 0;
      const values = [sequence, 0, 0x78452123, 0x12345000,
        0x9abcdef0, 4, 0b11010, 0, 0x12345678, 0x90abcdef,
        0x78452123, 0x9abcdf00];
      return values[field] | 0;
    },
  };
}

test("reads only surviving ring entries and suppresses duplicate polls", () => {
  const reader = new Android4DebugPageFaultRing();
  const exports = fakeRing(70, Array.from({ length: 64 }, (_, index) => index + 7));
  const result = reader.sample(exports);
  assert.equal(result.available, true);
  assert.equal(result.overwritten, 6);
  assert.deepEqual(result.records.map(record => record.seq),
    Array.from({ length: 64 }, (_, index) => index + 7));
  assert.equal(result.records[0].eip, 0x78452123);
  assert.equal(result.records[0].jit, true);
  assert.equal(result.records[0].instructionLowValid, true);
  assert.equal(reader.sample(exports).records.length, 0);
});

test("handles counter wrap and skips the reserved zero sequence", () => {
  const reader = new Android4DebugPageFaultRing();
  reader.lastSequence = 0xfffffffe;
  const result = reader.sample(fakeRing(1, [0xffffffff, 1]));
  assert.equal(result.reset, false);
  assert.deepEqual(result.records.map(record => record.seq), [0xffffffff, 1]);
  assert.equal(result.overwritten, 0);
  assert.equal(reader.sample(fakeRing(1, [0xffffffff, 1])).records.length, 0);
});

test("treats a small counter rollback as a new core instance", () => {
  const reader = new Android4DebugPageFaultRing();
  reader.lastSequence = 80;
  const result = reader.sample(fakeRing(3, [1, 2, 3]));
  assert.equal(result.reset, true);
  assert.equal(result.overwritten, 0);
  assert.deepEqual(result.records.map(record => record.seq), [1, 2, 3]);
});

test("missing and malformed exports leave the read cursor unchanged", () => {
  const reader = new Android4DebugPageFaultRing();
  assert.equal(reader.sample({}).available, false);
  assert.equal(reader.sample({
    v86_diag_page_fault_count: () => 1,
    v86_diag_page_fault_get: () => NaN,
  }).available, false);
  assert.equal(reader.lastSequence, 0);
  assert.deepEqual(reader.sample(fakeRing(1, [1])).records.map(record => record.seq), [1]);
});

test("diagnostic core selection requires the Debug phone launch and Android 4 GPU boot", () => {
  const valid = { debugBridge: true, launchFlag: true, engine: "standard",
    quickBoot: true, gpuDiagnostic: true, android4Image: true };
  assert.equal(shouldUseDiagnosticCore(valid), true);
  for (const key of Object.keys(valid)) {
    assert.equal(shouldUseDiagnosticCore({ ...valid, [key]: key === "engine" ? "virgl" : false }),
      false, key);
  }
});

test("bundled diagnostic wasm has the fault exports and leaves the production core intact", () => {
  const base = path.join(__dirname, "..", "Assets", "android4-x86");
  const diagnostic = fs.readFileSync(path.join(base, "v86-fennec-pagefault-diag.wasm"));
  const production = fs.readFileSync(path.join(base, "v86.wasm"));
  const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
  assert.equal(sha256(diagnostic),
    "3d1767e057ba2cdb3636de3d40fcc0e5a909b6746a03738a7843ea8455900932");
  assert.equal(sha256(production),
    "2f603730aeed52d5f0fb4a589824629ae57f54937839c42c1ea87c111721ed93");
  const names = new Set(WebAssembly.Module.exports(new WebAssembly.Module(diagnostic))
    .filter(item => item.kind === "function").map(item => item.name));
  assert.ok(names.has("v86_diag_page_fault_count"));
  assert.ok(names.has("v86_diag_page_fault_get"));
});
