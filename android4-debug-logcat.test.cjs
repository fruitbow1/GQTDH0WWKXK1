"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { Android4DebugLogcat, command, probeCommand, softwareProbeCommand } =
  require("./android4-debug-logcat.js");

test("Debug logcat starts once after a split Android serial prompt", () => {
  const sent = [];
  const capture = new Android4DebugLogcat(line => sent.push(line));
  capture.arm(true);
  assert.equal(capture.observe("Detecting Android-x86... root@x86:/"), false);
  assert.equal(capture.observe("Detecting Android-x86... root@x86:/ # "), true);
  assert.equal(capture.observe("root@x86:/ # "), false);
  assert.deepEqual(sent, [command]);
  assert.match(command, /AndroidRuntime:E libc:F libEGL:E DEBUG:I/);
  assert.match(command, /-b main -b system/);
  assert.match(command, /<\/dev\/null >\/dev\/ttyS0 2>&1 &\n$/);
});

test("Debug logcat stays off for other guests and resets for a new Android boot", () => {
  const sent = [];
  const capture = new Android4DebugLogcat(line => sent.push(line));
  assert.equal(capture.observe("root@x86:/ # "), false);
  capture.arm(true);
  assert.equal(capture.observe("log line says root@x86:/ # but continues"), false);
  assert.equal(capture.observe("x86:/ # "), true);
  capture.arm(false);
  assert.equal(capture.observe("x86:/ # "), false);
  capture.arm(true);
  assert.equal(capture.observe("console:/ # "), true);
  assert.equal(sent.length, 2);
});

test("Debug Fennec probe runs once across guest resets and captures diagnostics", () => {
  const sent = [];
  const capture = new Android4DebugLogcat(line => sent.push(line));
  capture.arm(true, true);
  assert.equal(capture.observe("root@x86:/ # "), true);
  assert.deepEqual(sent, [command, probeCommand]);
  assert.match(probeCommand, /sys\.boot_completed/);
  assert.match(probeCommand, /org\.mozilla\.fennec_fdroid\/\.App/);
  assert.match(probeCommand, /V86_FENNEC_TOMBSTONE/);
  assert.match(probeCommand, /logcat -d -b main -b system -t 80/);
  assert.match(probeCommand, /getprop net\.dns1/);
  capture.arm(true, true);
  assert.equal(capture.observe("root@x86:/ # "), true);
  assert.deepEqual(sent, [command, probeCommand, command]);
});

test("Debug software probe preserves the Fennec profile and checks process survival", () => {
  const sent = [];
  const capture = new Android4DebugLogcat(line => sent.push(line));
  capture.arm(true, true, true);
  assert.equal(capture.observe("root@x86:/ # "), true);
  assert.deepEqual(sent, [command, softwareProbeCommand]);
  assert.match(softwareProbeCommand, /am force-stop org\.mozilla\.fennec_fdroid/);
  assert.match(softwareProbeCommand, /\.default-release/);
  assert.ok(softwareProbeCommand.includes('>> "$d/user.js"'));
  assert.ok(softwareProbeCommand.includes("printf '%s\\n'"));
  assert.match(softwareProbeCommand, /layers\.acceleration\.disabled/);
  assert.match(softwareProbeCommand, /gfx\.webrender\.force-disabled/);
  assert.match(softwareProbeCommand, /V86_FENNEC_SOFTWARE_PROFILE_COUNT/);
  assert.match(softwareProbeCommand, /V86_FENNEC_SOFTWARE_PROCESS_EARLY/);
  assert.match(softwareProbeCommand, /V86_FENNEC_SOFTWARE_PROCESS_AFTER/);
  assert.match(softwareProbeCommand, /V86_FENNEC_EXTRA/);
  assert.equal(spawnSync("sh", ["-n"], { input: softwareProbeCommand }).status, 0);
  capture.arm(true, true, true);
  assert.equal(capture.observe("root@x86:/ # "), true);
  assert.deepEqual(sent, [command, softwareProbeCommand, command]);
});
