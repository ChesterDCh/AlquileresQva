import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const password = await bcrypt.hash('ArrenDemo27*', 10);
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
  console.log('Arrendador vacacional listo: vacacional@demo.com / ArrenDemo27*');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
