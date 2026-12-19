const fs = require('fs');
const path = require('path');

const root = process.cwd();
const MAX_ITEMS = 24;
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const feeds = {
  MONEDA_NACIONAL: 'https://www.revolico.com/search?category=inmobiliaria&subcategory=inmobiliaria-alquiler-a-cubanos',
  DIVISA: 'https://www.revolico.com/search?category=inmobiliaria&subcategory=inmobiliaria-alquiler-a-extranjeros',
  VACACIONAL: 'https://www.revolico.com/search?category=inmobiliaria&subcategory=inmobiliaria-alquiler-vacacional',
};

async function fetchText(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'es-ES,es;q=0.9' },
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

async function fetchFile(url, file) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(45000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!bytes.length) throw new Error('archivo vacío');
      fs.writeFileSync(file, bytes);
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
    }
  }
  throw lastError || new Error('No se pudo descargar la imagen');
}

function parse(html, type) {
  const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (!match) throw new Error(`Revolico no devolvió __NEXT_DATA__ para ${type}`);
  const state = JSON.parse(match[1])?.props?.pageProps?.__APOLLO_STATE__;
  const rootQuery = state?.ROOT_QUERY;
  if (!state || !rootQuery) throw new Error(`Sin Apollo state para ${type}`);
  const queryKey = Object.keys(rootQuery).find((key) => key.startsWith('adsPerPage'));
  const edges = queryKey ? rootQuery[queryKey]?.edges || [] : [];
  const name = (prefix, id) => (id ? state[`${prefix}:${id}`]?.name || '' : '');

  return edges
    .map(({ node }) => state[node?.__ref || ''])
    .filter(Boolean)
    .map((ad) => {
      const phoneInfo = ad.phoneInfo?.firstPhone || ad.phoneInfo?.secondPhone;
      const phone =
        phoneInfo?.type === 'CELLPHONE'
          ? `${phoneInfo.prefix || ''}${phoneInfo.number || ''}`
          : '';
      const id = String(ad.id);
      return {
        id,
        title: String(ad.title || '').trim(),
        price: Number(ad.price),
        currency: String(ad.currency || ''),
        location: [name('MunicipalityType', ad.municipalityId), name('ProvinceType', ad.provinceId)]
          .filter(Boolean)
          .join(', '),
        phone,
        imageUrl: ad.mainImage?.gcsKey
          ? `https://pic.revolico.com/${ad.mainImage.gcsKey}_item_photo_desktop.jpg`
          : null,
      };
    })
    .filter((ad) => ad.title && Number.isFinite(ad.price) && ad.price > 0 && ad.phone)
    .slice(0, MAX_ITEMS);
}

async function main() {
  const fetchedAt = new Date().toISOString();
  const baseDir = path.join(root, 'revolico');
  fs.mkdirSync(baseDir, { recursive: true });

  for (const [type, url] of Object.entries(feeds)) {
    const items = parse(await fetchText(url), type);
    if (!items.length) throw new Error(`Revolico devolvió 0 anuncios para ${type}`);
    const imageDir = path.join(baseDir, type);
    fs.mkdirSync(imageDir, { recursive: true });

    let downloaded = 0;
    for (const item of items) {
      if (!item.imageUrl) continue;
      try {
        await fetchFile(item.imageUrl, path.join(imageDir, `${item.id}.jpg`));
        item.imageUrl = `./revolico/${type}/${item.id}.jpg`;
        downloaded += 1;
      } catch (error) {
        console.warn(`Imagen no disponible para ${item.id}: ${error.message}`);
        item.imageUrl = null;
      }
    }

    const payload = {
      landlordType: type,
      sourceUrl: url,
      fetchedAt,
      snapshotAt: fetchedAt,
      live: true,
      items,
    };
    const file =
      type === 'DIVISA' ? 'feeds.json' : type === 'MONEDA_NACIONAL' ? 'feeds-national.json' : 'feeds-vacacional.json';
    fs.writeFileSync(path.join(baseDir, file), `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    console.log(`${type}: ${items.length} anuncios, ${downloaded} imágenes guardadas`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
