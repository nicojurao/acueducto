import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, Camera, RotateCw, Check, Zap, ZapOff, ArrowUp, ScanLine, Loader2 } from "lucide-react";
import { comprimirImagen } from "../lib/comprimirImagen";
import { rotarImagen, siguienteGiro } from "../lib/rotarImagen";

// Silueta de un medidor encima de la cámara (foto de la lectura): carátula redonda y la ventanita de
// los números, con «Arriba» marcado, para que el lector gire el celular hasta que los números queden
// derechos (muchas fotos llegaban de lado o al revés). Es solo una ayuda: la foto se guarda completa,
// sin recortar. Todos los medidores del acueducto son redondos con la ventana de números horizontal.
// También queda encima de la foto ya tomada (modo "foto"), para cuadrarla con «Girar».
function GuiaMedidor({ modo }: { modo: "camara" | "foto" }) {
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
      <div
        className="relative aspect-square rounded-full border-[3px] border-dashed border-white/90"
        style={{ width: "min(78vw, 56vh)", boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.35)" }}
      >
        <div className="absolute left-1/2 top-[26%] h-[17%] w-[62%] -translate-x-1/2 rounded-md border-[3px] border-amber-300" />
        <span className="absolute left-1/2 top-[13%] -translate-x-1/2 whitespace-nowrap rounded bg-black/55 px-1.5 py-0.5 text-xs font-semibold text-white">
          Números aquí, derechos
        </span>
        <span className="absolute bottom-[8%] left-1/2 flex -translate-x-1/2 flex-col items-center rounded bg-black/55 px-1.5 py-0.5 text-xs font-semibold text-white">
          <ArrowUp className="h-5 w-5" />
          Arriba
        </span>
      </div>
      <p className="absolute bottom-3 left-1/2 w-[92%] max-w-sm -translate-x-1/2 rounded-lg bg-black/60 px-3 py-1.5 text-center text-xs text-white">
        {modo === "camara"
          ? "Gira el celular hasta que los números del medidor queden derechos dentro del recuadro amarillo."
          : "¿Quedó de lado o al revés? Toca «Girar» hasta que los números queden derechos en el recuadro amarillo."}
      </p>
    </div>
  );
}

