const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const MAX_ITEMS = 24;
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const feeds = {
  MONEDA_NACIONAL: 'https://www.revolico.com/search?category=inmobiliaria&subcategory=inmobiliaria-alquiler-a-cubanos',
  DIVISA: 'https://www.revolico.com/search?category=inmobiliaria&subcategory=inmobiliaria-alquiler-a-extranjeros',
  VACACIONAL: 'https://www.revolico.com/search?category=inmobiliaria&subcategory=inmobiliaria-alquiler-vacacional',
};

function downloadText(url) {
  return execFileSync(
    'curl.exe',
    ['-sS', '-f', '-L', '--max-time', '45', '-A', USER_AGENT, '-H', 'Accept-Language: es-ES,es;q=0.9', url],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );
}

function downloadImage(url, file) {
  execFileSync(
    'curl.exe',
    [
      '-sS', '-f', '-L', '--http1.1', '--max-time', '120', '--retry', '3',
      '--retry-all-errors', '-C', '-', '-A', USER_AGENT, '-o', file, url,
    ],
    { maxBuffer: 32 * 1024 * 1024 },
  );
}

function parse(html, type) {
  const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (!match) throw new Error(`Revolico no devolvió __NEXT_DATA__ para ${type}`);

  const next = JSON.parse(match[1]);
  const state = next?.props?.pageProps?.__APOLLO_STATE__;
  const rootQuery = state?.ROOT_QUERY;
  if (!rootQuery || !state) throw new Error(`No se pudo leer Apollo state para ${type}`);

  const queryKey = Object.keys(rootQuery).find((key) => key.startsWith('adsPerPage'));
  const edges = queryKey ? rootQuery[queryKey]?.edges ?? [] : [];
  const name = (prefix, id) => (id ? state[`${prefix}:${id}`]?.name ?? '' : '');

  return edges
    .map(({ node }) => state[node?.__ref ?? ''])
    .filter(Boolean)
    .map((ad) => {
      const phoneInfo = ad.phoneInfo?.firstPhone || ad.phoneInfo?.secondPhone;
      const phone =
        phoneInfo?.type === 'CELLPHONE'
          ? `${phoneInfo.prefix || ''}${phoneInfo.number || ''}`
          : '';
      return {
        id: String(ad.id),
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

const fetchedAt = new Date().toISOString();
const result = { fetchedAt, snapshotAt: fetchedAt, MONEDA_NACIONAL: [], DIVISA: [], VACACIONAL: [] };
const publicFeedDir = path.join(root, 'web', 'public', 'revolico');

for (const [type, url] of Object.entries(feeds)) {
  const items = parse(downloadText(url), type);
  if (!items.length) throw new Error(`Revolico devolvió 0 anuncios para ${type}`);

  const imageDir = path.join(publicFeedDir, type);
  fs.mkdirSync(imageDir, { recursive: true });

  let downloaded = 0;
  for (const item of items) {
    if (!item.imageUrl) continue;
    const file = path.join(imageDir, `${item.id}.jpg`);
    try {
      downloadImage(item.imageUrl, file);
      item.imageUrl = `./revolico/${type}/${item.id}.jpg`;
      downloaded += 1;
    } catch (error) {
      console.warn(`  Imagen no disponible para ${item.id}: ${error.message}`);
      item.imageUrl = null;
    }
  }

  result[type] = items;
  console.log(`${type}: ${items.length} anuncios reales, ${downloaded} imágenes guardadas`);
}

fs.writeFileSync(
  path.join(root, 'api', 'data', 'revolico-feeds.json'),
  `${JSON.stringify(result, null, 2)}\n`,
  'utf8',
);

function writeFixture(file, type) {
  const payload = {
    landlordType: type,
    sourceUrl: feeds[type],
    fetchedAt,
    snapshotAt: fetchedAt,
    live: true,
    items: result[type],
  };
  const target = path.join(root, 'web', 'src', 'github', 'data', file);
  fs.writeFileSync(target, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  const publicTarget = path.join(
    publicFeedDir,
    file === 'feeds.json'
      ? 'feeds.json'
      : file === 'feeds-national.json'
        ? 'feeds-national.json'
        : 'feeds-vacacional.json',
  );
  fs.writeFileSync(publicTarget, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
}

writeFixture('feeds.json', 'DIVISA');
writeFixture('feeds-national.json', 'MONEDA_NACIONAL');
writeFixture('feeds-vacacional.json', 'VACACIONAL');
console.log(`Instantánea real actualizada: ${fetchedAt}`);
