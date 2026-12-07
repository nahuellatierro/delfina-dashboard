// Arma la lista de una difusión a ex socios (port de docs/difusion/armar_lista.py, ver docs/25-plan-difusion-mensual.md).
// Corre en el navegador: los CSV de Beto no se suben; a la base va solo lo necesario para medir.
// Sin dependencias del navegador, así se puede probar con Node.

const ACTIVIDAD = [ // columna Detalle -> texto que sigue a "no venís ..."
  ["ABONO DORADO", "al gym"], // = Pase Full
  ["MUSCULACION", "a musculación"],
  ["BOXEO", "a boxeo"],
  ["KICK BOXING", "a kick boxing"],
  ["AEROBICO", "a las clases"],
  ["SPINNING", "a spinning"],
  ["CROSSFIT", "a crossfit"],
];
const COMPUESTOS = new Set(["MARIA", "JUAN", "JOSE", "ANA"]);
const EXCLUIR_INTENCION = new Set(["no_vuelve", "pidio_baja", "ya_renovo"]);
const TIBIOS = new Set(["quiere_volver", "volvera_mas_adelante"]);
const DIA = 24 * 60 * 60 * 1000;

// Segmentos por probabilidad de volver (validación de octubre 2026, docs/25):
// A = respondió antes con interés, o fue socio ≥35 días y venció hace <30; B = socio ≥35 días y venció hace ≥30 (o sin dato
// de ingreso); C = vino un mes (<35 días).
export const CRITERIO = "v1";
export const SOCIO_MIN_DIAS = 35;
export const VENCIDO_RECIENTE_DIAS = 30;
export const COSTO_ENTREGADO_USD = 0.071; // marketing Argentina
export const TASA_ENTREGA = 0.85;

export const t10 = (x) => {
  const d = String(x ?? "").replace(/\D/g, "");
  return d.length >= 10 ? d.slice(-10) : null;
};

export const asciiUp = (s) =>
  String(s ?? "").normalize("NFKD").replace(/[^\t\n\r -~]/g, "").toUpperCase().trim(); // solo ASCII, como armar_lista.py

const capitalizar = (w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w);

export function primerNombre(apellidoNombre) {
  const s = String(apellidoNombre ?? "");
  const nombres = (s.includes(",") ? s.split(",").slice(1).join(",") : s).split(/\s+/).filter(Boolean);
  if (!nombres.length) return "";
  const n = COMPUESTOS.has(asciiUp(nombres[0])) && nombres.length > 1 ? nombres.slice(0, 2) : nombres.slice(0, 1);
  return n.map(capitalizar).join(" ");
}

export function actividad(detalle) {
  const d = asciiUp(detalle);
  const hit = ACTIVIDAD.find(([k]) => d.startsWith(k));
  return hit ? hit[1] : "al gym";
}

// "dd/mm/yyyy" -> ms UTC de ese día (o null)
export function fecha(s) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s ?? "").trim());
  if (!m) return null;
  const t = Date.UTC(+m[3], +m[2] - 1, +m[1]);
  const d = new Date(t);
  return d.getUTCDate() === +m[1] && d.getUTCMonth() === +m[2] - 1 ? t : null;
}

export const isoDia = (t) => new Date(t).toISOString().slice(0, 10);
const ddmmyyyy = (t) => { const [y, m, d] = isoDia(t).split("-"); return `${d}/${m}/${y}`; };

