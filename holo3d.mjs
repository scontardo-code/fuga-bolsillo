// ——— Hologramas 3D de Fuga ———
// Vistas 3D con estética de holograma (cian brillante, líneas de luz, barrido)
// para dos cosas de la web: el perfil de una sesión y la presión de neumáticos.
// Usa el three.js vendorizado en /lib (100 % local). Cada vista se apaga sola
// cuando sale de pantalla y se libera cuando su contenedor deja el DOM, así
// que la web puede volver a pintarla con innerHTML sin juntar contextos WebGL.

import * as T from "./lib/three.mjs";

const CIAN = new T.Color("#5fe8ff");
const REDUCIR = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Brillo aditivo: alfa = intensidad (en lienzo transparente evita el rectángulo oscuro). */
function matBrillo(color, op){
  return new T.MeshBasicMaterial({ color, transparent: true, opacity: op, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
}
function matLinea(color, op){
  return new T.LineBasicMaterial({ color, transparent: true, opacity: op, blending: T.AdditiveBlending, depthWrite: false });
}

/** Relleno de holograma: degradado vertical, líneas de barrido y realce bajo el escáner. */
function matRelleno(color){
  return new T.ShaderMaterial({
    uniforms: { uColor: { value: new T.Color(color) }, uTime: { value: 0 }, uScan: { value: -99 }, uBoost: { value: 0 }, uOp: { value: 1 } },
    vertexShader: "varying vec3 vW; varying vec2 vU; void main(){ vU = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: [
      "uniform vec3 uColor; uniform float uTime; uniform float uScan; uniform float uBoost; uniform float uOp; varying vec3 vW; varying vec2 vU;",
      "void main(){",
      "  float lin = smoothstep(0.55, 1.0, sin(vW.y * 90.0 - uTime * 3.0) * 0.5 + 0.5) * 0.35;",
      "  float sc = exp(-pow((vW.x - uScan) * 7.0, 2.0));",
      "  float a = 0.12 + 0.22 * vU.y + lin * 0.5 + sc * 0.55 + uBoost * 0.35;",
      "  gl_FragColor = vec4(uColor, clamp(a * uOp, 0.0, 1.0));",
      "}"].join("\n"),
    transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide,
  });
}

/** Tubo de luz entre dos puntos (cilindro fino con brillo). */
function tubo(a, b, r, mat){
  const d = new T.Vector3().subVectors(b, a), L = d.length();
  const m = new T.Mesh(new T.CylinderGeometry(r, r, L, 8, 1, true), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
  return m;
}

/**
 * La base común: lienzo, cámara orbital (arrastrar gira), etiquetas HTML
 * ancladas a puntos 3D, ciclo de dibujo solo en pantalla y limpieza al salir.
 */
const VIVAS = new Set();
function vista(el, alto, opts){
  // Red de seguridad: toda vista cuyo contenedor ya no está se libera aquí.
  VIVAS.forEach((v) => { if(!v.el.isConnected) v.liberar(); });
  el.innerHTML = "";
  el.style.position = "relative";
  el.style.height = alto + "px";
  el.style.touchAction = "pan-y";
  el.style.cursor = "grab";
  el.style.userSelect = "none";
  const ren = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  ren.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  ren.setClearColor(0x000000, 0);
  ren.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
  el.appendChild(ren.domElement);
  const capa = document.createElement("div");
  capa.style.cssText = "position:absolute;inset:0;pointer-events:none;overflow:hidden;font:600 12px/1.2 system-ui,-apple-system,Segoe UI,sans-serif";
  el.appendChild(capa);

  const esc = new T.Scene();
  const cam = new T.PerspectiveCamera(opts.fov || 32, 1, 0.01, 50);
  const objetivo = opts.objetivo.clone();
  let yaw = opts.yaw || 0, pitch = opts.pitch || 0.25, dist = opts.dist;
  let yawUser = 0, arrastre = null, ultimoToque = 0;
  const yawMax = opts.yawMax || 1.2;

  function colocar(t){
    const balanceo = REDUCIR || arrastre || performance.now() - ultimoToque < 4000 ? 0 : Math.sin(t * 0.00035) * (opts.balanceo || 0.35);
    const y = yaw + yawUser + balanceo;
    // En pantallas angostas la cámara se aleja para que todo quepa a lo ancho.
    const d = dist * Math.pow(Math.max(1, (opts.aspecto || 2) / Math.max(cam.aspect, 0.3)), 0.75);
    cam.position.set(
      objetivo.x + d * Math.cos(pitch) * Math.sin(y),
      objetivo.y + d * Math.sin(pitch),
      objetivo.z + d * Math.cos(pitch) * Math.cos(y));
    cam.lookAt(objetivo);
  }

  el.addEventListener("pointerdown", (e) => {
    arrastre = { x: e.clientX, y: e.clientY, yaw: yawUser, pitch, mov: false };
    el.style.cursor = "grabbing";
  });
  const alMover = (e) => {
    if(!arrastre) return;
    const dx = e.clientX - arrastre.x, dy = e.clientY - arrastre.y;
    if(Math.abs(dx) + Math.abs(dy) > 4) arrastre.mov = true;
    yawUser = Math.max(-yawMax, Math.min(yawMax, arrastre.yaw - dx * 0.008));
    pitch = Math.max(opts.pitchMin ?? 0.02, Math.min(opts.pitchMax ?? 1.1, arrastre.pitch + dy * 0.005));
  };
  const alSoltar = () => { if(arrastre){ ultimoToque = performance.now(); arrastre = null; el.style.cursor = "grab"; } };
  addEventListener("pointermove", alMover);
  addEventListener("pointerup", alSoltar);

  const etiquetas = [];
  function etiqueta(html, punto, estilo){
    const d = document.createElement("div");
    d.innerHTML = html;
    d.style.cssText = "position:absolute;left:0;top:0;white-space:nowrap;transform:translate(-50%,-100%);" + (estilo || "");
    capa.appendChild(d);
    // Las etiquetas centradas se mantienen dentro del cuadro (no se cortan en el celular).
    etiquetas.push({ d, p: punto, ajustar: !estilo || !/transform/.test(estilo) });
    return d;
  }

  let visible = true, vivo = true, enCurso = false, ancho = 0, altoPx = 0;
  // Al salir del DOM (la web repinta con innerHTML) también avisa: ahí se libera
  // aunque esté fuera de pantalla y sin ciclo de dibujo corriendo.
  const io = new IntersectionObserver((ent) => {
    if(!el.isConnected){ if(vivo) liberar(); return; }
    visible = ent[ent.length - 1].isIntersecting;
    if(visible && !enCurso){ enCurso = true; requestAnimationFrame(cuadro); }
  });
  io.observe(el);
  const v = new T.Vector3();

  function liberar(){
    if(!vivo) return;
    vivo = false; io.disconnect(); VIVAS.delete(api);
    removeEventListener("pointermove", alMover); removeEventListener("pointerup", alSoltar);
    esc.traverse((o) => { if(o.geometry) o.geometry.dispose(); if(o.material) o.material.dispose(); });
    ren.dispose(); ren.forceContextLoss();
  }

  function cuadro(t){
    if(!vivo){ enCurso = false; return; }
    if(!el.isConnected){ enCurso = false; liberar(); return; }
    if(!visible){ enCurso = false; return; }
    const w = el.clientWidth, h = el.clientHeight;
    if(w !== ancho || h !== altoPx){ ancho = w; altoPx = h; ren.setSize(w, h, false); cam.aspect = w / Math.max(h, 1); cam.updateProjectionMatrix(); }
    colocar(t);
    if(api.alAnimar) api.alAnimar(t * 0.001);
    ren.render(esc, cam);
    for(const e of etiquetas){
      v.copy(e.p).project(cam);
      let px = (v.x + 1) / 2 * w;
      if(e.ajustar){ const mw = (e.w || (e.w = e.d.offsetWidth)) / 2 + 4; px = Math.max(mw, Math.min(w - mw, px)); }
      e.d.style.left = px.toFixed(1) + "px";
      e.d.style.top = ((1 - v.y) / 2 * h).toFixed(1) + "px";
      e.d.style.opacity = v.z < 1 ? "" : "0";
    }
    requestAnimationFrame(cuadro);
  }
  const api = { esc, cam, el, etiqueta, liberar, alAnimar: null, arrastrando: () => arrastre && arrastre.mov };
  VIVAS.add(api);
  enCurso = true;
  requestAnimationFrame(cuadro);
  return api;
}

/** Disco proyector bajo el holograma: anillos y retícula que giran despacio. */
function proyector(radio, centro){
  const g = new T.Group();
  g.position.copy(centro);
  const anillos = [];
  [1, 0.72, 0.45].forEach((f, i) => {
    const r = new T.Mesh(new T.RingGeometry(radio * f - 0.006, radio * f, 96, 1, 0, Math.PI * (i === 1 ? 1.5 : 2)), matBrillo(CIAN, i ? 0.35 : 0.6));
    r.rotation.x = -Math.PI / 2;
    g.add(r); anillos.push(r);
  });
  const disco = new T.Mesh(new T.CircleGeometry(radio, 64), matBrillo(CIAN, 0.05));
  disco.rotation.x = -Math.PI / 2; g.add(disco);
  for(let i = 0; i < 24; i++){
    const a = i / 24 * Math.PI * 2, r0 = radio * 0.92;
    const marca = tubo(new T.Vector3(Math.cos(a) * r0, 0.001, Math.sin(a) * r0), new T.Vector3(Math.cos(a) * radio, 0.001, Math.sin(a) * radio), 0.002, matBrillo(CIAN, 0.5));
    g.add(marca);
  }
  g.userData.girar = (t) => { anillos[1].rotation.z = t * 0.25; anillos[2].rotation.z = -t * 0.4; };
  return g;
}

// ————————————————————————————————————————————————————————————————
// Perfil de sesión: cada tramo es un bloque de luz. Ancho = minutos,
// alto = intensidad, color = zona. Un escáner recorre la sesión y al tocar
// un bloque aparece qué es.
// ————————————————————————————————————————————————————————————————
const INTENS = { calentamiento: 0.5, calma: 0.45, recuperacion: 0.55, aerobico: 0.68, trabajo: 0.85 };
function colorZona(f){
  return f < 0.56 ? "#9AA3D0" : f < 0.76 ? "#4A90D9" : f < 0.91 ? "#55B86B" : f < 1.06 ? "#F2A65A" : "#E05555";
}
function nombreZona(f){
  return f < 0.56 ? "Z1 recuperación" : f < 0.76 ? "Z2 resistencia" : f < 0.91 ? "Z3 tempo" : f < 1.06 ? "Z4 umbral" : "Z5+ VO2máx";
}

export function perfil(el, pasos, opc){
  opc = opc || {};
  const ftp = opc.ftp || null;
  const total = pasos.reduce((a, p) => a + (p.min || 0), 0);
  if(!total) return null;
  const L = 6, PROF = 0.9, HMAX = 2.1;
  const V = vista(el, opc.alto || (el.clientWidth < 500 ? 210 : 190), {
    objetivo: new T.Vector3(0.1, 0.75, 0), dist: 6.6, yaw: -0.5, pitch: 0.4, fov: 30,
    yawMax: 1.1, pitchMin: 0.05, pitchMax: 1.2, balanceo: 0.22, aspecto: 2.4,
  });
  const esc = V.esc;

  // Suelo: retícula que se desvanece y un eje de tiempo con marcas cada 10 min.
  const suelo = new T.Group();
  for(let i = 0; i <= 12; i++){
    const x = -L / 2 - 0.3 + i * (L + 0.6) / 12;
    suelo.add(new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(x, 0, -1.05), new T.Vector3(x, 0, 1.05)]), matLinea(CIAN, 0.12)));
  }
  for(let j = 0; j <= 6; j++){
    const z = -1.05 + j * 0.35;
    suelo.add(new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(-L / 2 - 0.3, 0, z), new T.Vector3(L / 2 + 0.3, 0, z)]), matLinea(CIAN, j === 3 ? 0.4 : 0.12)));
  }
  esc.add(suelo);
  const paso10 = total > 150 ? 30 : total > 60 ? 15 : 10;
  for(let m = 0; m <= total + 0.01; m += paso10){
    if(m && total - m < paso10 * 0.4) continue; // no pisar la marca final

    const x = -L / 2 + m / total * L;
    esc.add(tubo(new T.Vector3(x, 0, PROF / 2 + 0.05), new T.Vector3(x, 0, PROF / 2 + 0.2), 0.008, matBrillo(CIAN, 0.6)));
    V.etiqueta('<span style="color:#9fefff;opacity:.75;font-size:10.5px">' + m + "′</span>", new T.Vector3(x, 0, PROF / 2 + 0.42), "transform:translate(-50%,-50%)");
  }

  V.etiqueta('<span style="color:#dffaff;font-size:10.5px;font-weight:700">' + Math.round(total) + "′</span>", new T.Vector3(L / 2, 0, PROF / 2 + 0.42), "transform:translate(-50%,-50%)");
  esc.add(tubo(new T.Vector3(L / 2, 0, PROF / 2 + 0.05), new T.Vector3(L / 2, 0, PROF / 2 + 0.2), 0.01, matBrillo("#ffffff", 0.8)));

  // Bloques.
  const bloques = [];
  let x = -L / 2;
  pasos.forEach((p, i) => {
    const w = (p.min || 0) / total * L;
    const f = (p.pot && ftp) ? p.pot / ftp : (INTENS[p.tipo] || 0.6);
    const h = Math.max(0.08, Math.min(f, 1.3) / 1.3 * HMAX);
    const col = colorZona(f);
    const anchoB = Math.max(w - 0.025, 0.015);
    const geo = new T.BoxGeometry(anchoB, h, PROF);
    geo.translate(0, h / 2, 0);
    const relleno = new T.Mesh(geo, matRelleno(col));
    relleno.position.x = x + w / 2;
    const bordes = new T.LineSegments(new T.EdgesGeometry(geo), matLinea(new T.Color(col).lerp(new T.Color("#ffffff"), 0.35), 0.9));
    bordes.position.copy(relleno.position);
    // Tapa luminosa: la línea del objetivo de ese tramo.
    const tapa = new T.Mesh(new T.PlaneGeometry(anchoB, PROF), matBrillo(col, 0.35));
    tapa.rotation.x = -Math.PI / 2; tapa.position.set(relleno.position.x, h + 0.002, 0);
    esc.add(relleno, bordes, tapa);
    relleno.userData = { i, p, f, h, x0: x, x1: x + w };
    bloques.push(relleno);
    x += w;
  });

  // Línea del FTP cuando hay vatios.
  const hayPot = ftp && pasos.some((p) => p.pot);
  if(hayPot){
    const yF = 1 / 1.3 * HMAX;
    for(let k = 0; k < 40; k++){
      const a = -L / 2 + k / 40 * L, b = a + L / 40 * 0.55;
      esc.add(new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(a, yF, -PROF / 2 - 0.02), new T.Vector3(b, yF, -PROF / 2 - 0.02)]), matLinea("#ffd36b", 0.8)));
    }
    V.etiqueta('<span style="color:#ffd36b;font-size:10.5px">FTP ' + ftp + " W</span>", new T.Vector3(-L / 2, yF, -PROF / 2 - 0.02), "transform:translate(0,-130%)");
  }

  // Escáner: un plano de luz que recorre la sesión de inicio a fin.
  const scan = new T.Mesh(new T.PlaneGeometry(0.02, HMAX + 0.35), matBrillo(CIAN, 0.9));
  scan.rotation.y = Math.PI / 2; scan.position.y = (HMAX + 0.35) / 2;
  const scanHalo = new T.Mesh(new T.PlaneGeometry(PROF + 0.5, HMAX + 0.35), matBrillo(CIAN, 0.07));
  scanHalo.rotation.y = Math.PI / 2; scanHalo.position.y = (HMAX + 0.35) / 2;
  esc.add(scan, scanHalo);

  // Ficha del bloque tocado o señalado.
  const ficha = document.createElement("div");
  ficha.style.cssText = "position:absolute;left:8px;top:6px;max-width:70%;padding:6px 9px;border-radius:8px;background:rgba(10,20,40,.72);border:1px solid rgba(95,232,255,.45);color:#dffaff;font:500 12px/1.35 system-ui,sans-serif;pointer-events:none;opacity:0;transition:opacity .2s;box-shadow:0 0 14px rgba(95,232,255,.25)";
  el.appendChild(ficha);
  let elegido = -1;
  function mostrar(i){
    if(i === elegido) return;
    elegido = i;
    bloques.forEach((b, k) => { b.material.uniforms.uBoost.value = k === i ? 1 : 0; });
    if(i < 0){ ficha.style.opacity = "0"; return; }
    const d = bloques[i].userData, p = d.p;
    const min = Math.round(p.min * 10) / 10;
    let txt = "<b>" + (i + 1) + ". " + escHtml(p.nombre || "Tramo") + "</b><br>" + min + " min";
    if(p.pot) txt += " · <b>" + p.pot + " W</b>" + (ftp ? " (" + Math.round(p.pot / ftp * 100) + " % FTP)" : "");
    if(p.ritmo) txt += " · <b>" + escHtml(p.ritmo) + " /km</b>";
    if(p.fc_min != null) txt += " · ♥ " + p.fc_min + "–" + (p.fc_max || "");
    txt += '<br><span style="color:' + colorZona(d.f) + '">' + nombreZona(d.f) + (p.pot && ftp ? "" : " (estimada)") + "</span>";
    ficha.innerHTML = txt;
    ficha.style.opacity = "1";
  }
  const ray = new T.Raycaster(), ptr = new T.Vector2();
  function buscar(e){
    const r = el.getBoundingClientRect();
    ptr.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, V.cam);
    const hit = ray.intersectObjects(bloques, false)[0];
    return hit ? hit.object.userData.i : -1;
  }
  let fijo = false;
  el.addEventListener("pointermove", (e) => { if(e.pointerType === "mouse" && !fijo && !V.arrastrando()) mostrar(buscar(e)); });
  el.addEventListener("pointerleave", () => { if(!fijo) mostrar(-1); });
  el.addEventListener("pointerup", (e) => { if(V.arrastrando()) return; const i = buscar(e); fijo = i >= 0 && !(fijo && i === elegido); mostrar(i); });

  const pista = document.createElement("div");
  pista.textContent = "Toca un bloque · arrastra para girar";
  pista.style.cssText = "position:absolute;right:8px;bottom:4px;color:#9fefff;opacity:.55;font:500 10.5px system-ui,sans-serif;pointer-events:none";
  el.appendChild(pista);

  const dur = Math.max(6, Math.min(14, total / 8));
  V.alAnimar = (t) => {
    const s = REDUCIR ? 0.5 : (t / dur) % 1;
    const xs = -L / 2 + s * L;
    scan.position.x = xs; scanHalo.position.x = xs;
    for(const b of bloques){ b.material.uniforms.uTime.value = t; b.material.uniforms.uScan.value = xs; }
  };
  return V;
}

