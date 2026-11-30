import { useCallback, useEffect, useMemo, useState } from "react";

import { supabase } from "../../lib/supabase";
import { btnSecundario, glass } from "../../lib/theme";
import { fmt } from "../../lib/format";
import {
  armarLista, campanaDe, csvImportacion, filasParaGuardar, leerArchivo, leerListaEnviada, parsearExcluir,
  prepararDatos, sociosParaMedir, CRITERIO,
} from "../../lib/difusionArmado";
import { KPI, Nota } from "../ui";

const ORDEN = ["A", "B", "C", "tibio"];
const SEGMENTO_TEXTO = {
  A: "más probable que vuelva: respondió antes con interés, o fue socio más de un mes y venció hace menos de 30 días",
  B: "fue socio más de un mes y venció hace 30 días o más",
  C: "menos probable: vino un solo mes",
};

const input = "w-full rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2 text-sm text-white/90 placeholder:text-white/40 focus:border-emerald-500/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40";
const etiqueta = "font-mono text-[11px] uppercase tracking-[1.5px] text-white/55";
const btnPrimario = "px-4 py-2 rounded-xl text-sm font-medium border bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50";

const leerBuffers = (files) => Promise.all([...files].map(async f => ({ nombre: f.name, buffer: await f.arrayBuffer() })));
const fechaLarga = (iso) => new Date(iso).toLocaleString("es-AR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const pct = (n, total) => (total > 0 ? `${Math.round((n / total) * 100)} %` : "—");

function descargar(texto, archivo) {
  const url = URL.createObjectURL(new Blob([texto], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = archivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // liberar después: si se libera en el mismo tick, algunos navegadores cancelan la descarga
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Seccion({ titulo, children, id }) {
  return (
    <section aria-labelledby={id} className={`${glass} p-6 mb-6`}>
      <h2 id={id} className="text-[13px] uppercase tracking-[1.5px] text-white/50 mb-5 font-mono text-balance">{titulo}</h2>
      {children}
    </section>
  );
}

function Errores({ lista }) {
  if (!lista.length) return null;
  return (
    <div role="alert" className="mb-4 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300">
      <ul className="list-disc pl-5 space-y-1">{lista.map((e, i) => <li key={i} className="text-pretty">{e}</li>)}</ul>
    </div>
  );
}

function Archivos({ id, label, ayuda, onChange, nombres, requerido = false }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className={etiqueta}>{label}</label>
      <input id={id} type="file" accept=".csv,text/csv" multiple aria-required={requerido || undefined} onChange={onChange} aria-describedby={`${id}-ayuda`}
        className="text-sm text-white/70 file:mr-3 file:rounded-lg file:border file:border-white/10 file:bg-white/[0.06] file:px-3 file:py-1.5 file:text-xs file:text-white/80 file:cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 rounded-lg" />
      <span id={`${id}-ayuda`} className="text-xs text-white/50 text-pretty">{nombres.length > 1 ? `${nombres.length} archivos: ${nombres.join(", ")}` : ayuda}</span>
    </div>
  );
}

function Lista({ titulo, datos }) {
  const filas = Object.entries(datos || {});
  if (!filas.length) return null;
  return (
    <div>
      <h3 className="text-xs text-white/55 mb-2 text-balance">{titulo}</h3>
      <dl className="text-sm space-y-1">
        {filas.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 border-b border-white/[0.04] pb-1">
            <dt className="text-white/70 text-pretty">{k}</dt>
            <dd className="tabular-nums text-white/85">{fmt(v)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

// ─── Armar ───────────────────────────────────────────────────────────────
function Armar({ datos, onGuardado }) {
  const [enviarAt, setEnviarAt] = useState("");
  const [precio, setPrecio] = useState("");
  const [fechaTexto, setFechaTexto] = useState("");
  const [noRen, setNoRen] = useState([]);
  const [socios, setSocios] = useState([]);
  const [excluirTxt, setExcluirTxt] = useState("");
  const [errores, setErrores] = useState([]);
  const [avisos, setAvisos] = useState([]);
  const [resultado, setResultado] = useState(null);
  const [reemplazar, setReemplazar] = useState(false);
  const [estado, setEstado] = useState("idle"); // idle | guardando | guardado
  const [guardado, setGuardado] = useState(null);

  const campana = enviarAt ? campanaDe(enviarAt.slice(0, 10)) : "";
  const existente = datos.armados.find(a => a.campana === campana);

  const limpiar = () => { setResultado(null); setGuardado(null); setEstado("idle"); setErrores([]); setAvisos([]); };

  const armar = () => {
    const errs = [], avs = [];
    if (!enviarAt) errs.push("Falta la fecha y hora de envío.");
    if (!precio.trim()) errs.push("Falta el precio que va en el mensaje.");
    if (!fechaTexto.trim()) errs.push("Falta hasta cuándo vale el precio.");
    if (!noRen.length) errs.push("Falta el CSV de no renovados.");
    if (!socios.length) errs.push("Falta el CSV de socios activos.");
    const filasNoRen = [], filasSocios = [];
    for (const f of noRen) { const r = leerArchivo(f.buffer, "no_renovados", f.nombre); errs.push(...r.errores); avs.push(...r.avisos); filasNoRen.push(...r.filas); }
    for (const f of socios) { const r = leerArchivo(f.buffer, "socios", f.nombre); errs.push(...r.errores); avs.push(...r.avisos); filasSocios.push(...r.filas); }
    const { mapa: excluirExtra, invalidas } = parsearExcluir(excluirTxt);
    if (invalidas.length) errs.push(`Exclusiones sin celular válido: ${invalidas.slice(0, 3).join(" · ")}${invalidas.length > 3 ? "…" : ""}`);
    if (existente?.enviada) errs.push(`La difusión de ese mes (${campana}) ya se envió. Elegí otra fecha.`);
    setErrores(errs); setAvisos(avs); setGuardado(null); setEstado("idle");
    if (errs.length) { setResultado(null); return; }
    const prep = prepararDatos(datos, campana);
    const r = armarLista(filasNoRen, filasSocios, prep, {
      envio: enviarAt.slice(0, 10), precio: precio.trim(), fechaTexto: fechaTexto.trim(), excluirExtra, campana,
    });
    if (!r.envio.length) { setErrores(["La lista quedó vacía: revisá los archivos y las exclusiones."]); setResultado(null); return; }
    setResultado({ ...r, excluirExtra });
  };

  const guardar = async () => {
    setEstado("guardando"); setErrores([]);
    const { data, error } = await supabase.rpc("difusion_guardar_armado", {
      p_armado: {
        campana, enviar_at: new Date(enviarAt).toISOString(), precio: precio.trim(), fecha_texto: fechaTexto.trim(),
        criterio: CRITERIO, resumen: resultado.resumen,
      },
      p_filas: filasParaGuardar(resultado.envio, resultado.control),
      p_excluir: [...resultado.excluirExtra.entries()].map(([celular, motivo]) => ({ celular, motivo })),
      p_reemplazar: reemplazar,
    });
    if (error) { setErrores([`No se pudo guardar: ${error.message}`]); setEstado("idle"); return; }
    setGuardado(data); setEstado("guardado"); onGuardado?.();
  };

  const r = resultado?.resumen;
  const segmentos = r ? ORDEN.filter(s => r.por_segmento[s] || r.control_por_segmento[s]) : [];
  const mes = campana.slice(-7);

  return (
    <Seccion titulo="1 · Armar la difusión del mes" id="armar-titulo">
      <p className="text-sm text-white/60 mb-5 text-pretty max-w-3xl">
        Los archivos se leen en tu navegador y no se suben. A la base va solo el celular, el segmento y el grupo de cada
        ex socio, para no reenviarle y para medir después quién volvió.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
        <div className="flex flex-col gap-2">
          <label htmlFor="enviar-at" className={etiqueta}>Fecha y hora de envío</label>
          <input id="enviar-at" type="datetime-local" aria-required="true" value={enviarAt} onChange={e => { setEnviarAt(e.target.value); limpiar(); }} className={input} />
          {campana && <span className="text-xs text-white/50 font-mono">{campana}</span>}
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="precio" className={etiqueta}>Precio en el mensaje</label>
          <input id="precio" type="text" aria-required="true" value={precio} onChange={e => { setPrecio(e.target.value); limpiar(); }} placeholder="$38.900" autoComplete="off" className={input} />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="fecha-texto" className={etiqueta}>Vale hasta (como va en el mensaje)</label>
          <input id="fecha-texto" type="text" aria-required="true" value={fechaTexto} onChange={e => { setFechaTexto(e.target.value); limpiar(); }} placeholder="sábado 5/12" autoComplete="off" className={input} />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
        <Archivos id="no-renovados" requerido label="No renovados (CSV de Beto)" ayuda="Uno o más CSV, separados por punto y coma."
          nombres={noRen.map(f => f.nombre)} onChange={async e => { setNoRen(await leerBuffers(e.target.files)); limpiar(); }} />
        <Archivos id="socios-activos" requerido label="Socios activos (CSV de Beto)" ayuda="El último CSV de socios, para sacar a los que renovaron."
          nombres={socios.map(f => f.nombre)} onChange={async e => { setSocios(await leerBuffers(e.target.files)); limpiar(); }} />
      </div>

      <div className="flex flex-col gap-2 mb-5">
        <label htmlFor="excluir" className={etiqueta}>Excluir (opcional)</label>
        <textarea id="excluir" rows={3} value={excluirTxt} onChange={e => { setExcluirTxt(e.target.value); limpiar(); }}
          placeholder={"Un celular por línea y el motivo: 11 2233-4455 número equivocado"} aria-describedby="excluir-ayuda" className={`${input} font-mono`} />
        <span id="excluir-ayuda" className="text-xs text-white/50 text-pretty">
          Quedan guardados y no reciben ninguna difusión. Ya se excluyen solos: renovados, menores de 16, quejas de los últimos 90 días,
          bajas, los que dijeron que no vuelven y los que recibieron una difusión y no respondieron.
        </span>
      </div>

      <Errores lista={errores} />
      {avisos.length > 0 && <Nota tone="alerta">{avisos.join(" ")}</Nota>}

      <button type="button" onClick={armar} className={btnPrimario}>Armar la lista</button>

      {r && (
        <div className="mt-8" aria-live="polite">
          <h3 className="text-sm font-semibold text-white/85 mb-4 text-balance">Resumen de la lista</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-5">
            <KPI label="Reciben" value={fmt(r.reciben)} sub={`de ${fmt(r.filas_archivo)} filas del archivo`} accent />
            {segmentos.map(s => (
              <KPI key={s} label={`Segmento ${s}`} value={fmt(r.por_segmento[s] || 0)} sub={`+ ${fmt(r.control_por_segmento[s] || 0)} de control`} />
            ))}
            <KPI label="Control" value={fmt(r.control)} sub="no reciben: sirven para medir" />
            <KPI label="Costo estimado" value={`US$${String(r.costo_estimado_usd).replace(".", ",")}`} sub="85 % entregados × US$0,071" />
          </div>
          <ul className="mb-5 text-xs text-white/55 space-y-1">
            {segmentos.filter(s => SEGMENTO_TEXTO[s]).map(s => <li key={s}><span className="font-mono text-white/75">{s}</span>: {SEGMENTO_TEXTO[s]}.</li>)}
            {r.respondieron_antes > 0 && <li>{fmt(r.respondieron_antes)} ya respondieron con interés una difusión anterior: reciben siempre (no van al control).</li>}
          </ul>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
            <Lista titulo="Quedaron afuera" datos={r.exclusiones} />
            <Lista titulo="Días desde que venció (reciben)" datos={r.dias_vencido} />
            <Lista titulo="Actividad (reciben)" datos={r.actividad} />
          </div>
          {r.nombres_a_revisar > 0 && <Nota tone="alerta">{fmt(r.nombres_a_revisar)} nombres vacíos o de 2 letras: revisalos en el CSV antes de importar.</Nota>}

          {existente && !existente.enviada && estado !== "guardado" && (
            <div className="mb-4 flex items-start gap-2">
              <input id="reemplazar" type="checkbox" checked={reemplazar} onChange={e => setReemplazar(e.target.checked)}
                className="mt-1 size-4 accent-emerald-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40" />
              <label id="reemplazar-texto" htmlFor="reemplazar" className="text-sm text-yellow-200 text-pretty">
                Ya hay una difusión armada para este mes ({fechaLarga(existente.enviar_at)}). Reemplazarla por esta.
              </label>
            </div>
          )}

          {estado !== "guardado" ? (
            <button type="button" onClick={guardar} disabled={estado === "guardando" || (existente && !existente.enviada && !reemplazar)}
              aria-describedby={existente && !existente.enviada ? "reemplazar-texto" : undefined} className={btnPrimario}>
              {estado === "guardando" ? "Guardando…" : "Aprobar y guardar"}
            </button>
          ) : (
            <div role="status" className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-4">
              <p className="text-sm text-emerald-300 mb-3 text-pretty">
                Guardada: {fmt(guardado.envio)} reciben y {fmt(guardado.control)} de control. Bajá los CSV e importalos en ManyChat.
              </p>
              <div className="flex flex-wrap gap-2 mb-4">
                {ORDEN.filter(s => resultado.envio.some(f => f.segmento === s)).map(s => {
                  const filas = resultado.envio.filter(f => f.segmento === s);
                  return (
                    <button key={s} type="button" className={btnSecundario} onClick={() => descargar(csvImportacion(filas), `importar_${s}_${mes}.csv`)}>
                      Importar {s} ({fmt(filas.length)})
                    </button>
                  );
                })}
                <button type="button" className={btnSecundario} onClick={() => descargar(csvImportacion(resultado.control), `control_${mes}.csv`)}>
                  Control ({fmt(resultado.control.length)}) · no se importa
                </button>
              </div>
              <ol className="list-decimal pl-5 text-xs text-white/65 space-y-1 text-pretty">
                <li>En ManyChat, importar cada CSV con el tag de la campaña (<span className="font-mono">{campana}</span>) y el de su segmento.</li>
                <li>Agregar la campaña en <span className="font-mono">CAMPANAS</span> (Aviso Difusion) y en el clasificador, y cargar el Wallet.</li>
                <li>Mandarte la plantilla a vos y, si está bien, enviar el broadcast filtrando por el tag de la campaña.</li>
                <li>Al otro día, cargar entregados y leídos en <span className="font-mono">difusion_campanas</span>.</li>
              </ol>
            </div>
          )}
        </div>
      )}
    </Seccion>
  );
}

// ─── Medir ───────────────────────────────────────────────────────────────
function Medir({ datos, onGuardado }) {
  const conLista = useMemo(() => datos.armados.filter(a => a.enviada).sort((a, b) => b.enviar_at.localeCompare(a.enviar_at)), [datos.armados]);
  const [campana, setCampana] = useState("");
  const [archivos, setArchivos] = useState([]);
  const [errores, setErrores] = useState([]);
  const [res, setRes] = useState(null);
  const [cargando, setCargando] = useState(false);
  const elegida = campana || conLista[0]?.campana || "";

  const medir = async () => {
    setErrores([]); setRes(null);
    const errs = [], filas = [];
    if (!elegida) errs.push("Elegí una difusión.");
    if (!archivos.length) errs.push("Falta el CSV de socios activos.");
    for (const f of archivos) { const r = leerArchivo(f.buffer, "socios", f.nombre); errs.push(...r.errores); filas.push(...r.filas); }
    if (errs.length) { setErrores(errs); return; }
    setCargando(true);
    const { data, error } = await supabase.rpc("difusion_medir_vuelta", { p_campana: elegida, p_socios: sociosParaMedir(filas) });
    setCargando(false);
    if (error) { setErrores([`No se pudo medir: ${error.message}`]); return; }
    setRes(data); onGuardado?.();
  };

  const filas = useMemo(() => {
    if (!res?.por_segmento) return [];
    const t = {};
    for (const x of res.por_segmento) t[x.segmento] = { ...(t[x.segmento] || {}), [x.grupo]: x };
    return ORDEN.filter(s => t[s]).map(s => ({ s, envio: t[s].envio, control: t[s].control }));
  }, [res]);

  return (
    <Seccion titulo="2 · Medir quién volvió" id="medir-titulo">
      <p className="text-sm text-white/60 mb-5 text-pretty max-w-3xl">
        Con el CSV de socios activos de un mes después del envío. Volvió = aparece con un vencimiento posterior al envío
        (por celular o N.º de socio). El resultado queda en la pestaña Difusión.
      </p>
      {conLista.length === 0 ? (
        <Nota>Todavía no hay difusiones enviadas con lista guardada. Cargá la de octubre y noviembre abajo.</Nota>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
            <div className="flex flex-col gap-2">
              <label htmlFor="medir-campana" className={etiqueta}>Difusión</label>
              <select id="medir-campana" value={elegida} onChange={e => { setCampana(e.target.value); setRes(null); }} className={input}>
                {conLista.map(a => <option key={a.campana} value={a.campana} className="bg-neutral-900">{a.campana} · {new Date(a.enviar_at).toLocaleDateString("es-AR")}</option>)}
              </select>
            </div>
            <Archivos id="medir-socios" label="Socios activos (CSV posterior al envío)" ayuda="Por ejemplo, el de socios de diciembre para la difusión de noviembre."
              nombres={archivos.map(f => f.nombre)} onChange={async e => { setArchivos(await leerBuffers(e.target.files)); setRes(null); }} />
          </div>
          <Errores lista={errores} />
          <button type="button" onClick={medir} disabled={cargando} className={btnPrimario}>{cargando ? "Midiendo…" : "Medir"}</button>
        </>
      )}
      {res && (
        <div className="mt-6 overflow-x-auto" aria-live="polite">
          <table className="w-full text-sm tabular-nums">
            <caption className="sr-only">Quién volvió por segmento, recibieron el mensaje contra grupo de control</caption>
            <thead>
              <tr className="border-b border-white/[0.06]">
                {["Segmento", "Recibieron: volvieron", "Control: volvieron", "Diferencia"].map(h => (
                  <th key={h} scope="col" className="pb-3 pr-4 text-left text-[10px] uppercase tracking-[1.5px] text-white/50 font-mono font-normal">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filas.map(({ s, envio, control }) => {
                const te = envio?.n ? envio.volvieron / envio.n : null, tc = control?.n ? control.volvieron / control.n : null;
                return (
                  <tr key={s} className="border-b border-white/[0.04]">
                    <th scope="row" className="py-3 pr-4 text-left font-mono text-white/80">{s}</th>
                    <td className="py-3 pr-4 text-white/75">{envio ? `${fmt(envio.volvieron)} de ${fmt(envio.n)} (${pct(envio.volvieron, envio.n)})` : "—"}</td>
                    <td className="py-3 pr-4 text-white/75">{control ? `${fmt(control.volvieron)} de ${fmt(control.n)} (${pct(control.volvieron, control.n)})` : "—"}</td>
                    <td className="py-3 pr-4 text-emerald-400">{te != null && tc != null ? `${te >= tc ? "+" : ""}${Math.round((te - tc) * 100)} puntos` : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-white/50 text-pretty">Con grupos de control chicos la diferencia es orientativa: se afina sumando meses.</p>
        </div>
      )}
    </Seccion>
  );
}

// ─── Cargar una difusión ya enviada (octubre y noviembre 2026) ───────────
function CargarEnviada({ datos, campanas, onGuardado }) {
  const sinLista = useMemo(
    () => campanas.filter(c => !datos.armados.some(a => a.campana === c.campana)),
    [campanas, datos.armados]
  );
  const [campana, setCampana] = useState("");
  const [archivo, setArchivo] = useState(null);
  const [errores, setErrores] = useState([]);
  const [ok, setOk] = useState(null);
  const [cargando, setCargando] = useState(false);
  const elegida = campana || sinLista[0]?.campana || "";

  const cargar = async () => {
    setErrores([]); setOk(null);
    if (!elegida || !archivo) { setErrores(["Elegí la difusión y el archivo."]); return; }
    const r = leerListaEnviada(archivo.buffer, archivo.nombre);
    if (r.errores.length) { setErrores(r.errores); return; }
    setCargando(true);
    const { data, error } = await supabase.rpc("difusion_cargar_enviada", { p_campana: elegida, p_filas: r.filas });
    setCargando(false);
    if (error) { setErrores([`No se pudo cargar: ${error.message}`]); return; }
    setOk(data); setCampana(""); onGuardado?.();
  };

  return (
    <details className={`${glass} p-6 mb-6 group`}>
      <summary className="cursor-pointer text-[13px] uppercase tracking-[1.5px] text-white/50 font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 rounded">
        3 · Cargar la lista de una difusión ya enviada
      </summary>
      <div className="mt-5">
        <p className="text-sm text-white/60 mb-5 text-pretty max-w-3xl">
          Para las difusiones que se armaron con el script (octubre y noviembre 2026): el <span className="font-mono">medicion.csv</span> de
          noviembre o el CSV de importación de octubre. Necesita las columnas <span className="font-mono">phone</span> y <span className="font-mono">segmento</span>.
        </p>
        {ok && <Nota>Cargada {ok.campana}: {fmt(ok.envio)} recibieron y {fmt(ok.control)} de control.</Nota>}
        {sinLista.length === 0 ? (
          <Nota>Todas las difusiones enviadas ya tienen su lista.</Nota>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
              <div className="flex flex-col gap-2">
                <label htmlFor="cargar-campana" className={etiqueta}>Difusión</label>
                <select id="cargar-campana" value={elegida} onChange={e => setCampana(e.target.value)} className={input}>
                  {sinLista.map(c => <option key={c.campana} value={c.campana} className="bg-neutral-900">{c.campana} · {new Date(c.enviada_at).toLocaleDateString("es-AR")}</option>)}
                </select>
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="cargar-archivo" className={etiqueta}>Lista enviada (CSV)</label>
                <input id="cargar-archivo" type="file" accept=".csv,text/csv"
                  onChange={async e => { const [f] = await leerBuffers(e.target.files); setArchivo(f || null); }}
                  className="text-sm text-white/70 file:mr-3 file:rounded-lg file:border file:border-white/10 file:bg-white/[0.06] file:px-3 file:py-1.5 file:text-xs file:text-white/80 file:cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 rounded-lg" />
              </div>
            </div>
            <Errores lista={errores} />
            <button type="button" onClick={cargar} disabled={cargando} className={btnPrimario}>{cargando ? "Cargando…" : "Cargar"}</button>
          </>
        )}
      </div>
    </details>
  );
}

function ArmarDifusionTab({ onGuardado }) {
  const [datos, setDatos] = useState(null);
  const [campanas, setCampanas] = useState([]);
  const [error, setError] = useState(null);

  const cargar = useCallback(async () => {
    const [{ data, error: e1 }, { data: camps, error: e2 }] = await Promise.all([
      supabase.rpc("difusion_datos_armado"),
      supabase.from("difusion_campanas").select("campana, enviada_at").lte("enviada_at", new Date().toISOString()),
    ]);
    if (e1 || e2) { setError((e1 || e2).message); return; }
    const unicas = new Map();
    for (const c of camps || []) if (!unicas.has(c.campana) || c.enviada_at < unicas.get(c.campana).enviada_at) unicas.set(c.campana, c);
    setError(null);
    setDatos(data);
    setCampanas([...unicas.values()].sort((a, b) => b.enviada_at.localeCompare(a.enviada_at)));
  }, []);

  useEffect(() => {
    // cargar solo cambia estado después de un await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargar();
  }, [cargar]);

  const despuesDeGuardar = () => { cargar(); onGuardado?.(); };

  if (error) return (
    <Nota tone="error">
      No se pudieron cargar los datos para armar la difusión ({error}).{" "}
      <button type="button" onClick={() => { setError(null); cargar(); }} className="underline underline-offset-2 cursor-pointer">Reintentar</button>
    </Nota>
  );
  if (!datos) return <Nota>Cargando…</Nota>;

  return (
    <>
      <Armar datos={datos} onGuardado={despuesDeGuardar} />
      <Medir datos={datos} onGuardado={despuesDeGuardar} />
      <CargarEnviada datos={datos} campanas={campanas} onGuardado={despuesDeGuardar} />
    </>
  );
}

export default ArmarDifusionTab;
