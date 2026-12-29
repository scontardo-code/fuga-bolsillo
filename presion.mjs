/**
 * Presión de neumáticos según el atleta (pedido de Sergio, 21-12-2026),
 * siempre en PSI.
 *
 * El método sale del informe «Presión de neumáticos según atleta» (Umatu/
 * reports, 21-12-2026). En corto:
 *
 * - RUTA y GRAVEL: cada rueda por separado, con la carga real que lleva y el
 *   ancho efectivo del neumático montado. La base parte de la regla del 15 % de
 *   hundimiento de Frank Berto (Bicycle Quarterly 2006), ajustada por mínimos
 *   cuadrados a sus 11 puntos publicados: P15 = 732 · L^0,85 / W^1,666 psi
 *   (L en kg por rueda, W en mm; error medio 2,1 psi).
 *   Recalibrada el 21-12-2026 (informe «Presión de neumáticos evidencia
 *   actual»): ningún dato abierto moderno reemplaza a Berto, pero las
 *   calculadoras actuales (SRAM, Silca, Vittoria, RH 3.0) suben menos la
 *   presión con el peso y dejan la delantera al 94-96 % de la trasera. Por eso
 *   la recomendación usa la curva rotada en el centro de los datos de Berto
 *   (45,4 kg por rueda): 1570 · L^0,65 / W^1,666, y sobre 37 mm (donde Berto no
 *   midió) 862 · L^0,65 / W^1,5; reparto 48/52 en ruta. La P15 original queda
 *   como estimador de hundimiento y para los pisos de seguridad. Sobre eso van
 *   multiplicadores de superficie, mojado, cámara, carcasa y preferencia.
 *   La velocidad NO entra: la evidencia (Turner 2024, Silca, Zipp) la deja
 *   de segundo orden.
 * - MTB: Berto no aplica fuera del asfalto. Se usa la tabla convencional de
 *   ENDURO/BikeRadar con ajustes en psi por ancho, carcasa, terreno, etc.
 * - LÍMITES DUROS: el mínimo entre el máximo del neumático, el de la llanta
 *   y el tope ETRTO/ISO 5775 para llantas hookless según el ancho nominal,
 *   menos el error del manómetro; además un límite térmico (gas ideal +
 *   atmósfera estándar) para que el calor o la altura no lo hagan pasar.
 * - AJUSTE: después de cada salida el atleta dice cómo la sintió y se
 *   aprende un offset por bici × superficie × seco/mojado.
 *
 * Por qué partir conservador en el techo: en camino real pasarse de presión
 * cuesta mucho más que quedarse bajo (Silca: ~9 W contra ~1 W por 10 psi).
 *
 * Qué es evidencia y qué es criterio está marcado en el informe; los
 * multiplicadores de ripio y carcasa son criterio y se irán reemplazando con
 * los datos propios que junta `registrarSensacion`.
 */
const leerMeta = (k) => ((globalThis.__fbPresion || {}).meta || {})[k] ?? null;
const escribirMeta = () => {};
const listarNoches = () => { const p = (globalThis.__fbPresion || {}).peso; return p ? [{ peso: p }] : []; };
const hoyLocal = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };

// ── Tipos ─────────────────────────────────────────────────────────

                                                   
                                                               
                                                      
                                                                              
                                                              

                    
             
                 
                         
                                                
                                                             
                                                                                  
                                                                       
                              
                                                                                                  
                               
                                                                 
                     
                   
                                          
                   
                     
                                                            
                                   
                                                                          
                                                                            
                                     
                            
                 
                                                                                 
                
  

                            
                                                                                               
                                                        
                                                        

                      
                         
                  
                                 
                                                                  
                                                 
                                                                        
                         
                          
                          
  

                                                                                         

                     
                                                                    
                                                                                   
                                                              
                
               
                          
                             
                                        
                                                                                     
                                                                                          
  

                             
              
                                                               
                             
                    
                    
                  
                                                              
                                                                          
  

// ── Tablas ────────────────────────────────────────────────────────

export const SUPERFICIES_RUTA                                                          = {
  liso: { etiqueta: "Asfalto liso o nuevo", f: 1.05 },
  normal: { etiqueta: "Asfalto normal", f: 1.0 },
  rugoso: { etiqueta: "Asfalto rugoso, con grietas o capa de protección", f: 0.95 },
  adoquin: { etiqueta: "Adoquín o asfalto muy roto", f: 0.87 },
  ripio_compacto: { etiqueta: "Ripio compacto o tierra dura", f: 0.95 },
  ripio_suelto: { etiqueta: "Ripio suelto o calamina", f: 0.87 },
  pedregoso: { etiqueta: "Ripio grueso o pedregoso", f: 0.8 },
};
export const SUPERFICIES_MTB                                                           = {
  flow: { etiqueta: "Flow, liso y rápido", psi: -1 },
  mixto: { etiqueta: "Mixto (raíces, algo de piedra)", psi: 0 },
  rocoso: { etiqueta: "Rocoso o muy técnico", psi: 2 },
};

/** Tope ETRTO / ISO 5775 (2023) para llantas hookless, por ancho NOMINAL del neumático. */
export function topeHookless(anchoNominalMm        )                {
  const t                             = [
    [25, 29, 72.5], [30, 34, 65], [35, 39, 58], [40, 44, 50.7], [45, 54, 43.5],
    [55, 64, 36.2], [65, 74, 29], [75, 84, 21.7],
  ];
  const w = Math.round(anchoNominalMm);
  for (const [a, b, p] of t) if (w >= a && w <= b) return p;
  return null; // fuera de la tabla: más angosto que 25 no va en hookless
}

