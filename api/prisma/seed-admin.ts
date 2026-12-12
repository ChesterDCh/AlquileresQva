import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

/** Crea o actualiza la cuenta administrador del panel de control. */
async function main() {
  const password = process.env.ADMIN_PASSWORD || 'Admin27*';
  const email = process.env.ADMIN_EMAIL || 'admin@alquileresqva.com';
  const phone = process.env.ADMIN_PHONE || '63179491';
  const hashed = await bcrypt.hash(password, 10);

  const admin = await prisma.user.upsert({
    where: { id: 'user-admin' },
    update: {
      password: hashed,
      name: 'administrador',
      email,
      nick: 'admin',
      role: 'ADMIN',
      phone,
      phoneNormalized: phone.replace(/\D/g, ''),
      whatsappPhone: phone.replace(/\D/g, ''),
    },
    create: {
      id: 'user-admin',
      password: hashed,
      name: 'administrador',
      email,
      nick: 'admin',
      role: 'ADMIN',
      phone,
      phoneNormalized: phone.replace(/\D/g, ''),
      whatsappPhone: phone.replace(/\D/g, ''),
    },
  });

  console.log(`✅ Administrador listo: ${admin.nick} · ${admin.email} · rol ${admin.role}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