// ─── CSV ─────────────────────────────────────────────────────────────────
// Decodifica un archivo del sistema del gym: UTF-8 si trae BOM o es UTF-8 válido, si no Latin-1 (windows-1252).
export function decodificar(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder("utf-8").decode(bytes.subarray(3));
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function esXlsx(buffer) {
  const b = new Uint8Array(buffer);
  return b[0] === 0x50 && b[1] === 0x4b; // "PK": zip (xlsx)
}

// Parser CSV con comillas; separador ';' o ',' (el que más aparezca en la primera línea)
export function parseCsv(texto) {
  const nl = texto.indexOf("\n");
  const primera = nl < 0 ? texto : texto.slice(0, nl);
  const sep = (primera.match(/;/g) || []).length >= (primera.match(/,/g) || []).length ? ";" : ",";
  const filas = [];
  let fila = [], campo = "", comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (comillas) {
      if (ch === '"') {
        if (texto[i + 1] === '"') { campo += '"'; i++; } else comillas = false;
      } else campo += ch;
    } else if (ch === '"' && campo === "") comillas = true;
    else if (ch === sep) { fila.push(campo); campo = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && texto[i + 1] === "\n") i++;
      fila.push(campo); campo = "";
      if (fila.some(c => c !== "")) filas.push(fila);
      fila = [];
    } else campo += ch;
  }
  fila.push(campo);
  if (fila.some(c => c !== "")) filas.push(fila);
  return filas;
}

// ─── Columnas ────────────────────────────────────────────────────────────
const COLS_NO_RENOVADOS = {
  socio: { label: "NºSocio", find: h => h.includes("SOCIO") },
  nombre: { label: "Apellido y Nombre", find: h => h.startsWith("APELLIDO") },
  telefono: { label: "Teléfono", find: h => h.startsWith("TELEFONO") },
  celular: { label: "Celular", find: h => h.startsWith("CELULAR") },
  detalle: { label: "Detalle", find: h => h.startsWith("DETALLE") },
  vencio: { label: "Venció", find: h => h.startsWith("VENCI") },
  ingreso: { label: "Ingreso", find: h => h.startsWith("INGRESO") },
  aviso: { label: "Aviso", find: h => h.startsWith("AVISO") },
  dni: { label: "DNI", find: h => h.startsWith("DNI") },
  nacimiento: { label: "Fecha Nac.", find: h => h.startsWith("FECHA NAC") },
};
const COLS_SOCIOS = {
  socio: { label: "NºSocio", find: h => h.includes("SOCIO") },
  doc: { label: "Nro.Doc.", find: h => h.startsWith("NRO.DOC") },
  celular: { label: "Celular", find: h => h.startsWith("CELULAR") },
  telefono: { label: "Teléfono", find: h => h.startsWith("TELEFONO") },
  hasta: { label: "Hasta", find: h => h.startsWith("HASTA") },
};

function mapear(encabezado, cols) {
  const h = encabezado.map(asciiUp);
  const idx = {}, faltan = [];
  for (const [k, { label, find }] of Object.entries(cols)) {
    const i = h.findIndex(find);
    if (i < 0) faltan.push(label); else idx[k] = i;
  }
  return { idx, faltan };
}

