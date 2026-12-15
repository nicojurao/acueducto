import { useEffect, useRef, useState } from "react";
import { useEmpresa } from "../lib/empresaRuntime";
import { X, Gauge, Users, MapPin, ChevronDown, ChevronUp, Download, Pencil, Trash2, FileText } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, Cell } from "recharts";
import {
  api,
  urlFoto,
  ESTADO_FACTURACION_LABELS,
  ESTADO_FACTURACION_HEX,
  ESTADO_PREDIO_LABELS,
  ESTADO_PREDIO_HEX,
  Suscriptor,
  Medidor,
  ActaInstalacion,
  MarcaMedidor,
  ModeloMedidor,
  Estrato,
  Lote,
  LecturaPendiente,
} from "../api/client";
import MapaPredios from "./MapaPredios";
import LecturaDetalleModal from "./LecturaDetalleModal";
import LecturaModal from "./LecturaModal";
import AsignarMedidorModal, { ModoFormularioMedidor } from "./AsignarMedidorModal";
import { useConfirm } from "./ConfirmModal";
import { HistorialSeccion } from "./HistorialTimeline";
import { useAuth } from "../contexts/AuthContext";
import { useCierreAnimado } from "../lib/useCierreAnimado";
import { inputClass } from "../lib/ui";
import { fmtFecha } from "../lib/fecha";
import { guardarEnCache, leerDeCache } from "../lib/cacheOffline";
import { leerSnapshot, construirHistoricoSuscriptor } from "../lib/offlineSnapshot";

const GRID_STROKE = "#475569";

const TIPO_LABELS: Record<string, string> = { volumetrico: "Volumétrico", velocidad: "Velocidad" };
function tipoLabel(tipo: string | null): string {
  if (!tipo) return "-";
  return TIPO_LABELS[tipo] ?? tipo;
}