function escHtml(s){ return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

// ————————————————————————————————————————————————————————————————
// Bici en holograma con la presión de cada rueda flotando encima.
// Medidas reales en metros: el grosor del neumático sale de su ancho.
// ————————————————————————————————————————————————————————————————
const BSD = { "700c": 622, "29": 622, "650b": 584, "27.5": 584, "26": 559 };

export function bici(el, c){
  c = c || {};
  const anD = (c.anchoDel || 28) / 1000, anT = (c.anchoTra || c.anchoDel || 28) / 1000;
  const rLl = (BSD[c.diametro] || 622) / 2000;                // radio del asiento de la llanta
  const RD = rLl + anD * 0.92, RT = rLl + anT * 0.92;          // radio exterior de cada rueda
  const mtb = c.disciplina === "mtb";
  const R = Math.max(RD, RT);
  const A = new T.Vector3(-0.41, RT, 0), F = new T.Vector3(0.6, RD, 0);
  const V = vista(el, c.alto || (el.clientWidth < 500 ? 250 : 280), {
    objetivo: new T.Vector3(0.09, 0.6, 0), dist: 3.1, yaw: 0.32, pitch: 0.18, fov: 30,
    yawMax: Math.PI, pitchMin: 0.0, pitchMax: 1.0, balanceo: 0.3, aspecto: 1.7,
  });
  const esc = V.esc;
  const pro = proyector(0.95, new T.Vector3(0.09, 0, 0));
  esc.add(pro);

  const mCuadro = matBrillo(CIAN, 0.75), mFino = matBrillo(CIAN, 0.45);
  const BB = new T.Vector3(0, 0.29, 0);
  const S = new T.Vector3(-0.16, mtb ? 0.74 : 0.79, 0);           // tope del tubo de sillín
  const H = new T.Vector3(0.47, mtb ? 0.78 : 0.75, 0);             // tope del tubo de dirección
  const HB = new T.Vector3(0.51, mtb ? 0.62 : 0.6, 0);             // base del tubo de dirección
  const lado = (p, z) => p.clone().setZ(z);
  // Triángulo principal y dirección.
  esc.add(tubo(S, BB, 0.014, mCuadro), tubo(S, H, 0.013, mCuadro), tubo(HB, BB, 0.018, mCuadro), tubo(H, HB, 0.02, mCuadro));
  // Vainas y tirantes, a cada lado de la rueda trasera.
  const SS = S.clone().lerp(BB, 0.12);
  [-0.035, 0.035].forEach((z) => {
    esc.add(tubo(lado(BB, z * 0.6), lado(A, z), 0.009, mCuadro), tubo(lado(SS, z * 0.4), lado(A, z), 0.008, mCuadro));
    esc.add(tubo(lado(HB, z * 0.5), lado(F, z), 0.009, mCuadro));
  });
  // Tija, sillín, potencia y manubrio.
  const tope = S.clone().add(new T.Vector3(-0.045, 0.13, 0));
  esc.add(tubo(S, tope, 0.011, mFino));
  const sil = new T.Shape();
  sil.moveTo(0.14, 0); sil.quadraticCurveTo(0.12, 0.022, 0.03, 0.03); sil.quadraticCurveTo(-0.09, 0.075, -0.13, 0.05);
  sil.quadraticCurveTo(-0.14, 0, -0.13, -0.05); sil.quadraticCurveTo(-0.09, -0.075, 0.03, -0.03); sil.quadraticCurveTo(0.12, -0.022, 0.14, 0);
  const silG = new T.ExtrudeGeometry(sil, { depth: 0.012, bevelEnabled: false });
  const silla = new T.Mesh(silG, matBrillo(CIAN, 0.5));
  silla.rotation.x = -Math.PI / 2; silla.position.copy(tope).add(new T.Vector3(-0.01, 0.005, 0));
  const silB = new T.LineSegments(new T.EdgesGeometry(silG), matLinea(CIAN, 0.9));
  silB.rotation.copy(silla.rotation); silB.position.copy(silla.position);
  esc.add(silla, silB);
  const pot0 = H.clone().add(new T.Vector3(-0.01, 0.04, 0)), pot1 = pot0.clone().add(new T.Vector3(0.1, mtb ? 0.02 : -0.01, 0));
  esc.add(tubo(H, pot0, 0.013, mFino), tubo(pot0, pot1, 0.012, mFino));
  const anchoMan = mtb ? 0.38 : 0.21;
  esc.add(tubo(lado(pot1, -anchoMan), lado(pot1, anchoMan), 0.01, mFino));
  if(!mtb){
    [-anchoMan, anchoMan].forEach((z) => {
      const curva = new T.CatmullRomCurve3([lado(pot1, z), lado(pot1, z).add(new T.Vector3(0.07, -0.03, 0)), lado(pot1, z).add(new T.Vector3(0.05, -0.12, 0)), lado(pot1, z).add(new T.Vector3(-0.03, -0.13, 0))]);
      esc.add(new T.Mesh(new T.TubeGeometry(curva, 16, 0.009, 6, false), mFino));
    });
  }
  // Bielas y plato.
  const plato = new T.Mesh(new T.TorusGeometry(0.1, 0.004, 6, 48), matBrillo(CIAN, 0.6));
  plato.position.copy(BB).setZ(0.05); esc.add(plato);
  const bielas = new T.Group(); bielas.position.copy(BB);
  bielas.add(tubo(new T.Vector3(0, 0, 0.06), new T.Vector3(0, -0.17, 0.06), 0.008, mFino), tubo(new T.Vector3(0, 0, -0.06), new T.Vector3(0, 0.17, -0.06), 0.008, mFino));
  esc.add(bielas);

  // Ruedas: neumático (grosor real), llanta, rayos y buje; giran.
  function rueda(C, Rext, an, rec){
    const g = new T.Group(); g.position.copy(C);
    const caliente = rec && rec.limitada_por ? "#ffb35c" : null;
    const colN = caliente || "#7ff0ff";
    const tor = new T.Mesh(new T.TorusGeometry(Rext - an * 0.46, an * 0.5, 14, 96), matBrillo(colN, 0.28));
    g.add(tor);
    [-1, 1].forEach((s) => {
      const borde = new T.Mesh(new T.TorusGeometry(Rext - an * 0.46, 0.0016, 4, 128), matBrillo(colN, 0.95));
      borde.position.z = s * an * 0.5; g.add(borde);
    });
    const exterior = new T.Mesh(new T.TorusGeometry(Rext, 0.0022, 4, 128), matBrillo("#ffffff", 0.8));
    g.add(exterior);
    const llanta = new T.Mesh(new T.TorusGeometry(rLl - 0.02, 0.004, 4, 96), matBrillo(CIAN, 0.7));
    g.add(llanta);
    const giro = new T.Group();
    for(let i = 0; i < 24; i++){
      const a = i / 24 * Math.PI * 2, z = (i % 2 ? 1 : -1) * 0.03;
      giro.add(new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(0, 0, z), new T.Vector3(Math.cos(a) * (rLl - 0.025), Math.sin(a) * (rLl - 0.025), 0)]), matLinea(CIAN, 0.32)));
    }
    giro.add(new T.Mesh(new T.CylinderGeometry(0.02, 0.02, 0.09, 12, 1, true), matBrillo(CIAN, 0.6)).rotateX(Math.PI / 2));
    g.add(giro);
    // Anillo de presión: una onda que sale del neumático, más seguida a más psi.
    const onda = new T.Mesh(new T.TorusGeometry(Rext, 0.003, 4, 128), matBrillo(colN, 0.0));
    g.add(onda);
    esc.add(g);
    return { g, giro, onda, frec: rec && rec.psi ? 0.35 + rec.psi / 120 : 0.6 };
  }
  const rd = rueda(F, RD, anD, c.del), rt = rueda(A, RT, anT, c.tra);

  // Haz desde la rueda hasta su cifra.
  function haz(C, Rext){
    const base = C.clone().setY(C.y + Rext + 0.02), top = C.clone().setY(C.y + Rext + 0.34);
    esc.add(tubo(base, top, 0.0025, matBrillo(CIAN, 0.55)));
    const p = new T.Mesh(new T.SphereGeometry(0.012, 10, 8), matBrillo("#ffffff", 0.95)); p.position.copy(base); esc.add(p);
    return top;
  }
  const estilo = "padding:5px 10px 6px;border-radius:10px;background:rgba(8,24,44,.62);border:1px solid rgba(95,232,255,.55);color:#e6fdff;text-align:center;box-shadow:0 0 16px rgba(95,232,255,.3),inset 0 0 12px rgba(95,232,255,.12);backdrop-filter:blur(2px)";
  function cifra(et, rec){
    if(!rec || rec.psi == null) return '<div style="font-size:10px;letter-spacing:.12em;color:#9fefff">' + et + '</div><div style="font-size:18px">—</div>';
    const ojo = rec.limitada_por ? '<div style="font-size:9.5px;color:#ffb35c">' + (rec.limitada_por === "techo" ? "en el máximo seguro" : "en el mínimo seguro") + "</div>" : "";
    return '<div style="font-size:10px;letter-spacing:.14em;color:#9fefff">' + et + '</div><div style="font-size:24px;font-weight:800;line-height:1.05;text-shadow:0 0 10px rgba(95,232,255,.8)">'
      + String(rec.psi).replace(".", ",") + ' <span style="font-size:11px;font-weight:600">psi</span></div>' + ojo;
  }
  V.etiqueta(cifra("ADELANTE", c.del), haz(F, RD), estilo);
  V.etiqueta(cifra("ATRÁS", c.tra), haz(A, RT), estilo);
  V.etiqueta('<span style="color:#9fefff;opacity:.7;font-size:10.5px">' + Math.round(anD * 1000) + " mm</span>", F.clone().setY(0.02).setZ(0.12), "transform:translate(-50%,-50%)");
  V.etiqueta('<span style="color:#9fefff;opacity:.7;font-size:10.5px">' + Math.round(anT * 1000) + " mm</span>", A.clone().setY(0.02).setZ(0.12), "transform:translate(-50%,-50%)");

  const pista = document.createElement("div");
  pista.textContent = "Arrastra para girar la bici";
  pista.style.cssText = "position:absolute;right:8px;bottom:4px;color:#9fefff;opacity:.55;font:500 10.5px system-ui,sans-serif;pointer-events:none";
  el.appendChild(pista);

  V.alAnimar = (t) => {
    pro.userData.girar(t);
    if(REDUCIR) return;
    rd.giro.rotation.z = -t * 1.6; rt.giro.rotation.z = -t * 1.6 * RD / RT;
    bielas.rotation.z = -t * 0.9;
    [rd, rt].forEach((w) => {
      const f = (t * w.frec) % 1;
      w.onda.scale.setScalar(1 + f * 0.18);
      w.onda.material.opacity = (1 - f) * 0.7;
    });
  };
  return V;
}

