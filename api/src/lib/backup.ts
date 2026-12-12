import zlib from 'node:zlib';
import { prisma } from './prisma';

type Row = Record<string, unknown>;

type BackupTable = {
  name: string;
  delegate: string;
  dateFields: string[];
};

/** Todas las tablas que intervienen en los informes y en las cuentas de usuario. */
const TABLES: BackupTable[] = [
  { name: 'User', delegate: 'user', dateFields: ['lastLoginAt', 'createdAt'] },
  { name: 'Property', delegate: 'property', dateFields: ['createdAt', 'updatedAt'] },
  { name: 'Application', delegate: 'application', dateFields: ['moveInDate', 'reservedAt', 'createdAt', 'updatedAt'] },
  { name: 'Favorite', delegate: 'favorite', dateFields: ['createdAt'] },
  { name: 'PropertyView', delegate: 'propertyView', dateFields: ['viewedAt', 'createdAt'] },
  { name: 'Invoice', delegate: 'invoice', dateFields: ['dueDate', 'paidAt', 'createdAt'] },
  { name: 'Contract', delegate: 'contract', dateFields: ['startDate', 'endDate', 'renewalDate', 'createdAt'] },
  { name: 'WorkOrder', delegate: 'workOrder', dateFields: ['createdAt', 'resolvedAt'] },
  { name: 'AutomationTask', delegate: 'automationTask', dateFields: ['dueDate', 'createdAt'] },
  {
    name: 'RecoveryRequest',
    delegate: 'recoveryRequest',
    dateFields: ['challengeSentAt', 'challengeExpiry', 'verifiedAt', 'resetUsedAt', 'createdAt'],
  },
  { name: 'AuditLog', delegate: 'auditLog', dateFields: ['createdAt'] },
];

/** Nombre legible y único de la copia: backup_YYYY-MM-DD_HH-mm-ss.zip. */
export function backupFileName(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const stamp =
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
  return `backup_${stamp}.zip`;
}

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (char) => {
    const map: Record<string, string> = {
      '<': '&lt;',
      '>': '&gt;',
      '&': '&amp;',
      '"': '&quot;',
      "'": '&apos;',
    };
    return map[char] || char;
  });
}

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date: Date) {
  const time =
    (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time: time & 0xffff, date: day & 0xffff };
}

type ZipFile = { name: string; data: Buffer };

/** Escribe un ZIP sin compresión (store) compatible con cualquier descompresor. */
export function createZip(files: ZipFile[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const crc = crc32(file.data);
    const { time, date } = dosDateTime(new Date());

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(file.data.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, file.data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(file.data.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);

    offset += local.length + name.length + file.data.length;
  }

  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([...locals, ...centrals, end]);
}

/** Lee un ZIP generado por esta app (store o deflate) y devuelve sus archivos. */
export function readZip(zip: Buffer): Map<string, Buffer> {
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i -= 1) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('El archivo no es un ZIP válido');

  const count = zip.readUInt16LE(eocd + 10);
  let pointer = zip.readUInt32LE(eocd + 16);
  const files = new Map<string, Buffer>();

  for (let i = 0; i < count; i += 1) {
    if (zip.readUInt32LE(pointer) !== 0x02014b50) {
      throw new Error('El directorio del ZIP está dañado');
    }
    const method = zip.readUInt16LE(pointer + 10);
    const compressedSize = zip.readUInt32LE(pointer + 20);
    const nameLength = zip.readUInt16LE(pointer + 28);
    const extraLength = zip.readUInt16LE(pointer + 30);
    const commentLength = zip.readUInt16LE(pointer + 32);
    const localOffset = zip.readUInt32LE(pointer + 42);
    const name = zip.toString('utf8', pointer + 46, pointer + 46 + nameLength);

    if (zip.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error('El archivo ZIP está dañado');
    }
    const localNameLength = zip.readUInt16LE(localOffset + 26);
    const localExtraLength = zip.readUInt16LE(localOffset + 28);
    const start = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = zip.subarray(start, start + compressedSize);
    files.set(
      name,
      method === 8 ? zlib.inflateRawSync(compressed) : Buffer.from(compressed),
    );

    pointer += 46 + nameLength + extraLength + commentLength;
  }

  return files;
}

