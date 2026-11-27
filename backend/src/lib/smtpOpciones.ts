// Opciones de conexión SMTP para nodemailer a partir de la configuración de Empresa. Separado de
// correo.ts para poder probarlo sin base de datos.
//
// Puertos:
//   - 465: TLS implícito (la conexión nace cifrada). Típico de cPanel/Zimbra.
//   - cualquier otro (587, 2525 de los servicios de envío como Brevo/SMTP2GO/Mailgun, 25): empieza sin
//     cifrar y sube a TLS con STARTTLS. `requireTLS` hace que, si el servidor no ofrece STARTTLS, el
//     envío falle en vez de mandar la clave y el correo sin cifrar.
// Antes solo 587 usaba STARTTLS y cualquier otro puerto intentaba TLS implícito: el 2525 fallaba.
// El 2525 importa porque el proveedor de internet de ACBUM bloquea 465 y 587 salientes (2026-11).
//
// Los tiempos límite evitan que un servidor que no responde deje la petición colgada minutos.

export interface ConfigSmtp {
  smtpHost: string;
  smtpPort: number | null;
  smtpUser: string;
  smtpPass: string;
}

export function opcionesTransporteSmtp(c: ConfigSmtp) {
  const port = c.smtpPort || 465;
  const tlsImplicito = port === 465;
  return {
    host: c.smtpHost,
    port,
    secure: tlsImplicito,
    requireTLS: !tlsImplicito,
    auth: { user: c.smtpUser, pass: c.smtpPass },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  };
}