// ————————————————————————————————————————————————————————————————
// Piezas compartidas por las vistas de abajo.
// ————————————————————————————————————————————————————————————————
function fichaEn(el){
  const f = document.createElement("div");
  f.style.cssText = "position:absolute;left:8px;top:6px;max-width:72%;padding:6px 9px;border-radius:8px;background:rgba(10,20,40,.78);border:1px solid rgba(95,232,255,.45);color:#dffaff;font:500 12px/1.35 system-ui,sans-serif;pointer-events:none;opacity:0;transition:opacity .2s;box-shadow:0 0 14px rgba(95,232,255,.25);z-index:2";
  el.appendChild(f);
  return f;
}
function pistaEn(el, txt){
  const p = document.createElement("div");
  p.textContent = txt;
  p.style.cssText = "position:absolute;right:8px;bottom:4px;color:#9fefff;opacity:.55;font:500 10.5px system-ui,sans-serif;pointer-events:none";
  el.appendChild(p);
}
/** Coordenadas del puntero en el espacio de la cámara (−1..1). */
function punteroNDC(el, e, v2){
  const r = el.getBoundingClientRect();
  return v2.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
}
/** Cortina entre la línea base (y=0) y una serie de puntos, con uv.y = 0 abajo y 1 arriba. */
function cortina(xs, ys, z){
  const pos = [], uv = [], idx = [];
  const top = Math.max(1e-6, ...ys.map((y) => Math.abs(y)));
  xs.forEach((x, i) => {
    pos.push(x, 0, z, x, ys[i], z);
    uv.push(i / (xs.length - 1), 0, i / (xs.length - 1), Math.abs(ys[i]) / top);
    if(i){ const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
const fechaCorta = (f) => f.slice(8, 10) + "/" + f.slice(5, 7);
const conSigno = (v) => (v > 0 ? "+" : "") + Math.round(v);

// ————————————————————————————————————————————————————————————————
// Curva de forma en 3D: tres cortinas de luz en carriles. Atrás el Fitness,
// al medio la Fatiga y adelante la Forma, que baja del piso cuando estás
// cargado. La franja verde es la zona para rendir (+5 a +20) y la roja la
// sobrecarga (bajo −20). Tocar o pasar el mouse muestra el día.
// ————————————————————————————————————————————————————————————————
export function forma(el, curva, opc){
  opc = opc || {};
  if(!curva || curva.length < 14) return null;
  const n = curva.length, L = 6;
  const maxV = Math.max(10, ...curva.map((p) => Math.max(p.ctl, p.atl)));
  const k = 1.7 / maxV;
  const ZC = -1.05, ZA = 0, ZF = 1.05;
  const xs = curva.map((_, i) => -L / 2 + i / (n - 1) * L);
  const V = vista(el, opc.alto || (el.clientWidth < 500 ? 240 : 250), {
    objetivo: new T.Vector3(0.2, 0.35, 0), dist: 7.8, yaw: -0.45, pitch: 0.62, fov: 30,
    yawMax: 1.1, pitchMin: 0.05, pitchMax: 1.2, balanceo: 0.2, aspecto: 2.4,
  });
  const esc = V.esc;

  // Piso translúcido con retícula: lo que baja de aquí es fatiga acumulada.
  const piso = new T.Mesh(new T.PlaneGeometry(L + 0.4, 2.9), matBrillo(CIAN, 0.04));
  piso.rotation.x = -Math.PI / 2; esc.add(piso);
  for(let i = 0; i <= 12; i++){
    const x = -L / 2 - 0.2 + i * (L + 0.4) / 12;
    esc.add(new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(x, 0, -1.45), new T.Vector3(x, 0, 1.45)]), matLinea(CIAN, 0.1)));
  }
  [ZC, ZA, ZF].forEach((z) => esc.add(new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(-L / 2 - 0.2, 0, z), new T.Vector3(L / 2 + 0.2, 0, z)]), matLinea(CIAN, 0.3))));

  // Franjas de la Forma en su carril.
  function franja(y0, y1, color, op){
    const m = new T.Mesh(new T.PlaneGeometry(L, Math.abs(y1 - y0)), matBrillo(color, op));
    m.position.set(0, (y0 + y1) / 2, ZF - 0.005); esc.add(m);
    [y0, y1].forEach((y) => esc.add(new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(-L / 2, y, ZF - 0.004), new T.Vector3(L / 2, y, ZF - 0.004)]), matLinea(color, 0.35))));
  }
  franja(5 * k, 20 * k, "#5be08a", 0.07);
  const minTsb = Math.min(...curva.map((p) => p.tsb));
  if(minTsb < -20) franja(-20 * k, Math.max(minTsb, -45) * k, "#ff5f57", 0.06);

  // Cortinas y su borde de luz.
  const series = [
    { key: "ctl", z: ZC, col: "#6f86ff", nombre: "Fitness" },
    { key: "atl", z: ZA, col: "#ff6b6b", nombre: "Fatiga" },
    { key: "tsb", z: ZF, col: "#ffd36b", nombre: "Forma" },
  ];
  const rellenos = [];
  series.forEach((s) => {
    const ys = curva.map((p) => p[s.key] * k);
    const m = new T.Mesh(cortina(xs, ys, s.z), matRelleno(s.col));
    // La Fatiga es casi solo su línea: así no tapa al Fitness que está detrás.
    if(s.key === "atl") m.material.uniforms.uOp.value = 0.3;
    esc.add(m); rellenos.push(m);
    const pts = xs.map((x, i) => new T.Vector3(x, ys[i], s.z));
    esc.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), n * 2, s.key === "ctl" ? 0.016 : 0.012, 6, false), matBrillo(new T.Color(s.col).lerp(new T.Color("#ffffff"), s.key === "ctl" ? 0.35 : 0.08), 0.95)));
    V.etiqueta('<span style="color:' + s.col + ';font-size:10.5px;font-weight:700">' + s.nombre + "</span>", new T.Vector3(-L / 2 - 0.12, 0, s.z), "transform:translate(-100%,-50%)");
  });

  // Meses en el borde delantero.
  for(let i = 1; i < n; i++){
    if(curva[i].fecha.slice(5, 7) !== curva[i - 1].fecha.slice(5, 7)){
      V.etiqueta('<span style="color:#9fefff;opacity:.7;font-size:10.5px">' + fechaCorta(curva[i].fecha) + "</span>", new T.Vector3(xs[i], 0, 1.62), "transform:translate(-50%,-50%)");
      esc.add(tubo(new T.Vector3(xs[i], 0, 1.3), new T.Vector3(xs[i], 0, 1.44), 0.008, matBrillo(CIAN, 0.5)));
    }
  }

  // Hoy: un pilar de luz al final con las tres cifras.
  const hoy = curva[n - 1], xH = xs[n - 1];
  const yTop = Math.max(hoy.ctl, hoy.atl) * k + 0.45;
  const pilar = new T.Mesh(new T.PlaneGeometry(0.03, yTop - Math.min(0, hoy.tsb * k)), matBrillo("#ffffff", 0.7));
  pilar.position.set(xH, (yTop + Math.min(0, hoy.tsb * k)) / 2, 0); pilar.rotation.y = Math.PI / 2;
  const halo = new T.Mesh(new T.PlaneGeometry(2.9, yTop - Math.min(0, hoy.tsb * k)), matBrillo(CIAN, 0.06));
  halo.position.copy(pilar.position); halo.rotation.y = Math.PI / 2;
  esc.add(pilar, halo);
  series.forEach((s) => {
    const p = new T.Mesh(new T.SphereGeometry(0.035, 12, 10), matBrillo("#ffffff", 0.95));
    p.position.set(xH, hoy[s.key] * k, s.z); esc.add(p);
  });
  const colF = hoy.tsb >= 5 ? "#5be08a" : hoy.tsb < -20 ? "#ff5f57" : "#ffd36b";
  V.etiqueta('<div style="font-size:10px;letter-spacing:.14em;color:#9fefff">HOY</div>'
    + '<div><span style="color:#8fa0ff">' + Math.round(hoy.ctl) + '</span> · <span style="color:#ff8a8a">' + Math.round(hoy.atl) + '</span> · <b style="color:' + colF + ';font-size:16px">' + conSigno(hoy.tsb) + "</b></div>",
    new T.Vector3(xH, yTop, 0),
    "padding:4px 9px;border-radius:9px;background:rgba(8,24,44,.62);border:1px solid rgba(95,232,255,.55);color:#e6fdff;text-align:center;box-shadow:0 0 14px rgba(95,232,255,.3)");

  // Cursor del día señalado.
  const cursor = new T.Mesh(new T.PlaneGeometry(0.02, 2.6), matBrillo("#ffffff", 0));
  cursor.rotation.y = Math.PI / 2; cursor.position.y = 0.6; esc.add(cursor);
  const ficha = fichaEn(el);
  const ray = new T.Raycaster(), ptr = new T.Vector2(), plano = new T.Plane(new T.Vector3(0, 0, 1), 0), punto = new T.Vector3();
  let fijo = -1;
  function mostrar(i){
    if(i < 0){ ficha.style.opacity = "0"; cursor.material.opacity = 0; return; }
    const p = curva[i], c = p.tsb >= 5 ? "#5be08a" : p.tsb < -20 ? "#ff5f57" : "#ffd36b";
    cursor.position.x = xs[i]; cursor.material.opacity = 0.75;
    ficha.innerHTML = "<b>" + fechaCorta(p.fecha) + "/" + p.fecha.slice(0, 4) + "</b><br>"
      + '<span style="color:#8fa0ff">Fitness ' + Math.round(p.ctl) + '</span> · <span style="color:#ff8a8a">Fatiga ' + Math.round(p.atl) + "</span><br>"
      + '<span style="color:' + c + '">Forma ' + conSigno(p.tsb) + (p.tsb >= 5 && p.tsb <= 20 ? " · lista para rendir" : p.tsb < -20 ? " · sobrecarga" : p.tsb < -10 ? " · cargando" : "") + "</span>";
    ficha.style.opacity = "1";
  }
  function indice(e){
    ray.setFromCamera(punteroNDC(el, e, ptr), V.cam);
    if(!ray.ray.intersectPlane(plano, punto)) return -1;
    if(punto.x < -L / 2 - 0.1 || punto.x > L / 2 + 0.1 || punto.y < -1 || punto.y > 2.5) return -1;
    return Math.max(0, Math.min(n - 1, Math.round((punto.x + L / 2) / L * (n - 1))));
  }
  el.addEventListener("pointermove", (e) => { if(e.pointerType === "mouse" && fijo < 0 && !V.arrastrando()) mostrar(indice(e)); });
  el.addEventListener("pointerleave", () => { if(fijo < 0) mostrar(-1); });
  el.addEventListener("pointerup", (e) => { if(V.arrastrando()) return; const i = indice(e); fijo = i >= 0 && i !== fijo ? i : -1; mostrar(fijo); });
  pistaEn(el, "Toca un día · arrastra para girar");

  V.alAnimar = (t) => {
    const xs2 = REDUCIR ? 99 : -L / 2 + ((t / 9) % 1) * L;
    for(const m of rellenos){ m.material.uniforms.uTime.value = t; m.material.uniforms.uScan.value = xs2; }
    halo.material.opacity = 0.05 + 0.03 * Math.sin(t * 2.2);
  };
  return V;
}