function serializeRow(row: Row, dateFields: string[]): Row {
  const output: Row = {};
  for (const [key, value] of Object.entries(row)) {
    output[key] = value instanceof Date ? value.toISOString() : value;
  }
  // Asegura que incluso fechas nulas figuren en el XML.
  for (const field of dateFields) if (!(field in output)) output[field] = null;
  return output;
}

function deserializeRow(row: Row, dateFields: string[]): Row {
  const output: Row = {};
  for (const [key, value] of Object.entries(row)) {
    output[key] =
      dateFields.includes(key) && typeof value === 'string' && value ? new Date(value) : value;
  }
  return output;
}

function buildXml(createdAt: string, tables: Record<string, Row[]>): string {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<respaldo aplicacion="AlquileresQva" fecha="${escapeXml(createdAt)}">`,
  ];
  for (const table of TABLES) {
    lines.push(`  <tabla nombre="${escapeXml(table.name)}">`);
    for (const row of tables[table.name] || []) {
      lines.push('    <fila>');
      for (const [key, value] of Object.entries(row)) {
        const text = value === null || value === undefined ? '' : String(value);
        lines.push(`      <campo nombre="${escapeXml(key)}">${escapeXml(text)}</campo>`);
      }
      lines.push('    </fila>');
    }
    lines.push('  </tabla>');
  }
  lines.push('</respaldo>');
  return lines.join('\n');
}

export async function buildBackupZip(): Promise<Buffer> {
  const createdAt = new Date().toISOString();
  const tables: Record<string, Row[]> = {};

  for (const table of TABLES) {
    const delegate = (prisma as unknown as Record<string, any>)[table.delegate];
    const rows = (await delegate.findMany()) as Row[];
    tables[table.name] = rows.map((row) => serializeRow(row, table.dateFields));
  }

  const payload = {
    format: 'AlquileresQva Backup',
    version: 1,
    createdAt,
    tables,
  };

  return createZip([
    { name: 'backup.json', data: Buffer.from(JSON.stringify(payload, null, 2), 'utf8') },
    { name: 'respaldo.xml', data: Buffer.from(buildXml(createdAt, tables), 'utf8') },
    {
      name: 'LEEME.txt',
      data: Buffer.from(
        'Copia de seguridad de AlquileresQva.\n' +
          'backup.json contiene la información para restaurar cuentas e informes.\n' +
          'respaldo.xml es la copia legible en XML de todas las tablas.\n' +
          `Generado: ${createdAt}\n`,
        'utf8',
      ),
    },
  ]);
}

export async function restoreBackupZip(zip: Buffer): Promise<{ createdAt: string; counts: Record<string, number> }> {
  const files = readZip(zip);
  const source = files.get('backup.json');
  if (!source) throw new Error('El ZIP no contiene backup.json; usa una copia de AlquileresQva');

  const payload = JSON.parse(source.toString('utf8')) as {
    format?: string;
    createdAt?: string;
    tables?: Record<string, Row[]>;
  };
  if (payload.format !== 'AlquileresQva Backup' || !payload.tables) {
    throw new Error('El archivo no es una copia de seguridad válida de AlquileresQva');
  }

  const counts: Record<string, number> = {};
  for (const table of TABLES) {
    const rows = payload.tables[table.name];
    if (!Array.isArray(rows)) throw new Error(`Faltan datos de ${table.name} en la copia`);
    counts[table.name] = rows.length;
  }

  await prisma.$transaction(async (tx) => {
    const delegates = tx as unknown as Record<string, any>;
    for (const table of [...TABLES].reverse()) {
      await delegates[table.delegate].deleteMany();
    }
    for (const table of TABLES) {
      const delegate = delegates[table.delegate];
      for (const row of payload.tables![table.name]) {
        await delegate.create({ data: deserializeRow(row, table.dateFields) });
      }
    }
  });

  return { createdAt: payload.createdAt || '', counts };
}
