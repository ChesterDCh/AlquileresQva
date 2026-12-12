import 'dotenv/config';
import { app } from './app';
import { startStatusReporter } from './lib/statusReporter';

const port = Number(process.env.PORT || 4000);

app.listen(port, () => {
  console.log(`🚀 AlquileresQva API escuchando en http://localhost:${port}`);
  console.log(`   Health: http://localhost:${port}/health`);

  if (process.env.STATUS_REPORTS_ENABLED === 'true') {
    startStatusReporter();
  } else {
    console.log('📲 WhatsApp activo solo para: nueva solicitud, aprobación, ocupado y soporte.');
  }
});
