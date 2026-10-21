import { useState } from "react";
import { FlaskConical } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import DashboardCalidadAgua from "../components/calidadAgua/DashboardCalidadAgua";
import MuestrasCalidadTab from "../components/calidadAgua/MuestrasCalidadTab";
import SuiCalidadTab from "../components/calidadAgua/SuiCalidadTab";
import PuntosConfigCalidadTab from "../components/calidadAgua/PuntosConfigCalidadTab";

const TABS = [
  { id: "dashboard", label: "Dashboard" },
  { id: "muestras", label: "Muestras" },
  { id: "sui", label: "Archivo SUI" },
  { id: "puntos", label: "Puntos y configuración" },
] as const;
type TabId = (typeof TABS)[number]["id"];

// Calidad del agua de la red de distribución (Res. 2115 de 2007): muestras que toma la Secretaría de
// Salud y analiza el Laboratorio de Salud Pública, IRCA mensual y el archivo que se reporta al SUI.
export default function CalidadAguaPage() {
  const { usuario } = useAuth();
  // calidad_agua_ver: consultar, dashboard e informes. calidad_agua_avanzado: cargar/editar muestras,
  // puntos, configuración y generar el archivo del SUI.
  const puedeEditar = usuario?.permisos?.includes("calidad_agua_avanzado") ?? false;
  const [tab, setTab] = useState<TabId>("dashboard");
  const [suiInicial, setSuiInicial] = useState<{ anio: number; mes: number } | null>(null);

  return (
    <div>
      <h1 className="mb-3 flex items-center gap-2 text-xl font-bold sm:mb-5 sm:text-2xl">
        <FlaskConical className="h-6 w-6 text-brand-500" />
        Calidad de Agua
      </h1>

      <div role="tablist" className="mb-4 flex gap-2 overflow-x-auto border-b border-slate-200 dark:border-slate-800 sm:mb-6">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${
              tab === t.id
                ? "border-brand-500 text-brand-600"
                : "border-transparent text-slate-700 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "dashboard" && (
        <DashboardCalidadAgua
          onGenerarCsv={(anio, mes) => {
            setSuiInicial({ anio, mes });
            setTab("sui");
          }}
        />
      )}
      {tab === "muestras" && <MuestrasCalidadTab puedeEditar={puedeEditar} onCambio={() => {}} />}
      {tab === "sui" && <SuiCalidadTab puedeGenerar={puedeEditar} inicial={suiInicial} onGenerado={() => {}} />}
      {tab === "puntos" && <PuntosConfigCalidadTab puedeEditar={puedeEditar} />}
    </div>
  );
}
