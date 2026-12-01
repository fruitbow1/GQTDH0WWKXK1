"use strict";

// Map the visible, scaled Canvas to Linux touchscreen contacts. TouchKit's
// single-contact path remains as a fallback when the GPU guest has no uinput.
const TOUCH_DRAG_THRESHOLD_PX = 8;
window.DirectTouchInput = class DirectTouchInput {
  #stage;
  #canvas;
  #getDevice;
  #onContactEnd;
  #contact = null;
  #frame = 0;
  #multiContacts = new Map();
  #multiDevice = null;
  #multiFrame = 0;
  #multiGesture = false;

  constructor(stage, canvas, getDevice, onContactEnd = () => {}) {
    this.#stage = stage;
    this.#canvas = canvas;
    this.#getDevice = getDevice;
    this.#onContactEnd = onContactEnd;
    stage.addEventListener("pointerdown", (event) => this.#start(event));
    stage.addEventListener("pointermove", (event) => this.#move(event));
    stage.addEventListener("pointerup", (event) => this.#end(event));
    stage.addEventListener("pointercancel", (event) => this.#cancelPointer(event));
    stage.addEventListener("lostpointercapture", (event) => this.#cancelPointer(event));
  }

  setCanvas(canvas) {
    this.cancel();
    this.#canvas = canvas;
  }

  #start(event) {
    if (event.button !== 0) return;
    const device = this.#multiDevice || this.#getDevice();
    if (!device) return;
    const rect = this.#canvas.getBoundingClientRect();
    if (!rect.width || !rect.height || event.clientX < rect.left || event.clientX >= rect.right ||
        event.clientY < rect.top || event.clientY >= rect.bottom) return;

    if (typeof device.sendContacts === "function") {
      if (this.#contact || this.#multiContacts.has(event.pointerId) ||
          this.#multiContacts.size >= 5) return;
      const contact = { device, rect, id: event.pointerId,
        startX: event.clientX, startY: event.clientY, dragged: false };
      this.#position(contact, event);
      this.#multiContacts.set(event.pointerId, contact);
      if (!device.sendContacts(this.#multiSnapshot())) {
        this.#multiContacts.delete(event.pointerId);
        return;
      }
      this.#multiDevice = device;
      if (this.#multiContacts.size > 1) this.#multiGesture = true;
      this.#markMultiSent();
      event.preventDefault();
      try { this.#stage.setPointerCapture(event.pointerId); }
      catch (_) { this.cancel(); }
      return;
    }
    if (this.#contact || !event.isPrimary) return;

    const contact = { device, rect, id: event.pointerId,
      startX: event.clientX, startY: event.clientY, dragged: false };
    this.#position(contact, event);
    if (!device.send(contact.x, contact.y, true)) return;
    contact.sentX = contact.x;
    contact.sentY = contact.y;
    this.#contact = contact;
    event.preventDefault();
    try {
      this.#stage.setPointerCapture(event.pointerId);
    } catch (_) {
      this.cancel();
    }
  }

  #position(contact, event) {
    const rect = contact.rect;
    contact.x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    contact.y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
  }

  #sendMove(contact) {
    if (contact.x === contact.sentX && contact.y === contact.sentY) return false;
    if (!contact.device.send(contact.x, contact.y, true)) return false;
    contact.sentX = contact.x;
    contact.sentY = contact.y;
    return true;
  }

  #markDragged(contact, event) {
    if (contact.dragged) return;
    const dx = event.clientX - contact.startX;
    const dy = event.clientY - contact.startY;
    contact.dragged = dx * dx + dy * dy > TOUCH_DRAG_THRESHOLD_PX ** 2;
  }

  #multiSnapshot() {
    return [...this.#multiContacts.values()].map(contact =>
      ({ id: contact.id, x: contact.x, y: contact.y }));
  }

  #multiDirty() {
    return [...this.#multiContacts.values()].some(contact =>
      contact.x !== contact.sentX || contact.y !== contact.sentY);
  }

  #markMultiSent() {
    for (const contact of this.#multiContacts.values()) {
      contact.sentX = contact.x;
      contact.sentY = contact.y;
    }
  }

  #sendMultiMove() {
    if (!this.#multiDirty() || !this.#multiDevice?.sendContacts(this.#multiSnapshot())) return false;
    this.#markMultiSent();
    return true;
  }

  #queueMultiMove() {
    if (this.#multiFrame || !this.#multiDevice || !this.#multiDirty()) return;
    this.#multiFrame = requestAnimationFrame(() => {
      this.#multiFrame = 0;
      if (!this.#multiDevice) return;
      this.#sendMultiMove();
      this.#queueMultiMove();
    });
  }

  #queueMove(contact) {
    if (this.#frame || this.#contact !== contact ||
        (contact.x === contact.sentX && contact.y === contact.sentY)) return;
    this.#frame = requestAnimationFrame(() => {
      this.#frame = 0;
      if (this.#contact !== contact) return;
      if (this.#sendMove(contact)) contact.firstMoveSent = true;
      // The guest can still be reading the previous packet. Keep the latest
      // position pending until its queue has room, even if the finger stops.
      this.#queueMove(contact);
    });
  }

  #move(event) {
    const multiContact = this.#multiContacts.get(event.pointerId);
    if (multiContact) {
      event.preventDefault();
      this.#position(multiContact, event);
      this.#markDragged(multiContact, event);
      if (!multiContact.firstMoveSent && this.#sendMultiMove()) {
        multiContact.firstMoveSent = true;
        return;
      }
      this.#queueMultiMove();
      return;
    }
    const contact = this.#contact;
    if (!contact || event.pointerId !== contact.id) return;
    event.preventDefault();
    this.#position(contact, event);
    this.#markDragged(contact, event);
    // Send the first movement immediately. Coalesce subsequent moves so a
    // quick drag does not flood the guest PS/2 input queue.
    if (!contact.firstMoveSent && this.#sendMove(contact)) {
      contact.firstMoveSent = true;
      return;
    }
    this.#queueMove(contact);
  }

  #end(event) {
    const multiContact = this.#multiContacts.get(event.pointerId);
    if (multiContact) {
      event.preventDefault();
      this.#position(multiContact, event);
      this.#markDragged(multiContact, event);
      this.#sendMultiMove();
      this.#multiContacts.delete(event.pointerId);
      this.#multiDevice.sendContacts(this.#multiSnapshot());
      this.#markMultiSent();
      if (this.#stage.hasPointerCapture(event.pointerId)) {
        this.#stage.releasePointerCapture(event.pointerId);
      }
      if (!this.#multiContacts.size) {
        if (this.#multiFrame) cancelAnimationFrame(this.#multiFrame);
        this.#multiFrame = 0;
        this.#multiDevice = null;
        this.#onContactEnd(!multiContact.dragged && !this.#multiGesture);
        this.#multiGesture = false;
      }
      return;
    }
    const contact = this.#contact;
    if (!contact || event.pointerId !== contact.id) return;
    event.preventDefault();
    this.#position(contact, event);
    this.#markDragged(contact, event);
    this.#sendMove(contact);
    this.#finish(true);
    this.#onContactEnd(!contact.dragged);
  }

  #cancelPointer(event) {
    if (this.#multiContacts.has(event.pointerId)) {
      this.#multiContacts.delete(event.pointerId);
      this.#multiDevice.sendContacts(this.#multiSnapshot());
      this.#markMultiSent();
      if (this.#stage.hasPointerCapture(event.pointerId)) {
        this.#stage.releasePointerCapture(event.pointerId);
      }
      if (!this.#multiContacts.size) {
        if (this.#multiFrame) cancelAnimationFrame(this.#multiFrame);
        this.#multiFrame = 0;
        this.#multiDevice = null;
        this.#multiGesture = false;
      }
      return;
    }
    if (this.#contact?.id === event.pointerId) this.cancel();
  }

  cancel() {
    if (this.#multiDevice) {
      const ids = [...this.#multiContacts.keys()];
      this.#multiContacts.clear();
      if (this.#multiFrame) cancelAnimationFrame(this.#multiFrame);
      this.#multiFrame = 0;
      this.#multiDevice.release();
      this.#multiDevice = null;
      this.#multiGesture = false;
      for (const id of ids) {
        if (this.#stage.hasPointerCapture(id)) this.#stage.releasePointerCapture(id);
      }
    }
    this.#finish(false);
  }

  #finish(atFinalPosition) {
    if (!this.#contact) return;
    const { device, id, x, y } = this.#contact;
    this.#contact = null;
    if (this.#frame) cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    if (atFinalPosition) device.send(x, y, false);
    else device.release();
    if (this.#stage.hasPointerCapture(id)) this.#stage.releasePointerCapture(id);
  }
};

// Native uses a reserved strip. In the browser the hold can start on the
// guest display, so ordinary multi-touch still reaches Android.
window.ThreeFingerHoldGesture = class ThreeFingerHoldGesture {
  #zone;
  #enabled;
  #onHold;
  #contact = null;
  #timer = 0;

  constructor(zone, enabled, onHold, { durationMs = 850, driftPx = 20, consumeTouches = true } = {}) {
    this.#zone = zone;
    this.#enabled = enabled;
    this.#onHold = onHold;
    this.durationMs = durationMs;
    this.driftPx = driftPx;
    this.consumeTouches = consumeTouches;
    zone.addEventListener("touchstart", (event) => this.#start(event), { passive: false });
    zone.addEventListener("touchmove", (event) => this.#move(event), { passive: false });
    zone.addEventListener("touchend", (event) => this.#end(event), { passive: false });
    zone.addEventListener("touchcancel", (event) => this.#end(event), { passive: false });
  }

  #consume(event) {
    if (!this.consumeTouches) return;
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();
  }

  #start(event) {
    if (!this.#enabled()) { this.cancel(); return; }
    // Count fingers that began in this safe strip. Other fingers may already
    // be interacting with Android and must not trigger the exit gesture.
    const activeTouches = event.targetTouches || event.touches;
    if (activeTouches.length !== 3) {
      this.cancel();
      if (activeTouches.length > 1) this.#consume(event);
      return;
    }
    this.#consume(event);
    const touches = Array.from(activeTouches);
    this.cancel();
    this.#contact = new Map(touches.map(touch => [touch.identifier,
      { x: touch.clientX, y: touch.clientY }]));
    this.#timer = setTimeout(() => {
      if (!this.#contact || !this.#enabled()) return;
      this.cancel();
      this.#onHold();
    }, this.durationMs);
  }

  #move(event) {
    if (!this.#enabled()) { this.cancel(); return; }
    if (!this.#contact) return;
    this.#consume(event);
    const touches = Array.from(event.targetTouches || event.touches);
    if (touches.length !== 3 || touches.some(touch => {
      const start = this.#contact.get(touch.identifier);
      return !start || Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > this.driftPx;
    })) this.cancel();
  }

  #end(event) {
    if (!this.#enabled()) { this.cancel(); return; }
    if (this.#contact) this.#consume(event);
    this.cancel();
  }

  cancel() {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = 0;
    this.#contact = null;
  }
};