// Lee un archivo (ArrayBuffer) y valida el formato. tipo: "no_renovados" | "socios".
// Devuelve { filas: [{...}], errores: [], avisos: [] }
export function leerArchivo(buffer, tipo, nombre = "archivo") {
  if (esXlsx(buffer)) {
    return { filas: [], errores: [`${nombre} es un Excel (.xlsx). Abrilo en Excel y guardalo como CSV (separado por punto y coma).`], avisos: [] };
  }
  const tabla = parseCsv(decodificar(buffer));
  if (tabla.length < 2) return { filas: [], errores: [`${nombre} está vacío o no es un CSV.`], avisos: [] };
  const cols = tipo === "socios" ? COLS_SOCIOS : COLS_NO_RENOVADOS;
  const { idx, faltan } = mapear(tabla[0], cols);
  if (faltan.length) {
    const otro = tipo === "socios" ? mapear(tabla[0], COLS_NO_RENOVADOS) : mapear(tabla[0], COLS_SOCIOS);
    const pista = !otro.faltan.length ? ` Parece el archivo de ${tipo === "socios" ? "no renovados" : "socios activos"}.` : "";
    return { filas: [], errores: [`A ${nombre} le faltan columnas: ${faltan.join(", ")}.${pista}`], avisos: [] };
  }
  const filas = [];
  let cortas = 0;
  for (const r of tabla.slice(1)) {
    if (r.length <= Math.max(...Object.values(idx))) { cortas++; continue; }
    const o = {};
    for (const [k, i] of Object.entries(idx)) o[k] = (r[i] ?? "").trim();
    filas.push(o);
  }
  const avisos = cortas ? [`${nombre}: ${cortas} filas incompletas se saltearon.`] : [];
  const fechaCol = tipo === "socios" ? "hasta" : "vencio";
  const conFecha = filas.filter(f => fecha(f[fechaCol]) != null).length;
  if (filas.length && conFecha / filas.length < 0.8) {
    return { filas: [], errores: [`${nombre}: la columna ${cols[fechaCol].label} no tiene fechas dd/mm/aaaa en la mayoría de las filas.`], avisos };
  }
  // Excel, al guardar como CSV, puede escribir los celulares como 1,12E+10: se pierden los dígitos y nadie cruzaría.
  // En los archivos de Beto (oct/nov 2026) entre 89 y 96 % de las filas tienen celular.
  const cientifica = filas.filter(f => /\d[.,]?\d*E\+\d/i.test(`${f.celular} ${f.telefono}`)).length;
  const conCelular = filas.filter(f => t10(f.celular) || t10(f.telefono)).length;
  if (filas.length && (cientifica > 0 || conCelular / filas.length < 0.6)) {
    const motivo = cientifica > 0
      ? `${cientifica} celulares están en notación científica (como 1,12E+10)`
      : `solo ${conCelular} de ${filas.length} filas tienen un celular válido`;
    return { filas: [], errores: [`${nombre}: ${motivo}. Si salió de Excel, poné las columnas Celular y Teléfono en formato Texto o Número sin decimales y volvé a guardarlo como CSV.`], avisos };
  }
  return { filas, errores: [], avisos };
}

// Índices de socios activos: celular / N.º de socio / DNI -> Hasta más tardía (ms)
export function indiceSocios(filasSocios) {
  const tel = new Map(), ns = new Map(), dni = new Map();
  const put = (m, k, v) => { if (k && v > (m.get(k) ?? -Infinity)) m.set(k, v); };
  for (const r of filasSocios) {
    const hasta = fecha(r.hasta) ?? -Infinity;
    put(tel, t10(r.celular), hasta); put(tel, t10(r.telefono), hasta);
    put(ns, r.socio, hasta);
    if (r.doc !== "0") put(dni, r.doc, hasta);
  }
  return { tel, ns, dni };
}

// ─── Azar reproducible y redondeo como Python ────────────────────────────
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function roundHalfEven(x) {
  const f = Math.floor(x), d = x - f;
  if (Math.abs(d - 0.5) < 1e-9) return f % 2 === 0 ? f : f + 1;
  return Math.round(x);
}

// datos (de difusion_datos_armado): { respuestas: [[cel, intencion, campana]], envios: [[cel, campana, grupo]],
//   excluir: [[cel, motivo]], quejas: [cel] }
// Una respuesta vale para la campaña más reciente en que respondió (las campañas ordenan por nombre = por fecha).
export function prepararDatos(datos, campanaActual) {
  const resp = new Map();
  for (const [cel, intencion, campana] of [...(datos.respuestas || [])].sort((a, b) => String(a[2]).localeCompare(String(b[2])))) {
    if (campana !== campanaActual) resp.set(cel, intencion);
  }
  const respondieron = new Set((datos.respuestas || []).map(([cel, , campana]) => `${cel}|${campana}`));
  // recibió una difusión anterior (grupo envío) y no respondió esa difusión
  const previos = new Map();
  for (const [cel, campana, grupo] of datos.envios || []) {
    if (campana === campanaActual || grupo !== "envio") continue;
    const respondio = respondieron.has(`${cel}|${campana}`);
    previos.set(cel, (previos.get(cel) || false) || respondio);
  }
  return {
    resp,
    previos, // cel -> respondió alguna de las que recibió
    excluir: new Map((datos.excluir || []).map(([cel, motivo]) => [cel, motivo])),
    quejas: new Set(datos.quejas || []),
  };
}

