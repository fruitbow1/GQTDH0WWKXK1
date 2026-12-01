"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { Android4DebugWallpaper, cleanupCommand, probeCommand } = require("./android4-debug-wallpaper.js");

test("wallpaper probe opens the picker once after the Android shell appears", () => {
  const sent = [];
  const probe = new Android4DebugWallpaper(line => sent.push(line));
  probe.arm(true);
  assert.equal(probe.observe("root@x86:/"), false);
  assert.equal(probe.observe("root@x86:/ # "), true);
  assert.equal(probe.observe("root@x86:/ # "), false);
  probe.arm(false);
  probe.arm(true);
  assert.equal(probe.observe("root@x86:/ # "), false);
  assert.deepEqual(sent, [probeCommand]);
  assert.match(probeCommand, /com\.cyanogenmod\.trebuchet\/com\.android\.launcher3\.WallpaperPickerActivity/);
  assert.match(probeCommand, /V86_WALLPAPER_PICKER_READY/);
  assert.match(probeCommand, /V86_WALLPAPER_FENNEC_DUMPS/);
  assert.match(probeCommand, /<\/dev\/null >\/dev\/ttyS0 2>&1\n$/,
    "Android stops background jobs that write to its serial terminal");
  assert.ok(probeCommand.indexOf("V86_WALLPAPER_FENNEC_DUMPS") <
    probeCommand.indexOf("V86_WALLPAPER_CLEANUP_COUNT"));
  assert.doesNotMatch(probeCommand, /input tap|input keyevent/);
});

test("wallpaper probe preserves other Fennec prefs while removing its two trial lines", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "v86-wallpaper-"));
  try {
    const profile = path.join(root, "test.default");
    fs.mkdirSync(profile);
    const prefs = path.join(profile, "user.js");
    const kept = 'user_pref("privacy.trackingprotection.enabled", true);\n';
    fs.writeFileSync(prefs, kept +
      'user_pref("layers.acceleration.disabled", true);\n' +
      'user_pref("gfx.webrender.force-disabled", true);\n' +
      'user_pref("layers.acceleration.disabled", false);\n');
    const script = cleanupCommand
      .replace("am force-stop org.mozilla.fennec_fdroid;", ":;")
      .replaceAll("/data/data/org.mozilla.fennec_fdroid/files/mozilla", root);
    const output = execFileSync("/bin/sh", ["-c", script], { encoding: "utf8" });
    assert.match(output, /V86_WALLPAPER_CLEANUP_COUNT=1/);
    assert.equal(fs.readFileSync(prefs, "utf8"), kept +
      'user_pref("layers.acceleration.disabled", false);\n');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("wallpaper probe stays inactive during normal app launches", () => {
  const sent = [];
  const probe = new Android4DebugWallpaper(line => sent.push(line));
  assert.equal(probe.observe("console:/ # "), false);
  assert.deepEqual(sent, []);
});