export default function SuscriptorDetailModal({
  suscriptorId,
  onClose,
}: {
  suscriptorId: number;
  onClose: () => void;
}) {
  const [suscriptor, setSuscriptor] = useState<Suscriptor | null>(null);
  const [historico, setHistorico] = useState<
    {
      periodo: string;
      consumo: number;
      sinLectura: boolean;
      motivo?: string;
      novedadId?: number;
      fotos?: string[];
      medidorId?: number;
      lecturaId?: number;
      fotoUrl?: string | null;
      latitud?: number | null;
      longitud?: number | null;
      fechaRegistro?: string;
      capturadoPor?: string | null;
      consumoTotalMedidor?: number | null;
      nIntegrantes?: number | null;
    }[]
  >([]);
  const [lecturaDetalle, setLecturaDetalle] = useState<(typeof historico)[number] | null>(null);
  const [barraHover, setBarraHover] = useState<string | null>(null);
  const [rangoGrafico, setRangoGrafico] = useState<6 | 12 | "todo">(12);
  const historicoFiltrado = rangoGrafico === "todo" ? historico : historico.slice(-rangoGrafico);
  const [descargandoInforme, setDescargandoInforme] = useState(false);
  const [errorInforme, setErrorInforme] = useState<string | null>(null);
  async function descargarInformePdf() {
    setDescargandoInforme(true);
    setErrorInforme(null);
    try {
      const meses = rangoGrafico === "todo" ? undefined : rangoGrafico;
      await api.reportes.consumoSuscriptorPdf(suscriptorId, meses);
    } catch (err) {
      setErrorInforme(err instanceof Error ? err.message.replace(/^Error \d+: /, "") : "Error inesperado");
    } finally {
      setDescargandoInforme(false);
    }
  }
  const [cargando, setCargando] = useState(true);
  // Cuándo se guardó localmente la copia de "datos básicos" que se está mostrando — solo se pone
  // un valor acá cuando el fetch real falló y se usó esa copia de respaldo (ver cargarDetalle).
  // Mientras tenga valor, el modal queda en modo solo lectura: no tiene sentido dejar editar sobre
  // datos que pueden estar desactualizados y que además no se podrían guardar sin conexión.
  const [datosGuardadosEn, setDatosGuardadosEn] = useState<string | null>(null);
  const modoSoloLectura = datosGuardadosEn !== null;
  const [editandoUbicacion, setEditandoUbicacion] = useState(false);
  const [guardandoUbicacion, setGuardandoUbicacion] = useState(false);
  const [mapaAbierto, setMapaAbierto] = useState(false);
  const [verPrincipalId, setVerPrincipalId] = useState<number | null>(null);

  const [asignando, setAsignando] = useState(false);
  // Qué tarea hace el formulario abierto: asignar un medidor, corregir el medidor, o corregir su acta.
  const [modoFormulario, setModoFormulario] = useState<ModoFormularioMedidor>("asignar");
  const [editandoActaId, setEditandoActaId] = useState<number | null>(null);
  const [medidoresBodega, setMedidoresBodega] = useState<Medidor[]>([]);
  const [actaPorMedidor, setActaPorMedidor] = useState<Record<number, ActaInstalacion>>({});
  const [actasRetiradas, setActasRetiradas] = useState<ActaInstalacion[]>([]);
  const [guardandoActa, setGuardandoActa] = useState(false);
  const [editandoEsRetirado, setEditandoEsRetirado] = useState(false);
  const [editandoActaCalibracionUrl, setEditandoActaCalibracionUrl] = useState<string | null>(null);
  // Acta de instalación firmada ya guardada del acta que se está editando (null = no tiene).
  const [editandoActaFirmadaUrl, setEditandoActaFirmadaUrl] = useState<string | null>(null);
  // Diámetro real del medidor que se está editando, aunque no esté vinculado al modelo elegido en
  // el catálogo (Modelo → Diámetros) — sin esto el <select> queda "vacío" porque el value no
  // matchea ninguna <option> de la lista filtrada por modelo.
  const [editandoDiametroActual, setEditandoDiametroActual] = useState<{ id: number; valor: string } | null>(null);
  // Serial que tenía el medidor al abrir la edición: sirve para avisar cuando se cambia y para no
  // contar su propio serial como "ya en uso" (ver AsignarMedidorModal).
  const [editandoSerialOriginal, setEditandoSerialOriginal] = useState("");
  const [formActa, setFormActa] = useState({
    medidorId: "",
    fechaInstalacion: "",
    instaladoPor: "",
    usuarioId: "",
    observaciones: "",
    fechaRetiro: "",
    lecturaInicial: "",
  });
  const [fotos, setFotos] = useState<File[]>([]);
  const [fotosExistentes, setFotosExistentes] = useState<string[]>([]);
  const [fotosARemover, setFotosARemover] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { pedirConfirmacion, modal: modalConfirmacion } = useConfirm();
  const empresa = useEmpresa();
  const { saliendo, cerrar } = useCierreAnimado(onClose);
  const [instaladores, setInstaladores] = useState<{ id: number; nombre: string }[]>([]);
  // Si el acta que se está editando quedó ligada a un usuario que ya no está en la lista de
  // activos (inactivo, o simplemente no vino en la carga inicial), se agrega acá para que el
  // selector lo muestre igual — en vez de mostrar "usuario inactivo/eliminado" como si no
  // existiera, se ve el nombre real con la etiqueta "(inactivo)".
  const [instaladorExtra, setInstaladorExtra] = useState<{ id: number; nombre: string; activo: boolean } | null>(null);
  const instaladoresParaFormulario =
    instaladorExtra && !instaladores.some((i) => i.id === instaladorExtra.id)
      ? [...instaladores, instaladorExtra]
      : instaladores;
  const { usuario } = useAuth();
  // Todos estos "puede..." se apagan en modoSoloLectura (datos de respaldo offline, ver
  // cargarDetalle): no tiene sentido dejar abrir un formulario de edición sobre datos que pueden
  // estar desactualizados y que, sin conexión, tampoco se podrían guardar.
  const puedeEditar = !modoSoloLectura && (usuario?.permisos?.includes("suscriptores_avanzado") ?? false);
  // El estado de facturación se puede cambiar con un permiso propio, más acotado que
  // "suscriptores_avanzado" (ej. rol Asistente Coordinador Operativo).
  const puedeEditarEstado =
    !modoSoloLectura && (puedeEditar || (usuario?.permisos?.includes("suscriptores_estado_facturacion") ?? false));
  // Asignar/reemplazar/editar/quitar un medidor de un suscriptor NO es "editar datos del
  // suscriptor" — es crear/editar/borrar un acta (ver actas.ts), así que se gatea con
  // "actas_avanzado" en vez de "suscriptores_avanzado". Sin esto, un rol como Asistente
  // Coordinador Operativo (medidores_avanzado + actas_avanzado, pero sin suscriptores_avanzado)
  // veía el botón "+ Asignar medidor" oculto aunque sí tuviera permiso de sobra para usarlo.
  const puedeAsignarMedidor = !modoSoloLectura && (puedeEditar || (usuario?.permisos?.includes("actas_avanzado") ?? false));
  // Cotitulares (POST/DELETE /api/medidores/:id/cotitulares) exigen "medidores_avanzado" en el
  // backend, no "suscriptores_avanzado" ni "actas_avanzado".
  const puedeGestionarCotitulares =
    !modoSoloLectura && (puedeEditar || (usuario?.permisos?.includes("medidores_avanzado") ?? false));

  const [medidorCotitularAbierto, setMedidorCotitularAbierto] = useState<number | null>(null);
  const [nuevoCotitularNuid, setNuevoCotitularNuid] = useState("");
  const [guardandoCotitular, setGuardandoCotitular] = useState(false);
  const [errorCotitular, setErrorCotitular] = useState<string | null>(null);

  const [editandoMedidorId, setEditandoMedidorId] = useState<number | null>(null);
  const [marcas, setMarcas] = useState<MarcaMedidor[]>([]);
  const [modelos, setModelos] = useState<ModeloMedidor[]>([]);
  const [lotes, setLotes] = useState<Lote[]>([]);
  const [formMedidor, setFormMedidor] = useState({
    serial: "",
    marcaId: "",
    modeloId: "",
    diametroId: "",
    loteId: "",
    fechaFabricacion: "",
    fechaCertificacion: "",
    certificado: "",
  });
  const [actaCalibracionArchivo, setActaCalibracionArchivo] = useState<File | null>(null);
  const [actaFirmadaArchivo, setActaFirmadaArchivo] = useState<File | null>(null);
  // Quitar un acta ya guardada NO se hace al instante: se marca y se aplica recién al Guardar (así Cancelar
  // de verdad cancela y se puede deshacer).
  const [quitarActaCalibracion, setQuitarActaCalibracion] = useState(false);
  const [quitarActaFirmada, setQuitarActaFirmada] = useState(false);
  const [guardandoEstado, setGuardandoEstado] = useState(false);
  const [gapAbierto, setGapAbierto] = useState<(typeof historico)[number] | null>(null);

  const [editandoInfo, setEditandoInfo] = useState(false);
  const [guardandoInfo, setGuardandoInfo] = useState(false);
  const [barriosCatalogo, setBarriosCatalogo] = useState<{ id: number; nombre: string }[]>([]);
  const [estratosCatalogo, setEstratosCatalogo] = useState<Estrato[]>([]);
  const [formInfo, setFormInfo] = useState({
    nombre: "",
    identificacion: "",
    ruta: "",
    barrioId: "",
    estratoId: "",
    direccion: "",
    direccionComercial: "",
    numeroPredialNacional20: "",
    numeroPredialNacional: "",
  });

  function abrirEdicionInfo() {
    if (!suscriptor) return;
    setFormInfo({
      nombre: suscriptor.nombre ?? "",
      identificacion: suscriptor.identificacion ?? "",
      ruta: suscriptor.ruta ?? "",
      barrioId: suscriptor.barrioCat ? String(suscriptor.barrioCat.id) : "",
      estratoId: suscriptor.estratoCat ? String(suscriptor.estratoCat.id) : "",
      direccion: suscriptor.direccion ?? "",
      direccionComercial: suscriptor.direccionComercial ?? "",
      numeroPredialNacional20: suscriptor.numeroPredialNacional20 ?? "",
      numeroPredialNacional: suscriptor.numeroPredialNacional ?? "",
    });
    api.suscriptores.barrios().then(setBarriosCatalogo);
    api.estratos.list().then(setEstratosCatalogo);
    setEditandoInfo(true);
  }

  function onSubmitInfo(e: React.FormEvent) {
    e.preventDefault();
    pedirConfirmacion("¿Deseas guardar los cambios?", guardarInfo, { textoConfirmar: "Guardar", variante: "normal" });
  }

  async function guardarInfo() {
    setGuardandoInfo(true);
    try {
      await api.suscriptores.update(suscriptorId, {
        nombre: formInfo.nombre,
        identificacion: formInfo.identificacion || null,
        ruta: formInfo.ruta || null,
        barrioId: formInfo.barrioId ? Number(formInfo.barrioId) : null,
        estratoId: formInfo.estratoId ? Number(formInfo.estratoId) : null,
        direccion: formInfo.direccion || null,
        direccionComercial: formInfo.direccionComercial || null,
        numeroPredialNacional20: formInfo.numeroPredialNacional20 || null,
        numeroPredialNacional: formInfo.numeroPredialNacional || null,
      });
      setEditandoInfo(false);
      cargarDetalle();
    } finally {
      setGuardandoInfo(false);
    }
  }

  // Cada llamada se resuelve por separado (no Promise.all): un rol de solo lectura como
  // Fontanero tiene "suscriptores_ver" pero no necesariamente "reportes" ni "actas" — si
  // cualquiera de esas dos fallaba con 403, Promise.all rechazaba TODO el bloque entero y el
  // modal se quedaba cargando para siempre, sin mostrar ni la info básica del suscriptor (que sí
  // tenía permiso de ver). Así, la ficha carga igual con lo que sí se pueda traer.
  function cargarDetalle() {
    setCargando(true);
    const claveCache = `suscriptor_detalle_${suscriptorId}`;
    api.suscriptores
      .get(suscriptorId)
      .then((s) => {
        guardarEnCache(claveCache, { suscriptor: s, guardadoEn: new Date().toISOString() });
        setSuscriptor(s);
        setDatosGuardadosEn(null);
        setCargando(false);
      })
      .catch(async () => {
        // Sin conexión: se muestran los "datos básicos" (lo que trae GET /suscriptores/:id) tal
        // como quedaron guardados la última vez que se abrió esta ficha con internet, en modo
        // solo lectura (ver modoSoloLectura) — mejor eso que dejar el modal en blanco.
        const cache = leerDeCache<{ suscriptor: Suscriptor; guardadoEn: string }>(claveCache);
        if (cache) {
          setSuscriptor(cache.suscriptor);
          setDatosGuardadosEn(cache.guardadoEn);
          setCargando(false);
          return;
        }
        // Nunca se abrió esta ficha puntual con internet en este dispositivo — último recurso: si
        // se activó "Modo de salida" antes de salir, el snapshot completo en IndexedDB trae la
        // ficha de TODOS los suscriptores, no solo los que se hayan visitado a mano.
        const snapshot = await leerSnapshot();
        const desdeSnapshot = snapshot?.suscriptores.find((s) => s.id === suscriptorId) ?? null;
        if (desdeSnapshot) {
          setSuscriptor(desdeSnapshot);
          setDatosGuardadosEn(snapshot!.generadoEn);
        }
        setCargando(false);
      });

    api.reportes
      .consumoSuscriptor(suscriptorId)
      .then(setHistorico)
      .catch(async () => {
        // Sin conexión: se reconstruye con el mismo algoritmo que usa el backend (ventanas de
        // acta por medidor, reparto entre cotitulares, meses sin lectura) sobre el snapshot
        // completo del "Modo de salida" — ver construirHistoricoSuscriptor.
        const snapshot = await leerSnapshot();
        setHistorico(snapshot ? construirHistoricoSuscriptor(snapshot, suscriptorId) : []);
      });

    api.actas
      .listBySuscriptor(suscriptorId)
      .then((actas) => {
        const mapa: Record<number, ActaInstalacion> = {};
        for (const a of actas) if (!mapa[a.medidorId] || !a.fechaRetiro) mapa[a.medidorId] = a;
        setActaPorMedidor(mapa);
        setActasRetiradas(actas.filter((a) => a.fechaRetiro));
      })
      .catch(() => {
        setActaPorMedidor({});
        setActasRetiradas([]);
      });
  }

  useEffect(cargarDetalle, [suscriptorId]);
  useEffect(() => {
    api.actas.instaladores().then(setInstaladores).catch(() => {});
  }, []);

  function abrirAsignacion() {
    setModoFormulario("asignar");
    setAsignando(true);
    setEditandoActaId(null);
    setEditandoMedidorId(null);
    setEditandoEsRetirado(false);
    setEditandoActaCalibracionUrl(null);
    setEditandoDiametroActual(null);
    setEditandoSerialOriginal("");
    setEditandoActaFirmadaUrl(null);
    setQuitarActaCalibracion(false);
    setQuitarActaFirmada(false);
    setFormActa({
      medidorId: "",
      fechaInstalacion: "",
      instaladoPor: "",
      usuarioId: "",
      observaciones: "",
      fechaRetiro: "",
      lecturaInicial: "",
    });
    setInstaladorExtra(null);
    setFotos([]);
    setFotosExistentes([]);
    setFotosARemover([]);
    api.medidores.list({ estado: "en_bodega" }).then(setMedidoresBodega);
  }

  // Abre el formulario para corregir un medidor ya instalado. Son dos tareas distintas (ver
  // AsignarMedidorModal): "medidor" edita el aparato y su calibración; "acta" edita el registro de la
  // instalación. `acta` es la vigente del medidor o, al editar el historial, la del retiro (el medidor
  // retirado ya no está en suscriptor.medidores; sus datos salen de acta.medidor). La mayoría de
  // medidores de la carga inicial no tiene acta: ahí la fecha de instalación se precarga del propio
  // Medidor.fechaInstalacion y "Instalado por" queda vacío porque ese dato no existe en ningún lado.
  function abrirEdicion(modoNuevo: "medidor" | "acta", medidor: Medidor, acta?: ActaInstalacion) {
    setModoFormulario(modoNuevo);
    setAsignando(true);
    setEditandoActaId(acta?.id ?? null);
    setEditandoMedidorId(medidor.id);
    setEditandoEsRetirado(!!acta?.fechaRetiro);
    setEditandoActaCalibracionUrl(medidor.actaCalibracionUrl ?? null);
    setEditandoActaFirmadaUrl(acta?.actaFirmadaUrl ?? null);
    setQuitarActaCalibracion(false);
    setQuitarActaFirmada(false);
    setEditandoDiametroActual(medidor.diametroCat ? { id: medidor.diametroCat.id, valor: medidor.diametroCat.valor } : null);
    setFormActa({
      medidorId: String(medidor.id),
      fechaInstalacion: acta
        ? acta.fechaInstalacion.slice(0, 10)
        : medidor.fechaInstalacion
        ? medidor.fechaInstalacion.slice(0, 10)
        : "",
      instaladoPor: acta?.instaladoPor ?? "",
      usuarioId: acta?.usuarioId ? String(acta.usuarioId) : "",
      observaciones: acta?.observaciones ?? "",
      fechaRetiro: acta?.fechaRetiro ? acta.fechaRetiro.slice(0, 10) : "",
      lecturaInicial: medidor.lecturaInicial ?? "",
    });
    setInstaladorExtra(acta?.usuario ?? null);
    setEditandoSerialOriginal(medidor.serial ?? "");
    setFormMedidor({
      serial: medidor.serial ?? "",
      marcaId: medidor.marcaCat ? String(medidor.marcaCat.id) : "",
      modeloId: medidor.modeloCat ? String(medidor.modeloCat.id) : "",
      diametroId: medidor.diametroCat ? String(medidor.diametroCat.id) : "",
      loteId: medidor.loteId ? String(medidor.loteId) : "",
      fechaFabricacion: medidor.fechaFabricacion ? medidor.fechaFabricacion.slice(0, 10) : "",
      fechaCertificacion: medidor.fechaCertificacion ? medidor.fechaCertificacion.slice(0, 10) : "",
      certificado: medidor.certificado ?? "",
    });
    setActaCalibracionArchivo(null);
    setActaFirmadaArchivo(null);
    setFotos([]);
    setFotosExistentes(acta?.fotos ?? []);
    setFotosARemover([]);
    // Los catálogos solo hacen falta para corregir el medidor.
    if (modoNuevo === "medidor") {
      Promise.all([api.marcas.list(), api.modelos.list(), api.lotes.list()]).then(([ma, mo, lo]) => {
        setMarcas(ma);
        setModelos(mo);
        setLotes(lo);
      });
    }
  }

  function cerrarFormulario() {
    setAsignando(false);
    setModoFormulario("asignar");
    setEditandoActaId(null);
    setEditandoMedidorId(null);
    setEditandoEsRetirado(false);
    setEditandoActaCalibracionUrl(null);
    setEditandoDiametroActual(null);
    setEditandoSerialOriginal("");
    setEditandoActaFirmadaUrl(null);
    setQuitarActaCalibracion(false);
    setQuitarActaFirmada(false);
    setFormActa({
      medidorId: "",
      fechaInstalacion: "",
      instaladoPor: "",
      usuarioId: "",
      observaciones: "",
      fechaRetiro: "",
      lecturaInicial: "",
    });
    setInstaladorExtra(null);
    setFormMedidor({
      serial: "",
      marcaId: "",
      modeloId: "",
      diametroId: "",
      loteId: "",
      fechaFabricacion: "",
      fechaCertificacion: "",
      certificado: "",
    });
    setActaCalibracionArchivo(null);
    setActaFirmadaArchivo(null);
    setFotos([]);
    setFotosExistentes([]);
    setFotosARemover([]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function quitarFotoExistente(foto: string) {
    setFotosExistentes((prev) => prev.filter((f) => f !== foto));
    setFotosARemover((prev) => [...prev, foto]);
  }

  async function agregarCotitular(medidorId: number, e: React.FormEvent) {
    e.preventDefault();
    if (!nuevoCotitularNuid.trim()) return;
    setGuardandoCotitular(true);
    setErrorCotitular(null);
    try {
      await api.medidores.agregarCotitular(medidorId, nuevoCotitularNuid.trim());
      setNuevoCotitularNuid("");
      await cargarDetalle();
    } catch (err) {
      setErrorCotitular(err instanceof Error ? err.message.replace(/^Error \d+: /, "") : "Error inesperado");
    } finally {
      setGuardandoCotitular(false);
    }
  }

  function quitarCotitular(medidorId: number, cotitularSuscriptorId: number, nombre: string) {
    pedirConfirmacion(`¿Quitar a "${nombre}" como cotitular de este medidor?`, async () => {
      await api.medidores.quitarCotitular(medidorId, cotitularSuscriptorId);
      cargarDetalle();
    });
  }

  function eliminarAsignacion(medidor: Medidor) {
    const acta = actaPorMedidor[medidor.id];
    if (!acta) return;
    pedirConfirmacion(`¿Quitar el medidor "${medidor.serial ?? medidor.id}" de este suscriptor?`, async () => {
      await api.actas.remove(acta.id);
      cargarDetalle();
    });
  }

  // A diferencia de "quitar" (arriba), esto borra el acta de verdad — para corregir un error de
  // asignación sin dejar rastro en el historial. Restringido a quien tenga el permiso "actas"
  // (hoy: admin y Coordinador Operativo).
  function borrarActaDefinitivo(acta: ActaInstalacion) {
    pedirConfirmacion(
      `¿Borrar DEFINITIVAMENTE el acta del medidor "${acta.serial}"? Esto no se puede deshacer y elimina el registro del historial, no solo lo marca como retirado.`,
      async () => {
        await api.actas.borrarDefinitivo(acta.id);
        cargarDetalle();
      },
      { textoConfirmar: "Borrar definitivamente", variante: "peligro" }
    );
  }

  function onSubmitAsignacion(e: React.FormEvent) {
    e.preventDefault();
    pedirConfirmacion("¿Deseas guardar los cambios?", registrarAsignacion, { textoConfirmar: "Guardar", variante: "normal" });
  }

  async function registrarAsignacion() {
    const usuarioIdInstalador = formActa.usuarioId ? Number(formActa.usuarioId) : undefined;
    const nombreInstalador = instaladoresParaFormulario.find((u) => u.id === usuarioIdInstalador)?.nombre ?? "";
    setGuardandoActa(true);
    try {
      if (modoFormulario === "medidor" && editandoMedidorId) {
        // Corregir el aparato: sus datos de catálogo y la calibración. No toca el acta de instalación.
        await api.medidores.update(editandoMedidorId, {
          serial: formMedidor.serial.trim() || null,
          marcaId: formMedidor.marcaId ? Number(formMedidor.marcaId) : null,
          modeloId: formMedidor.modeloId ? Number(formMedidor.modeloId) : null,
          diametroId: formMedidor.diametroId ? Number(formMedidor.diametroId) : null,
          loteId: formMedidor.loteId ? Number(formMedidor.loteId) : null,
          fechaFabricacion: formMedidor.fechaFabricacion || null,
          fechaCertificacion: formMedidor.fechaCertificacion || null,
          certificado: formMedidor.certificado || null,
          lecturaInicial: formActa.lecturaInicial !== "" ? Number(formActa.lecturaInicial) : null,
        });
        // Subir uno nuevo ya reemplaza al anterior; "quitar" solo aplica si no se eligió reemplazo.
        if (actaCalibracionArchivo) {
          await api.medidores.subirActaCalibracion(editandoMedidorId, actaCalibracionArchivo);
        } else if (quitarActaCalibracion) {
          await api.medidores.quitarActaCalibracion(editandoMedidorId);
        }
      } else if (modoFormulario === "acta" && editandoMedidorId) {
        // Corregir el registro de la instalación: fecha, instalador, observaciones, fotos y acta firmada.
        if (!formActa.fechaInstalacion || !nombreInstalador) return;
        if (editandoActaId) {
          await api.actas.update(editandoActaId, {
            fechaInstalacion: formActa.fechaInstalacion,
            instaladoPor: nombreInstalador,
            usuarioId: usuarioIdInstalador,
            observaciones: formActa.observaciones || undefined,
            fotosNuevas: fotos,
            fotosARemover,
            fechaRetiro: editandoEsRetirado ? formActa.fechaRetiro || undefined : undefined,
          });
          if (actaFirmadaArchivo) {
            await api.actas.subirFirmada(editandoActaId, actaFirmadaArchivo);
          } else if (quitarActaFirmada) {
            await api.actas.quitarFirmada(editandoActaId);
          }
        } else {
          // El medidor no tenía acta: se genera ahora (documenta retroactivamente una instalación que
          // ya estaba hecha) y, si el suscriptor ya tenía el acta firmada en papel, se adjunta de una vez.
          const actaCreada = await api.actas.create({
            suscriptorId,
            medidorId: editandoMedidorId,
            fechaInstalacion: formActa.fechaInstalacion,
            instaladoPor: nombreInstalador,
            usuarioId: usuarioIdInstalador,
            observaciones: formActa.observaciones || undefined,
            fotos,
          });
          if (actaFirmadaArchivo) {
            try {
              await api.actas.subirFirmada(actaCreada.id, actaFirmadaArchivo);
            } catch (err) {
              // El acta ya existe: se cierra el formulario para que reintentar no cree un duplicado
              // (se vuelve a abrir con «Editar acta» y se adjunta el PDF ahí).
              cerrarFormulario();
              cargarDetalle();
              throw err;
            }
          }
        }
      } else {
        if (!formActa.medidorId || !formActa.fechaInstalacion || !nombreInstalador) return;
        await api.actas.create({
          suscriptorId,
          medidorId: Number(formActa.medidorId),
          fechaInstalacion: formActa.fechaInstalacion,
          instaladoPor: nombreInstalador,
          usuarioId: usuarioIdInstalador,
          observaciones: formActa.observaciones || undefined,
          fotos,
        });
      }
      cerrarFormulario();
      cargarDetalle();
    } finally {
      setGuardandoActa(false);
    }
  }

  const [errorEstado, setErrorEstado] = useState<string | null>(null);
  async function cambiarEstadoFacturacion(nuevo: string) {
    setGuardandoEstado(true);
    setErrorEstado(null);
    try {
      await api.suscriptores.actualizarEstadoFacturacion(suscriptorId, nuevo as Suscriptor["estadoFacturacion"]);
      await cargarDetalle();
    } catch (err) {
      setErrorEstado(err instanceof Error ? err.message.replace(/^Error \d+: /, "") : "Error inesperado");
    } finally {
      setGuardandoEstado(false);
    }
  }

  const [guardandoPredio, setGuardandoPredio] = useState(false);
  const [errorPredio, setErrorPredio] = useState<string | null>(null);
  const [consumoPredeterminado, setConsumoPredeterminado] = useState("0");
  const [consumoPredeterminadoAlc, setConsumoPredeterminadoAlc] = useState("0");
  useEffect(() => {
    if (suscriptor) {
      setConsumoPredeterminado(String(suscriptor.consumoPredeterminadoM3 ?? 0));
      setConsumoPredeterminadoAlc(String(suscriptor.consumoPredeterminadoAlcantarilladoM3 ?? 0));
    }
  }, [suscriptor?.id, suscriptor?.consumoPredeterminadoM3, suscriptor?.consumoPredeterminadoAlcantarilladoM3]);
  async function guardarConsumoPredeterminado() {
    if (!suscriptor) return;
    const valor = Number(consumoPredeterminado) || 0;
    if (valor === Number(suscriptor.consumoPredeterminadoM3 ?? 0)) return;
    await api.suscriptores.update(suscriptor.id, { consumoPredeterminadoM3: valor });
    await cargarDetalle();
  }
  async function guardarConsumoPredeterminadoAlc() {
    if (!suscriptor) return;
    const valor = Number(consumoPredeterminadoAlc) || 0;
    if (valor === Number(suscriptor.consumoPredeterminadoAlcantarilladoM3 ?? 0)) return;
    await api.suscriptores.update(suscriptor.id, { consumoPredeterminadoAlcantarilladoM3: valor });
    await cargarDetalle();
  }
  async function cambiarEstadoPredio(nuevo: string) {
    setGuardandoPredio(true);
    setErrorPredio(null);
    try {
      await api.suscriptores.update(suscriptorId, { estadoPredio: nuevo as Suscriptor["estadoPredio"] });
      await cargarDetalle();
    } catch (err) {
      setErrorPredio(err instanceof Error ? err.message.replace(/^Error \d+: /, "") : "Error inesperado");
    } finally {
      setGuardandoPredio(false);
    }
  }

  async function guardarUbicacion(lat: number, lng: number) {
    setGuardandoUbicacion(true);
    await api.suscriptores.update(suscriptorId, { latitud: lat, longitud: lng });
    setGuardandoUbicacion(false);
    setEditandoUbicacion(false);
    cargarDetalle();
  }

  function quitarUbicacion() {
    pedirConfirmacion("¿Quitar la marca de este predio del mapa?", async () => {
      setGuardandoUbicacion(true);
      await api.suscriptores.update(suscriptorId, { latitud: null, longitud: null });
      setGuardandoUbicacion(false);
      setEditandoUbicacion(false);
      cargarDetalle();
    });
  }

  return (
    <div
      className={`fixed inset-0 z-[2000] flex h-dvh items-center justify-center bg-black/50 p-4 ${saliendo ? "animate-fade-out" : "animate-fade-in"}`}
      onClick={cerrar}
    >
      <div
        className={`flex max-h-[90dvh] w-full max-w-2xl flex-col rounded-xl bg-white shadow-xl dark:bg-slate-900 lg:max-w-4xl xl:max-w-5xl ${saliendo ? "animate-scale-out" : "animate-scale-in"}`}
        style={{ marginTop: "env(safe-area-inset-top)", marginBottom: "env(safe-area-inset-bottom)" }}
        onClick={(e) => e.stopPropagation()}
      >
        {modalConfirmacion}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-lg font-bold">{cargando ? "Cargando..." : suscriptor?.nombre}</h2>
          <button onClick={cerrar} className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>

        {modoSoloLectura && datosGuardadosEn && (
          <div className="shrink-0 border-b border-amber-200 bg-amber-50 px-5 py-2 text-xs font-medium text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-400">
            Sin conexión — mostrando datos guardados el{" "}
            {new Date(datosGuardadosEn).toLocaleString("es-CO", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
            . La edición está deshabilitada mientras no haya conexión.
          </div>
        )}

        {!cargando && suscriptor && (
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Información general</h3>
                {(puedeEditar || puedeEditarEstado) &&
                  (editandoInfo
                    ? !puedeEditar && (
                        <button
                          type="button"
                          onClick={() => setEditandoInfo(false)}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Listo
                        </button>
                      )
                    : (
                        <button
                          onClick={abrirEdicionInfo}
                          className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Editar información
                        </button>
                      ))}
              </div>
              {empresa.integraActiva && editandoInfo && puedeEditar && (
                <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-200">
                  Estos datos se sincronizan con Integrasoft cada pocos minutos: nombre, identificación, direcciones, barrio, estrato, ruta, estado del predio, acueducto y alcantarillado. Lo que cambies aquí en esos campos se volverá a sobrescribir con lo de Integrasoft; corrígelo allá.
                </p>
              )}
              <div className="flex flex-wrap gap-4">
              <div>
                <div className="text-xs font-semibold uppercase text-slate-700 dark:text-slate-300">Estado de facturación</div>
                {puedeEditarEstado && editandoInfo ? (
                  <select
                    value={suscriptor.estadoFacturacion}
                    disabled={guardandoEstado}
                    onChange={(e) => cambiarEstadoFacturacion(e.target.value)}
                    className="mt-1 rounded-full border-0 px-2.5 py-1 text-xs font-medium"
                    style={{
                      backgroundColor: ESTADO_FACTURACION_HEX[suscriptor.estadoFacturacion].bg,
                      color: ESTADO_FACTURACION_HEX[suscriptor.estadoFacturacion].text,
                    }}
                  >
                    {Object.entries(ESTADO_FACTURACION_LABELS).map(([valor, label]) => (
                      <option
                        key={valor}
                        value={valor}
                        style={{ backgroundColor: ESTADO_FACTURACION_HEX[valor].bg, color: ESTADO_FACTURACION_HEX[valor].text }}
                      >
                        {label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span
                    className="mt-1 inline-block rounded-full px-2.5 py-1 text-xs font-medium"
                    style={{
                      backgroundColor: ESTADO_FACTURACION_HEX[suscriptor.estadoFacturacion].bg,
                      color: ESTADO_FACTURACION_HEX[suscriptor.estadoFacturacion].text,
                    }}
                  >
                    {ESTADO_FACTURACION_LABELS[suscriptor.estadoFacturacion]}
                  </span>
                )}
                {errorEstado && <p className="mt-1 max-w-xs text-xs text-red-600 dark:text-red-400">{errorEstado}</p>}
              </div>
              <div>
                <div className="text-xs font-semibold uppercase text-slate-700 dark:text-slate-300">Estado del predio</div>
                {puedeEditar && editandoInfo ? (
                  <select
                    value={suscriptor.estadoPredio}
                    disabled={guardandoPredio}
                    onChange={(e) => cambiarEstadoPredio(e.target.value)}
                    className="mt-1 rounded-full border-0 px-2.5 py-1 text-xs font-medium"
                    style={{
                      backgroundColor: ESTADO_PREDIO_HEX[suscriptor.estadoPredio].bg,
                      color: ESTADO_PREDIO_HEX[suscriptor.estadoPredio].text,
                    }}
                  >
                    {Object.entries(ESTADO_PREDIO_LABELS).map(([valor, label]) => (
                      <option
                        key={valor}
                        value={valor}
                        style={{ backgroundColor: ESTADO_PREDIO_HEX[valor].bg, color: ESTADO_PREDIO_HEX[valor].text }}
                      >
                        {label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span
                    className="mt-1 inline-block rounded-full px-2.5 py-1 text-xs font-medium"
                    style={{
                      backgroundColor: ESTADO_PREDIO_HEX[suscriptor.estadoPredio].bg,
                      color: ESTADO_PREDIO_HEX[suscriptor.estadoPredio].text,
                    }}
                  >
                    {ESTADO_PREDIO_LABELS[suscriptor.estadoPredio]}
                  </span>
                )}
                {errorPredio && <p className="mt-1 max-w-xs text-xs text-red-600 dark:text-red-400">{errorPredio}</p>}
              </div>
              <div>
                <div className="text-xs font-semibold uppercase text-slate-700 dark:text-slate-300">Uso (SUI)</div>
                {/* No es un campo que se elija a mano: se deriva siempre del estrato, para que
                    nunca quede desincronizado (estratos 1-6 = residencial, el resto = no residencial). */}
                <span className="mt-1 inline-block rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {/^[1-6]$/.test(suscriptor.estratoCat?.codigo ?? "") ? "Residencial" : "No residencial"}
                </span>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase text-slate-700 dark:text-slate-300">Servicios</div>
                <div className="mt-1 flex gap-3 text-xs">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={suscriptor.tieneAcueducto ?? true}
                      disabled={!(puedeEditar && editandoInfo)}
                      onChange={async (e) => {
                        await api.suscriptores.update(suscriptor.id, { tieneAcueducto: e.target.checked });
                        await cargarDetalle();
                      }}
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    Acueducto
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={suscriptor.tieneAlcantarillado ?? true}
                      disabled={!(puedeEditar && editandoInfo)}
                      onChange={async (e) => {
                        await api.suscriptores.update(suscriptor.id, { tieneAlcantarillado: e.target.checked });
                        await cargarDetalle();
                      }}
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    Alcantarillado
                  </label>
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase text-slate-700 dark:text-slate-300">
                  Consumo predeterminado (sin medidor)
                </div>
                {/* Solo aplica mientras no factura por medición real: si ya tiene lectura de
                    medidor, su consumo lo da la lectura, no un valor fijo — no se deja editar.
                    Acueducto y alcantarillado son independientes porque a veces son empresas
                    distintas, cada una con su propio promedio de referencia. */}
                {suscriptor.estadoFacturacion === "facturando" ? (
                  <span
                    className="mt-1 inline-block text-xs text-slate-400 dark:text-slate-500"
                    title="Factura por medición: su consumo lo da la lectura del medidor"
                  >
                    N/A (factura por lectura real)
                  </span>
                ) : (
                  <div className="mt-1 flex flex-wrap gap-3">
                    <label className="flex items-center gap-1 text-xs">
                      <span className="text-slate-500 dark:text-slate-400">Acueducto</span>
                      {puedeEditar && editandoInfo ? (
                        <input
                          type="number"
                          min={0}
                          value={consumoPredeterminado}
                          onChange={(e) => setConsumoPredeterminado(e.target.value)}
                          onBlur={guardarConsumoPredeterminado}
                          className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      ) : (
                        <span className="text-slate-700 dark:text-slate-300">{suscriptor.consumoPredeterminadoM3 ?? 0}</span>
                      )}
                      <span className="text-slate-400">m³/mes</span>
                    </label>
                    <label className="flex items-center gap-1 text-xs">
                      <span className="text-slate-500 dark:text-slate-400">Alcantarillado</span>
                      {puedeEditar && editandoInfo ? (
                        <input
                          type="number"
                          min={0}
                          value={consumoPredeterminadoAlc}
                          onChange={(e) => setConsumoPredeterminadoAlc(e.target.value)}
                          onBlur={guardarConsumoPredeterminadoAlc}
                          className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      ) : (
                        <span className="text-slate-700 dark:text-slate-300">
                          {suscriptor.consumoPredeterminadoAlcantarilladoM3 ?? 0}
                        </span>
                      )}
                      <span className="text-slate-400">m³/mes</span>
                    </label>
                  </div>
                )}
              </div>
              </div>

              {editandoInfo && puedeEditar ? (
              <form onSubmit={onSubmitInfo} className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-800">
                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Nombre
                  <input
                    value={formInfo.nombre}
                    onChange={(e) => setFormInfo({ ...formInfo, nombre: e.target.value })}
                    className={inputClass}
                    required
                  />
                </label>
                {/* UNA sola grilla de 4 columnas para campos cortos + direcciones (Dirección y
                    Dirección comercial ocupan 2 cada una): así sus bordes quedan alineados con
                    los de la fila de arriba en vez de ser dos grillas independientes que no
                    comparten los mismos límites de columna. */}
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Identificación
                    <input
                      value={formInfo.identificacion}
                      onChange={(e) => setFormInfo({ ...formInfo, identificacion: e.target.value })}
                      className={inputClass}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Ruta
                    <input
                      value={formInfo.ruta}
                      onChange={(e) => setFormInfo({ ...formInfo, ruta: e.target.value })}
                      className={inputClass}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Barrio
                    <select
                      value={formInfo.barrioId}
                      onChange={(e) => setFormInfo({ ...formInfo, barrioId: e.target.value })}
                      className={inputClass}
                    >
                      <option value="">Sin barrio</option>
                      {barriosCatalogo.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.nombre}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Estrato
                    <select
                      value={formInfo.estratoId}
                      onChange={(e) => setFormInfo({ ...formInfo, estratoId: e.target.value })}
                      className={inputClass}
                    >
                      <option value="">Sin estrato</option>
                      {estratosCatalogo.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.codigo} — {e.etiqueta}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="col-span-2 flex flex-col gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Dirección
                    <input
                      value={formInfo.direccion}
                      onChange={(e) => setFormInfo({ ...formInfo, direccion: e.target.value })}
                      className={inputClass}
                    />
                  </label>
                  <label className="col-span-2 flex flex-col gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Dirección comercial
                    <input
                      value={formInfo.direccionComercial}
                      onChange={(e) => setFormInfo({ ...formInfo, direccionComercial: e.target.value })}
                      className={inputClass}
                    />
                  </label>
                </div>

                <div className="mt-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                  <div className="mb-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                    Identificación catastral (reporte SUI)
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      NPN 20 dígitos
                      <input
                        value={formInfo.numeroPredialNacional20}
                        onChange={(e) => setFormInfo({ ...formInfo, numeroPredialNacional20: e.target.value })}
                        maxLength={20}
                        pattern="\d{20}"
                        title="Debe tener exactamente 20 dígitos"
                        className={inputClass}
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      NPN 30 dígitos
                      <input
                        value={formInfo.numeroPredialNacional}
                        onChange={(e) => setFormInfo({ ...formInfo, numeroPredialNacional: e.target.value })}
                        maxLength={30}
                        pattern="\d{30}"
                        title="Debe tener exactamente 30 dígitos"
                        className={inputClass}
                      />
                    </label>
                  </div>
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditandoInfo(false)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={guardandoInfo}
                    className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-500 disabled:opacity-50"
                  >
                    {guardandoInfo ? "Guardando..." : "Guardar cambios"}
                  </button>
                </div>
              </form>
            ) : (
              <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-800">
                {/* flex-wrap en vez de grid: cada campo ocupa solo el ancho que necesita su
                    contenido (con un mínimo razonable) y salta de línea solo cuando ya no cabe.
                    Con una grilla de columnas fijas, un valor corto (ej. "1/2\"") deja un hueco
                    vacío hasta el borde de su columna aunque el campo de al lado sí lo necesite;
                    flex-wrap no tiene ese problema porque no reserva ancho de más. */}
                <div className="flex flex-wrap gap-x-8 gap-y-4 text-sm">
                  <div className="min-w-[90px]">
                    <div className="text-xs font-semibold uppercase text-slate-700 dark:text-slate-300">NUID</div>
                    <div className="break-words">{suscriptor.codigo}</div>
                  </div>
                  <div className="min-w-[90px]">
                    <div className="text-xs font-semibold uppercase text-slate-700 dark:text-slate-300">Ruta</div>
                    <div className="break-words">{suscriptor.ruta ?? "-"}</div>
                  </div>
                  <div className="min-w-[110px]">
                    <div className="text-xs font-semibold uppercase text-slate-700 dark:text-slate-300">Identificación</div>
                    <div className="break-words">{suscriptor.identificacion ?? "-"}</div>
                  </div>
                  <div className="min-w-[110px]">
                    <div className="text-xs font-semibold uppercase text-slate-700 dark:text-slate-300">Estrato</div>
                    <div className="break-words">
                      {suscriptor.estratoCat ? `${suscriptor.estratoCat.codigo} — ${suscriptor.estratoCat.etiqueta}` : "-"}
                    </div>
                  </div>
                  <div className="min-w-[110px]">
                    <div className="text-xs font-semibold uppercase text-slate-700 dark:text-slate-300">Barrio</div>
                    <div className="break-words">{suscriptor.barrioCat?.nombre ?? "-"}</div>
                  </div>
                  <div className="min-w-[160px] flex-1 basis-[220px]">
                    <div className="text-xs font-semibold uppercase text-slate-700 dark:text-slate-300">Dirección</div>
                    <div className="break-words">{suscriptor.direccion ?? "-"}</div>
                  </div>
                  {suscriptor.direccionComercial && (
                    <div className="min-w-[160px] flex-1 basis-[220px]">
                      <div className="text-xs font-semibold uppercase text-slate-700 dark:text-slate-300">Dirección comercial</div>
                      <div className="break-words">{suscriptor.direccionComercial}</div>
                    </div>
                  )}
                  {suscriptor.fechaAlta && (
                    <div className="min-w-[110px]">
                      <div className="text-xs font-semibold uppercase text-slate-700 dark:text-slate-300">Fecha de alta</div>
                      <div className="break-words">{fmtFecha(suscriptor.fechaAlta)}</div>
                    </div>
                  )}
                </div>
              </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between">
                <button
                  onClick={() => setMapaAbierto((v) => !v)}
                  className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200"
                >
                  <MapPin className="h-4 w-4 text-brand-500" />
                  Ubicación
                  {mapaAbierto ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  {!mapaAbierto && (
                    <span className="text-xs font-normal text-slate-600 dark:text-slate-500">
                      ({suscriptor.latitud != null ? "ya tiene punto marcado" : "sin marcar"})
                    </span>
                  )}
                </button>
                {mapaAbierto && !editandoUbicacion && puedeEditar && (
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => setEditandoUbicacion(true)}
                      className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
                    >
                      {suscriptor.latitud != null ? "Cambiar ubicación" : "Fijar ubicación"}
                    </button>
                    {suscriptor.latitud != null && (
                      <button
                        onClick={quitarUbicacion}
                        className="text-xs font-medium text-red-500 hover:underline"
                      >
                        Quitar marca
                      </button>
                    )}
                  </div>
                )}
              </div>

              {mapaAbierto &&
                (editandoUbicacion ? (
                  <div className="mt-2">
                    <p className="mb-2 text-xs text-slate-700 dark:text-slate-400">
                      {guardandoUbicacion ? "Guardando..." : "Haz clic en el mapa para marcar el predio."}
                    </p>
                    <MapaPredios
                      editable
                      onPick={guardarUbicacion}
                      puntoSeleccionado={
                        suscriptor.latitud != null && suscriptor.longitud != null
                          ? [suscriptor.latitud, suscriptor.longitud]
                          : null
                      }
                      centro={
                        suscriptor.latitud != null && suscriptor.longitud != null
                          ? [suscriptor.latitud, suscriptor.longitud]
                          : undefined
                      }
                      className="h-64"
                    />
                  </div>
                ) : suscriptor.latitud != null && suscriptor.longitud != null ? (
                  <div className="mt-2">
                    <MapaPredios
                      suscriptores={[suscriptor]}
                      centro={[suscriptor.latitud, suscriptor.longitud]}
                      zoom={16}
                      className="h-64"
                    />
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-slate-700 dark:text-slate-400">
                    Este suscriptor aún no tiene ubicación.
                  </p>
                ))}
            </div>

            {suscriptor.cotitularDe && (
              <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-700/50 dark:bg-amber-900/20">
                <Users className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <div>
                  <p className="font-medium text-amber-800 dark:text-amber-300">
                    Medidor compartido (acometida multiusuario)
                  </p>
                  <p className="text-amber-700 dark:text-amber-400">
                    Este suscriptor comparte el medidor de{" "}
                    <button
                      type="button"
                      onClick={() => setVerPrincipalId(suscriptor.cotitularDe!.medidor.suscriptor.id)}
                      className="font-bold underline decoration-dotted hover:text-amber-900 dark:hover:text-amber-200"
                    >
                      {suscriptor.cotitularDe.medidor.suscriptor.nombre} (NUID{" "}
                      {suscriptor.cotitularDe.medidor.suscriptor.codigo})
                    </button>
                    {suscriptor.cotitularDe.medidor.cotitulares.length > 0 && (
                      <>
                        {" "}
                        junto con{" "}
                        {suscriptor.cotitularDe.medidor.cotitulares
                          .filter((c) => c.suscriptorId !== suscriptor.id)
                          .map((c) => `${c.suscriptor.nombre} (NUID ${c.suscriptor.codigo})`)
                          .join(", ")}
                      </>
                    )}
                    . El consumo mostrado abajo ya está dividido en{" "}
                    {1 + suscriptor.cotitularDe.medidor.cotitulares.length} partes iguales.
                  </p>
                </div>
              </div>
            )}

            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                  <Gauge className="h-4 w-4 text-brand-500" />
                  Medidores
                </h3>
                {puedeAsignarMedidor && !asignando && suscriptor.estadoPredio !== "inactivo" && (
                  <button
                    onClick={abrirAsignacion}
                    className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
                  >
                    {(suscriptor.medidores ?? []).some((m) => m.activo)
                      ? "+ Reemplazar medidor"
                      : "+ Asignar medidor"}
                  </button>
                )}
                {puedeAsignarMedidor && !asignando && suscriptor.estadoPredio === "inactivo" && (
                  <span className="text-xs text-slate-600 dark:text-slate-400">Predio inactivo: no puede tener medidor</span>
                )}
              </div>

              {asignando && puedeAsignarMedidor && (
                <AsignarMedidorModal
                  modo={modoFormulario}
                  editandoMedidorId={editandoMedidorId}
                  editandoEsRetirado={editandoEsRetirado}
                  editandoActaId={editandoActaId}
                  editandoActaCalibracionUrl={editandoActaCalibracionUrl}
                  editandoActaFirmadaUrl={editandoActaFirmadaUrl}
                  editandoDiametroActual={editandoDiametroActual}
                  serialOriginal={editandoSerialOriginal}
                  formMedidor={formMedidor}
                  setFormMedidor={setFormMedidor}
                  formActa={formActa}
                  setFormActa={setFormActa}
                  marcas={marcas}
                  modelos={modelos}
                  lotes={lotes}
                  medidoresBodega={medidoresBodega}
                  instaladores={instaladoresParaFormulario}
                  fotos={fotos}
                  setFotos={setFotos}
                  fotosExistentes={fotosExistentes}
                  quitarFotoExistente={quitarFotoExistente}
                  fileInputRef={fileInputRef}
                  actaCalibracionArchivo={actaCalibracionArchivo}
                  setActaCalibracionArchivo={setActaCalibracionArchivo}
                  quitarActaCalibracion={quitarActaCalibracion}
                  setQuitarActaCalibracion={setQuitarActaCalibracion}
                  actaFirmadaArchivo={actaFirmadaArchivo}
                  setActaFirmadaArchivo={setActaFirmadaArchivo}
                  quitarActaFirmada={quitarActaFirmada}
                  setQuitarActaFirmada={setQuitarActaFirmada}
                  guardandoActa={guardandoActa}
                  onSubmit={onSubmitAsignacion}
                  onClose={cerrarFormulario}
                />
              )}

              <div className="space-y-3">
                {[...(suscriptor.medidores ?? [])]
                  .sort((a, b) => Number(b.activo) - Number(a.activo))
                  .map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-lg border p-3 text-sm ${
                      m.activo
                        ? "border-slate-200 dark:border-slate-800"
                        : "border-slate-200 bg-slate-50 opacity-70 dark:border-slate-800 dark:bg-slate-800/30"
                    }`}
                  >
                    <div className="mb-2 flex items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          m.activo
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400"
                            : "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-400"
                        }`}
                      >
                        {m.activo ? "Instalado actualmente" : "Reemplazado"}
                      </span>
                    </div>
                    {/* flex-wrap: cada campo pesa lo que necesita su contenido (mismo criterio
                        que la sección de arriba) — un valor tan corto como el diámetro no deja
                        un hueco de columna vacío. */}
                    <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
                      <div className="min-w-[80px]">
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Tipo</div>
                        <div className="break-words">{tipoLabel(m.tipo)}</div>
                      </div>
                      <div className="min-w-[90px]">
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Marca</div>
                        <div className="break-words">{m.marcaCat?.nombre ?? "-"}</div>
                      </div>
                      <div className="min-w-[130px]">
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Modelo</div>
                        <div className="break-words">{m.modeloCat?.nombre ?? "-"}</div>
                      </div>
                      <div className="min-w-[70px]">
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Diámetro</div>
                        <div className="break-words">{m.diametroCat?.valor ?? "-"}</div>
                      </div>
                      <div className="min-w-[100px]">
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Serial</div>
                        <div className="break-words">{m.serial ?? "-"}</div>
                      </div>
                      <div className="min-w-[130px]">
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Fecha de instalación</div>
                        <div className="break-words">{fmtFecha(m.fechaInstalacion)}</div>
                      </div>
                      <div className="min-w-[130px]">
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Fecha de fabricación</div>
                        <div className="break-words">{fmtFecha(m.fechaFabricacion)}</div>
                      </div>
                      <div className="min-w-[130px]">
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Fecha de calibración</div>
                        <div className="break-words">{fmtFecha(m.fechaCertificacion)}</div>
                      </div>
                      <div className="min-w-[100px]">
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">N° certificado</div>
                        <div className="break-words">{m.certificado ?? "-"}</div>
                      </div>
                      <div className="min-w-[130px]">
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Acta de calibración</div>
                        <div className="break-words">
                          {m.actaCalibracionUrl ? (
                            <a href={urlFoto(m.actaCalibracionUrl)} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline dark:text-brand-400">
                              Ver PDF
                            </a>
                          ) : (
                            "-"
                          )}
                        </div>
                      </div>
                      <div className="min-w-[130px]">
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Acta de instalación</div>
                        <div className="break-words">
                          {actaPorMedidor[m.id]?.actaFirmadaUrl ? (
                            <a href={urlFoto(actaPorMedidor[m.id].actaFirmadaUrl!)} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline dark:text-brand-400">
                              Ver PDF firmado
                            </a>
                          ) : (
                            <span className="text-amber-700 dark:text-amber-400">{actaPorMedidor[m.id] ? "Sin firmar" : "Sin acta"}</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      {puedeAsignarMedidor && (
                        <button
                          onClick={() => abrirEdicion("medidor", m, actaPorMedidor[m.id])}
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-brand-600 dark:text-slate-400"
                          title="Serial, marca, modelo, calibración y su acta de calibración"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Editar medidor
                        </button>
                      )}
                      {puedeAsignarMedidor && (
                        <button
                          onClick={() => abrirEdicion("acta", m, actaPorMedidor[m.id])}
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-brand-600 dark:text-slate-400"
                          title="Fecha, instalador, acta firmada y fotos de la instalación"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          {actaPorMedidor[m.id] ? "Editar acta" : "Registrar acta"}
                        </button>
                      )}
                      {puedeAsignarMedidor && actaPorMedidor[m.id] && (
                        <button
                          onClick={() => eliminarAsignacion(m)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-red-600 dark:text-slate-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Quitar
                        </button>
                      )}
                      {usuario?.permisos?.includes("actas_avanzado") && actaPorMedidor[m.id] && (
                        <button
                          onClick={() => borrarActaDefinitivo(actaPorMedidor[m.id])}
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-red-600 dark:text-slate-400"
                          title="Corrige un error de asignación: borra el acta sin dejarla en el historial"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Borrar definitivamente
                        </button>
                      )}
                    </div>
                    {m.activo && m.suscriptorId === suscriptor.id && (
                      <div className="mt-3 border-t border-slate-200 pt-2 dark:border-slate-800">
                        <div className="mb-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                          Vivienda multiusuario (varios NUID, un solo medidor)
                        </div>
                        {(m.cotitulares ?? []).length > 0 && (
                          <ul className="mb-2 space-y-1">
                            {m.cotitulares!.map((c) => (
                              <li key={c.suscriptor.id} className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-400">
                                <span>
                                  {c.suscriptor.nombre} (NUID {c.suscriptor.codigo})
                                </span>
                                {puedeGestionarCotitulares && (
                                  <button
                                    onClick={() => quitarCotitular(m.id, c.suscriptor.id, c.suscriptor.nombre)}
                                    className="text-slate-500 hover:text-red-600 dark:text-slate-400"
                                    title="Quitar cotitular"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                        {puedeGestionarCotitulares && (medidorCotitularAbierto === m.id ? (
                          <form onSubmit={(e) => agregarCotitular(m.id, e)} className="flex items-center gap-2">
                            <input
                              autoFocus
                              placeholder="NUID del apartamento/cotitular"
                              value={nuevoCotitularNuid}
                              onChange={(e) => setNuevoCotitularNuid(e.target.value)}
                              className="flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs focus:border-brand-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                            />
                            <button
                              type="submit"
                              disabled={guardandoCotitular}
                              className="rounded-lg bg-brand-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-brand-500 disabled:opacity-50"
                            >
                              Agregar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setMedidorCotitularAbierto(null);
                                setErrorCotitular(null);
                              }}
                              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                            >
                              Cancelar
                            </button>
                          </form>
                        ) : (
                          <button
                            onClick={() => setMedidorCotitularAbierto(m.id)}
                            className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
                          >
                            + Agregar cotitular por NUID
                          </button>
                        ))}
                        {errorCotitular && medidorCotitularAbierto === m.id && (
                          <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errorCotitular}</p>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                {(suscriptor.medidores ?? []).length === 0 && (
                  <p className="text-sm text-slate-700 dark:text-slate-400">Este suscriptor no tiene medidores.</p>
                )}
              </div>

              {actasRetiradas.length > 0 && (
                <div className="mt-4">
                  <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                    Historial de medidores retirados
                  </h3>
                  <div className="space-y-2">
                    {actasRetiradas.map((a) => (
                      <div
                        key={a.id}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-800 dark:bg-slate-800/30"
                      >
                        <div>
                          Serial <strong>{a.serial}</strong> — instalado el {fmtFecha(a.fechaInstalacion)}, retirado
                          el {fmtFecha(a.fechaRetiro)}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          Instalado por: {a.usuario?.nombre ?? a.instaladoPor} ·{" "}
                          {a.actaFirmadaUrl ? (
                            <a href={urlFoto(a.actaFirmadaUrl)} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline dark:text-brand-400">
                              Ver acta firmada
                            </a>
                          ) : (
                            "Acta sin firmar"
                          )}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-3">
                          {a.medidor && puedeAsignarMedidor && (
                            <button
                              type="button"
                              onClick={() => abrirEdicion("acta", a.medidor!, a)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-brand-600 dark:text-slate-400"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              Editar acta
                            </button>
                          )}
                          {a.medidor && puedeAsignarMedidor && (
                            <button
                              type="button"
                              onClick={() => abrirEdicion("medidor", a.medidor!, a)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-brand-600 dark:text-slate-400"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Editar medidor
                            </button>
                          )}
                          {usuario?.permisos?.includes("actas_avanzado") && (
                            <button
                              type="button"
                              onClick={() => borrarActaDefinitivo(a)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-red-600 dark:text-slate-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Borrar definitivamente
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Historial de consumo mensual (m³){suscriptor.cotitularDe && " — ya dividido"}
                </h3>
                {historicoFiltrado.some((h) => !h.sinLectura) && (
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Promedio:{" "}
                    <strong className="text-slate-700 dark:text-slate-200">
                      {(
                        historicoFiltrado.filter((h) => !h.sinLectura).reduce((acc, h) => acc + h.consumo, 0) /
                        historicoFiltrado.filter((h) => !h.sinLectura).length
                      ).toLocaleString("es-CO", { maximumFractionDigits: 1 })}{" "}
                      m³
                    </strong>
                  </span>
                )}
              </div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg border border-slate-200 p-0.5 dark:border-slate-700">
                  {([6, 12, "todo"] as const).map((r) => (
                    <button
                      key={r}
                      onClick={() => setRangoGrafico(r)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                        rangoGrafico === r
                          ? "bg-[#00487f] text-white"
                          : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700"
                      }`}
                    >
                      {r === "todo" ? "Todo" : `${r} meses`}
                    </button>
                  ))}
                </div>
                <button
                  onClick={descargarInformePdf}
                  disabled={descargandoInforme}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  {descargandoInforme ? "Generando..." : "Descargar informe PDF"}
                </button>
              </div>
              {errorInforme && (
                <p className="mb-2 text-xs text-red-600 dark:text-red-400">{errorInforme}</p>
              )}
              {historicoFiltrado.length > 0 ? (
                <>
                  <ResponsiveContainer width="100%" height={260}>
                    <BarChart data={historicoFiltrado}>
                      <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} opacity={0.3} />
                      <XAxis dataKey="periodo" stroke={GRID_STROKE} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                      <YAxis stroke={GRID_STROKE} tick={{ fill: "#94a3b8", fontSize: 12 }} />
                      <Tooltip
                        cursor={false}
                        contentStyle={{ background: "#1e293b", border: "none", color: "#e2e8f0" }}
                        labelStyle={{ color: "#94a3b8" }}
                        itemStyle={{ color: "#e2e8f0" }}
                        formatter={(v: number, _n, p) =>
                          p.payload.sinLectura
                            ? [p.payload.motivo ? `Sin lectura — ${p.payload.motivo}` : "Sin lectura registrada", ""]
                            : [v, "Consumo"]
                        }
                      />
                      {historicoFiltrado.some((h) => !h.sinLectura) && (
                        <ReferenceLine
                          y={
                            historicoFiltrado.filter((h) => !h.sinLectura).reduce((acc, h) => acc + h.consumo, 0) /
                            historicoFiltrado.filter((h) => !h.sinLectura).length
                          }
                          stroke="#fb923c"
                          strokeDasharray="4 4"
                          label={{ value: "Promedio", position: "insideTopRight", fill: "#fb923c", fontSize: 11 }}
                        />
                      )}
                      <Bar dataKey="consumo" radius={[4, 4, 0, 0]} minPointSize={6}>
                        {historicoFiltrado.map((h) => (
                          <Cell
                            key={h.periodo}
                            fill={h.sinLectura ? "#f87171" : "#00487f"}
                            fillOpacity={barraHover && barraHover !== h.periodo ? 0.55 : 1}
                            stroke={barraHover === h.periodo ? "#fff" : "none"}
                            strokeWidth={2}
                            cursor={!h.sinLectura && h.lecturaId ? "pointer" : "default"}
                            onMouseEnter={() => setBarraHover(h.periodo)}
                            onMouseLeave={() => setBarraHover(null)}
                            onClick={() => !h.sinLectura && h.lecturaId && setLecturaDetalle(h)}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                  {historicoFiltrado.some((h) => h.sinLectura) && (
                    <div className="mt-2 space-y-1 rounded-lg border border-red-200 bg-red-50 p-2 dark:border-red-500/30 dark:bg-red-500/10">
                      {historicoFiltrado
                        .filter((h) => h.sinLectura)
                        .map((h) => (
                          <button
                            key={h.periodo}
                            onClick={() => setGapAbierto(h)}
                            className="flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left text-xs text-red-600 hover:bg-red-100 dark:text-red-400 dark:hover:bg-red-500/20"
                          >
                            <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm bg-red-400" />
                            <strong>{h.periodo}</strong> — sin lectura{h.motivo ? `: ${h.motivo}` : " (sin motivo registrado)"}
                          </button>
                        ))}
                    </div>
                  )}
                </>
              ) : (
                <p className="text-sm text-slate-700 dark:text-slate-400">Sin lecturas registradas todavía.</p>
              )}
            </div>

            {usuario?.permisos?.includes("historial") && (
              <HistorialSeccion entidad="suscriptor" entidadId={suscriptor.id} />
            )}
          </div>
        )}
      </div>

      {gapAbierto && suscriptor && gapAbierto.medidorId && (
        <LecturaModal
          fila={{
            medidorId: gapAbierto.medidorId,
            suscriptor,
            lecturaAnteriorValor: null,
            lectura: null,
            novedad: gapAbierto.novedadId
              ? { id: gapAbierto.novedadId, motivo: gapAbierto.motivo ?? "", fotos: gapAbierto.fotos ?? [] }
              : null,
          } as LecturaPendiente}
          periodo={gapAbierto.periodo}
          onClose={() => setGapAbierto(null)}
          onCambio={cargarDetalle}
        />
      )}

      {lecturaDetalle && (
        <LecturaDetalleModal
          periodo={lecturaDetalle.periodo}
          valorLectura={lecturaDetalle.valorLectura ?? null}
          consumo={lecturaDetalle.consumo}
          fotoUrl={lecturaDetalle.fotoUrl ?? null}
          latitud={lecturaDetalle.latitud ?? null}
          longitud={lecturaDetalle.longitud ?? null}
          fechaRegistro={lecturaDetalle.fechaRegistro ?? null}
          capturadoPor={lecturaDetalle.capturadoPor ?? null}
          observaciones={lecturaDetalle.observaciones ?? null}
          consumoTotalMedidor={lecturaDetalle.consumoTotalMedidor ?? null}
          nIntegrantes={lecturaDetalle.nIntegrantes ?? null}
          onClose={() => setLecturaDetalle(null)}
        />
      )}

      {verPrincipalId && (
        <SuscriptorDetailModal suscriptorId={verPrincipalId} onClose={() => setVerPrincipalId(null)} />
      )}
    </div>
  );
}