export function segmentoDe({ intencionPrevia, socioDias, dias, criterio = CRITERIO }) {
  if (criterio === "v0") {
    if (intencionPrevia) return "tibio";
    if (socioDias != null && socioDias <= 31) return "A";
    if (dias <= 45) return "B";
    return "C";
  }
  if (intencionPrevia && TIBIOS.has(intencionPrevia)) return "A";
  if (socioDias == null) return "B";
  if (socioDias < SOCIO_MIN_DIAS) return "C";
  return dias < VENCIDO_RECIENTE_DIAS ? "A" : "B";
}

// Arma la lista. opciones: { envio: "YYYY-MM-DD", precio, fechaTexto, control = 0.10, edadMin = 16, excluirAviso = false,
//   reenviarSinRespuesta = false, criterio = "v1", excluirExtra: Map(cel -> motivo), campana }
export function armarLista(filasNoRenovados, filasSocios, datosPrep, opciones) {
  const o = { control: 0.1, edadMin: 16, excluirAviso: false, reenviarSinRespuesta: false, criterio: CRITERIO, ...opciones };
  const [y, m, d] = o.envio.split("-").map(Number);
  const envio = Date.UTC(y, m - 1, d);
  const socios = indiceSocios(filasSocios);
  const excl = new Map();
  const sumar = (k) => excl.set(k, (excl.get(k) || 0) + 1);
  const excluirExtra = o.excluirExtra || new Map();
  const porTel = new Map();

  for (const r of filasNoRenovados) {
    const tel = t10(r.celular) || t10(r.telefono);
    const venc = fecha(r.vencio);
    if (!tel) { sumar("sin celular"); continue; }
    if (venc == null) { sumar("sin vencimiento"); continue; }
    const nac = fecha(r.nacimiento);
    if (nac != null && (envio - nac) / DIA < o.edadMin * 365.25) { sumar(`menor de ${o.edadMin}`); continue; }
    if (o.excluirAviso && r.aviso) { sumar("con Aviso de recepción"); continue; }
    if (excluirExtra.has(tel)) { sumar(`excluido: ${excluirExtra.get(tel)}`); continue; }
    if (datosPrep.excluir.has(tel)) { sumar(`excluido: ${datosPrep.excluir.get(tel)}`); continue; }
    if (datosPrep.quejas.has(tel)) { sumar("queja en los últimos 90 días"); continue; }
    const dias = Math.round((envio - venc) / DIA);
    const hasta = Math.max(socios.tel.get(tel) ?? -Infinity, socios.ns.get(r.socio) ?? -Infinity,
      r.dni ? (socios.dni.get(r.dni) ?? -Infinity) : -Infinity);
    if (hasta >= envio) { sumar("activo en socios (renovó)"); continue; }
    const it = datosPrep.resp.get(tel);
    if (it && EXCLUIR_INTENCION.has(it)) { sumar(`respondió ${it}`); continue; }
    if (datosPrep.previos.has(tel) && !datosPrep.previos.get(tel) && !it && !o.reenviarSinRespuesta) {
      sumar("recibió una difusión anterior y no respondió"); continue;
    }
    const ingreso = fecha(r.ingreso);
    const socioDias = ingreso != null ? Math.round((venc - ingreso) / DIA) : null;
    const intencionPrevia = it && (o.criterio === "v0" || TIBIOS.has(it)) ? it : null;
    const seg = segmentoDe({ intencionPrevia, socioDias, dias, criterio: o.criterio });
    const fila = {
      phone: "+549" + tel, celular: tel, first_name: primerNombre(r.nombre), actividad_difusion: actividad(r.detalle),
      precio_difusion: o.precio, fecha_difusion: o.fechaTexto, segmento: seg, nro_socio: r.socio || null,
      vencio: venc, dias_vencido: dias, socio_dias: socioDias, respondio_antes: intencionPrevia,
      previo: datosPrep.previos.has(tel) ? (it ? "respondió" : "no respondió") : "nuevo",
    };
    if (porTel.has(tel)) {
      sumar("teléfono repetido");
      if (venc <= porTel.get(tel).vencio) continue;
    }
    porTel.set(tel, fila);
  }

  const lista = [...porTel.values()];
  const rnd = mulberry32(envio / DIA);
  const envioL = [], control = [];
  for (const seg of [...new Set(lista.map(f => f.segmento))].sort()) {
    const grupo = lista.filter(f => f.segmento === seg).sort((a, b) => a.phone.localeCompare(b.phone));
    // Fisher-Yates
    for (let i = grupo.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [grupo[i], grupo[j]] = [grupo[j], grupo[i]]; }
    // a quien ya respondió con interés se le escribe siempre (no va al control)
    const siempre = grupo.filter(f => f.respondio_antes), resto = grupo.filter(f => !f.respondio_antes);
    const n = seg === "tibio" ? 0 : roundHalfEven(resto.length * o.control);
    resto.slice(0, n).forEach(f => control.push({ ...f, grupo: "control" }));
    resto.slice(n).concat(siempre).forEach(f => envioL.push({ ...f, grupo: "envio" }));
  }
  const porPhone = (a, b) => a.phone.localeCompare(b.phone);
  envioL.sort(porPhone); control.sort(porPhone);
  return { envio: envioL, control, exclusiones: excl, filasArchivo: filasNoRenovados.length, resumen: resumir(envioL, control, excl, filasNoRenovados.length, o) };
}

