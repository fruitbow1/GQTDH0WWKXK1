"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { DebugPhoneSerialInbox } = require("./debug-phone-serial-inbox.js");

test("Debug inbox sends one complete serial line only while guest is running", async () => {
  const requests = [], sent = [];
  let running = false, session = "vm-1", responses = 0;
  const inbox = new DebugPhoneSerialInbox({
    bridge: { async postMessage(request) {
      requests.push(request);
      return ++responses === 1
        ? { taken: true, id: "command-1", line: "getprop sys.boot_completed" }
        : { taken: false };
    } },
    session: () => session, running: () => running, send: value => sent.push(value),
  });
  assert.equal(await inbox.poll(), false);
  assert.deepEqual(requests, []);
  running = true;
  assert.equal(await inbox.poll(), true);
  assert.deepEqual(requests[0], { op: "takeCommand", session: "vm-1" });
  assert.deepEqual(sent, ["getprop sys.boot_completed\n"]);
  assert.equal(await inbox.poll(), false);
  assert.equal(sent.length, 1);
  running = false;
  assert.equal(await inbox.poll(), false);
  assert.equal(requests.length, 2);
});

test("Debug inbox prevents overlapping polls and skips a command after session changes", async () => {
  let resolve, session = "vm-1", calls = 0;
  const sent = [];
  const inbox = new DebugPhoneSerialInbox({
    bridge: { postMessage() {
      calls++;
      return new Promise(done => { resolve = done; });
    } },
    session: () => session, running: () => true, send: value => sent.push(value),
  });
  const first = inbox.poll();
  assert.equal(await inbox.poll(), false);
  assert.equal(calls, 1);
  session = "vm-2";
  resolve({ taken: true, line: "echo old" });
  assert.equal(await first, false);
  assert.deepEqual(sent, []);
});

test("Debug inbox retries after a temporary native bridge failure", async () => {
  let calls = 0;
  const errors = [], sent = [];
  const inbox = new DebugPhoneSerialInbox({
    bridge: { async postMessage() {
      if (++calls === 1) throw new Error("temporary");
      return { taken: true, line: "echo recovered" };
    } },
    session: () => "vm-1", running: () => true,
    send: value => sent.push(value), onError: (...args) => errors.push(args),
  });
  assert.equal(await inbox.poll(), false);
  assert.equal(await inbox.poll(), true);
  assert.equal(errors.length, 1);
  assert.deepEqual(sent, ["echo recovered\n"]);
});