// ————————————————————————————————————————————————————————————————
// El plan hacia la meta como skyline: una torre por semana (alto = horas,
// color = fase). La semana actual se llena con lo hecho; un camino de luz
// une las torres hasta el faro de la meta.
// ————————————————————————————————————————————————————————————————
const FASES = { base: ["Base", "#5ECDC1"], construccion: ["Construcción", "#FFC53D"], especifico: ["Específico", "#F2A65A"], recuperar: ["Recuperar", "#7B8BE8"], taper: ["Taper", "#B48CFF"], carrera: ["Meta", "#EF8A8A"] };
const hm = (min) => Math.floor(min / 60) + " h " + String(Math.round(min % 60)).padStart(2, "0");

export function plan(el, c){
  const S = (c && c.semanas) || [];
  if(S.length < 2) return null;
  const N = S.length, paso = Math.min(0.62, 7.2 / N), lado = paso * 0.62;
  const maxH = Math.max(...S.map((s) => s.horas || 0), 1), k = 1.9 / maxH;
  const x0 = -(N - 1) * paso / 2;
  const V = vista(el, c.alto || (el.clientWidth < 500 ? 250 : 260), {
    objetivo: new T.Vector3(0.1, 0.55, 0), dist: 7.9, yaw: -0.62, pitch: 0.36, fov: 30,
    yawMax: 1.2, pitchMin: 0.05, pitchMax: 1.2, balanceo: 0.22, aspecto: 2.8,
  });
  const esc = V.esc;

  // Camino de luz sobre el piso, de la primera semana a la meta.
  const xa = x0 - paso * 0.8, xb = x0 + (N - 1) * paso + paso * 0.9;
  const camino = new T.Mesh(new T.PlaneGeometry(xb - xa, lado * 0.55), matBrillo(CIAN, 0.08));
  camino.rotation.x = -Math.PI / 2; camino.position.set((xa + xb) / 2, 0.001, lado * 0.95); esc.add(camino);
  [-1, 1].forEach((s) => esc.add(new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(xa, 0.002, lado * 0.95 + s * lado * 0.27), new T.Vector3(xb, 0.002, lado * 0.95 + s * lado * 0.27)]), matLinea(CIAN, 0.45))));
  for(let i = 0; i <= 14; i++){
    const x = xa + i * (xb - xa) / 14;
    esc.add(new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(x, 0, -0.9), new T.Vector3(x, 0, 1.2)]), matLinea(CIAN, 0.07)));
  }
  const viajero = new T.Mesh(new T.SphereGeometry(0.04, 12, 10), matBrillo("#ffffff", 0.95));
  viajero.position.set(xa, 0.04, lado * 0.95); esc.add(viajero);

  const torres = [];
  let faseAnt = null;
  S.forEach((s, i) => {
    const x = x0 + i * paso, h = Math.max(0.06, (s.horas || 0) * k);
    const [nomF, col] = FASES[s.fase] || [s.fase, "#9AA0C3"];
    const pasada = c.actual && s.n < c.actual, actual = c.actual === s.n;
    const geo = new T.BoxGeometry(lado, h, lado); geo.translate(0, h / 2, 0);
    const relleno = new T.Mesh(geo, matRelleno(col));
    relleno.position.x = x;
    if(pasada) relleno.material.uniforms.uColor.value.multiplyScalar(0.45);
    const bordes = new T.LineSegments(new T.EdgesGeometry(geo), matLinea(new T.Color(col).lerp(new T.Color("#ffffff"), actual ? 0.6 : 0.25), pasada ? 0.4 : 0.9));
    bordes.position.x = x;
    esc.add(relleno, bordes);
    relleno.userData = { s, nomF, col };
    torres.push(relleno);
    // Lo hecho en la semana actual: un núcleo brillante que sube.
    if(actual && c.hechoHoras != null){
      const hh = Math.max(0.02, Math.min(c.hechoHoras, s.horas || 0) * k);
      const nucleo = new T.Mesh(new T.BoxGeometry(lado * 0.7, hh, lado * 0.7).translate(0, hh / 2, 0), matBrillo("#ffffff", 0.35));
      nucleo.position.x = x; esc.add(nucleo);
      V.etiqueta('<div style="font-size:10px;letter-spacing:.12em;color:#9fefff">ESTA SEMANA</div><div><b>' + String(c.hechoHoras).replace(".", ",") + "</b> de " + String(s.horas).replace(".", ",") + " h</div>",
        new T.Vector3(x, h + 0.12, 0), "padding:3px 8px;border-radius:8px;background:rgba(8,24,44,.62);border:1px solid rgba(255,255,255,.6);color:#fff;text-align:center;box-shadow:0 0 12px rgba(255,255,255,.25)");
    }
    // Semanas con test: un anillo flotando arriba.
    if(s.test || s.intermedia){
      const anillo = new T.Mesh(new T.TorusGeometry(lado * 0.45, 0.008, 6, 40), matBrillo(s.intermedia ? "#ff8a8a" : "#ffffff", 0.85));
      anillo.rotation.x = Math.PI / 2; anillo.position.set(x, h + 0.08, 0); esc.add(anillo);
      relleno.userData.anillo = anillo;
    }
    // Nombre de la fase donde empieza.
    if(s.fase !== faseAnt && s.fase !== "carrera"){
      V.etiqueta('<span style="color:' + col + ';font-size:10.5px;font-weight:700">' + nomF + "</span>", new T.Vector3(x - lado / 2, 0, lado * 1.55), "transform:translate(0,-50%)");
    }
    faseAnt = s.fase;
  });

  // Faro de la meta.
  const xm = x0 + (N - 1) * paso;
  const faro = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 2.9, 8, 1, true), matBrillo("#ff8a8a", 0.9));
  faro.position.set(xm, 1.45, 0); esc.add(faro);
  const haloFaro = new T.Mesh(new T.CylinderGeometry(0.09, 0.09, 2.9, 16, 1, true), matBrillo("#ff8a8a", 0.08));
  haloFaro.position.copy(faro.position); esc.add(haloFaro);
  const ondaMeta = new T.Mesh(new T.RingGeometry(0.1, 0.115, 48), matBrillo("#ff8a8a", 0.6));
  ondaMeta.rotation.x = -Math.PI / 2; ondaMeta.position.set(xm, 0.003, 0); esc.add(ondaMeta);
  V.etiqueta('<div style="font-size:10px;letter-spacing:.14em;color:#ffb3b3">META</div><div><b>' + (c.km ? c.km + " km" : "") + "</b>" + (c.fecha ? " · " + fechaCorta(c.fecha) : "") + "</div>",
    new T.Vector3(xm, 2.95, 0), "padding:3px 9px;border-radius:9px;background:rgba(40,12,20,.6);border:1px solid rgba(255,138,138,.6);color:#ffe9e9;text-align:center;box-shadow:0 0 14px rgba(255,138,138,.35)");

  // Ficha de la semana tocada.
  const ficha = fichaEn(el);
  const ray = new T.Raycaster(), ptr = new T.Vector2();
  let elegido = -1, fijo = false;
  function mostrar(i){
    if(i === elegido) return;
    elegido = i;
    torres.forEach((t, j) => { t.material.uniforms.uBoost.value = j === i ? 1 : 0; });
    if(i < 0){ ficha.style.opacity = "0"; return; }
    const { s, nomF, col } = torres[i].userData;
    ficha.innerHTML = "<b>Semana " + s.n + '</b> · <span style="color:' + col + '">' + nomF + "</span> · desde " + fechaCorta(s.desde)
      + "<br>" + String(s.horas).replace(".", ",") + " h" + (s.larga_min ? " · larga " + hm(s.larga_min) : "") + (s.calidad ? " · " + s.calidad + " de calidad" : "")
      + (s.test ? "<br>🧪 Test de FTP" : "") + (s.intermedia ? "<br>🏁 " + escHtml(s.intermedia) : "")
      + (s.claves && s.claves.length ? '<br><span style="color:#9fefff">' + escHtml(s.claves[0]) + "</span>" : "");
    ficha.style.opacity = "1";
  }
  function buscar(e){
    ray.setFromCamera(punteroNDC(el, e, ptr), V.cam);
    const hit = ray.intersectObjects(torres, false)[0];
    return hit ? torres.indexOf(hit.object) : -1;
  }
  el.addEventListener("pointermove", (e) => { if(e.pointerType === "mouse" && !fijo && !V.arrastrando()) mostrar(buscar(e)); });
  el.addEventListener("pointerleave", () => { if(!fijo) mostrar(-1); });
  el.addEventListener("pointerup", (e) => { if(V.arrastrando()) return; const i = buscar(e); fijo = i >= 0 && !(fijo && i === elegido); mostrar(fijo ? i : -1); });
  pistaEn(el, "Toca una semana · arrastra para girar");

  const iAct = Math.max(0, S.findIndex((s) => s.n === c.actual));
  V.alAnimar = (t) => {
    for(const m of torres){ m.material.uniforms.uTime.value = t; m.material.uniforms.uScan.value = -99; if(m.userData.anillo) m.userData.anillo.position.y += Math.sin(t * 2 + m.position.x) * 0.0006; }
    if(REDUCIR) return;
    // El punto viaja desde tu semana actual hasta la meta, una y otra vez.
    const desde = x0 + iAct * paso, f = (t / 5) % 1;
    viajero.position.x = desde + (xm - desde) * f;
    viajero.material.opacity = Math.sin(f * Math.PI) * 0.95;
    const g = (t / 2.2) % 1;
    ondaMeta.scale.setScalar(1 + g * 5); ondaMeta.material.opacity = (1 - g) * 0.6;
    haloFaro.material.opacity = 0.06 + 0.04 * Math.sin(t * 3);
  };
  return V;
}