const tramo = (dias) => (dias < 15 ? "0-15" : dias < 30 ? "15-30" : dias < 45 ? "30-45" : dias < 90 ? "45-90" : "90+");
const contar = (arr, key) => arr.reduce((acc, x) => { const k = key(x); acc[k] = (acc[k] || 0) + 1; return acc; }, {});

function resumir(envioL, control, excl, filasArchivo, o) {
  const entregados = Math.round(envioL.length * TASA_ENTREGA);
  return {
    criterio: o.criterio,
    filas_archivo: filasArchivo,
    lista: envioL.length + control.length,
    reciben: envioL.length,
    control: control.length,
    por_segmento: contar(envioL, f => f.segmento),
    control_por_segmento: contar(control, f => f.segmento),
    respondieron_antes: envioL.filter(f => f.respondio_antes).length,
    exclusiones: Object.fromEntries([...excl.entries()].sort((a, b) => b[1] - a[1])),
    actividad: contar(envioL, f => f.actividad_difusion),
    dias_vencido: contar(envioL, f => tramo(f.dias_vencido)),
    nombres_a_revisar: envioL.filter(f => f.first_name.length <= 2).length,
    costo_estimado_usd: Math.round(entregados * COSTO_ENTREGADO_USD * 100) / 100,
  };
}

// Filas para difusion_guardar_armado (sin nombre)
export const filasParaGuardar = (envioL, control) =>
  envioL.concat(control).map(f => ({
    celular: f.celular, nro_socio: f.nro_socio, segmento: f.segmento, grupo: f.grupo, vencio: isoDia(f.vencio),
    dias_vencido: f.dias_vencido, socio_dias: f.socio_dias, respondio_antes: f.respondio_antes, actividad: f.actividad_difusion,
  }));

