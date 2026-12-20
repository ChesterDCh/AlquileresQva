/**
 * Modo GitHub Pages: sirve la app completa sin API ni servicios externos.
 * Intercepta las peticiones /api y las resuelve con datos de demostración.
 */

import overviewFixture from './data/admin-overview.json';
import feedFixture from './data/feeds.json';
import feedNationalFixture from './data/feeds-national.json';
import feedVacationFixture from './data/feeds-vacacional.json';
import recoveryFixture from './data/recovery-me.json';

const isGitHub = import.meta.env.VITE_GITHUB === 'true';

type Dict = Record<string, any>;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/**
 * Los feeds descargados pueden apuntar a fotos locales que no existen en Pages.
 * Conserva las fotos reales embebidas en la compilación cuando el archivo
 * remoto solo trae una ruta relativa al mismo anuncio.
 */
const mergeFeedImages = (incoming: Dict, fallback: Dict): Dict => {
  const fallbackImages = new Map<string, string>();
  for (const item of Array.isArray(fallback?.items) ? fallback.items : []) {
    if (typeof item?.imageUrl === 'string' && item.imageUrl.startsWith('data:image/')) {
      fallbackImages.set(String(item.id), item.imageUrl);
    }
  }
  return {
    ...incoming,
    items: (Array.isArray(incoming?.items) ? incoming.items : []).map((item: Dict) => {
      const image = fallbackImages.get(String(item?.id));
      if (image && (typeof item?.imageUrl !== 'string' || item.imageUrl.startsWith('./'))) {
        return { ...item, imageUrl: image };
      }
      return item;
    }),
  };
};

const overview: Dict = clone(overviewFixture);
// La web pública arranca sin publicaciones: las crean los usuarios desde la APK.
overview.inventory = [];
overview.pipeline = [];

let properties: Dict[] = [];
let workOrders: Dict[] = [];
let receivedApplications: Dict[] = [];
const feedsByType: Record<string, Dict> = {
  DIVISA: clone(feedFixture),
  MONEDA_NACIONAL: clone(feedNationalFixture),
  VACACIONAL: clone(feedVacationFixture),
};
let recovery: Dict | null = clone((recoveryFixture as Dict).recovery || null);

const favorites = new Set<string>(
  (() => {
    try {
      return JSON.parse(localStorage.getItem('rentafacil_gh_favorites') || '[]') as string[];
    } catch {
      return [];
    }
  })(),
);

function persistFavorites(): void {
  try {
    localStorage.setItem('rentafacil_gh_favorites', JSON.stringify([...favorites]));
  } catch {
    /* almacenamiento no disponible */
  }
}