/** Ancho mínimo del neumático en una llanta hookless (ETRTO; 28 en 23 mm, 29 en 25 mm). */
export function anchoMinimoHookless(llantaIntMm        )                {
  if (llantaIntMm < 19) return null;   // no es una llanta hookless válida
  if (llantaIntMm <= 22) return 25;
  if (llantaIntMm <= 23) return 28;
  if (llantaIntMm <= 25) return 29;
  return null;                         // sin tabla publicada: se avisa, no se bloquea
}

const BSD                           = { "700c": 622, "29": 622, "650b": 584, "27.5": 584, "26": 559 };

/** Presión atmosférica (psi) a una altura, atmósfera estándar. */
export function atm(alturaM        )         {
  return 14.696 * Math.pow(1 - 2.25577e-5 * Math.max(0, alturaM), 5.25588);
}

/**
 * Lo que marca el manómetro arriba si se infló a `psi` abajo (gas ideal,
 * volumen constante). Sirve para el calor del auto y para la cordillera.
 */
export function psiEn(psi        , desde                          , hasta                          )         {
  const abs = (psi + atm(desde.h)) * (hasta.t + 273.15) / (desde.t + 273.15);
  return abs - atm(hasta.h);
}

/** Lo contrario: cuánto inflar abajo para que marque `psi` arriba. */
export function psiParaQueMarque(psi        , abajo                          , arriba                          )         {
  return psiEn(psi, arriba, abajo);
}

// ── Utilidades ────────────────────────────────────────────────────

const num = (v         )                => {
  const n = Number(v);
  return v != null && v !== "" && Number.isFinite(n) && n > 0 ? n : null;
};
const redondear = (p        , paso        , abajo         ) =>
  (abajo ? Math.floor(p / paso + 1e-9) : Math.round(p / paso)) * paso;

export const BICI_VACIA                   = {
  nombre: "Mi bici", disciplina: "ruta", peso_kg: null, extras_kg: null, reparto_del: null,
  ancho_del_mm: 28, ancho_tra_mm: 28, medido_del_mm: null, medido_tra_mm: null,
  llanta_int_mm: null, llanta: "desconocida", sistema: "tubeless", inserto: "no",
  carcasa: "estandar", diametro: "700c", max_neumatico_psi: null, min_neumatico_psi: null,
  max_llanta_psi: null, apto_hookless: false, manometro: "analogico", freno: "disco",
  ebike: false, fuente: "", notas: "",
};

const DEF = {
  peso: { ruta: 8.5, gravel: 10, mtb: 14 }                              ,
  extras: { ruta: 1, gravel: 2, mtb: 0 }                              ,
  reparto: { ruta: 48, gravel: 47, mtb: 45 }                              ,
  llanta: { ruta: 21, gravel: 25, mtb: 30 }                              ,
};

export const SALIDA_DEF         = {
  superficie: "normal", mojado: false, preferencia: "firme", altura_max_m: null, temp_max_c: null,
  altura_inflado_m: 550, temp_inflado_c: 20, equipaje_del_kg: 0, equipaje_tra_kg: 0,
};

/** Normaliza lo que llega del navegador: nada de campos sueltos ni tipos raros. */
export function limpiarBici(e                         , id         )       {
  const uno =                   (v         , ok              , def   )    => (ok.includes(v     ) ? (v     ) : def);
  const disciplina = uno(e.disciplina, ["ruta", "gravel", "mtb"]         , "ruta");
  const rango = (v         , a        , b        ) => { const n = num(v); return n != null && n >= a && n <= b ? Math.round(n * 10) / 10 : null; };
  const txt = (v         , n        ) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  return {
    id: id || (typeof e.id === "string" && /^[\w-]{1,40}$/.test(e.id) ? e.id : "b" + Date.now().toString(36)),
    nombre: txt(e.nombre, 60) || "Mi bici",
    disciplina,
    peso_kg: rango(e.peso_kg, 4, 40),
    extras_kg: e.extras_kg === 0 || e.extras_kg === "0" ? 0 : rango(e.extras_kg, 0, 30),
    reparto_del: rango(e.reparto_del, 30, 55),
    ancho_del_mm: rango(e.ancho_del_mm, 18, 90),
    ancho_tra_mm: rango(e.ancho_tra_mm, 18, 90),
    medido_del_mm: rango(e.medido_del_mm, 18, 90),
    medido_tra_mm: rango(e.medido_tra_mm, 18, 90),
    llanta_int_mm: rango(e.llanta_int_mm, 13, 45),
    llanta: uno(e.llanta, ["gancho", "hookless", "desconocida"]         , "desconocida"),
    sistema: uno(e.sistema, ["tubeless", "latex", "butilo"]         , "tubeless"),
    inserto: uno(e.inserto, ["no", "tra", "ambas"]         , "no"),
    carcasa: uno(e.carcasa, ["flexible", "estandar", "reforzada", "enduro", "dh"]         , "estandar"),
    diametro: uno(e.diametro, ["700c", "650b", "29", "27.5", "26"]         , disciplina === "mtb" ? "29" : "700c"),
    max_neumatico_psi: rango(e.max_neumatico_psi, 15, 200),
    min_neumatico_psi: rango(e.min_neumatico_psi, 5, 150),
    max_llanta_psi: rango(e.max_llanta_psi, 15, 200),
    apto_hookless: e.apto_hookless === true || e.apto_hookless === "si" || e.apto_hookless === "true",
    manometro: uno(e.manometro, ["analogico", "digital"]         , "analogico"),
    freno: uno(e.freno, ["disco", "llanta"]         , "disco"),
    ebike: e.ebike === true || e.ebike === "si" || e.ebike === "true",
    fuente: txt(e.fuente, 300),
    notas: txt(e.notas, 500),
  };
}

