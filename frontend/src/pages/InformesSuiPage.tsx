import { useState } from "react";
import { FileBarChart } from "lucide-react";
import InformeContinuidad from "../components/informesSui/InformeContinuidad";

// Sección «Informes SUI»: los informes que se reportan al SUI, calculados con los datos de Fluvi. Cada informe
// es una pestaña; para agregar otro, se suma una entrada aquí y su componente en components/informesSui/.
const INFORMES = [{ id: "51", etiqueta: "51 · Continuidad del servicio", Componente: InformeContinuidad }] as const;

export default function InformesSuiPage() {
  const [activo, setActivo] = useState<(typeof INFORMES)[number]["id"]>(INFORMES[0].id);
  const informe = INFORMES.find((i) => i.id === activo) ?? INFORMES[0];

  return (
    <div>
      <h1 className="mb-3 flex items-center gap-2 text-xl font-bold sm:mb-5 sm:text-2xl">
        <FileBarChart className="h-6 w-6 text-brand-500" />
        Informes SUI
      </h1>

      <div className="mb-4 flex gap-2 overflow-x-auto border-b border-slate-200 dark:border-slate-800 sm:mb-6">
        {INFORMES.map((i) => (
          <button
            key={i.id}
            onClick={() => setActivo(i.id)}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${
              activo === i.id
                ? "border-brand-500 text-brand-600"
                : "border-transparent text-slate-700 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            {i.etiqueta}
          </button>
        ))}
      </div>

      <informe.Componente />
    </div>
  );
}
