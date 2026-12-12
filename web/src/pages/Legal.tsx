import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';

type Kind = 'aviso-legal' | 'privacidad' | 'condiciones';

interface Section {
  title: string;
  paragraphs: string[];
  bullets?: string[];
}

const documents: Record<Kind, { eyebrow: string; title: string; intro: string; sections: Section[] }> = {
  'aviso-legal': {
    eyebrow: 'Información general',
    title: 'Aviso Legal',
    intro: 'Datos de identificación y condiciones generales de este sitio web.',
    sections: [
      {
        title: 'Titular del sitio',
        paragraphs: [
          'AlquileresQva es un servicio de intermediación que permite publicar y buscar alquileres de vivienda en Cuba. La utilización del sitio implica que aceptas este aviso y el resto de las condiciones publicadas.',
        ],
      },
      {
        title: 'Uso del sitio',
        paragraphs: [
          'Debes usar el sitio conforme a la ley, la moral y el orden público. Queda prohibido emplearlo para fines ilícitos, enviar información falsa o perjudicar a otros usuarios.',
        ],
      },
      {
        title: 'Responsabilidad por los contenidos',
        paragraphs: [
          'Los anuncios, precios, fotos y mensajes los publican los propios usuarios. El sitio no verifica presencialmente cada propiedad y no garantiza la veracidad, exactitud o disponibilidad de lo publicado. Tampoco garantiza un funcionamiento ininterrumpido del servicio.',
        ],
      },
      {
        title: 'Propiedad intelectual',
        paragraphs: [
          'El diseño, los textos, las imágenes y el código de esta web están protegidos. No se permite copiarlos, reproducirlos ni explotarlos con fines comerciales sin autorización.',
        ],
      },
      {
        title: 'Enlaces y cambios',
        paragraphs: [
          'Los enlaces a otros sitios se ofrecen solo como referencia y sus condiciones son ajenas a este servicio. Podemos actualizar este aviso; la versión publicada es la vigente.',
        ],
      },
    ],
  },
  privacidad: {
    eyebrow: 'Tus datos',
    title: 'Política de Privacidad',
    intro: 'Qué datos recogemos, para qué los usamos y qué derechos tienes.',
    sections: [
      {
        title: 'Responsable del tratamiento',
        paragraphs: [
          'AlquileresQva es responsable de los datos personales que facilitas al registrarte, publicar una propiedad o enviar un reporte a soporte.',
        ],
      },
      {
        title: 'Datos que recogemos',
        paragraphs: [
          'Nombre, correo electrónico (opcional), teléfono, nick, carnet de identidad y la foto de tu documento. También guardamos los mensajes de solicitud y los reportes enviados desde la página de soporte.',
        ],
        bullets: [
          'Registro y verificación de identidad.',
          'Publicación de propiedades y gestión de solicitudes.',
          'Envío de avisos por WhatsApp sobre el estado de las solicitudes.',
          'Atención de reportes de fallos o violación de derechos.',
        ],
      },
      {
        title: 'Conservación y destinatarios',
        paragraphs: [
          'Los datos se conservan mientras la cuenta esté activa y durante el tiempo necesario para cumplir obligaciones legales. No los cedemos a terceros sin informarte, salvo obligación legal o proveedores indispensables como el alojamiento y el servicio de notificaciones.',
        ],
      },
      {
        title: 'Tus derechos',
        paragraphs: [
          'Puedes solicitar acceso, rectificación, supresión, limitación, oposición o portabilidad de tus datos escribiendo desde la página de soporte. Podremos pedir un documento que acredite tu identidad antes de atender la solicitud.',
        ],
      },
      {
        title: 'Seguridad',
        paragraphs: [
          'Las contraseñas se guardan cifradas y las fotos de documentos se almacenan en un servidor protegido. El acceso a la web debe realizarse preferiblemente mediante HTTPS.',
        ],
      },
    ],
  },
  condiciones: {
    eyebrow: 'Reglas de uso',
    title: 'Condiciones de uso',
    intro: 'Normas para publicar propiedades, enviar solicitudes y relacionarse en la plataforma.',
    sections: [
      {
        title: 'Objeto del servicio',
        paragraphs: [
          'Este sitio pone en contacto a arrendadores e inquilinos para que publiquen alquileres y envíen solicitudes. No interviene en el pago, la firma del contrato ni la entrega de la propiedad: esos acuerdos se realizan directamente entre las partes.',
        ],
      },
      {
        title: 'Uso permitido',
        paragraphs: [
          'Debes proporcionar datos veraces, usar documentos válidos y respetar a los demás usuarios. El incumplimiento de estas condiciones puede motivar la suspensión o eliminación de la cuenta.',
        ],
      },
      {
        title: 'Publicaciones',
        paragraphs: [
          'Quien publica responde por el precio, la ubicación, las fotos y la disponibilidad de su propiedad. Podemos retirar anuncios falsos, duplicados, mal ubicados o contrarios a la ley.',
        ],
        bullets: [
          'No se permiten anuncios discriminatorios, obscenos, políticos ni de actividades ilícitas.',
          'No se permiten precios ficticios ni palabras clave sin relación con la propiedad.',
          'El teléfono y el correo deben indicarse solo en los campos previstos para ello.',
        ],
      },
      {
        title: 'Solicitudes y acuerdos entre usuarios',
        paragraphs: [
          'El inquilino responde por el contenido de su solicitud y el arrendador decide libremente si la acepta. Toda negociación, pago o contrato posterior es competencia exclusiva de ambos. Ni este sitio ni otras plataformas responden por incumplimientos, fraudes o daños derivados de ese contacto directo.',
        ],
      },
      {
        title: 'Modificaciones',
        paragraphs: [
          'Podemos ajustar estas condiciones para adecuarlas a la legislación vigente o al funcionamiento del servicio. La versión publicada en este sitio es la aplicable en cada momento.',
        ],
      },
    ],
  },
};

export function Legal({ kind }: { kind: Kind }) {
  const doc = documents[kind];

  return (
    <div className="container section legal-page">
      <div className="legal-warning">
        <div className="legal-warning-title"><AlertTriangle size={18} /> Advertencia</div>
        <p>
          Ni esta web, ni Revolico, ni alguna otra plataforma se hacen responsables de estafas,
          robos, fraudes o denuncias de usuarios derivadas del contacto directo entre el Inquilino y
          el Arrendador. Verifica siempre la identidad, la propiedad y los pagos antes de acordar
          cualquier alquiler.
        </p>
      </div>

      <div className="page-heading">
        <span className="eyebrow">{doc.eyebrow}</span>
        <h1>{doc.title}</h1>
        <p className="muted">{doc.intro}</p>
      </div>

      <div className="panel-card legal-card">
        {doc.sections.map((section) => (
          <section className="legal-section" key={section.title}>
            <h2>{section.title}</h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
            {section.bullets && (
              <ul>
                {section.bullets.map((bullet) => (
                  <li key={bullet}>{bullet}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      <div className="legal-nav">
        <Link to="/aviso-legal">Aviso Legal</Link>
        <Link to="/privacidad">Política de privacidad</Link>
        <Link to="/condiciones">Condiciones de uso</Link>
        <Link to="/soporte">Contactar a Soporte Técnico</Link>
      </div>
    </div>
  );
}
