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
  // De dónde sale la cifra de suscriptores (por la fecha de alta de cada uno).
  fechas: {
    // Primera fecha de alta registrada (AAAA-MM-DD); antes de ella no hay historial. null = ningún suscriptor tiene fecha.
    primeraAlta: string | null;
    // Abastecidos sin fecha de alta: ya existían desde la carga inicial y se cuentan en todos los meses.
    sinFechaAlta: number;
    // Abastecidos que se hicieron suscriptores en este mismo mes.
    altasDelMes: number;
    // El mes es anterior a la primera alta registrada: la cifra es la de los que ya existían en la carga inicial.
    sinHistorial: boolean;
  };
}

export const informesSuiApi = {
  continuidad: (anio: number, mes: number) => request<ContinuidadSui>(`/api/informes-sui/continuidad?anio=${anio}&mes=${mes}`),
  descargarContinuidad: (anio: number, mes: number) =>
    descargarArchivo(
      `/api/informes-sui/continuidad/excel?anio=${anio}&mes=${mes}`,
      `informe_sui_51_continuidad_${anio}-${String(mes).padStart(2, "0")}.xlsx`
    ),
  // Varios meses en un Excel (una fila por mes). `desde` y `hasta` en «AAAA-MM».
  descargarContinuidadRango: (desde: string, hasta: string) =>
    descargarArchivo(
      `/api/informes-sui/continuidad/rango/excel?desde=${desde}&hasta=${hasta}`,
      `informe_sui_51_continuidad_${desde}_a_${hasta}.xlsx`
    ),
  // El XML que se carga en la plataforma del SUI. `instancia` es el número que da el SUI para ese mes.
  descargarContinuidadXml: (anio: number, mes: number, instancia: string) =>
    descargarArchivo(
      `/api/informes-sui/continuidad/xml?anio=${anio}&mes=${mes}&instancia=${encodeURIComponent(instancia)}`,
      `p_tac_continuidadOfertaAcueducto${instancia}${anio}.xml`
    ),
};
