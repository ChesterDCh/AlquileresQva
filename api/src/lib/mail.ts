import nodemailer from 'nodemailer';

export interface RecoveryEmailInput {
  to: string;
  userName: string;
  password: string;
}

/** El envío queda habilitado cuando hay host, usuario y contraseña SMTP. */
export function emailConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

/** Envía la contraseña generada al correo de la cuenta recuperada. */
export async function sendRecoveryPasswordEmail(input: RecoveryEmailInput): Promise<void> {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) {
    throw new Error('El correo no está configurado en el servidor');
  }

  const transporter = nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user, pass },
  });

  const from = process.env.SMTP_FROM || user;
  const safeName = input.userName || 'usuario';

  await transporter.sendMail({
    from,
    to: input.to,
    subject: 'Recuperación de tu cuenta de AlquileresQva',
    text:
      `Hola ${safeName}:\n\n` +
      'Recibimos y aprobamos una solicitud de recuperación para tu cuenta.\n' +
      `Tu nueva contraseña es: ${input.password}\n\n` +
      'Entra con tu correo, teléfono, nick o carnet y cámbiala después de iniciar sesión.\n' +
      'Si no fuiste tú quien solicitó esta recuperación, contacta al soporte técnico.\n\n' +
      'AlquileresQva',
    html:
      `<p>Hola <strong>${safeName}</strong>:</p>` +
      '<p>Recibimos y aprobamos una solicitud de recuperación para tu cuenta.</p>' +
      `<p>Tu nueva contraseña es: <strong>${input.password}</strong></p>` +
      '<p>Entra con tu correo, teléfono, nick o carnet y cámbiala después de iniciar sesión.</p>' +
      '<p>Si no fuiste tú quien solicitó esta recuperación, contacta al soporte técnico.</p>' +
      '<p>AlquileresQva</p>',
  });
}
