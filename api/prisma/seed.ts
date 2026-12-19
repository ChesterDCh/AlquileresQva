import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

/**
 * Semilla mínima: solo cuentas de demostración.
 * La web arranca sin publicaciones; las crean los usuarios desde la APK.
 */
async function main() {
  const password = await bcrypt.hash('ArrenDemo27*', 10);

  await prisma.user.upsert({
    where: { id: 'user-owner' },
    update: {
      password,
      name: 'Arrendador Demo',
      email: 'arrendador@demo.com',
      nick: 'arrendador_demo',
      role: 'ARRENDADOR',
      landlordType: 'DIVISA',
      phone: '55 1234 5678',
      phoneNormalized: '5512345678',
      identityCard: '12345678901',
    },
    create: {
      id: 'user-owner',
      name: 'Arrendador Demo',
      email: 'arrendador@demo.com',
      nick: 'arrendador_demo',
      role: 'ARRENDADOR',
      landlordType: 'DIVISA',
      password,
      phone: '55 1234 5678',
      phoneNormalized: '5512345678',
      identityCard: '12345678901',
    },
  });

  await prisma.user.upsert({
    where: { id: 'user-tenant' },
    update: {
      password,
      name: 'Carlos Inquilino',
      email: 'inquilino@demo.com',
      nick: 'inquilino',
      role: 'INQUILINO',
      landlordType: null,
      phone: '55 9876 5432',
      phoneNormalized: '5598765432',
      identityCard: '34567890123',
    },
    create: {
      id: 'user-tenant',
      name: 'Carlos Inquilino',
      email: 'inquilino@demo.com',
      nick: 'inquilino',
      role: 'INQUILINO',
      landlordType: null,
      password,
      phone: '55 9876 5432',
      phoneNormalized: '5598765432',
      identityCard: '34567890123',
    },
  });

  // Arrendador vacacional: casas en la playa o con piscina.
  await prisma.user.upsert({
    where: { id: 'user-vacation' },
    update: {
      password,
      name: 'Arrendador Vacacional',
      email: 'vacacional@demo.com',
      nick: 'vacacional',
      role: 'ARRENDADOR',
      landlordType: 'VACACIONAL',
      phone: '55 2468 1357',
      phoneNormalized: '5524681357',
      identityCard: '45678901234',
    },
    create: {
      id: 'user-vacation',
      name: 'Arrendador Vacacional',
      email: 'vacacional@demo.com',
      nick: 'vacacional',
      role: 'ARRENDADOR',
      landlordType: 'VACACIONAL',
      password,
      phone: '55 2468 1357',
      phoneNormalized: '5524681357',
      identityCard: '45678901234',
    },
  });

  const gestorPassword = await bcrypt.hash('Corredor27*', 10);  await prisma.user.upsert({
    where: { id: 'user-gestor' },
    update: {
      password: gestorPassword,
      name: 'Gestor AlquileresQva',
      email: 'yestermandc@gmail.com',
      nick: 'gestor',
      role: 'GESTOR',
      phone: '63179490',
      phoneNormalized: '63179490',
      whatsappPhone: '63179490',
    },
    create: {
      id: 'user-gestor',
      name: 'Gestor AlquileresQva',
      email: 'yestermandc@gmail.com',
      nick: 'gestor',
      role: 'GESTOR',
      password: gestorPassword,
      phone: '63179490',
      phoneNormalized: '63179490',
      whatsappPhone: '63179490',
    },
  });

  console.log('✅ Base de datos lista: 4 usuarios demo, sin publicaciones.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
