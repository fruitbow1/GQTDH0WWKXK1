"use strict";

// Reads the Debug-only v86 fault ring without touching guest memory. Each
// record is validated by its one-based sequence before it is reported.
(function(root) {
  const SIZE = 64;
  const FIELDS = 12;

  function shouldUseDiagnosticCore({ debugBridge, launchFlag, engine, quickBoot,
                                     gpuDiagnostic, android4Image }) {
    return !!debugBridge && launchFlag === true && engine === "standard" &&
      !!quickBoot && !!gpuDiagnostic && !!android4Image;
  }

  function unsigned(value) {
    if (!Number.isInteger(value) || value < -0x80000000 || value > 0xffffffff) {
      throw new Error("Malformed page-fault diagnostic value");
    }
    return value >>> 0;
  }

  class Android4DebugPageFaultRing {
    constructor() {
      this.lastSequence = 0;
    }

    sample(exports) {
      const empty = { available: false, count: null, records: [], overwritten: 0, reset: false };
      if (typeof exports?.v86_diag_page_fault_count !== "function" ||
          typeof exports?.v86_diag_page_fault_get !== "function") return empty;

      try {
        const count = unsigned(exports.v86_diag_page_fault_count());
        const previous = this.lastSequence;
        // A small backwards jump means the guest core restarted. A true u32
        // wrap jumps backwards by almost the entire counter range.
        const reset = count < previous && previous - count < 0x80000000;
        const firstUnread = reset ? 0 : previous;
        const unseen = (count - firstUnread) >>> 0;
        const readable = Math.min(unseen, SIZE);
        const records = [];
        for (let offset = readable - 1; offset >= 0; offset--) {
          const sequence = (count - offset) >>> 0;
          if (!sequence || unsigned(exports.v86_diag_page_fault_get(sequence, 0)) !== sequence) {
            continue;
          }
          const fields = [sequence];
          for (let field = 1; field < FIELDS; field++) {
            fields.push(unsigned(exports.v86_diag_page_fault_get(sequence, field)));
          }
          const flags = fields[6];
          records.push({
            seq: sequence, cr2: fields[1], eip: fields[2], cr3: fields[3],
            esp: fields[4], errorCode: fields[5], flags,
            stackWord: fields[7], instructionLow: fields[8],
            instructionHigh: fields[9], linearEip: fields[10], ebp: fields[11],
            instructionFetch: !!(flags & 1), jit: !!(flags & 2),
            stackWordValid: !!(flags & 4), instructionLowValid: !!(flags & 8),
            instructionHighValid: !!(flags & 16),
          });
        }
        this.lastSequence = count;
        return { available: true, count, records,
          overwritten: Math.max(0, unseen - SIZE), reset };
      } catch (_) {
        return empty;
      }
    }
  }

  const api = { Android4DebugPageFaultRing, shouldUseDiagnosticCore, SIZE, FIELDS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Android4DebugPageFaultRing = api;
})(typeof window !== "undefined" ? window : globalThis);