export function limpiarSalida(e                                     , disciplina            )         {
  const s = e ?? {};
  const okSup = disciplina === "mtb" ? Object.keys(SUPERFICIES_MTB) : Object.keys(SUPERFICIES_RUTA);
  const sup = okSup.includes(String(s.superficie)) ? (s.superficie              ) : disciplina === "mtb" ? "mixto" : "normal";
  const rango = (v         , a        , b        , def               ) => {
    const n = Number(v);
    return v != null && v !== "" && Number.isFinite(n) && n >= a && n <= b ? n : def;
  };
  return {
    superficie: sup,
    mojado: s.mojado === true || s.mojado === "si" || s.mojado === "true",
    preferencia: s.preferencia === "suave" ? "suave" : "firme",
    altura_max_m: rango(s.altura_max_m, 0, 6000, null),
    temp_max_c: rango(s.temp_max_c, -20, 50, null),
    altura_inflado_m: rango(s.altura_inflado_m, 0, 6000, 550)          ,
    temp_inflado_c: rango(s.temp_inflado_c, -20, 50, 20)          ,
    equipaje_del_kg: rango(s.equipaje_del_kg, 0, 30, 0)          ,
    equipaje_tra_kg: rango(s.equipaje_tra_kg, 0, 40, 0)          ,
  };
}

/** El peso anotado más reciente del atleta (el diario de noches). */
export function pesoAtleta()                {
  const n = listarNoches({ limite: 60 }).filter((x) => Number(x.peso) >= 35 && Number(x.peso) <= 200).pop();
  return n ? Number(n.peso) : null;
}

// ── El cálculo ────────────────────────────────────────────────────

/** Base de Berto (15 % de hundimiento) para una rueda, en psi. */
export function p15(cargaKg        , anchoMm        )         {
  return 732 * Math.pow(cargaKg, 0.85) / Math.pow(anchoMm, 1.666);
}

/** Curva de recomendación (psi): Berto rotada en 45,4 kg por rueda; sobre 37 mm, ancho a la 1,5 (física de membrana). */
export function pBase(cargaKg        , anchoMm        )         {
  return anchoMm <= 37
    ? 1570 * Math.pow(cargaKg, 0.65) / Math.pow(anchoMm, 1.666)
    : 862 * Math.pow(cargaKg, 0.65) / Math.pow(anchoMm, 1.5);
}

/**
 * Ancho efectivo: el medido, o el nominal corregido por el ancho de la llanta.
 * Pendiente medida por BicycleRollingResistance (2021): ~0,4 mm por mm en ruta y
 * 0,3 en gravel; llanta de referencia interpolada de la tabla ETRTO y efecto
 * saturado a 4 mm sobre ella.
 */
export function anchoEfectivo(nominal        , medido               , llantaInt        )         {
  if (medido) return medido;
  const pts                     = [[26.5, 19], [31.5, 21], [40.5, 23], [52, 25]];
  let ref = pts[pts.length - 1][1];
  if (nominal <= pts[0][0]) ref = pts[0][1];
  else for (let i = 1; i < pts.length; i++) {
    if (nominal <= pts[i][0]) { const [a, ra] = pts[i - 1], [b, rb] = pts[i]; ref = ra + (rb - ra) * (nominal - a) / (b - a); break; }
  }
  const s = nominal < 35 ? 0.4 : 0.3;
  return nominal + s * Math.min(llantaInt - ref, 4);
}

                                           

