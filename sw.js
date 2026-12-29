// Service worker de Fuga Bolsillo: la app abre sin señal.
// - datos.json: primero la red (la copia más nueva), si no hay, la guardada.
// - páginas: primero la red con 4 s de paciencia, si no, el index guardado.
// - el resto (código, librerías, iconos): lo guardado, y si falta, la red.
var VERSION = "fb-a540448e4464";
var BASE = "/fuga-bolsillo/";
var NUCLEO = ["","index.html","holo3d.mjs","manifest.webmanifest","icono-192.png","icono-512.png","icono.svg","lib/three.mjs","lib/EffectComposer.js","lib/RenderPass.js","lib/ShaderPass.js","lib/MaskPass.js","lib/CopyShader.js","lib/UnrealBloomPass.js","lib/LuminosityHighPassShader.js","lib/SMAAPass.js","lib/SMAAShader.js","lib/Pass.js","presion.mjs"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(NUCLEO.map(function (x) { return BASE + x; })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function conPlazo(p, ms) { return new Promise(function (ok, mal) { var t = setTimeout(function () { mal(new Error("lento")); }, ms); p.then(function (r) { clearTimeout(t); ok(r); }, function (e) { clearTimeout(t); mal(e); }); }); }
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.indexOf(BASE) !== 0) return;
  if (url.pathname === BASE + "datos.json") {
    e.respondWith(fetch(req, { cache: "no-store" }).then(function (r) {
      if (r.ok) { var copia = r.clone(); caches.open(VERSION).then(function (c) { c.put(BASE + "datos.json", copia); }); }
      return r;
    }).catch(function () { return caches.match(BASE + "datos.json"); }));
    return;
  }
  if (req.mode === "navigate") {
    e.respondWith(conPlazo(fetch(req), 4000).then(function (r) {
      if (r.ok) return r;
      return caches.match(BASE + "index.html").then(function (c) { return c || r; });
    }).catch(function () { return caches.match(BASE + "index.html"); }));
    return;
  }
  e.respondWith(caches.match(req).then(function (c) {
    return c || fetch(req).then(function (r) {
      if (r.ok) { var copia = r.clone(); caches.open(VERSION).then(function (cc) { cc.put(req, copia); }); }
      return r;
    });
  }));
});
