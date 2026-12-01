"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { Android4DebugFennecKernel, probeCommand } =
  require("./android4-debug-fennec-kernel.js");

test("Fennec kernel probe starts only once after a guest shell prompt", () => {
  const sent = [];
  const probe = new Android4DebugFennecKernel(line => sent.push(line));
  assert.equal(probe.observe("root@x86:/ # "), false);
  probe.arm(true);
  assert.equal(probe.observe("root@x86:/"), false);
  assert.equal(probe.observe("root@x86:/ # "), true);
  assert.equal(probe.observe("root@x86:/ # "), false);
  probe.arm(true);
  assert.equal(probe.observe("root@x86:/ # "), false);
  assert.deepEqual(sent, [probeCommand]);
});

test("Fennec kernel probe has valid bounded guest shell diagnostics", () => {
  assert.equal(spawnSync("sh", ["-n"], { input: probeCommand }).status, 0);
  assert.match(probeCommand, /sys\.boot_completed/);
  assert.match(probeCommand, /-lt 180/);
  assert.match(probeCommand, /exception-trace/);
  assert.match(probeCommand, /print-fatal-signals/);
  assert.match(probeCommand, /org\.mozilla\.fennec_fdroid\/\.App/);
  assert.match(probeCommand, /-lt 20/);
  assert.match(probeCommand, /-lt 50/);
  assert.match(probeCommand, /\/proc\/\$p\/maps/);
  assert.match(probeCommand, /\/proc\/\$p\/task\/\*/);
  assert.match(probeCommand, /minidumps/);
  assert.match(probeCommand, /Crash Reports\/pending/);
  assert.match(probeCommand, /dmesg \| tail -n 160/);
  assert.match(probeCommand, /tail -n 80 \/data\/local\/tmp\/v86-fennec-kernel-dmesg/);
  assert.match(probeCommand, /V86_FENNEC_KERNEL_DONE/);
  assert.match(probeCommand, /<\/dev\/null >\/dev\/ttyS0 2>&1\n$/);
  assert.ok(probeCommand.length < 4000, "single serial command should remain small");
});