export function calcular(bici      , salidaIn                             , pesoKg               , offset                , pisoSeguridad                )                {
  const s = limpiarSalida(salidaIn                           , bici.disciplina);
  const avisos          = [];
  const detalle           = [];
  const base = { ok: false, bici: { id: bici.id, nombre: bici.nombre, disciplina: bici.disciplina }, peso_atleta: pesoKg, del: null, tra: null, avisos, detalle, aprendido: null };
  if (!pesoKg) {
    avisos.push({ codigo: "SIN_PESO", nivel: "bloqueo", texto: "Me falta tu peso. Anótalo en el registro de la mañana y te calculo la presión." });
    return base;
  }
  const mtb = bici.disciplina === "mtb";
  const llantaInt = bici.llanta_int_mm ?? DEF.llanta[bici.disciplina];
  const nomDel = bici.ancho_del_mm ?? (mtb ? 61 : 28);
  const nomTra = bici.ancho_tra_mm ?? nomDel;
  const hookless = bici.llanta !== "gancho"; // desconocida = se trata como hookless (conservador)
  const conCamara = bici.sistema !== "tubeless";

  if (!bici.llanta_int_mm) detalle.push(`Supuse una llanta de ${llantaInt} mm internos (no la tengo registrada).`);
  if (bici.llanta === "desconocida") {
    avisos.push({ codigo: "LLANTA_DESCONOCIDA", nivel: "ojo", texto: "No sé si tu llanta tiene gancho, así que apliqué los límites de hookless (sin gancho)." });
  }
  if (hookless) {
    const minimo = anchoMinimoHookless(llantaInt);
    if (bici.llanta === "hookless" && llantaInt < 19) {
      avisos.push({ codigo: "BLOQUEO_ANCHO", nivel: "bloqueo", texto: `Una llanta hookless de ${llantaInt} mm internos no cumple la norma ETRTO/ISO. Revisa el dato con el fabricante.` });
      return base;
    }
    if (bici.llanta === "hookless" && minimo && Math.min(nomDel, nomTra) < minimo) {
      avisos.push({ codigo: "BLOQUEO_ANCHO", nivel: "bloqueo", texto: `Un neumático de ${Math.min(nomDel, nomTra)} mm en una llanta hookless de ${llantaInt} mm no cumple la norma ETRTO/ISO (mínimo ${minimo} mm). No te doy una presión: revisa el ancho con el fabricante de la llanta.` });
      return base;
    }
    if (bici.llanta === "hookless" && !bici.apto_hookless) {
      avisos.push({ codigo: "HOOKLESS_APTO", nivel: "ojo", texto: "Confirma que tus neumáticos son tubeless y aptos para hookless (TLR/TLE). Vale aunque uses cámara." });
    }
  }

  // Techo por rueda: máximo impreso del neumático y de la llanta, tope hookless menos el manómetro.
  const margen = bici.manometro === "digital" ? 2 : 5;
  const techoDe = (nominal        ) => {
    const topes           = [];
    if (bici.max_neumatico_psi) topes.push(bici.max_neumatico_psi);
    if (bici.max_llanta_psi) topes.push(bici.max_llanta_psi);
    const th = hookless ? topeHookless(nominal) : null;
    const nominalMax = Math.min(...(th ? [...topes, th] : topes.length ? topes : [mtb ? 50 : 120]));
    let techo = th ? Math.min(nominalMax, th - margen) : nominalMax;
    // Límite térmico: el calor (35 °C o el pronóstico) o la cumbre no pueden hacerlo pasar del máximo nominal.
    const infl = { h: s.altura_inflado_m, t: s.temp_inflado_c };
    const escenarios = [{ h: s.altura_inflado_m, t: Math.max(35, s.temp_max_c ?? 0) }];
    if (s.altura_max_m && s.altura_max_m > s.altura_inflado_m) {
      escenarios.push({ h: s.altura_max_m, t: s.temp_max_c ?? s.temp_inflado_c - 0.0065 * (s.altura_max_m - s.altura_inflado_m) });
    }
    for (const e of escenarios) techo = Math.min(techo, psiParaQueMarque(nominalMax, infl, e));
    return { techo, nominalMax, th };
  };

  let del       , tra       ;
  const off = offset ?? { del: 0, tra: 0 };
  if (!mtb) {
    const sistema = conCamara ? 1.05 : 1;
    // Carcasa reforzada: más blanda solo fuera del pavimento; en asfalto las rígidas andan mejor firmes (RH 3.0).
    const pavimento = ["liso", "normal", "rugoso", "adoquin"].includes(s.superficie);
    const fCarc = bici.carcasa === "flexible" ? 1.03 : bici.carcasa === "reforzada" && !pavimento ? 0.95 : 1;
    const fSup = SUPERFICIES_RUTA[s.superficie                  ]?.f ?? 1;
    const fMoj = s.mojado ? (bici.disciplina === "gravel" ? 0.95 : 0.93) : 1;
    const fPref = s.preferencia === "suave" ? 0.95 : 1;
    const mBici = bici.peso_kg ?? DEF.peso[bici.disciplina];
    const mExtras = bici.extras_kg ?? DEF.extras[bici.disciplina];
    const r = (bici.reparto_del ?? DEF.reparto[bici.disciplina]) / 100;
    const mSis = pesoKg + 2 + mBici + mExtras;
    const cDel = mSis * r + s.equipaje_del_kg, cTra = mSis * (1 - r) + s.equipaje_tra_kg;
    const wDel = anchoEfectivo(nomDel, bici.medido_del_mm, llantaInt);
    const wTra = anchoEfectivo(nomTra, bici.medido_tra_mm, llantaInt);
    const bsd = BSD[bici.diametro] ?? 622;
    const fDiam = (w        ) => Math.sqrt((622 + 2 * w) / (bsd + 2 * w));
    detalle.push(`Peso del sistema ${mSis.toFixed(1)} kg (tú ${pesoKg} + 2 de ropa + bici ${mBici}${mExtras ? ` + ${mExtras} de botellas y herramientas` : ""}), ${Math.round(r * 100)} % adelante.`);
    detalle.push(`Carga por rueda: ${cDel.toFixed(1)} kg adelante y ${cTra.toFixed(1)} kg atrás. Ancho efectivo ${wDel.toFixed(1)} / ${wTra.toFixed(1)} mm.`);
    const rueda = (carga        , w        , nominal        , o        , pisoSeg               )        => {
      const b15 = p15(carga, w) * fDiam(w);      // 15 % de hundimiento (Berto): estimador y pisos
      const modelo = pBase(carga, w) * fDiam(w) * fSup * fMoj * sistema * fCarc * fPref;
      const { techo } = techoDe(nominal);
      let piso = b15 * (conCamara ? 0.83 : 0.75);
      if (bici.min_neumatico_psi) piso = Math.max(piso, bici.min_neumatico_psi);
      if (pisoSeg) piso = Math.max(piso, pisoSeg);
      const r = cerrar(modelo, o, piso, techo, carga, w, bici.disciplina === "ruta" ? 1 : 0.5);
      r.caida_pct = Math.round(150 * b15 / r.psi) / 10;
      return r;
    };
    del = rueda(cDel, wDel, nomDel, off.del, pisoSeguridad?.del ?? null);
    tra = rueda(cTra, wTra, nomTra, off.tra, pisoSeguridad?.tra ?? null);
    const factores = [
      fSup !== 1 ? `superficie ×${fSup}` : "", fMoj !== 1 ? `mojado ×${fMoj}` : "",
      sistema !== 1 ? "cámara ×1,05" : "", fCarc !== 1 ? `carcasa ×${fCarc}` : "", fPref !== 1 ? "más suave ×0,95" : "",
    ].filter(Boolean);
    detalle.push(`Base: curva de Berto recalibrada con las calculadoras actuales${factores.length ? `, con ${factores.join(", ")}` : ""}. Hundimiento estimado ${del.caida_pct} % adelante y ${tra.caida_pct} % atrás.`);
  } else {
    // MTB: tabla convencional (ENDURO/BikeRadar) para 2,4", 29", llanta 30 mm, tubeless, carcasa trail.
    const pulgadas = (mm        ) => mm / 25.4;
    const ajAncho = (mm        ) => {
      const p = pulgadas(mm);
      const pts                     = [[2.2, 3], [2.3, 1.5], [2.4, 0], [2.5, -1], [2.6, -2]];
      if (p <= pts[0][0]) return pts[0][1];
      if (p >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
      for (let i = 1; i < pts.length; i++) {
        if (p <= pts[i][0]) { const [a, pa] = pts[i - 1], [b, pb] = pts[i]; return pa + (pb - pa) * (p - a) / (b - a); }
      }
      return 0;
    };
    const comun = (bici.carcasa === "enduro" ? -2 : bici.carcasa === "dh" ? -3 : 0)
      + (conCamara ? 4 : 0) + (SUPERFICIES_MTB[s.superficie                 ]?.psi ?? 0)
      + (s.mojado ? -1.5 : 0) + (bici.ebike ? 2.5 : 0)
      + (bici.diametro === "27.5" || bici.diametro === "650b" ? 1 : bici.diametro === "26" ? 2 : 0)
      + (s.preferencia === "suave" ? -1 : 0);
    const bDel = 20 + 0.2 * (pesoKg + 2 - 75);
    const rueda = (b        , mm        , inserto         , o        , pisoSeg               )        => {
      const modelo = b + ajAncho(mm) + comun + (inserto ? -2 : 0);
      const { techo } = techoDe(mm);
      let piso = conCamara ? 20 : inserto ? 12 : 15;
      if (bici.min_neumatico_psi) piso = Math.max(piso, bici.min_neumatico_psi);
      if (pisoSeg) piso = Math.max(piso, pisoSeg);
      return cerrar(modelo, o, piso, techo, null, null, 0.5);
    };
    del = rueda(bDel, nomDel, bici.inserto === "ambas", off.del, pisoSeguridad?.del ?? null);
    tra = rueda(bDel + 3, nomTra, bici.inserto !== "no", off.tra, pisoSeguridad?.tra ?? null);
    detalle.push(`Base MTB: 20 psi adelante para 75 kg con 2,4" tubeless, +0,2 psi por kg sobre eso, y 3 psi más atrás (tabla de ENDURO/BikeRadar).`);
    if (bici.carcasa === "flexible") avisos.push({ codigo: "XC", nivel: "info", texto: "Para XC uso la misma tabla que trail: no hay una tabla XC con buenas fuentes." });
    if (!conCamara && Math.min(del.psi, tra.psi) < 18 && bici.inserto === "no") {
      avisos.push({ codigo: "MTB_BAJO", nivel: "ojo", texto: "Bajo 18 psi sin inserto sube el riesgo de golpear la llanta en piedras." });
    }
  }

  if (off.del || off.tra) detalle.push(`Ajustado con lo que me has contado de tus salidas: ${fmtPct(off.del)} adelante y ${fmtPct(off.tra)} atrás.`);

  // Avisos de contexto.
  const tope = Math.max(del.techo, tra.techo);
  if (del.limitada_por === "techo" || tra.limitada_por === "techo") {
    if (hookless && topeHookless(nomTra)) {
      avisos.push({ codigo: "TOPE_HOOKLESS", nivel: "ojo", texto: `Tu llanta sin gancho no admite más de ${topeHookless(nomTra)} psi con un neumático de ${nomTra} mm. Te dejo margen por el calor y el error del inflador; quedarte un poco bajo te cuesta menos de 1 W.` });
    } else {
      avisos.push({ codigo: "TOPE", nivel: "ojo", texto: `Quedó limitada por el máximo de tu neumático o tu llanta (${Math.round(tope)} psi).` });
    }
    if (Math.max(del.modelo, tra.modelo) > tope * 1.1) {
      avisos.push({ codigo: "CARGA_ALTA", nivel: "ojo", texto: "Para tu peso este neumático queda angosto en esta llanta. Con 2-4 mm más de ancho podrías usar la presión correcta sin pasar el máximo." });
    }
  }
  if ((s.temp_max_c ?? 0) >= 30) {
    avisos.push({ codigo: "CALOR", nivel: "info", texto: "Con calor la presión sube ~2,5 psi cada 10 °C. No infles al máximo en la mañana fría, y no dejes la bici al sol o en el auto." });
  }
  const subida = (s.altura_max_m ?? 0) - s.altura_inflado_m;
  if (subida >= 1500) {
    const arriba = { h: s.altura_max_m          , t: s.temp_max_c ?? s.temp_inflado_c - 0.0065 * subida };
    const extra = psiEn(tra.psi, { h: s.altura_inflado_m, t: s.temp_inflado_c }, arriba) - tra.psi;
    if (bici.disciplina !== "ruta") {
      // En MTB o gravel de cordillera se rueda arriba: la presión objetivo es la de arriba.
      const paso = 0.5;
      for (const r of [del, tra]) {
        r.en_altura = r.psi;
        r.psi = redondear(psiParaQueMarque(r.psi, { h: s.altura_inflado_m, t: s.temp_inflado_c }, arriba), paso, true);
        r.rango = [redondear(r.psi * 0.97, paso, true), redondear(r.psi * 1.03, paso, false)];
      }
      avisos.push({ codigo: "CORDILLERA", nivel: "ojo", texto: `A ${s.altura_max_m} m el manómetro marca ~${extra.toFixed(1)} psi más sin que agregues aire. Infla en casa a ${del.psi} / ${tra.psi} psi para que arriba marque ${del.en_altura} / ${tra.en_altura}, o ajústala allá.` });
    } else {
      avisos.push({ codigo: "CORDILLERA", nivel: "info", texto: `En la cumbre (${s.altura_max_m} m) la presión va a marcar ~${extra.toFixed(1)} psi más. Ya lo consideré en el techo.` });
    }
    if (bici.freno === "llanta") {
      avisos.push({ codigo: "FRENO_LLANTA", nivel: "ojo", texto: "En bajadas largas con freno de llanta, la llanta se calienta y sube la presión. Frena por tramos, no de corrido." });
    }
  }
  if (conCamara && (del.limitada_por === "piso" || tra.limitada_por === "piso") && s.superficie !== "liso" && s.superficie !== "normal") {
    avisos.push({ codigo: "PISO_CAMARA", nivel: "ojo", texto: "Estás en el límite de riesgo de pellizco con cámara. Con tubeless podrías bajar más." });
  }
  if (bici.manometro === "analogico") {
    avisos.push({ codigo: "MANOMETRO", nivel: "info", texto: "Tu inflador puede errar ±5 %. Usa siempre el mismo, o un manómetro digital." });
  }

  for (const a of avisos) a.texto = coma(a.texto);
  for (let i = 0; i < detalle.length; i++) detalle[i] = coma(detalle[i]);
  return { ...base, ok: true, del, tra, aprendido: off.del || off.tra ? { del: Math.round(off.del * 1000) / 10, tra: Math.round(off.tra * 1000) / 10 } : null };
}

/** Decimales con coma, como se escribe en Chile. */
const coma = (s        ) => s.replace(/(\d)\.(\d)/g, "$1,$2");

function fmtPct(o        )         {
  const p = Math.round(o * 1000) / 10;
  return `${p > 0 ? "+" : ""}${String(p).replace(".", ",")} %`;
}

/** Aplica el aprendizaje, el piso y el techo, y redondea. */
function cerrar(modelo        , offset        , piso        , techo        , carga               , ancho               , paso        )        {
  let p = modelo * (1 + offset);
  let limitada                        = null;
  if (p < piso) { p = piso; limitada = "piso"; }
  if (p > techo) { p = techo; limitada = "techo"; }
  const psi = redondear(p, paso, limitada === "techo");
  return {
    psi,
    rango: [redondear(psi * 0.97, paso, true), Math.min(redondear(psi * 1.03, paso, false), redondear(techo, paso, true))],
    modelo: Math.round(modelo * 10) / 10,
    techo: Math.round(techo * 10) / 10,
    piso: Math.round(piso * 10) / 10,
    carga_kg: carga == null ? null : Math.round(carga * 10) / 10,
    ancho_ef_mm: ancho == null ? null : Math.round(ancho * 10) / 10,
    limitada_por: limitada,
  };
}

// ── Bicis guardadas ───────────────────────────────────────────────

const CLAVE_BICIS = "bicis";
const CLAVE_AJUSTES = "presion_ajustes";
const CLAVE_REGISTRO = "presion_registro";
const CLAVE_ULTIMA = "presion_ultima";

export function listarBicis()         {
  try {
    const l = JSON.parse(leerMeta(CLAVE_BICIS) || "[]");
    return Array.isArray(l) ? l.map((b) => limpiarBici(b, b.id)) : [];
  } catch { return []; }
}

export function guardarBici(entrada                         )       {
  const bicis = listarBicis();
  const b = limpiarBici(entrada, typeof entrada.id === "string" ? entrada.id : undefined);
  const i = bicis.findIndex((x) => x.id === b.id);
  if (i >= 0) bicis[i] = b; else bicis.push(b);
  escribirMeta(CLAVE_BICIS, JSON.stringify(bicis.slice(0, 10)));
  return b;
}

export function borrarBici(id        )          {
  const bicis = listarBicis();
  const resto = bicis.filter((b) => b.id !== id);
  escribirMeta(CLAVE_BICIS, JSON.stringify(resto));
  // Lo aprendido y la última recomendación de esa bici se van con ella; el registro queda como historia.
  const aj = leerAjustes();
  for (const k of Object.keys(aj)) if (k.startsWith(id + "|")) delete aj[k];
  escribirMeta(CLAVE_AJUSTES, JSON.stringify(aj));
  try {
    const u = JSON.parse(leerMeta(CLAVE_ULTIMA) || "{}");
    delete u[id];
    escribirMeta(CLAVE_ULTIMA, JSON.stringify(u));
  } catch { /* nada que limpiar */ }
  return resto.length !== bicis.length;
}

// ── Aprendizaje con lo que siente el atleta ───────────────────────

export const SENSACIONES = {
  bien: "Bien",
  duro: "Dura, vibraba",
  flotante: "Flotante en curvas",
  golpe: "Golpe de llanta",
  pellizco: "Pinchazo por pellizco",
  burp: "Perdió aire (burp)",
  patino: "Patinó",
}         ;
                                                 

                                                                                                          
               
                                                                              
                                   
                                  
                                             
  

const claveAjuste = (biciId        , superficie        , mojado         ) => `${biciId}|${superficie}|${mojado ? "mojado" : "seco"}`;

function leerAjustes()                         {
  try { return JSON.parse(leerMeta(CLAVE_AJUSTES) || "{}"); } catch { return {}; }
}

export function ajusteDe(biciId        , superficie        , mojado         )                {
  return leerAjustes()[claveAjuste(biciId, superficie, mojado)] ?? null;
}

/** Recomendación completa para una bici guardada: modelo + lo aprendido. */
export function recomendar(bici      , salidaIn                  )                {
  const s = limpiarSalida(salidaIn                           , bici.disciplina);
  const aj = ajusteDe(bici.id, s.superficie, s.mojado);
  const vigente = (e                         ) => (e && e.piso && aj && aj.salidas < e.pisoHasta ? e.piso : null);
  const r = calcular(bici, s, pesoAtleta(), aj ? { del: aj.del, tra: aj.tra } : null, aj ? { del: vigente(aj.ed) ?? 0, tra: vigente(aj.et) ?? 0 } : null);
  if (r.ok && aj?.mejor) r.detalle.push(`Tu mejor valor conocido en esta superficie: ${aj.mejor.del} / ${aj.mejor.tra} psi.`);
  return r;
}

/** Guarda la última recomendación mostrada: si después no dice qué usó, se asume esa. */
export function recordarUltima(bici      , salida        , r               )       {
  if (!r.ok || !r.del || !r.tra) return;
  let u                          = {};
  try { u = JSON.parse(leerMeta(CLAVE_ULTIMA) || "{}"); } catch { /* vacío */ }
  u[bici.id] = { en: new Date().toISOString(), salida, del: r.del.en_altura ?? r.del.psi, tra: r.tra.en_altura ?? r.tra.psi };
  escribirMeta(CLAVE_ULTIMA, JSON.stringify(u));
}

export function ultimaRecomendacion(biciId        )                                                                  {
  try { return (JSON.parse(leerMeta(CLAVE_ULTIMA) || "{}")                       )[biciId] ?? null; } catch { return null; }
}

                               
                                                                          
                                                                                      
                                             
  

export function listarRegistro(limite = 30)                    {
  try { return (JSON.parse(leerMeta(CLAVE_REGISTRO) || "[]")                     ).slice(-limite).reverse(); } catch { return []; }
}

/**
 * El atleta cuenta cómo sintió los neumáticos. Se ancla a la presión que
 * USÓ (no a la recomendada) y mueve la próxima:
 * - golpe, pellizco o burp (seguridad): +2 pasos y un piso por 5 salidas;
 * - flotante: +1 paso adelante; dura: −1 paso en ambas; patinó: −1 paso;
 * - bien dos veces seguidas: queda como «mejor valor conocido».
 * Pasos: 3 psi en ruta, 1,5 en gravel y MTB; se achican a la mitad tras dos
 * cambios de dirección (búsqueda por acotamiento), con mínimo 1 y 0,5.
 * El offset queda acotado a ±15 % del modelo, salvo las subidas por seguridad.
 * Tamaños de paso y reglas son criterio: no hay evidencia de un paso óptimo.
 */
export function registrarSensacion(e   
                                                                                                   
                                                                  
 )                                                                         {
  const bici = listarBicis().find((b) => b.id === e.bici_id);
  if (!bici) return { ok: false, mensaje: "No encuentro esa bici." };
  if (!(e.sensacion in SENSACIONES)) return { ok: false, mensaje: "No entendí cómo la sentiste." };
  const sens = e.sensacion             ;
  const ultima = ultimaRecomendacion(bici.id);
  const salida = limpiarSalida({ ...(ultima?.salida ?? {}), ...(e.superficie ? { superficie: e.superficie } : {}), ...(e.mojado != null ? { mojado: e.mojado } : {}) }, bici.disciplina);
  // Modelo puro (sin aprendizaje) para expresar el ajuste como % del modelo.
  const modelo = calcular(bici, salida, pesoAtleta(), null, null);
  if (!modelo.ok || !modelo.del || !modelo.tra) return { ok: false, mensaje: modelo.avisos[0]?.texto ?? "No pude calcular la presión de esa bici." };
  const reco = recomendar(bici, salida);
  const usadaDel = num(e.del) ?? ultima?.del ?? reco.del .psi;
  const usadaTra = num(e.tra) ?? ultima?.tra ?? reco.tra .psi;

  const todos = leerAjustes();
  const k = claveAjuste(bici.id, salida.superficie, salida.mojado);
  const pasoBase = bici.disciplina === "ruta" ? 3 : 1.5;
  const pasoMin = bici.disciplina === "ruta" ? 1 : 0.5;
  const nuevoEstado = ()              => ({ paso: pasoBase, dir: 0, cambios: 0, piso: null, pisoHasta: 0 });
  const aj         = todos[k] ?? { del: 0, tra: 0, ed: nuevoEstado(), et: nuevoEstado(), salidas: 0, buenas: 0, mejor: null };
  aj.salidas++;

  const mover = (est             , usada        , pasos        )         => {
    if (pasos === 0) return usada;
    const dir = Math.sign(pasos);
    if (est.dir && dir !== est.dir) {
      est.cambios++;
      if (est.cambios >= 2) { est.paso = Math.max(pasoMin, est.paso / 2); est.cambios = 0; }
    }
    est.dir = dir;
    return usada + pasos * est.paso;
  };

  let objDel = usadaDel, objTra = usadaTra;
  const seguridad = sens === "golpe" || sens === "pellizco" || sens === "burp";
  if (seguridad) {
    objDel = mover(aj.ed, usadaDel, 2); objTra = mover(aj.et, usadaTra, 2);
    aj.ed.piso = objDel; aj.et.piso = objTra;
    aj.ed.pisoHasta = aj.et.pisoHasta = aj.salidas + 5;
    aj.buenas = 0;
  } else if (sens === "flotante") {
    objDel = mover(aj.ed, usadaDel, 1); aj.buenas = 0;
  } else if (sens === "duro" || sens === "patino") {
    objDel = mover(aj.ed, usadaDel, -1); objTra = mover(aj.et, usadaTra, -1); aj.buenas = 0;
  } else {
    aj.buenas++;
    if (aj.buenas >= 2) aj.mejor = { del: usadaDel, tra: usadaTra };
  }
  // Los pisos de seguridad mandan sobre las quejas de «dura» mientras estén vigentes.
  if (aj.ed.piso && aj.salidas < aj.ed.pisoHasta) objDel = Math.max(objDel, aj.ed.piso);
  if (aj.et.piso && aj.salidas < aj.et.pisoHasta) objTra = Math.max(objTra, aj.et.piso);

  const acotar = (obj        , m        ) => {
    const o = obj / m - 1;
    return seguridad ? Math.max(-0.15, o) : Math.max(-0.15, Math.min(0.15, o));
  };
  aj.del = acotar(objDel, modelo.del.modelo);
  aj.tra = acotar(objTra, modelo.tra.modelo);
  todos[k] = aj;
  escribirMeta(CLAVE_AJUSTES, JSON.stringify(todos));

  const despues = recomendar(bici, salida);
  const nueva = despues.ok && despues.del && despues.tra ? { del: despues.del.en_altura ?? despues.del.psi, tra: despues.tra.en_altura ?? despues.tra.psi } : null;
  let reg                    = [];
  try { reg = JSON.parse(leerMeta(CLAVE_REGISTRO) || "[]"); } catch { /* vacío */ }
  reg.push({
    en: new Date().toISOString(), fecha: e.fecha && /^\d{4}-\d{2}-\d{2}$/.test(e.fecha) ? e.fecha : hoyLocal(),
    actividad_id: e.actividad_id ?? null, bici_id: bici.id, superficie: salida.superficie, mojado: salida.mojado,
    del: usadaDel, tra: usadaTra, sensacion: sens, nueva,
  });
  escribirMeta(CLAVE_REGISTRO, JSON.stringify(reg.slice(-300)));

  const n = nueva ? `${nueva.del} / ${nueva.tra} psi` : "—";
  const mensaje = seguridad
    ? `Anotado: ${SENSACIONES[sens].toLowerCase()} con ${usadaDel} / ${usadaTra} psi. Para la próxima en esa superficie: ${n}, y no bajo de ahí en las próximas 5 salidas.`
    : sens === "bien"
      ? (aj.mejor ? `Anotado. ${usadaDel} / ${usadaTra} psi queda como tu mejor valor conocido en esa superficie.` : `Anotado. Si la próxima también se siente bien, ${usadaDel} / ${usadaTra} psi queda como tu valor.`)
      : `Anotado: ${SENSACIONES[sens].toLowerCase()} con ${usadaDel} / ${usadaTra} psi. Para la próxima en esa superficie: ${n}.`;
  return { ok: true, mensaje: coma(mensaje), nueva: nueva ?? undefined };
}

/** Bici que corresponde a una actividad de Garmin (por tipo), si hay una sola de esa disciplina o una por defecto. */
export function biciParaActividad(tipo                           )              {
  const t = String(tipo ?? "").toLowerCase();
  if (/virtual|indoor|trainer/.test(t)) return null;
  const disc                    = /gravel/.test(t) ? "gravel" : /mountain|mtb|enduro|downhill/.test(t) ? "mtb" : /road|cycling|biking/.test(t) ? "ruta" : null;
  if (!disc) return null;
  const bicis = listarBicis();
  return bicis.find((b) => b.disciplina === disc) ?? (bicis.length === 1 ? bicis[0] : null);
}

/** Una línea para el coach: qué bicis tiene y qué presión le toca. */
export function resumenParaCoach()                {
  const bicis = listarBicis();
  if (!bicis.length) return null;
  const partes = bicis.map((b) => {
    const r = recomendar(b);
    const pres = r.ok && r.del && r.tra ? `${r.del.psi} / ${r.tra.psi} psi en ${b.disciplina === "mtb" ? "terreno mixto" : "asfalto normal"} seco` : "sin presión calculable";
    return `${b.nombre} (${b.disciplina}, ${b.ancho_del_mm ?? "?"} mm, llanta ${b.llanta}): ${pres}`;
  });
  return coma("PRESIÓN DE NEUMÁTICOS (calculador de Fuga, en psi, adelante / atrás): " + partes.join(". ") +
    ". Si pregunta por presión, usa estos números y explica que son punto de partida (±3 %); el detalle por superficie está en la pestaña Bici.");
}
