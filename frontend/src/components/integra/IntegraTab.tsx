import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, CircleSlash, Database, Eye, Loader2, RefreshCw, XCircle } from "lucide-react";
import { api, type CorridaIntegra, type DetalleSincronizacion, type EstadoIntegra, type ResumenSincronizacion } from "../../api/client";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import { useConfirm } from "../ConfirmModal";
import BusquedaInput from "../BusquedaInput";
import { coincideConTodas, palabrasDeBusqueda } from "../../lib/busquedaTexto";

const fmtNum = (n: number) => n.toLocaleString("es-CO");
const fmtFechaHora = (iso: string) =>
  new Date(iso).toLocaleString("es-CO", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });

// "hace 3 min", "hace 2 h"
function hace(iso: string, ahora: number): string {
  const seg = Math.max(0, Math.round((ahora - new Date(iso).getTime()) / 1000));
  if (seg < 60) return "hace unos segundos";
  const min = Math.round(seg / 60);
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} días`;
}
function enCuanto(iso: string, ahora: number): string {
  const seg = Math.round((new Date(iso).getTime() - ahora) / 1000);
  if (seg <= 5) return "en unos segundos";
  if (seg < 90) return `en ${seg} s`;
  return `en ${Math.round(seg / 60)} min`;
}

const CAMPOS_SINCRONIZADOS =
  "nombre, identificación, direcciones, barrio, estrato, ruta (código alterno), estado del predio, acueducto y alcantarillado";

type Visual = { texto: string; clase: string; icono: typeof CheckCircle2 };
function estadoVisual(e: EstadoIntegra): Visual {
  const gris = "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300";
  if (!e.configurada) return { texto: "No configurada", clase: gris, icono: CircleSlash };
  if (e.enCurso) return { texto: "Sincronizando…", clase: "border-brand-200 bg-brand-50 text-brand-800 dark:border-brand-800 dark:bg-brand-900/30 dark:text-brand-200", icono: Loader2 };
  const r = e.ultimaRevision;
  if (e.intervaloMinutos === 0 && !r) return { texto: "Sincronización automática desactivada (solo manual)", clase: gris, icono: CircleSlash };
  if (!r) return { texto: "Esperando la primera revisión…", clase: gris, icono: Loader2 };
  if (r.estado === "error") return { texto: "No se pudo conectar con Integrasoft", clase: "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300", icono: XCircle };
  if (r.estado === "abortada") return { texto: "Hay diferencias sin aplicar: revísalas", clase: "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-200", icono: AlertTriangle };
  return { texto: "Al día con Integrasoft", clase: "border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950/30 dark:text-green-300", icono: CheckCircle2 };
}

function Tarjeta({ titulo, valor, nota }: { titulo: string; valor: number; nota?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
      <p className="text-xs text-slate-500 dark:text-slate-400">{titulo}</p>
      <p className="mt-0.5 text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">{fmtNum(valor)}</p>
      {nota && <p className="text-[11px] text-slate-500 dark:text-slate-400">{nota}</p>}
    </div>
  );
}

// Detalle de una corrida: resumen por campo, cambios por suscriptor (con búsqueda), altas, solo en Fluvi y problemas.
function DetalleCorrida({ titulo, resumen, detalle }: { titulo: string; resumen: Pick<ResumenSincronizacion, "leidos" | "creados" | "actualizados" | "sinCambios" | "soloEnFluvi" | "problemas" | "simulacion" | "mensaje" | "estado">; detalle: DetalleSincronizacion | null }) {
  const [busqueda, setBusqueda] = useState("");
  const [visibles, setVisibles] = useState(50);
  const palabras = palabrasDeBusqueda(busqueda);
  const cambios = useMemo(
    () => (detalle?.cambios ?? []).filter((c) => coincideConTodas([c.codigo, c.nombre], palabras)),
    [detalle, busqueda] // eslint-disable-line react-hooks/exhaustive-deps
  );
  useEffect(() => setVisibles(50), [busqueda, detalle]);

  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{titulo}</h3>
      {resumen.mensaje && (
        <p className={`mt-2 rounded-lg border p-2.5 text-sm ${resumen.estado === "ok" ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-200" : "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"}`}>
          {resumen.mensaje}
        </p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Tarjeta titulo="Predios en Integrasoft" valor={resumen.leidos} />
        <Tarjeta titulo={resumen.simulacion ? "Se actualizarían" : "Actualizados"} valor={resumen.actualizados} />
        <Tarjeta titulo={resumen.simulacion ? "Se crearían" : "Creados"} valor={resumen.creados} />
        <Tarjeta titulo="Ya estaban iguales" valor={resumen.sinCambios} />
        <Tarjeta titulo="Solo en Fluvi" valor={resumen.soloEnFluvi} nota="no se borran" />
        <Tarjeta titulo="Avisos" valor={resumen.problemas} />
      </div>

      {detalle && Object.keys(detalle.resumenPorCampo).length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {Object.entries(detalle.resumenPorCampo)
            .sort((a, b) => b[1] - a[1])
            .map(([campo, n]) => (
              <span key={campo} className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-800 dark:bg-brand-900/30 dark:text-brand-200">
                {campo}: {fmtNum(n)}
              </span>
            ))}
        </div>
      )}

      {detalle && detalle.cambios.length > 0 && (
        <div className="mt-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Cambios por suscriptor ({fmtNum(cambios.length)}
              {detalle.cambiosOmitidos > 0 ? ` de ${fmtNum(detalle.cambios.length + detalle.cambiosOmitidos)}; el detalle se corta en ${fmtNum(detalle.cambios.length)}` : ""})
            </p>
            <BusquedaInput placeholder="Buscar por NUID o nombre…" value={busqueda} onChange={setBusqueda} className="w-full max-w-xs" />
          </div>
          <div className="max-h-96 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-2">NUID</th>
                  <th className="px-3 py-2">Suscriptor (hoy en Fluvi)</th>
                  <th className="px-3 py-2">Qué cambia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {cambios.slice(0, visibles).map((c) => (
                  <tr key={c.codigo} className="align-top">
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">{c.codigo}</td>
                    <td className="px-3 py-2">{c.nombre}</td>
                    <td className="px-3 py-2">
                      <ul className="space-y-0.5">
                        {c.cambios.map((x) => (
                          <li key={x.campo} className="flex flex-wrap items-center gap-1 text-xs">
                            <span className="font-medium text-slate-700 dark:text-slate-300">{x.campo}:</span>
                            <span className="text-slate-500 line-through dark:text-slate-500">{x.antes ?? "(vacío)"}</span>
                            <ArrowRight size={12} className="shrink-0 text-slate-400" />
                            <span className="text-slate-900 dark:text-slate-100">{x.despues ?? "(vacío)"}</span>
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {cambios.length > visibles && (
            <button onClick={() => setVisibles((v) => v + 100)} className="mt-2 text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">
              Mostrar más ({fmtNum(cambios.length - visibles)} restantes)
            </button>
          )}
        </div>
      )}

      {detalle && detalle.nuevos.length > 0 && (
        <Lista titulo={`Suscriptores nuevos en Integrasoft (${detalle.nuevos.length})`} filas={detalle.nuevos.map((n) => `${n.codigo} — ${n.nombre}`)} />
      )}
      {detalle && detalle.soloEnFluvi.length > 0 && (
        <Lista titulo={`Solo en Fluvi, no están en Integrasoft (${detalle.soloEnFluvi.length}): no se borran`} filas={detalle.soloEnFluvi.map((n) => `${n.codigo} — ${n.nombre}`)} />
      )}
      {detalle && detalle.problemas.length > 0 && (
        <Lista titulo={`Avisos (${detalle.problemas.length})`} filas={detalle.problemas.map((p) => `${p.nuid}: ${p.mensaje}`)} />
      )}
    </div>
  );
}

function Lista({ titulo, filas }: { titulo: string; filas: string[] }) {
  return (
    <details className="mt-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
      <summary className="cursor-pointer text-sm font-medium text-slate-700 dark:text-slate-300">{titulo}</summary>
      <ul className="mt-2 max-h-56 space-y-0.5 overflow-auto text-xs text-slate-600 dark:text-slate-400">
        {filas.slice(0, 300).map((f, i) => (
          <li key={i}>{f}</li>
        ))}
        {filas.length > 300 && <li>… y {fmtNum(filas.length - 300)} más</li>}
      </ul>
    </details>
  );
}

export default function IntegraTab() {
  const { usuario } = useAuth();
  const toast = useToast();
  const { pedirConfirmacion, modal } = useConfirm();
  const puedeSincronizar = usuario?.permisos?.includes("integra_avanzado") ?? false;

  const [estado, setEstado] = useState<EstadoIntegra | null>(null);
  const [errorEstado, setErrorEstado] = useState<string | null>(null);
  const [ahora, setAhora] = useState(Date.now());
  const [ejecutando, setEjecutando] = useState<"simular" | "aplicar" | null>(null);
  const [resultado, setResultado] = useState<ResumenSincronizacion | null>(null);
  const [corridas, setCorridas] = useState<CorridaIntegra[]>([]);
  const [totalCorridas, setTotalCorridas] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [abierta, setAbierta] = useState<{ corrida: CorridaIntegra; detalle: DetalleSincronizacion | null } | null>(null);
  const [cargandoDetalle, setCargandoDetalle] = useState<number | null>(null);
  const peticion = useRef(0);

  function cargarEstado() {
    api.integra
      .estado()
      .then((e) => {
        setEstado(e);
        setErrorEstado(null);
      })
      .catch((err) => setErrorEstado(err instanceof Error ? err.message : "No se pudo consultar el estado"));
  }
  function cargarCorridas(p = pagina) {
    const id = ++peticion.current;
    api.integra
      .corridas(p, 8)
      .then((r) => {
        if (id !== peticion.current) return;
        setCorridas(r.data);
        setTotalCorridas(r.total);
      })
      .catch(() => {});
  }

  useEffect(() => {
    cargarEstado();
    const t = setInterval(() => {
      cargarEstado();
      setAhora(Date.now());
    }, 15_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    cargarCorridas(pagina);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagina]);
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Devuelve el resultado, o null si la petición falló (el aviso de error ya se mostró).
  async function ejecutar(simular: boolean): Promise<ResumenSincronizacion | null> {
    setEjecutando(simular ? "simular" : "aplicar");
    try {
      const r = await api.integra.sincronizar(simular);
      setResultado(r);
      setAbierta(null);
      if (!simular) {
        if (r.estado === "ok") toast.mostrar(`Sincronizado: ${fmtNum(r.actualizados)} actualizados y ${fmtNum(r.creados)} nuevos`, "exito");
        else toast.mostrar(r.mensaje ?? "La sincronización no se aplicó", "error");
      } else if (r.estado === "error") {
        toast.mostrar(r.mensaje ?? "No se pudo leer Integrasoft", "error");
      }
      cargarEstado();
      setPagina(1);
      cargarCorridas(1);
      return r;
    } catch (err) {
      toast.mostrarError(err, "No se pudo sincronizar");
      return null;
    } finally {
      setEjecutando(null);
    }
  }

  function confirmarAplicar() {
    pedirConfirmacion(
      "¿Sincronizar ahora? Los suscriptores de Fluvi se dejarán iguales a Integrasoft (nombre, identificación, direcciones, barrio, estrato, ruta, estado, acueducto y alcantarillado). Cada cambio queda en el historial. Conviene haber revisado antes con «Simular».",
      async () => {
        const r = await ejecutar(false);
        // Si no se aplicó, el aviso de error ya salió: se lanza para que el diálogo no diga «terminada».
        if (!r || r.estado !== "ok") throw new Error("La sincronización no se aplicó");
      },
      { textoConfirmar: "Sincronizar", textoExito: "Sincronización terminada", variante: "normal" }
    );
  }

  async function abrirCorrida(c: CorridaIntegra) {
    setCargandoDetalle(c.id);
    try {
      const completa = await api.integra.corrida(c.id);
      setAbierta({ corrida: c, detalle: completa.detalle });
      setResultado(null);
    } catch (err) {
      toast.mostrarError(err, "No se pudo abrir la corrida");
    } finally {
      setCargandoDetalle(null);
    }
  }

  const visual = estado ? estadoVisual(estado) : null;
  const Icono = visual?.icono;
  const r = estado?.ultimaRevision;

  return (
    <div>
      {modal}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-3">
          <Database className="mt-0.5 h-5 w-5 shrink-0 text-brand-600 dark:text-brand-400" />
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Sincronización con Integrasoft</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Los suscriptores se copian de Integrasoft (ControlBlue) a Fluvi en modo solo lectura{estado?.intervaloMinutos ? `, cada ${estado.intervaloMinutos} min` : ""}. <strong>Integrasoft manda</strong>: lo que cambie allá se refleja aquí, y lo que se edite en Fluvi en estos campos se vuelve a sobrescribir: {CAMPOS_SINCRONIZADOS}. No se tocan las coordenadas, los medidores, las lecturas ni los cotitulares, y un suscriptor que no esté en Integrasoft no se borra.
            </p>
          </div>
        </div>

        {errorEstado && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{errorEstado}</p>}

        {estado && visual && Icono && (
          <div className={`mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border px-3 py-2.5 text-sm ${visual.clase}`}>
            <span className="flex items-center gap-2 font-semibold">
              <Icono size={16} className={estado.enCurso || (!estado.ultimaRevision && estado.configurada && estado.intervaloMinutos > 0) ? "animate-spin" : ""} />
              {visual.texto}
            </span>
            {r && (
              <span>
                Última revisión {hace(r.fin, ahora)} · {fmtNum(r.leidos)} predios leídos
                {r.estado === "ok" && r.problemas > 0 ? ` · ${r.problemas} avisos` : ""}
              </span>
            )}
            {estado.ultimaConCambios && (
              <span>
                Último cambio aplicado {fmtFechaHora(estado.ultimaConCambios.inicio)} ({fmtNum(estado.ultimaConCambios.actualizados)} actualizados
                {estado.ultimaConCambios.creados > 0 ? `, ${fmtNum(estado.ultimaConCambios.creados)} nuevos` : ""})
              </span>
            )}
            {estado.proximaEjecucion && estado.intervaloMinutos > 0 && <span>Próxima revisión {enCuanto(estado.proximaEjecucion, ahora)}</span>}
          </div>
        )}
        {r && r.estado !== "ok" && r.mensaje && <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">{r.mensaje}</p>}

        {estado && !estado.configurada && (
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
            Falta configurar la conexión: variables <code>INTEGRA_SQL_*</code> en el <code>.env</code> del servidor (ver el README, «Integración con Integrasoft»).
          </p>
        )}

        {puedeSincronizar && estado?.configurada && (
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              onClick={() => ejecutar(true)}
              disabled={ejecutando !== null || estado.enCurso}
              className="flex items-center gap-2 rounded-lg border border-brand-300 px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-50 dark:border-brand-700 dark:text-brand-300 dark:hover:bg-brand-900/30"
            >
              {ejecutando === "simular" ? <Loader2 size={16} className="animate-spin" /> : <Eye size={16} />}
              Simular (ver qué cambiaría)
            </button>
            <button
              onClick={confirmarAplicar}
              disabled={ejecutando !== null || estado.enCurso}
              className="flex items-center gap-2 rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {ejecutando === "aplicar" ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
              Sincronizar ahora
            </button>
          </div>
        )}
      </div>

      {resultado && (
        <DetalleCorrida
          titulo={resultado.simulacion ? "Resultado de la simulación (no se cambió nada)" : "Resultado de la sincronización"}
          resumen={resultado}
          detalle={resultado.detalle}
        />
      )}
      {abierta && (
        <DetalleCorrida
          titulo={`Corrida del ${fmtFechaHora(abierta.corrida.inicio)} (${abierta.corrida.simulacion ? "simulación" : abierta.corrida.origen === "manual" ? "manual" : "automática"})`}
          resumen={abierta.corrida}
          detalle={abierta.detalle}
        />
      )}

      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Historial de corridas</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">Se guardan las manuales, las simulaciones y las automáticas que cambiaron algo o fallaron (90 días).</p>
        {corridas.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">Todavía no hay corridas guardadas.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-1.5 pr-3">Fecha</th>
                  <th className="py-1.5 pr-3">Tipo</th>
                  <th className="py-1.5 pr-3">Resultado</th>
                  <th className="py-1.5 pr-3 text-right">Actualizados</th>
                  <th className="py-1.5 pr-3 text-right">Nuevos</th>
                  <th className="py-1.5 pr-3">Por</th>
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {corridas.map((c) => (
                  <tr key={c.id}>
                    <td className="whitespace-nowrap py-2 pr-3">{fmtFechaHora(c.inicio)}</td>
                    <td className="py-2 pr-3">{c.simulacion ? "Simulación" : c.origen === "manual" ? "Manual" : "Automática"}</td>
                    <td className="py-2 pr-3">
                      <span className={c.estado === "ok" ? "text-green-700 dark:text-green-400" : c.estado === "abortada" ? "text-amber-700 dark:text-amber-400" : "text-red-700 dark:text-red-400"}>
                        {c.estado === "ok" ? "Correcta" : c.estado === "abortada" ? "No aplicada" : "Con error"}
                      </span>
                      {c.mensaje && <span className="ml-1 text-xs text-slate-500 dark:text-slate-400">— {c.mensaje.slice(0, 80)}{c.mensaje.length > 80 ? "…" : ""}</span>}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{fmtNum(c.actualizados)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{fmtNum(c.creados)}</td>
                    <td className="py-2 pr-3">{c.usuarioNombre ?? (c.origen === "automatica" ? "Sistema" : "—")}</td>
                    <td className="py-2 text-right">
                      <button onClick={() => abrirCorrida(c)} disabled={cargandoDetalle === c.id} className="text-sm font-medium text-brand-600 hover:underline disabled:opacity-50 dark:text-brand-400">
                        {cargandoDetalle === c.id ? "Abriendo…" : "Ver detalle"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {totalCorridas > 8 && (
          <div className="mt-3 flex items-center justify-between text-sm">
            <button disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)} className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-40 dark:border-slate-700">
              Anterior
            </button>
            <span className="text-slate-500 dark:text-slate-400">
              Página {pagina} de {Math.ceil(totalCorridas / 8)}
            </span>
            <button disabled={pagina >= Math.ceil(totalCorridas / 8)} onClick={() => setPagina((p) => p + 1)} className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-40 dark:border-slate-700">
              Siguiente
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
