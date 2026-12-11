import { request, descargarArchivo } from "../core.js";

// Informes que se reportan al SUI, calculados con los datos de Fluvi (backend/src/routes/comercial/informesSui.ts).

export interface FilaEstratoInforme {
  codigo: string;
  etiqueta: string;
  uso: "residencial" | "no_residencial";
  cantidad: number;
}

export interface SuspensionDelMes {
  id: number;
  fecha: string; // AAAA-MM-DD
  tipo: number;
  tipoNombre: string;
  horas: number;
  afectados: number;
  barrios: string[];
}

// Informe 51: Continuidad en la oferta del servicio de acueducto.
export interface ContinuidadSui {
  anio: number;
  mes: number; // 1 a 12
  nombreMes: string;
  mesTerminado: boolean;
  horasMes: number;
  horasSuspension: number;
  horasAbastecidas: number;
  // Las suspensiones del mes suman más horas que el mes (hay algún dato mal).
  excedido: boolean;
  suspensiones: SuspensionDelMes[];
  abastecidos: {
    residenciales: number;
    noResidenciales: number;
    // Abastecidos sin estrato: no se cuentan ni como residenciales ni como no residenciales.
    sinEstrato: number;
    porEstrato: FilaEstratoInforme[];
  };
}

export const informesSuiApi = {
  continuidad: (anio: number, mes: number) => request<ContinuidadSui>(`/api/informes-sui/continuidad?anio=${anio}&mes=${mes}`),
  descargarContinuidad: (anio: number, mes: number) =>
    descargarArchivo(
      `/api/informes-sui/continuidad/excel?anio=${anio}&mes=${mes}`,
      `informe_sui_51_continuidad_${anio}-${String(mes).padStart(2, "0")}.xlsx`
    ),
};