function hash(text: string): number {
  let value = 0;
  for (let i = 0; i < text.length; i += 1) value = (value * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(value);
}

function escapeXml(text: string): string {
  return text.replace(/[<>&"']/g, (char) =>
    ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[char] || char,
  );
}

/** Imagen local generada al vuelo: el sitio no depende de Unsplash ni de Revolico. */
function placeholder(title: string, seed: string): string {
  const colors = ['#b31217', '#8e1b4e', '#1565a8', '#1b7a5a', '#a4560a', '#5b3a9e'];
  const color = colors[hash(seed) % colors.length];
  const initials = String(title || 'AQ')
    .split(/\s+/)
    .slice(0, 3)
    .map((word) => Array.from(word)[0])
    .join('')
    .toUpperCase();
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="520" viewBox="0 0 800 520">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="#111827"/>` +
    `</linearGradient></defs>` +
    `<rect width="800" height="520" fill="url(#g)"/>` +
    `<circle cx="680" cy="90" r="170" fill="#ffffff" opacity="0.07"/>` +
    `<text x="50" y="285" font-family="Arial,sans-serif" font-size="150" font-weight="700" fill="#ffffff" opacity="0.92">${escapeXml(initials)}</text>` +
    `<text x="52" y="350" font-family="Arial,sans-serif" font-size="28" fill="#ffffff" opacity="0.75">AlquileresQva · Demo</text>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function image(value: unknown, title: string, seed: string): string {
  if (typeof value !== 'string' || !value) return placeholder(title, seed);
  if (value.startsWith('data:') || value.startsWith('./') || value.startsWith('/')) return value;
  return placeholder(title, seed);
}

function adminPolicyFor(property: Dict): Dict {
  const hidden = Boolean(property.hiddenAt || property.hidden);
  const status = property.status || (property.available ? 'DISPONIBLE' : 'OCUPADA');
  const viewsCount = Number(property.viewsCount || 0);
  const created = new Date(String(property.createdAt || '')).getTime();
  const isRecent = Number.isFinite(created) ? Date.now() - created <= 7 * 24 * 60 * 60 * 1000 : false;
  const base = { status, viewsCount, isRecent, isAvailable: status === 'DISPONIBLE' };

  if (hidden) {
    return {
      ...base,
      canDelete: false,
      reason: 'La publicación ya fue eliminada de la página principal.',
    };
  }
  if (status === 'RESERVADA') {
    return {
      ...base,
      canDelete: false,
      reason: 'No se puede eliminar una publicación reservada mientras la cuenta que publicó la propiedad exista.',
    };
  }
  if (status === 'OCUPADA' || status === 'RECHAZADA' || !property.available) {
    return {
      ...base,
      canDelete: false,
      reason: 'No se puede eliminar la publicación según su estado actual. Puedes editarla.',
    };
  }
  if (!isRecent) {
    return {
      ...base,
      canDelete: false,
      reason: 'Solo se puede eliminar una publicación reciente, con menos de 7 días. Puedes editarla.',
    };
  }
  if (viewsCount > 0) {
    return {
      ...base,
      canDelete: false,
      reason: 'Solo se puede eliminar una publicación que todavía no haya sido vista. Puedes editarla.',
    };
  }
  return { ...base, canDelete: true, reason: null };
}

function decorateProperty(property: Dict): Dict {
  const title = String(property.title || 'Propiedad');
  const id = String(property.id || title);
  return {
    ...property,
    hidden: Boolean(property.hiddenAt || property.hidden),
    adminEditChanges: Array.isArray(property.adminEditChanges) ? property.adminEditChanges : [],
    imageUrl: image(property.imageUrl, title, id),
    imageUrls: Array.isArray(property.imageUrls)
      ? property.imageUrls.map((url: unknown) => image(url, title, `${id}-${hash(String(url))}`))
      : [],
    favorite: favorites.has(id),
    adminPolicy: adminPolicyFor(property),
  };
}

function decorateApplication(application: Dict): Dict {
  if (!application.property) return application;
  return {
    ...application,
    property: {
      ...application.property,
      imageUrl: image(application.property.imageUrl, application.property.title, application.property.id),
    },
  };
}

function decorateFeedItem(item: Dict): Dict {
  return { ...item, imageUrl: image(item.imageUrl, item.title, item.id) };
}

function allProperties(): Dict[] {
  return properties;
}

function profileById(id: string | null | undefined): Dict | null {
  return overview.profiles.find((profile: Dict) => profile.id === id) || null;
}

function userFromProfile(profile: Dict | null): Dict | null {
  if (!profile) return null;
  return {
    id: profile.id,
    name: profile.name,
    email: profile.email === 'Sin correo' ? null : profile.email || null,
    nick: profile.nick || null,
    role: profile.role,
    landlordType: profile.landlordType || null,
    phone: profile.phone || '',
    identityCard: profile.identityCard || null,
    identityDocumentUrl: profile.identityDocumentUrl || null,
    avatarUrl: profile.avatarUrl || null,
    whatsappPhone: profile.whatsappPhone || null,
    whatsappAlerts: Boolean(profile.whatsappAlerts),
    residentNational: Boolean(profile.residentNational),
    createdAt: profile.createdAt,
  };
}

function currentUser(token: string | null): Dict | null {
  if (!token) return null;
  if (token === 'demo-challenge' || token === 'demo-reset') return profileById('user-tenant');
  const id = token.startsWith('demo-') ? token.slice(5) : token;
  return profileById(id);
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function fail(status: number, error: string): Response {
  return json({ error }, status);
}

function bodyOf(init?: RequestInit): Dict {
  const body = init?.body;
  if (typeof body !== 'string' || !body) return {};
  try {
    return JSON.parse(body) as Dict;
  } catch {
    return {};
  }
}

function tokenOf(init?: RequestInit): string | null {
  try {
    const header = new Headers(init?.headers).get('Authorization') || '';
    return header.replace(/^Bearer\s+/i, '') || null;
  } catch {
    return null;
  }
}

function filteredProperties(url: URL): Dict[] {
  const get = (key: string) => url.searchParams.get(key) || '';
  const q = get('q').toLowerCase();
  const city = get('city');
  const type = get('type');
  const rentalType = get('rentalType');
  const landlordType = get('landlordType');
  const min = Number(get('minPrice')) || 0;
  const max = Number(get('maxPrice')) || 0;

  return allProperties().filter((property) => {
    if (property.hiddenAt || property.hidden) return false;
    if (q && !`${property.title} ${property.description} ${property.city} ${property.address}`.toLowerCase().includes(q)) return false;
    if (city && property.city !== city) return false;
    if (type && property.type !== type) return false;
    if (rentalType && property.rentalType !== rentalType) return false;
    if (landlordType && property.landlordType !== landlordType) return false;
    if (min && Number(property.price) < min) return false;
    if (max && Number(property.price) > max) return false;
    return true;
  });
}

function pendingApplications(): Dict[] {
  return overview.pipeline
    .filter((application: Dict) => application.status === 'PENDING')
    .map((application: Dict) => {
      const property = allProperties().find((item) => item.id === application.propertyId);
      const tenant = profileById(application.tenantId);
      return {
        id: application.id,
        status: application.status,
        createdAt: application.createdAt,
        property: {
          id: application.propertyId,
          title: application.propertyTitle || property?.title || 'Propiedad',
          price: property?.price || 0,
          currency: property?.currency || 'CUP',
          city: property?.city || '',
        },
        tenant: {
          id: application.tenantId,
          name: application.tenantName || tenant?.name || 'Inquilino',
          phone: tenant?.phone || null,
        },
      };
    });
}

function decoratedOverview(): Dict {
  const result = clone(overview);
  if (Array.isArray(result.inventory)) {
    result.inventory = result.inventory.map((item: Dict) => {
      const live = allProperties().find((property) => property.id === item.id);
      const decorated = decorateProperty({ ...item, ...(live || {}) });
      return { ...decorated, status: decorated.hidden ? 'Eliminada' : decorated.status };
    });
  }
  return result;
}

function handleApi(urlString: string, init?: RequestInit): Response {
  const url = new URL(urlString, window.location.origin);
  const path = url.pathname.replace(/^\/api/, '') || '/';
  const method = (init?.method || 'GET').toUpperCase();
  const body = bodyOf(init);
  const token = tokenOf(init);
  const user = currentUser(token);

  if (path === '/auth/oauth/google/status' ||
      path === '/auth/oauth/apple/status' ||
      path === '/auth/oauth/facebook/status') {
    return json({ enabled: false });
  }

  if (path === '/auth/login' && method === 'POST') {
    const identifier = String(body.identifier || '').trim().toLowerCase();
    const profile = overview.profiles.find((item: Dict) =>
      [item.email, item.nick, item.phone, item.identityCard, item.whatsappPhone]
        .some((value: unknown) => String(value || '').toLowerCase() === identifier),
    );
    if (!profile) return fail(401, 'Revisa los datos enviados');
    if (!String(body.password || '')) return fail(400, 'Escribe tu contraseña.');
    return json({ token: `demo-${profile.id}`, user: userFromProfile(profile) });
  }

  if (path === '/auth/register' && method === 'POST') {
    const id = `demo-user-${Date.now()}`;
    const profile: Dict = {
      id,
      name: body.name || 'Usuario demo',
      email: body.email || null,
      nick: body.nick || null,
      phone: body.phone || '',
      identityCard: body.identityCard || null,
      avatarUrl: null,
      role: body.role || 'INQUILINO',
      landlordType: body.landlordType || null,
      whatsappPhone: body.phone || null,
      whatsappAlerts: Boolean(body.phone),
      residentNational: Boolean(body.residentNational),
      createdAt: new Date().toISOString(),
      contactType: body.role === 'INQUILINO' ? 'Huésped / Inquilino' : 'Propietario',
    };
    overview.profiles.push(profile);
    return json({ token: `demo-${id}`, user: userFromProfile(profile) }, 201);
  }

  if (path === '/auth/reset-password' && method === 'POST') {
    if (token !== 'demo-reset') return fail(401, 'El enlace para crear la contraseña no es válido o ya se usó.');
    recovery = null;
    const profile = profileById('user-tenant');
    return json({ token: 'demo-user-tenant', user: userFromProfile(profile), message: 'Contraseña actualizada.' });
  }

  if (path === '/auth/me') {
    if (!user) return fail(401, 'Sesión no válida.');
    if (method === 'PATCH') {
      Object.assign(user, body);
      return json({ user: userFromProfile(user) });
    }
    return json({ user: userFromProfile(user) });
  }

  if (path === '/auth/me/identity' && method === 'PATCH') {
    if (!user) return fail(401, 'Sesión no válida.');
    Object.assign(user, body);
    return json({ user: userFromProfile(user) });
  }

  if (path === '/uploads/identity' && method === 'POST') {
    return json({ url: String(body.dataUrl || '') });
  }

  if (path === '/uploads/avatar' && method === 'POST') {
    return json({ url: String(body.dataUrl || '') });
  }

  if (path === '/uploads/property' && method === 'POST') {
    return json({ urls: Array.isArray(body.images) ? body.images : [] });
  }

  if (path === '/recovery/me') {
    if (!user) return json({ recovery: null });
    return json({ recovery });
  }

  if (path === '/recovery/request' && method === 'POST') {
    recovery = {
      status: 'PENDIENTE',
      pending: true,
      reviewed: false,
      challengeSentAt: null,
      expiresAt: null,
      canDelete: false,
      canSetPassword: false,
      notification: null,
      verifiedAt: new Date().toISOString(),
    };
    return json({ message: 'Solicitud recibida. El administrador revisará tu carnet.' });
  }

  if (path === '/recovery/challenge' && method === 'POST') {
    const expiresAt = new Date(Date.now() + 15 * 60_000);
    recovery = {
      status: 'PENDIENTE',
      pending: true,
      reviewed: false,
      challengeSentAt: new Date().toISOString(),
      expiresAt: expiresAt.toISOString(),
      canDelete: true,
      canSetPassword: false,
      notification: null,
      verifiedAt: recovery?.verifiedAt || null,
    };
    return json({
      ok: true,
      token: 'demo-challenge',
      expiresAt: expiresAt.toISOString(),
      message: 'Combinación enviada por WhatsApp al usuario y al administrador.',
      adminSent: true,
    });
  }

  if (path === '/recovery/pending-applications') {
    return json({ items: pendingApplications() });
  }

  if (path.startsWith('/recovery/properties/') && method === 'DELETE') {
    const id = decodeURIComponent(path.split('/').pop() || '');
    properties = properties.filter((item) => item.id !== id);
    return json({ message: 'Publicación eliminada.' });
  }

  if (path === '/recovery/confirm' && method === 'POST') {
    const codeTail = String(body.codeTail || '').toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(codeTail)) return fail(401, 'Combinación incorrecta.');
    recovery = {
      status: 'REVISADA',
      pending: false,
      reviewed: true,
      challengeSentAt: recovery?.challengeSentAt || new Date().toISOString(),
      expiresAt: recovery?.expiresAt || new Date(Date.now() + 15 * 60_000).toISOString(),
      canDelete: true,
      canSetPassword: true,
      notification: 'ya puedes crear una nueva contraseña',
      verifiedAt: new Date().toISOString(),
    };
    return json({
      ok: true,
      resetToken: 'demo-reset',
      emailSentTo: null,
      message: 'Combinación correcta. Ya puedes crear una nueva contraseña.',
    });
  }

  if (path === '/recovery/save-password' && method === 'POST') {
    recovery = null;
    return json({ message: 'Contraseña guardada correctamente.' });
  }

  if (path === '/admin/backup') {
    return new Response('AlquileresQva backup demo', {
      headers: { 'Content-Disposition': 'attachment; filename="backup_demo.zip"' },
    });
  }

  if (path === '/admin/overview') {
    if (!user || !['ADMIN', 'GESTOR'].includes(user.role)) return fail(403, 'Acceso no autorizado.');
    return json(decoratedOverview());
  }

  if (path === '/site/landlord-contract') {
    const contract = (overview.contracts as Dict[]).find(
      (item: Dict) => item.partyType === 'ARRENDADOR' && item.status === 'ACTIVO',
    );
    if (!contract) {
      return json({ active: false, landlordName: null, landlordHasProperties: false, siteHasProperties: false });
    }
    const landlord = overview.profiles.find((profile: Dict) => profile.id === contract.ownerId);
    if (!landlord || landlord.role !== 'ARRENDADOR') {
      return json({ active: false, landlordName: null, landlordHasProperties: false, siteHasProperties: false });
    }
    const visible = allProperties().filter(
      (property) => property.available !== false && !property.hiddenAt && !property.hidden,
    );
    const landlordVisible = visible.filter((property) => property.ownerId === landlord.id);
    return json({
      active: true,
      landlordName: landlord.name,
      landlordType: landlord.landlordType || 'DIVISA',
      landlordHasProperties: landlordVisible.length > 0,
      siteHasProperties: visible.length > 0,
      contractCode: contract.code,
    });
  }

  if (path === '/admin/contracts' && method === 'POST') {
    const partyType = body.partyType === 'ARRENDADOR' ? 'ARRENDADOR' : 'INQUILINO';
    const landlord = overview.profiles.find((profile: Dict) => profile.id === body.tenantId);
    if (!landlord) return fail(404, 'Arrendador no encontrado.');
    const contract: Dict = {
      id: `demo-contract-${Date.now()}`,
      code: `AQV-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      partyType,
      template: body.template || (partyType === 'ARRENDADOR' ? 'Arrendador autorizado' : 'Estándar cubano'),
      monthlyRent: 0,
      currency: 'CUP',
      deposit: Number(body.deposit) || 0,
      depositCurrency: body.depositCurrency || 'CUP',
      startDate: body.startDate,
      endDate: body.endDate,
      renewalDate: body.endDate,
      status: 'ACTIVO',
      propertyTitle: partyType === 'ARRENDADOR' ? 'Contrato de arrendador' : 'Propiedad',
      tenantName: landlord.name,
      ownerName: landlord.name,
      renewalSoon: false,
      endingSoon: false,
    };
    (overview.contracts as Dict[]).unshift(contract);
    return json({ contract }, 201);
  }

  const contractStatusMatch = path.match(/^\/admin\/contracts\/([^/]+)\/status$/);
  if (contractStatusMatch && method === 'PATCH') {
    const contract = (overview.contracts as Dict[]).find((item: Dict) => item.id === contractStatusMatch[1]);
    if (!contract) return fail(404, 'Contrato no encontrado.');
    contract.status = String(body.status || 'ACTIVO').toUpperCase();
    return json({ contract });
  }

  const recoveryMatch = path.match(/^\/admin\/recovery\/([^/]+)$/);
  if (recoveryMatch && method === 'PATCH') {
    const id = recoveryMatch[1];
    const request = overview.recoveryRequests.find((item: Dict) => item.id === id);
    if (request) request.status = String(body.status || 'REVISADA');
    recovery = {
      status: 'REVISADA',
      pending: false,
      reviewed: true,
      challengeSentAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      canDelete: true,
      canSetPassword: true,
      notification: 'ya puedes crear una nueva contraseña',
      verifiedAt: new Date().toISOString(),
    };
    overview.metrics.pendingRecovery = overview.recoveryRequests.filter(
      (item: Dict) => item.status === 'PENDIENTE',
    ).length;
    return json({ emailSentTo: null, challengeSent: true, message: 'Solicitud marcada como revisada.' });
  }

  const adminUserMatch = path.match(/^\/admin\/users\/([^/]+)$/);
  if (adminUserMatch) {
    const profile = profileById(adminUserMatch[1]);
    if (profile) {
      if (method === 'PATCH') Object.assign(profile, body);
      if (method === 'DELETE') {
        overview.profiles = overview.profiles.filter((item: Dict) => item.id !== profile.id);
      }
    }
    return json({ ok: true });
  }

  if (path === '/support/report' && method === 'POST') {
    return json({ message: 'Reporte enviado al soporte técnico.' });
  }

  if (path === '/feeds/revolico') {
    const landlordType = url.searchParams.get('landlordType') || 'DIVISA';
    const selected = feedsByType[landlordType] || feedsByType.DIVISA;
    return json({
      ...selected,
      landlordType,
      items: selected.items.map(decorateFeedItem),
    });
  }

  if (path === '/properties/mine') {
    const owned = user ? allProperties().filter((item) => item.ownerId === user.id) : [];
    return json({ items: owned.map(decorateProperty) });
  }

  if (path === '/properties/favorites') {
    return json({ items: allProperties().filter((item) => favorites.has(item.id)).map(decorateProperty) });
  }

  if (path === '/properties' && method === 'GET') {
    const items = filteredProperties(url).map(decorateProperty);
    const page = Number(url.searchParams.get('page')) || 1;
    const limit = Number(url.searchParams.get('limit')) || 12;
    const start = (page - 1) * limit;
    return json({
      items: items.slice(start, start + limit),
      total: items.length,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(items.length / limit)),
    });
  }

  if (path === '/properties' && method === 'POST') {
    const id = `demo-prop-${Date.now()}`;
    const property: Dict = {
      id,
      title: body.title || 'Nueva propiedad',
      description: body.description || '',
      type: body.type || 'APARTMENT',
      rentalType: body.rentalType || 'MONTHS',
      landlordType: body.landlordType || 'DIVISA',
      currency: body.currency || 'CUP',
      price: Number(body.price) || 0,
      city: body.city || 'La Habana',
      address: body.address || '',
      bedrooms: Number(body.bedrooms) || 1,
      bathrooms: 1,
      area: null,
      imageUrl: body.imageUrl || null,
      imageUrls: body.imageUrls || [],
      available: true,
      ownerId: user?.id || 'user-owner',
      owner: { id: user?.id || 'user-owner', name: user?.name || 'María Arrendador' },
      createdAt: new Date().toISOString(),
      applicationsCount: 0,
    };
    properties.unshift(property);
    return json({ property: decorateProperty(property) }, 201);
  }

  const favoriteMatch = path.match(/^\/properties\/([^/]+)\/favorites$/);
  if (favoriteMatch && method === 'POST') {
    const id = decodeURIComponent(favoriteMatch[1]);
    if (favorites.has(id)) favorites.delete(id);
    else favorites.add(id);
    persistFavorites();
    return json({ favorite: favorites.has(id) });
  }

  const viewMatch = path.match(/^\/properties\/([^/]+)\/view$/);
  if (viewMatch && method === 'POST') return json({ viewedAt: new Date().toISOString() });

  const propertyMatch = path.match(/^\/properties\/([^/]+)$/);
  if (propertyMatch) {
    const id = decodeURIComponent(propertyMatch[1]);
    const property = allProperties().find((item) => item.id === id);
    if (!property) return fail(404, 'Propiedad no encontrada.');
    if (method === 'PATCH') {
      if (user?.role === 'ADMIN') {
        if (!String(body.reason || '').trim()) {
          return fail(400, 'Escribe el motivo de la edición.');
        }
        const labels: Record<string, string> = {
          title: 'Título',
          description: 'Descripción',
          type: 'Tipo',
          rentalType: 'Modalidad',
          landlordType: 'Tipo de arrendador',
          currency: 'Moneda',
          price: 'Precio',
          city: 'Provincia',
          address: 'Dirección',
          bedrooms: 'Habitaciones',
          bathrooms: 'Baños',
          area: 'Área',
          available: 'Disponibilidad',
        };
        const show = (value: unknown) =>
          value === null || value === undefined || value === ''
            ? '—'
            : typeof value === 'boolean'
              ? value
                ? 'Sí'
                : 'No'
              : String(value);
        const changes: string[] = [];
        for (const [key, label] of Object.entries(labels)) {
          if (!(key in body) || body[key] === undefined) continue;
          if (show(property[key]) !== show(body[key])) {
            changes.push(`${label}: «${show(property[key])}» → «${show(body[key])}»`);
          }
        }
        if (changes.length === 0) return fail(400, 'No hay cambios para guardar en la publicación.');
        Object.assign(property, body, {
          adminEditAt: new Date().toISOString(),
          adminEditReason: body.reason,
          adminEditChanges: changes,
          adminEditByName: user.name,
        });
        return json({ property: decorateProperty(property), changes });
      }
      Object.assign(property, body);
      return json({ property: decorateProperty(property) });
    }
    if (method === 'DELETE') {
      if (user?.role === 'ADMIN') {
        if (!String(body.reason || '').trim()) {
          return fail(400, 'Escribe el motivo de la eliminación.');
        }
        const policy = adminPolicyFor(property);
        if (!policy.canDelete) {
          return fail(423, String(policy.reason || 'Esta publicación no se puede eliminar.'));
        }
        Object.assign(property, {
          hidden: true,
          hiddenAt: new Date().toISOString(),
          hiddenReason: body.reason,
          hiddenByName: user.name,
          available: false,
        });
        return json({
          ok: true,
          hidden: true,
          message: 'Publicación eliminada de la página principal.',
          property: decorateProperty(property),
        });
      }
      properties = properties.filter((item) => item.id !== id);
      return json({ message: 'Propiedad eliminada.' });
    }
    return json(decorateProperty(property));
  }

  if (path === '/applications/received') {
    return json({ items: receivedApplications.map(decorateApplication) });
  }

  if (path === '/applications/mine') {
    const items = user
      ? receivedApplications.filter((item) => item.tenantId === user.id)
      : overview.pipeline.filter((item: Dict) => item.tenantId === 'user-tenant');
    return json({ items: items.map(decorateApplication) });
  }

  if (path === '/applications/reserve' && method === 'POST') {
    return json({ message: 'Reserva confirmada. El arrendador verá la notificación y el monto pagado.' });
  }

  const applicationPropertyMatch = path.match(/^\/applications\/property\/([^/]+)$/);
  if (applicationPropertyMatch && method === 'POST') {
    const propertyId = decodeURIComponent(applicationPropertyMatch[1]);
    const property = allProperties().find((item) => item.id === propertyId);
    const application: Dict = {
      id: `demo-app-${Date.now()}`,
      propertyId,
      tenantId: user?.id || 'user-tenant',
      message: body.message || '',
      monthlyIncome: body.monthlyIncome || null,
      moveInDate: body.moveInDate || null,
      status: 'PENDING',
      createdAt: new Date().toISOString(),
      tenant: userFromProfile(user),
      property: property
        ? { id: property.id, title: property.title, price: property.price, currency: property.currency, city: property.city }
        : null,
    };
    receivedApplications.unshift(application);
    return json({ application: decorateApplication(application) }, 201);
  }

  const applicationStatusMatch = path.match(/^\/applications\/([^/]+)\/status$/);
  if (applicationStatusMatch && method === 'PATCH') {
    const id = decodeURIComponent(applicationStatusMatch[1]);
    const application = receivedApplications.find((item) => item.id === id);
    if (application) application.status = String(body.status || 'APPROVED');
    const target = overview.pipeline.find((item: Dict) => item.id === id);
    if (target) target.status = String(body.status || 'APPROVED');
    return json({ application: decorateApplication(application || { id, status: body.status }) });
  }

  if (path === '/work-orders/mine') return json({ items: workOrders });

  if (path === '/work-orders' && method === 'POST') {
    const order: Dict = {
      id: `demo-work-${Date.now()}`,
      propertyId: body.propertyId || '',
      reporterId: user?.id || 'user-tenant',
      reporterName: user?.name || 'Carlos Inquilino',
      title: body.title || 'Incidencia',
      description: body.description || '',
      status: 'ABIERTA',
      priority: body.priority || 'MEDIA',
      createdAt: new Date().toISOString(),
      resolvedAt: null,
      propertyTitle: allProperties().find((item) => item.id === body.propertyId)?.title || '',
    };
    workOrders.unshift(order);
    overview.workOrders.unshift(order);
    return json({ message: 'Incidencia registrada.' }, 201);
  }

  if (path.startsWith('/admin/') && method === 'PATCH') return json({ ok: true });
  if (path.startsWith('/admin/') && method === 'POST') return json({ ok: true });
  if (method === 'GET') return json({ items: [] });
  return json({ ok: true });
}

/** Instala el servidor simulado solo en la compilación de GitHub Pages. */
export function installGitHubMock(): void {
  if (!isGitHub) return;
  const nativeFetch = window.fetch.bind(window);

  const bridge = window as unknown as { __updateRevolicoFeed?: (payload: Dict) => void };
  bridge.__updateRevolicoFeed = (payload) => {
    const type = String(payload?.landlordType || 'DIVISA');
    feedsByType[type] = mergeFeedImages(clone(payload), feedsByType[type]);
    window.dispatchEvent(new CustomEvent('revolico-feed-updated', { detail: { type } }));
  };

  const feedFiles: Record<string, string> = {
    DIVISA: './revolico/feeds.json',
    MONEDA_NACIONAL: './revolico/feeds-national.json',
    VACACIONAL: './revolico/feeds-vacacional.json',
  };

  // Dentro de la APK el sitio se abre desde file://: se leen los anuncios nuevos del enlace de GitHub.
  const feedUrl = (url: string) =>
    window.location.protocol === 'file:'
      ? `https://chesterdch.github.io/AlquileresQva/${url.replace(/^\.\//, '')}`
      : url;

  const refreshFeeds = async () => {
    await Promise.all(
      Object.entries(feedFiles).map(async ([type, url]) => {
        try {
          const response = await nativeFetch(feedUrl(url), { cache: 'no-store' });
          if (!response.ok) return;
          const payload = (await response.json()) as Dict;
          if (!Array.isArray(payload.items) || payload.items.length === 0) return;
          feedsByType[type] = mergeFeedImages(payload, feedsByType[type]);
          window.dispatchEvent(new CustomEvent('revolico-feed-updated', { detail: { type } }));
        } catch {
          /* mantiene la instantánea embebida si el archivo aún no existe */
        }
      }),
    );
  };

  void refreshFeeds();
  window.setInterval(() => void refreshFeeds(), 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void refreshFeeds();
  });

  const nativeBridge = (window as unknown as {
    AndroidBridge?: {
      onUiEvent?: (payload: string) => void;
      onPageChange?: (route: string) => void;
    };
  }).AndroidBridge;

  const emit = (type: string, target: HTMLElement) => {
    if (!nativeBridge?.onUiEvent) return;
    const value =
      target instanceof HTMLInputElement
        ? target.type === 'password'
          ? '*'.repeat(target.value.length)
          : target.value
        : target.textContent?.trim().slice(0, 120) || '';
    nativeBridge.onUiEvent(
      JSON.stringify({
        type,
        tag: target.tagName.toLowerCase(),
        id: target.id || null,
        text: target.textContent?.trim().slice(0, 120) || null,
        value,
        route: window.location.hash || '#/',
      }),
    );
  };

  document.addEventListener(
    'click',
    (event) => {
      const target = (event.target as HTMLElement)?.closest('button, a, input, select, textarea');
      if (target) emit('click', target as HTMLElement);
    },
    true,
  );
  document.addEventListener(
    'input',
    (event) => {
      const target = event.target as HTMLElement;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
        emit('input', target);
      }
    },
    true,
  );
  window.addEventListener('hashchange', () => {
    nativeBridge?.onPageChange?.(window.location.hash || '#/');
  });
  nativeBridge?.onPageChange?.(window.location.hash || '#/');

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (rawUrl.includes('/api/')) {
      try {
        return handleApi(rawUrl, init);
      } catch (error) {
        return fail(500, (error as Error).message || 'Error en el modo demostración.');
      }
    }
    return nativeFetch(input, init);
  };
}
