import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Clock, Loader2, Mail, RefreshCw, XCircle } from "lucide-react";
import { api, type CorreoPqr, type TipoCorreoPqr } from "../api/client";
import { useToast } from "../contexts/ToastContext";

// Correos al ciudadano de una PQR (bandeja de salida del backend, lib/colaCorreos.ts): estado de cada
// uno, motivo si falló, y reenvío. Antes un correo fallido se perdía en silencio.

const TIPO_LABELS: Record<TipoCorreoPqr, string> = {
  pqr_radicada: "Constancia de radicación",
  pqr_respondida: "Respuesta final",
  pqr_mensaje: "Mensaje del acueducto",
  pqr_mensaje_ciudadano: "Aviso interno (el ciudadano escribió)",
};

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("es-CO", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });

function Estado({ c }: { c: CorreoPqr }) {
  if (c.estado === "enviado")
    return (
      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="h-4 w-4" /> Enviado {c.enviadoEn ? fmt(c.enviadoEn) : ""}
      </span>
    );
  if (c.estado === "fallido")
    return (
      <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400">
        <XCircle className="h-4 w-4" /> No se pudo enviar ({c.intentos} intentos)
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
      <Clock className="h-4 w-4" />
      {c.intentos === 0 ? "Enviando…" : `Reintentando (intento ${c.intentos + 1}, ${fmt(c.proximoIntento)})`}
    </span>
  );
}

export default function CorreosPqr({
  pqrId,
  puedeAvanzado,
  version,
  onCambio,
}: {
  pqrId: number;
  puedeAvanzado: boolean;
  // Cambia cuando algo pudo generar un correo nuevo (p. ej. el funcionario envió un mensaje).
  version: number;
  onCambio: () => void;
}) {
  const { mostrar, mostrarError } = useToast();
  const [correos, setCorreos] = useState<CorreoPqr[] | null>(null);
  const [ocupado, setOcupado] = useState<number | "constancia" | null>(null);
  const peticion = useRef(0);

  function cargar() {
    const id = ++peticion.current;
    api.pqrs
      .correos(pqrId)
      .then((r) => {
        if (id === peticion.current) setCorreos(r);
      })
      .catch(() => {
        if (id === peticion.current) setCorreos([]);
      });
  }
  // Recarga ahora y otra vez a los 4 s: el primer intento de envío ocurre en segundo plano.
  function cargarYConfirmar() {
    cargar();
    setTimeout(cargar, 4000);
  }

  useEffect(() => {
    cargarYConfirmar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pqrId, version]);

  async function reenviar(c: CorreoPqr) {
    setOcupado(c.id);
    try {
      const r = await api.pqrs.reenviarCorreo(pqrId, c.id);
      if (r.correo?.estado === "enviado") mostrar("Correo reenviado.", "exito");
      else mostrar(`No salió todavía: ${r.correo?.ultimoError ?? "se reintentará solo"}`, "error");
      cargar();
      onCambio();
    } catch (err) {
      mostrarError(err, "no se pudo reenviar el correo");
    } finally {
      setOcupado(null);
    }
  }

  async function reenviarConstancia() {
    setOcupado("constancia");
    try {
      await api.pqrs.reenviarConstancia(pqrId);
      mostrar("Constancia de radicación enviada a la cola de correo.", "exito");
      cargarYConfirmar();
      onCambio();
    } catch (err) {
      mostrarError(err, "no se pudo reenviar la constancia");
    } finally {
      setOcupado(null);
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
          <Mail className="h-4 w-4" /> Correos al ciudadano
        </h3>
        {puedeAvanzado && (
          <button
            onClick={reenviarConstancia}
            disabled={ocupado !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            title="Vuelve a mandar al ciudadano el correo de radicación con la constancia en PDF"
          >
            {ocupado === "constancia" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Reenviar constancia de radicación
          </button>
        )}
      </div>
      {correos === null ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">Cargando…</p>
      ) : correos.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          No hay correos registrados para esta PQR. Las radicadas antes del 27 de noviembre de 2026 no quedaron registradas: si el
          ciudadano no recibió su constancia, usa «Reenviar constancia de radicación».
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
          {correos.map((c) => (
            <li key={c.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="font-medium text-slate-800 dark:text-slate-200">{TIPO_LABELS[c.tipo] ?? c.asunto}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {fmt(c.createdAt)} · a {c.destinatario}
                </p>
                <p className="mt-0.5 text-xs">
                  <Estado c={c} />
                </p>
                {c.estado !== "enviado" && c.ultimoError && (
                  <p className="mt-0.5 break-words text-xs text-slate-500 dark:text-slate-400">Motivo: {c.ultimoError}</p>
                )}
              </div>
              {puedeAvanzado && (
                <button
                  onClick={() => reenviar(c)}
                  disabled={ocupado !== null}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-50 dark:text-brand-300 dark:hover:bg-brand-900/30"
                >
                  {ocupado === c.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  Reenviar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