// CSV para importar en ManyChat (mismas columnas que noviembre)
const CAMPOS_IMPORT = ["phone", "first_name", "actividad_difusion", "precio_difusion", "fecha_difusion", "segmento", "vencio"];
const celdaCsv = (v) => {
  let s = String(v ?? "").replace(/\r?\n/g, " ");
  if (/^[=+\-@]/.test(s) && !/^\+\d+$/.test(s)) s = `'${s}`;
  return /[",;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function csvImportacion(filas) {
  const lineas = [CAMPOS_IMPORT.join(",")].concat(
    filas.map(f => CAMPOS_IMPORT.map(k => celdaCsv(k === "vencio" ? ddmmyyyy(f.vencio) : f[k])).join(","))
  );
  return "﻿" + lineas.join("\r\n") + "\r\n";
}

// Socios para medir: [{c, s, h}] (celular, N.º de socio, Hasta ISO)
export function sociosParaMedir(filasSocios) {
  const out = [];
  for (const r of filasSocios) {
    const h = fecha(r.hasta);
    if (h == null) continue;
    const s = r.socio || null;
    const cels = [...new Set([t10(r.celular), t10(r.telefono)].filter(Boolean))];
    if (!cels.length) out.push({ c: null, s, h: isoDia(h) });
    for (const c of cels) out.push({ c, s, h: isoDia(h) });
  }
  return out;
}

// Lista de una difusión ya enviada (medicion.csv del script, o el CSV de importación de octubre):
// columnas phone y segmento; grupo y vencio opcionales. Devuelve { filas: [{celular, segmento, grupo, vencio}], errores }
export function leerListaEnviada(buffer, nombre = "archivo") {
  if (esXlsx(buffer)) return { filas: [], errores: [`${nombre} es un Excel: guardalo como CSV.`] };
  const tabla = parseCsv(decodificar(buffer));
  if (tabla.length < 2) return { filas: [], errores: [`${nombre} está vacío o no es un CSV.`] };
  const h = tabla[0].map(x => asciiUp(x).toLowerCase());
  const ip = h.indexOf("phone"), is = h.indexOf("segmento"), ig = h.indexOf("grupo"), iv = h.indexOf("vencio");
  if (ip < 0 || is < 0) return { filas: [], errores: [`A ${nombre} le faltan las columnas phone y segmento.`] };
  const filas = [], errores = [];
  for (const r of tabla.slice(1)) {
    const celular = t10(r[ip]);
    const segmento = (r[is] || "").trim();
    const grupo = ig >= 0 ? (r[ig] || "").trim() || "envio" : "envio";
    if (!celular) continue;
    if (!["A", "B", "C", "tibio"].includes(segmento) || !["envio", "control"].includes(grupo)) {
      errores.push(`${nombre}: segmento o grupo inválido (${segmento || "vacío"} / ${grupo}).`); break;
    }
    const v = iv >= 0 ? fecha(r[iv]) : null;
    filas.push({ celular, segmento, grupo, vencio: v != null ? isoDia(v) : null });
  }
  if (!filas.length && !errores.length) errores.push(`${nombre} no tiene celulares.`);
  return { filas: errores.length ? [] : filas, errores };
}

// "difusion_exsocios_YYYY_MM" según la fecha de envío
export const campanaDe = (envioIso) => `difusion_exsocios_${envioIso.slice(0, 4)}_${envioIso.slice(5, 7)}`;

// Lista "celular motivo" (una por línea) -> Map
export function parsearExcluir(texto) {
  const m = new Map(), invalidas = [];
  for (const linea of String(texto || "").split(/\r?\n/)) {
    const l = linea.trim();
    if (!l || l.startsWith("#")) continue;
    // el número puede venir con espacios o guiones: "+54 9 11 2233-4466 número equivocado"
    const [, num = "", motivo = ""] = /^([+\d][\d\s\-().]*)(.*)$/.exec(l) || [];
    const cel = t10(num);
    if (!cel) { invalidas.push(l); continue; }
    m.set(cel, motivo.trim() || "lista");
  }
  return { mapa: m, invalidas };
}
