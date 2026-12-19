import 'dotenv/config';
import { prisma } from './prisma';
import { formatMoney, sendWhatsApp, whatsappEnabled } from './notifier';

const minutes = Math.max(1, Number(process.env.STATUS_INTERVAL_MINUTES || 20));
const intervalMs = minutes * 60_000;

const shortDate = (date: Date) =>
  new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date);

const typeLabel = (type: string) => (type === 'HOUSE' ? 'Casa' : 'Apartamento');

const rentalLabels: Record<string, string> = {
  HOURLY: 'Por hora',
  DAILY: 'Por días',
  MONTHS: 'Por meses',
  INDEFINITE: 'Tiempo indefinido',
};

const landlordLabels: Record<string, string> = {
  DIVISA: 'Arrendador Divisa',
  MONEDA_NACIONAL: 'Arrendador Moneda Nacional',
  VACACIONAL: 'Arrendador Vacacional',
};

async function report(): Promise<void> {
  if (!whatsappEnabled) return;
  try {
    const [users, properties, pending, approved, rejected, favorites] = await Promise.all([
      prisma.user.count(),
      prisma.property.count(),
      prisma.application.count({ where: { status: 'PENDING' } }),
      prisma.application.count({ where: { status: 'APPROVED' } }),
      prisma.application.count({ where: { status: 'REJECTED' } }),
      prisma.favorite.count(),
    ]);

    await sendWhatsApp(
      `📊 *Estado de AlquileresQva* (${shortDate(new Date())})\n` +
      `👥 Usuarios: ${users}\n` +
      `🏠 Propiedades publicadas: ${properties}\n` +
      `📨 Solicitudes: ${pending} pendientes · ${approved} aprobadas · ${rejected} rechazadas\n` +
      `❤️ Favoritos: ${favorites}\n` +
      `🟢 API activa en http://localhost:4000`,
    );

    const pendings = await prisma.application.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      take: 10,
      include: {
        property: {
          select: {
            title: true,
            description: true,
            type: true,
            rentalType: true,
            landlordType: true,
            currency: true,
            price: true,
            city: true,
            address: true,
            bedrooms: true,
            bathrooms: true,
            area: true,
            available: true,
            owner: { select: { name: true, email: true, phone: true } },
          },
        },
        tenant: { select: { name: true, email: true, phone: true } },
      },
    });

    for (const application of pendings) {
      const property = application.property;
      await sendWhatsApp(
        `⏳ *Solicitud pendiente* · ${shortDate(application.createdAt)}\n` +
        `👤 Inquilino: ${application.tenant.name}\n` +
        `Correo: ${application.tenant.email}\n` +
        `Teléfono: ${application.tenant.phone || 'No indicado'}\n\n` +
        `💬 *Por qué le interesa:*\n${application.message}\n\n` +
        `🏠 *Datos de la propiedad*\n` +
        `Título: ${property.title}\n` +
        `Tipo: ${typeLabel(property.type)}\n` +
        `Tipo de renta: ${rentalLabels[property.rentalType] || property.rentalType}\n` +
        `${landlordLabels[property.landlordType] || property.landlordType}\n` +
        `Precio de alquiler: ${formatMoney(property.price, property.currency)}\n` +
        `Provincia: ${property.city}, ${property.address}\n` +
        `Cuartos: ${property.bedrooms}\n` +
        `Disponible: ${property.available ? 'Sí' : 'No'}\n` +
        `Arrendador: ${property.owner.name} (${property.owner.email || property.owner.phone || 'sin correo'})\n` +
        `Teléfono arrendador: ${property.owner.phone || 'No indicado'}\n` +
        `Descripción: ${property.description}\n\n` +
        `Fecha de mudanza: ${application.moveInDate ? shortDate(application.moveInDate) : 'No indicada'}\n` +
        `Estado: PENDIENTE`,
      );
    }

    if (pending > pendings.length) {
      await sendWhatsApp(`⏳ Y ${pending - pendings.length} solicitudes pendientes más.`);
    }
  } catch (error) {
    console.warn('[StatusReporter] Error al generar el reporte:', (error as Error).message);
  }
}

export function startStatusReporter(): void {
  console.log(
    whatsappEnabled
      ? `📲 Reportes de estado cada ${minutes} minuto(s) por WhatsApp.`
      : `🔕 Reportes periódicos desactivados (STATUS_REPORTS_ENABLED=false).`,
  );
  const initial = setTimeout(() => { void report(); }, 20_000);
  initial.unref?.();
  const timer = setInterval(() => { void report(); }, intervalMs);
  timer.unref?.();
}
