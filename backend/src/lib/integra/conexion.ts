import sql from "mssql";
import type { PredioIntegra } from "./mapeo.js";

// Lectura de los predios desde el SQL Server de Integrasoft (ControlBlue), que corre en el mismo
// servidor que Docker. Se conecta con un usuario de SOLO LECTURA (fluvi_lectura) que solo puede hacer
// SELECT sobre T_PREDIOS y T_ASENTAMIENTOS: Fluvi nunca escribe en Integrasoft. Las credenciales
// llegan por variables de entorno (.env → docker-compose.prod.yml); sin ellas la integración queda
// desactivada y Fluvi funciona igual que antes.
//
// Se abre una conexión por corrida y se cierra al terminar (una vez cada pocos minutos): no hay un
// pool permanente que se quede colgado si Integrasoft se reinicia. Con tiempos límite cortos para que
// un Integrasoft caído nunca deje trabada a Fluvi, y con NOLOCK para no bloquear su facturación.

export function integraConfigurada(): boolean {
  return !!(process.env.INTEGRA_SQL_HOST && process.env.INTEGRA_SQL_USER && process.env.INTEGRA_SQL_PASSWORD);
}

function configuracion(): sql.config {
  return {
    server: process.env.INTEGRA_SQL_HOST!,
    port: Number(process.env.INTEGRA_SQL_PORT || 1433),
    database: process.env.INTEGRA_SQL_DB || "ACBUM_CONTROLB",
    user: process.env.INTEGRA_SQL_USER!,
    password: process.env.INTEGRA_SQL_PASSWORD!,
    // El SQL Server local usa un certificado propio (no firmado por una entidad): se confía en él
    // porque la conexión es a este mismo servidor, por la red interna de Docker.
    options: { encrypt: true, trustServerCertificate: true },
    connectionTimeout: 8_000,
    requestTimeout: 20_000,
    pool: { max: 1, min: 0 },
  };
}

// Una fila por predio. NUID_PREDIOS es el `codigo` del suscriptor en Fluvi; el barrio sale de
// T_ASENTAMIENTOS (BARRIOID_PREDIOS) y la ruta es el CÓDIGO ALTERNO del predio.
const CONSULTA = `
  SELECT CAST(p.NUID_PREDIOS AS varchar(30))         AS nuid,
         p.NOMTER_PREDIOS                              AS nombre,
         p.NOIDEN_PREDIOS                              AS identificacion,
         p.DIRECCIONCATASTRAL_PREDIOS                  AS direccionCatastral,
         p.DIRECCIONCOMERCIAL_PREDIOS                  AS direccionComercial,
         a.NOMBRE_ASENTAMIENTOS                        AS barrio,
         CAST(p.CODESTRATO_PREDIOS AS varchar(10))     AS codEstrato,
         p.ESTADO_PREDIOS                              AS activo,
         p.SERVACUEDUCTO                               AS servAcueducto,
         p.SERVALCANTARILLADO                          AS servAlcantarillado,
         p.CODIGOALTERNO_PREDIOS                       AS codigoAlterno,
         CONVERT(varchar(10), p.FECHACREA_PREDIOS, 23) AS fechaCreacion
  FROM dbo.T_PREDIOS p WITH (NOLOCK)
  LEFT JOIN dbo.T_ASENTAMIENTOS a WITH (NOLOCK) ON a.ASENTAMIENTOSID_ASENTAMIENTOS = p.BARRIOID_PREDIOS
  WHERE p.NUID_PREDIOS IS NOT NULL
`;

interface FilaSql {
  nuid: string | null;
  nombre: string | null;
  identificacion: string | null;
  direccionCatastral: string | null;
  direccionComercial: string | null;
  barrio: string | null;
  codEstrato: string | null;
  activo: boolean | null;
  servAcueducto: boolean | null;
  servAlcantarillado: boolean | null;
  codigoAlterno: string | null;
  fechaCreacion: string | null; // «AAAA-MM-DD» (CONVERT estilo 23): el día tal como está en Integrasoft, sin zonas horarias
}

export function filaAPredio(f: FilaSql): PredioIntegra {
  return {
    nuid: f.nuid ?? "",
    nombre: f.nombre ?? "",
    identificacion: f.identificacion ?? "",
    direccionCatastral: f.direccionCatastral ?? "",
    direccionComercial: f.direccionComercial ?? "",
    barrio: f.barrio ?? "",
    codEstrato: f.codEstrato ?? "",
    activo: !!f.activo,
    servAcueducto: !!f.servAcueducto,
    servAlcantarillado: !!f.servAlcantarillado,
    codigoAlterno: f.codigoAlterno ?? "",
    fechaCreacion: f.fechaCreacion && /^\d{4}-\d{2}-\d{2}$/.test(f.fechaCreacion) ? f.fechaCreacion : null,
  };
}

export async function leerPrediosIntegra(): Promise<PredioIntegra[]> {
  if (!integraConfigurada()) throw new Error("La conexión con Integrasoft no está configurada (faltan las variables INTEGRA_SQL_*)");
  const pool = new sql.ConnectionPool(configuracion());
  try {
    await pool.connect();
    const resultado = await pool.request().query<FilaSql>(CONSULTA);
    return resultado.recordset.map(filaAPredio);
  } finally {
    await pool.close().catch(() => {});
  }
}