// Cámara integrada en la página (getUserMedia) en vez de abrir la app nativa de Cámara.
// Evita que el navegador quede en segundo plano al capturar: en varios celulares (Xiaomi/MIUI
// en particular) el sistema mata la pestaña por ahorro de batería mientras la app de Cámara
// está al frente, y al volver se pierde la lectura que se estaba capturando.
// guia="medidor" dibuja la silueta del medidor (solo para la foto de la lectura).
export default function CamaraModal({
  onCapturar,
  onCancelar,
  guia,
}: {
  onCapturar: (file: File) => void;
  onCancelar: () => void;
  guia?: "medidor";
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [foto, setFoto] = useState<{ blob: Blob; url: string } | null>(null);
  // Foto tal como salió de la cámara: «Girar» siempre parte de esta (ver lib/rotarImagen.ts).
  const [original, setOriginal] = useState<Blob | null>(null);
  const [giro, setGiro] = useState(0);
  const [girando, setGirando] = useState(false);
  const [guiaVisible, setGuiaVisible] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // El flash (linterna trasera) solo está disponible en algunos navegadores/dispositivos
  // (Chrome/Android sí, Safari/iOS no lo expone a la web) — el botón solo aparece si el
  // track de video anuncia esa capacidad.
  const [torchDisponible, setTorchDisponible] = useState(false);
  const [torchActivo, setTorchActivo] = useState(false);

  useEffect(() => {
    let activo = true;
    navigator.mediaDevices
      // Antes se pedía 4K "ideal" pensando en fotos nítidas, pero eso hace que el navegador
      // negocie un modo de sensor pesado para el STREAM DE PREVIEW (video en vivo), volviéndolo
      // lento/con lag — y es esfuerzo desperdiciado: ImageCapture.takePhoto() (más abajo) toma
      // la foto fija a la resolución completa del sensor de todos modos, INDEPENDIENTE de la
      // resolución del preview. Y como además comprimimos a máx. 2000px después de capturar,
      // pedir un preview liviano (1080p) no le quita nada de calidad a la foto final.
      .getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      })
      .then((stream) => {
        if (!activo) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;

        const track = stream.getVideoTracks()[0];
        const capacidades = track?.getCapabilities?.() as MediaTrackCapabilities & { torch?: boolean };
        if (capacidades?.torch) setTorchDisponible(true);
      })
      .catch(() => setError("No se pudo acceder a la cámara. Revisa los permisos del navegador."));

    return () => {
      activo = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const nuevo = !torchActivo;
    try {
      await track.applyConstraints({ advanced: [{ torch: nuevo } as MediaTrackConstraintSet] });
      setTorchActivo(nuevo);
    } catch {
      // el dispositivo anunció la capacidad pero falló al aplicarla; se ignora en silencio
    }
  }

  async function capturar() {
    const track = streamRef.current?.getVideoTracks()[0];

    // ImageCapture.takePhoto() usa el pipeline de foto fija de la cámara (resolución completa
    // del sensor), no el stream de video de preview — da mucha mejor calidad cuando el
    // navegador la soporta (Chrome/Android sí; Firefox/Safari no, ahí se usa el respaldo).
    if (track && "ImageCapture" in window) {
      try {
        const imageCapture = new (window as any).ImageCapture(track);
        const blob: Blob = await imageCapture.takePhoto();
        // La foto fija del sensor puede venir en varios MB (resolución completa, sin comprimir
        // de más); se recomprime en el navegador antes de mostrarla/subirla.
        mostrarCapturada(await comprimirImagen(blob));
        return;
      } catch {
        // sigue con el respaldo de canvas
      }
    }

    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      async (blob) => {
        if (!blob) return;
        mostrarCapturada(await comprimirImagen(blob));
      },
      "image/jpeg",
      0.92
    );
  }

  function mostrarCapturada(blob: Blob) {
    setOriginal(blob);
    setGiro(0);
    setFoto({ blob, url: URL.createObjectURL(blob) });
  }

  async function girar() {
    if (!original || girando) return;
    const nuevo = siguienteGiro(giro);
    setGirando(true);
    try {
      const girada = await rotarImagen(original, nuevo);
      if (foto) URL.revokeObjectURL(foto.url);
      setFoto({ blob: girada, url: URL.createObjectURL(girada) });
      setGiro(nuevo);
    } catch {
      // el navegador no pudo girarla: se deja como estaba
    } finally {
      setGirando(false);
    }
  }

  function reintentar() {
    if (foto) URL.revokeObjectURL(foto.url);
    setFoto(null);
    setOriginal(null);
    setGiro(0);
  }

  function usarFoto() {
    if (!foto) return;
    onCapturar(new File([foto.blob], `lectura-${Date.now()}.jpg`, { type: "image/jpeg" }));
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex flex-col bg-black"
      style={{ paddingTop: "env(safe-area-inset-top)" }}
      // React burbujea los eventos según el árbol de componentes, no el DOM real: aunque este
      // modal se monta en document.body vía portal, sin esto los clics igual llegarían al
      // backdrop del LecturaModal que lo abrió y lo cerrarían de inmediato.
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex shrink-0 items-center justify-between px-4 py-3">
        <span className="text-sm font-medium text-white">Foto del medidor</span>
        <div className="flex items-center gap-1">
          {guia === "medidor" && !error && (
            <button
              onClick={() => setGuiaVisible((v) => !v)}
              title={guiaVisible ? "Ocultar la guía" : "Mostrar la guía"}
              className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium hover:bg-white/10 ${
                guiaVisible ? "text-amber-300" : "text-white"
              }`}
            >
              <ScanLine className="h-5 w-5" />
              Guía
            </button>
          )}
          {torchDisponible && !foto && (
            <button
              onClick={toggleTorch}
              title={torchActivo ? "Apagar flash" : "Encender flash"}
              className={`rounded-lg p-1.5 text-white hover:bg-white/10 ${torchActivo ? "text-amber-400" : ""}`}
            >
              {torchActivo ? <Zap className="h-5 w-5" /> : <ZapOff className="h-5 w-5" />}
            </button>
          )}
          <button onClick={onCancelar} className="rounded-lg p-1.5 text-white hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        {error ? (
          <p className="px-6 text-center text-sm text-red-300">{error}</p>
        ) : foto ? (
          <img src={foto.url} alt="Foto capturada" className="max-h-full max-w-full object-contain" />
        ) : (
          <video ref={videoRef} autoPlay playsInline muted className="max-h-full max-w-full object-contain" />
        )}
        {guia === "medidor" && guiaVisible && !error && <GuiaMedidor modo={foto ? "foto" : "camara"} />}
      </div>

      <div className="flex shrink-0 items-center justify-center gap-6 px-4 py-6">
        {foto ? (
          <>
            <button
              onClick={reintentar}
              className="flex flex-col items-center gap-1 text-xs font-medium text-white"
            >
              {/* Ícono de cámara, no de flecha circular: con «Girar» al lado se confundían. */}
              <span className="flex h-12 w-12 items-center justify-center rounded-full border border-white/40">
                <Camera className="h-5 w-5" />
              </span>
              Tomar otra
            </button>
            <button
              onClick={girar}
              disabled={girando}
              title="Girar la foto 90° (si quedó de lado o al revés)"
              className="flex flex-col items-center gap-1 text-xs font-medium text-white disabled:opacity-60"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full border border-white/40">
                {girando ? <Loader2 className="h-5 w-5 animate-spin" /> : <RotateCw className="h-5 w-5" />}
              </span>
              Girar
            </button>
            <button
              onClick={usarFoto}
              disabled={girando}
              className="flex flex-col items-center gap-1 text-xs font-medium text-white"
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500">
                <Check className="h-6 w-6" />
              </span>
              Usar foto
            </button>
          </>
        ) : (
          <button
            onClick={capturar}
            disabled={!!error}
            className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-white disabled:opacity-40"
          >
            <Camera className="h-6 w-6 text-white" />
          </button>
        )}
      </div>
    </div>,
    document.body
  );
}
