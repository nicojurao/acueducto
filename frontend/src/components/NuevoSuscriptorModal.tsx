import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, UserCheck, Info, Loader2 } from "lucide-react";
import { api, Estrato, Suscriptor, Tercero } from "../api/client";
import { useErrorHandler } from "./ConfirmModal";
import { inputClass } from "../lib/ui";

// Alta de un suscriptor (predio) uno a uno, para un acueducto que empieza de cero (antes solo se
// podían crear por el import de Excel o desde Integrasoft). El titular es un tercero: si se abre
// desde la ficha de un tercero (prop `titular`) ya viene fijo; si no, al escribir el documento se
// busca si esa persona ya está registrada (por ejemplo, porque tiene otro predio) y se toma esa.

type Encontrado = { id: number; nombre: string; numeroDocumento: string; predios: number };

const etiqueta = "mb-1 block text-slate-600 dark:text-slate-300";
const tituloSeccion = "mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400";

// Igual que el backend (lib/nuevoSuscriptor.ts): «1.123.456» y «1123456» son la misma cédula.
function limpiarDocumento(v: string): string {
  return v.replace(/[.\s]/g, "");
}

export default function NuevoSuscriptorModal({
  titular,
  onCerrar,
  onCreado,
}: {
  titular?: Tercero | null;
  onCerrar: () => void;
  onCreado: (s: Suscriptor) => void;
}) {
  const { error, run } = useErrorHandler();
  const [guardando, setGuardando] = useState(false);
  const [barrios, setBarrios] = useState<{ id: number; nombre: string }[] | null>(null);
  const [estratos, setEstratos] = useState<Estrato[]>([]);
  const [form, setForm] = useState({
    codigo: "",
    tipoDocumento: "CC" as Tercero["tipoDocumento"],
    numeroDocumento: "",
    nombre: "",
    telefono: "",
    email: "",
    direccion: "",
    barrioId: "",
    estratoId: "",
    ruta: "",
    tieneAcueducto: true,
    tieneAlcantarillado: true,
    numeroPredialNacional: "",
  });
  const [encontrado, setEncontrado] = useState<Encontrado | null>(null);
  const [buscando, setBuscando] = useState(false);
  const busquedaIdRef = useRef(0);
  const documentoRef = useRef<HTMLInputElement>(null);

  // Cursor en el documento al abrir, sin desplazar el formulario: con autoFocus el navegador lo
  // movía durante la animación de entrada y el formulario abría por la mitad.
  useEffect(() => {
    documentoRef.current?.focus({ preventScroll: true });
  }, []);

  function cambiar<K extends keyof typeof form>(campo: K, valor: (typeof form)[K]) {
    setForm((f) => ({ ...f, [campo]: valor }));
  }

  useEffect(() => {
    api.suscriptores.barrios().then(setBarrios).catch(() => setBarrios([]));
    api.estratos.list().then(setEstratos).catch(() => {});
    // El NUID sugerido solo llena el campo si todavía está vacío (no pisa lo que ya se escribió).
    api.suscriptores
      .siguienteCodigo()
      .then(({ codigo }) => setForm((f) => (f.codigo ? f : { ...f, codigo })))
      .catch(() => {});
  }, []);

  // ¿El documento escrito ya es de un tercero registrado? Con una pausa de 400 ms al escribir, y
  // descartando respuestas viejas que lleguen tarde (si no, un documento a medio escribir podría
  // ganarle al completo).
  const documento = limpiarDocumento(form.numeroDocumento);
  useEffect(() => {
    if (titular) return;
    setEncontrado(null);
    if (documento.length < 3) {
      setBuscando(false);
      return;
    }
    const id = ++busquedaIdRef.current;
    setBuscando(true);
    const t = setTimeout(async () => {
      try {
        const r = await api.terceros.listPaginado(1, 10, { q: documento });
        if (id !== busquedaIdRef.current) return;
        const exacto = r.data.find((x) => x.numeroDocumento === documento);
        setEncontrado(
          exacto
            ? { id: exacto.id, nombre: exacto.nombre, numeroDocumento: documento, predios: exacto.suscriptores?.length ?? 0 }
            : null
        );
      } catch {
        // sin conexión: se sigue como titular nuevo; el servidor igual toma el existente si lo hay
      } finally {
        if (id === busquedaIdRef.current) setBuscando(false);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [documento, titular]);

  const titularListo = !!titular || !!encontrado;
  const npn = form.numeroPredialNacional.replace(/\s/g, "");
  const npnInvalido = npn !== "" && !/^\d{30}$/.test(npn);
  const sinServicio = !form.tieneAcueducto && !form.tieneAlcantarillado;
  const puedeGuardar =
    form.codigo.trim() !== "" && (titularListo || form.nombre.trim() !== "") && !sinServicio && !npnInvalido && !buscando;

  async function guardar() {
    setGuardando(true);
    try {
      await run(async () => {
        const terceroId = titular?.id ?? encontrado?.id ?? null;
        const creado = await api.suscriptores.create({
          codigo: form.codigo.trim(),
          terceroId,
          ...(terceroId
            ? {}
            : {
                tipoDocumento: form.tipoDocumento,
                numeroDocumento: documento || null,
                nombre: form.nombre.trim(),
                telefono: form.telefono.trim() || null,
                email: form.email.trim() || null,
              }),
          direccion: form.direccion.trim() || null,
          barrioId: form.barrioId ? Number(form.barrioId) : null,
          estratoId: form.estratoId ? Number(form.estratoId) : null,
          ruta: form.ruta.trim() || null,
          tieneAcueducto: form.tieneAcueducto,
          tieneAlcantarillado: form.tieneAlcantarillado,
          numeroPredialNacional: npn || null,
        });
        onCreado(creado);
      });
    } catch {
      // el error ya quedó visible en el modal
    } finally {
      setGuardando(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[2100] flex items-center justify-center bg-black/50 p-4 animate-fade-in" onClick={onCerrar}>
      <div
        className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl animate-scale-in dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">Nuevo suscriptor</h2>
          <button onClick={onCerrar} className="text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200">
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
            {error}
          </div>
        )}

        <div className={tituloSeccion}>Titular</div>
        {titular ? (
          <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800/50">
            <span className="font-semibold">{titular.nombre}</span>
            {titular.numeroDocumento && !titular.numeroDocumento.startsWith("PEND-") && (
              <span className="text-slate-500 dark:text-slate-400">
                {" "}
                · {titular.tipoDocumento} {titular.numeroDocumento}
              </span>
            )}
          </div>
        ) : (
          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className={etiqueta}>Tipo de documento</span>
              <select
                value={form.tipoDocumento}
                onChange={(e) => cambiar("tipoDocumento", e.target.value as Tercero["tipoDocumento"])}
                disabled={!!encontrado}
                className={`${inputClass} w-full`}
              >
                <option value="CC">CC — Cédula</option>
                <option value="NIT">NIT</option>
                <option value="CE">CE — Cédula extranjería</option>
                <option value="TI">TI — Tarjeta identidad</option>
                <option value="PP">PP — Pasaporte</option>
              </select>
            </label>
            <label className="block text-sm">
              <span className={etiqueta}>Número de documento</span>
              <div className="relative">
                <input
                  ref={documentoRef}
                  value={form.numeroDocumento}
                  onChange={(e) => cambiar("numeroDocumento", e.target.value)}
                  inputMode="numeric"
                  className={`${inputClass} w-full pr-8`}
                />
                {buscando && <Loader2 className="absolute right-2.5 top-2.5 h-4 w-4 animate-spin text-slate-400" />}
              </div>
            </label>

            {encontrado ? (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 sm:col-span-2">
                <UserCheck className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Ya está registrado: <strong>{encontrado.nombre}</strong>
                  {encontrado.predios > 0 && ` (tiene ${encontrado.predios} ${encontrado.predios === 1 ? "predio" : "predios"})`}. El
                  predio nuevo queda a su nombre.
                </span>
              </div>
            ) : (
              <>
                <label className="block text-sm sm:col-span-2">
                  <span className={etiqueta}>
                    Nombre / razón social <span className="text-red-500">*</span>
                  </span>
                  <input value={form.nombre} onChange={(e) => cambiar("nombre", e.target.value)} className={`${inputClass} w-full`} />
                </label>
                <label className="block text-sm">
                  <span className={etiqueta}>Teléfono</span>
                  <input
                    value={form.telefono}
                    onChange={(e) => cambiar("telefono", e.target.value)}
                    inputMode="tel"
                    className={`${inputClass} w-full`}
                  />
                </label>
                <label className="block text-sm">
                  <span className={etiqueta}>Correo</span>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => cambiar("email", e.target.value)}
                    className={`${inputClass} w-full`}
                  />
                </label>
                <p className="text-xs text-slate-500 dark:text-slate-400 sm:col-span-2">
                  Si la persona ya tiene otro predio, escribe su documento: se toma la que ya está registrada.
                </p>
              </>
            )}
          </div>
        )}

        <div className={tituloSeccion}>Predio</div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className={etiqueta}>
              NUID <span className="text-red-500">*</span>
            </span>
            <input value={form.codigo} onChange={(e) => cambiar("codigo", e.target.value)} className={`${inputClass} w-full`} />
            <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">Se propone el siguiente consecutivo.</span>
          </label>
          <label className="block text-sm">
            <span className={etiqueta}>Ruta</span>
            <input value={form.ruta} onChange={(e) => cambiar("ruta", e.target.value)} className={`${inputClass} w-full`} />
          </label>
          <label className="block text-sm sm:col-span-2">
            <span className={etiqueta}>Dirección</span>
            <input value={form.direccion} onChange={(e) => cambiar("direccion", e.target.value)} className={`${inputClass} w-full`} />
          </label>
          <label className="block text-sm">
            <span className={etiqueta}>Barrio</span>
            <select value={form.barrioId} onChange={(e) => cambiar("barrioId", e.target.value)} className={`${inputClass} w-full`}>
              <option value="">Sin barrio</option>
              {(barrios ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className={etiqueta}>Estrato</span>
            <select value={form.estratoId} onChange={(e) => cambiar("estratoId", e.target.value)} className={`${inputClass} w-full`}>
              <option value="">Sin estrato</option>
              {estratos.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.codigo} — {e.etiqueta}
                </option>
              ))}
            </select>
          </label>
          {barrios !== null && barrios.length === 0 && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300 sm:col-span-2">
              Todavía no hay barrios. Créalos en la pestaña «Barrios y estratos» para poder asignarlos.
            </p>
          )}
          <div className="text-sm sm:col-span-2">
            <span className={etiqueta}>Servicios</span>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.tieneAcueducto}
                  onChange={(e) => cambiar("tieneAcueducto", e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-brand-600"
                />
                Acueducto
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.tieneAlcantarillado}
                  onChange={(e) => cambiar("tieneAlcantarillado", e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-brand-600"
                />
                Alcantarillado
              </label>
            </div>
            {sinServicio && <span className="mt-1 block text-xs text-red-600 dark:text-red-400">Marca al menos un servicio.</span>}
          </div>
          <label className="block text-sm sm:col-span-2">
            <span className={etiqueta}>Número Predial Nacional (30 dígitos, opcional)</span>
            <input
              value={form.numeroPredialNacional}
              onChange={(e) => cambiar("numeroPredialNacional", e.target.value)}
              inputMode="numeric"
              className={`${inputClass} w-full`}
            />
            {npnInvalido && (
              <span className="mt-1 block text-xs text-red-600 dark:text-red-400">Debe tener exactamente 30 dígitos ({npn.length} escritos).</span>
            )}
          </label>
        </div>

        <p className="mt-4 flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Entra como «Sin medidor». El medidor se le asigna después desde Medidores.
        </p>

        <div className="mt-4 flex justify-end gap-2">
          <button
            onClick={onCerrar}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Cancelar
          </button>
          <button
            onClick={guardar}
            disabled={guardando || !puedeGuardar}
            className="btn-accion rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-500 disabled:opacity-50"
          >
            {guardando ? "Creando…" : "Crear suscriptor"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
