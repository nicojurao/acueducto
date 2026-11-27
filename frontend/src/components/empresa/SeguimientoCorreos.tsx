import { useEffect, useState } from "react";
import { Copy, Loader2, RefreshCw, Power } from "lucide-react";
import { api, type SeguimientoCorreos as Seguimiento } from "../../api/client";
import { useToast } from "../../contexts/ToastContext";
import { inputClass } from "../../lib/ui";
import { urlAvisos } from "../../lib/correoSeguimiento";

// Seguimiento de entrega de correos: Brevo avisa a Fluvi si cada correo llegó, rebotó o lo abrieron
// (backend routes/publico/correoEventos.ts). Aquí se activa (se genera la dirección con su clave) y se
// muestra lo que hay que pegar en Brevo.

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("es-CO", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

export default function SeguimientoCorreos() {
  const { mostrar, mostrarError } = useToast();
  const [estado, setEstado] = useState<Seguimiento | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    api.empresa
      .seguimientoCorreos()
      .then(setEstado)
      .catch((err) => mostrarError(err, "no se pudo cargar el seguimiento de correos"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function ejecutar(accion: () => Promise<Seguimiento>, exito: string) {
    setOcupado(true);
    try {
      setEstado(await accion());
      mostrar(exito, "exito");
    } catch (err) {
      mostrarError(err, "no se pudo cambiar el seguimiento de correos");
    } finally {
      setOcupado(false);
    }
  }

  const url = estado ? urlAvisos(estado, window.location.origin) : null;

  async function copiar() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      mostrar("Dirección copiada.", "exito");
    } catch {
      // Sin acceso al portapapeles (página sin HTTPS): se selecciona para copiarla a mano.
      const campo = document.getElementById("url-avisos-brevo") as HTMLInputElement | null;
      campo?.select();
      mostrar("Selecciona la dirección y cópiala con Ctrl+C.", "error");
    }
  }

  if (!estado) return <p className="text-sm text-slate-500 dark:text-slate-400">Cargando…</p>;

  if (!estado.activo) {
    return (
      <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
        <p>
          Sin esto, «Enviado» solo significa que el servidor de correo aceptó el mensaje. Al activarlo, Brevo le avisa a Fluvi si cada
          correo <strong>llegó</strong>, <strong>rebotó</strong> (la dirección no existe) o <strong>lo abrieron</strong>, y se ve en el
          detalle de cada PQR.
        </p>
        <button
          onClick={() => ejecutar(api.empresa.activarSeguimientoCorreos, "Seguimiento activado. Ahora configura la dirección en Brevo.")}
          disabled={ocupado}
          className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-500 disabled:opacity-60"
        >
          {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Power className="h-4 w-4" />}
          Activar seguimiento
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
      <label className="flex flex-col gap-1.5 font-medium">
        Dirección para Brevo (es secreta: no la compartas)
        <div className="flex gap-2">
          <input id="url-avisos-brevo" readOnly value={url ?? ""} onFocus={(e) => e.target.select()} className={`${inputClass} min-w-0 flex-1 font-mono text-xs`} />
          <button
            type="button"
            onClick={copiar}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <Copy className="h-4 w-4" /> Copiar
          </button>
        </div>
      </label>
      <ol className="list-decimal space-y-1 pl-5 text-xs text-slate-600 dark:text-slate-400">
        <li>En Brevo, entra a Transaccional → Configuración → Webhooks y agrega un webhook nuevo.</li>
        <li>Pega la dirección de arriba como URL.</li>
        <li>
          Marca todos los eventos de correo transaccional (en inglés: Sent, Delivered, Deferred, Soft Bounce, Hard Bounce, Invalid Email,
          Blocked, Error, Opened, First Opening, Clicked y Complaint).
        </li>
        <li>Guarda. Desde el siguiente correo que salga, el detalle de la PQR mostrará si llegó.</li>
      </ol>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        {estado.ultimoAviso
          ? `Último aviso recibido de Brevo: ${fmt(estado.ultimoAviso)} · ${estado.avisos7Dias} en los últimos 7 días.`
          : "Todavía no ha llegado ningún aviso de Brevo."}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => {
            if (window.confirm("Se genera una dirección nueva y la actual deja de funcionar: habrá que cambiarla en Brevo. ¿Continuar?"))
              ejecutar(api.empresa.activarSeguimientoCorreos, "Dirección nueva generada. Actualízala en Brevo.");
          }}
          disabled={ocupado}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Generar dirección nueva
        </button>
        <button
          onClick={() => {
            if (window.confirm("Fluvi dejará de recibir los avisos de entrega de Brevo. ¿Desactivar el seguimiento?"))
              ejecutar(api.empresa.desactivarSeguimientoCorreos, "Seguimiento desactivado.");
          }}
          disabled={ocupado}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-900/20"
        >
          <Power className="h-3.5 w-3.5" /> Desactivar
        </button>
      </div>
    </div>
  );
}
