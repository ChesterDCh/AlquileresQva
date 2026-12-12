import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

/**
 * Crea o actualiza únicamente el usuario de acceso al panel de control.
 * No siembra propiedades ni datos demo: se puede ejecutar en producción.
 */
async function main() {
  const password = process.env.GESTOR_PASSWORD || 'Corredor27*';
  const email = process.env.GESTOR_EMAIL || 'yestermandc@gmail.com';
  const phone = process.env.GESTOR_PHONE || '63179490';
  const hashed = await bcrypt.hash(password, 10);

  const gestor = await prisma.user.upsert({
    where: { id: 'user-gestor' },
    update: {
      password: hashed,
      name: 'Gestor AlquileresQva',
      email,
      nick: 'gestor',
      role: 'GESTOR',
      phone,
      phoneNormalized: phone.replace(/\D/g, ''),
      whatsappPhone: phone.replace(/\D/g, ''),
    },
    create: {
      id: 'user-gestor',
      password: hashed,
      name: 'Gestor AlquileresQva',
      email,
      nick: 'gestor',
      role: 'GESTOR',
      phone,
      phoneNormalized: phone.replace(/\D/g, ''),
      whatsappPhone: phone.replace(/\D/g, ''),
    },
  });

  console.log(
    `✅ Gestor listo: ${gestor.nick} · ${gestor.email} · ${gestor.phone} · rol ${gestor.role}`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
