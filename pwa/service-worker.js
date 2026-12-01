"use strict";

const build = /* BUILD_CONFIG */ null;
const prefix = "v86-web-offline-";
const cacheName = prefix + build.version;
const files = new Set(build.files.map(file => file.url));
const total = build.files.reduce((sum, file) => sum + file.bytes, 0);

async function announce(detail) {
  const clients = await self.clients.matchAll({ includeUncontrolled: true, type: "window" });
  for (const client of clients) client.postMessage({ type: "v86-offline", ...detail });
}

async function download(missingOnly = false) {
  const cache = await caches.open(cacheName);
  let loaded = 0;
  try {
    for (const { url, bytes, sha256 } of build.files) {
      if (missingOnly && await cache.match(url)) {
        loaded += bytes;
        continue;
      }
      const response = await fetch(url, { cache: "reload", credentials: "same-origin", redirect: "error" });
      if (!response.ok || response.status !== 200) throw new Error(`Could not download ${url} (HTTP ${response.status})`);
      const data = await response.clone().arrayBuffer();
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
      const hash = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
      if (data.byteLength !== bytes || hash !== sha256) {
        throw new Error(`The build changed while downloading ${url}. Reload and try again.`);
      }
      await cache.put(url, response);
      loaded += bytes;
      await announce({ status: "downloading", loaded, total });
    }
    if (missingOnly) await announce({ status: "ready" });
  } catch (error) {
    if (!missingOnly) await caches.delete(cacheName);
    await announce({ status: "error", message: error.message });
    throw error;
  }
}

self.addEventListener("install", event => event.waitUntil(download()));
self.addEventListener("activate", event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
  }
  await self.clients.claim();
  await announce({ status: "ready" });
})()));

self.addEventListener("message", event => {
  if (event.data?.type === "v86-offline-activate") {
    event.waitUntil(self.skipWaiting());
    return;
  }
  if (event.data?.type === "v86-offline-repair") {
    pendingRepair ??= download(true).catch(() => {}).finally(() => { pendingRepair = null; });
    event.waitUntil(pendingRepair);
    return;
  }
  if (event.data?.type !== "v86-offline-status") return;
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const cached = new Set((await cache.keys()).map(request => new URL(request.url).pathname));
    const ready = build.files.every(file => cached.has(file.url));
    event.source?.postMessage({ type: "v86-offline", status: ready ? "ready" : "missing" });
  })());
});
let pendingRepair = null;

async function withRange(response, range) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range);
  const body = await response.blob();
  const headers = new Headers(response.headers);
  headers.delete("Content-Encoding");
  headers.set("Accept-Ranges", "bytes");
  const start = match?.[1] ? Number(match[1]) : Math.max(0, body.size - Number(match?.[2]));
  const explicitEnd = match?.[1] && match[2];
  const end = explicitEnd ? Math.min(Number(explicitEnd), body.size - 1) : body.size - 1;
  if (!match || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end) {
    headers.set("Content-Range", `bytes */${body.size}`);
    headers.set("Content-Length", "0");
    return new Response(null, { status: 416, headers });
  }
  headers.set("Content-Range", `bytes ${start}-${end}/${body.size}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(body.slice(start, end + 1), { status: 206, headers });
}

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  const entry = request.mode === "navigate" && (url.pathname === "/" || url.pathname === "/install");
  const android = request.mode === "navigate" && ["/android", "/android/"].includes(url.pathname);
  const path = entry ? "/index.html" : android ? "/android/index.html" : url.pathname;
  if (!files.has(path)) return;
  event.respondWith((async () => {
    const cached = await (await caches.open(cacheName)).match(path);
    const range = request.headers.get("Range");
    if (!cached) return fetch(request);
    return range ? withRange(cached, range) : cached;
  })());
});
