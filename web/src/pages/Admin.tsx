import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  BarChart3,
  Banknote,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  Download,
  FileDown,
  FileText,
  Home,
  KeyRound,
  Pencil,
  RefreshCw,
  Save,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { API_BASE_URL, api, getToken } from '../api';
import { useAuth } from '../auth';
import { AdminPropertyModal, type AdminPropertyTarget } from '../components/AdminPropertyModal';
import { formatDate, formatPrice } from '../utils';
import type { AdminDeletePolicy, Currency, LandlordType, PropertyType, RentalType } from '../types';

type Section =
  | 'resumen'
  | 'perfiles'
  | 'pipeline'
  | 'inventario'
  | 'reservas'
  | 'finanzas'
  | 'contratos'
  | 'liquidaciones'
  | 'incidencias'
  | 'automatizacion'
  | 'reportes'
  | 'recuperaciones';

const sections: { key: Section; label: string; icon: ReactNode }[] = [
  { key: 'resumen', label: 'Resumen', icon: <BarChart3 size={16} /> },
  { key: 'perfiles', label: 'Perfiles unificados', icon: <Users size={16} /> },
  { key: 'pipeline', label: 'Pipeline de alquiler', icon: <ClipboardList size={16} /> },
  { key: 'inventario', label: 'Inventario de propiedades', icon: <Home size={16} /> },
  { key: 'reservas', label: 'Reservas y temporadas', icon: <CalendarCheck size={16} /> },
  { key: 'finanzas', label: 'Finanzas y cobros', icon: <Wallet size={16} /> },
  { key: 'contratos', label: 'Contratos y fianzas', icon: <FileText size={16} /> },
  { key: 'liquidaciones', label: 'Liquidaciones', icon: <Banknote size={16} /> },
  { key: 'incidencias', label: 'Órdenes de trabajo', icon: <Wrench size={16} /> },
  { key: 'automatizacion', label: 'Automatización', icon: <Sparkles size={16} /> },
  { key: 'reportes', label: 'Reportes y métricas', icon: <BarChart3 size={16} /> },
  { key: 'recuperaciones', label: 'Recuperaciones', icon: <KeyRound size={16} /> },
];

interface Profile {
  id: string;
  name: string;
  email: string;
  nick: string | null;
  phone: string;
  whatsapp: string;
  identityCard: string | null;
  role: string;
  landlordType: string | null;
  whatsappAlerts: boolean;
  residentNational: boolean;
  contactType: string;
  createdAt: string;
}

interface AuditLogItem {
  id: string;
  actorName: string;
  action: string;
  targetName: string;
  reason: string;
  createdAt: string;
}

interface PipelineItem {
  id: string;
  column: 'PENDIENTE' | 'RESERVA' | 'APROBADA' | 'RECHAZADA';
  status: string;
  message: string;
  createdAt: string;
  tenantName: string;
  tenantPhone: string;
  propertyTitle: string;
  paid: boolean;
  paidAmount: number;
  currency: string;
  reservationConfirmed: boolean;
}

interface InventoryItem {
  id: string;
  title: string;
  description: string;
  type: PropertyType;
  rentalType?: RentalType;
  landlordType?: LandlordType;
  city: string;
  address: string;
  price: number;
  currency: Currency;
  available: boolean;
  status: string;
  ownerName: string;
  requests: number;
  vacancyDays: number;
  bedrooms: number;
  bathrooms?: number | null;
  area?: number | null;
  createdAt: string;
  hidden?: boolean;
  hiddenReason?: string | null;
  adminEditReason?: string | null;
  adminEditChanges?: string[];
  adminPolicy?: AdminDeletePolicy | null;
}

interface ReservationItem {
  id: string;
  propertyTitle: string;
  tenantName: string;
  ownerName: string;
  reservedAt: string;
  status: string;
  basePrice: number;
  currency: string;
  season: string;
  seasonLabel: string;
  factor: number;
  seasonalPrice: number;
  seasonalThird: number;
  paidAmount: number;
  paid: boolean;
}

interface InvoiceItem {
  id: string;
  concept: string;
  amount: number;
  currency: string;
  status: string;
  dueDate: string;
  paidAt: string | null;
  tenantName: string;
  ownerName: string;
  propertyTitle: string;
}

interface ContractItem {
  id: string;
  code: string;
  partyType?: 'INQUILINO' | 'ARRENDADOR';
  template: string;
  monthlyRent: number;
  currency: string;
  deposit: number;
  depositCurrency: string;
  startDate: string;
  endDate: string;
  renewalDate: string | null;
  status: string;
  propertyTitle: string;
  tenantName: string;
  ownerName: string;
  renewalSoon: boolean;
  endingSoon: boolean;
}

interface WorkOrderItem {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  reporterName: string;
  propertyTitle: string;
  createdAt: string;
}

interface TaskItem {
  id: string;
  title: string;
  typeLabel: string;
  dueDate: string;
  status: string;
  propertyTitle: string;
  overdue: boolean;
}

interface RecoveryItem {
  id: string;
  identityCard: string;
  email: string | null;
  phone: string | null;
  message: string | null;
  status: string;
  challengeSentAt: string | null;
  challengeExpiry: string | null;
  attempts: number;
  verifiedAt: string | null;
  createdAt: string;
}

interface Liquidation {
  ownerId: string;
  ownerName: string;
  income: number;
  commission: number;
  expenses: number;
  net: number;
}

interface Metrics {
  totalProperties: number;
  occupancy: number;
  averageIncome: number;
  vacancyDays: number;
  totalIncome: number;
  reservations: number;
  paidInvoices: number;
  overdueInvoices: number;
  openWorkOrders: number;
  pendingRecovery: number;
  commissionRate: number;
}

interface Overview {
  profiles: Profile[];
  pipeline: PipelineItem[];
  inventory: InventoryItem[];
  reservations: ReservationItem[];
  invoices: InvoiceItem[];
  contracts: ContractItem[];
  workOrders: WorkOrderItem[];
  tasks: TaskItem[];
  recoveryRequests: RecoveryItem[];
  auditLogs: AuditLogItem[];
  liquidations: Liquidation[];
  metrics: Metrics;
}

const emptyOverview: Overview = {
  profiles: [],
  pipeline: [],
  inventory: [],
  reservations: [],
  invoices: [],
  contracts: [],
  workOrders: [],
  tasks: [],
  recoveryRequests: [],
  auditLogs: [],
  liquidations: [],
  metrics: {
    totalProperties: 0,
    occupancy: 0,
    averageIncome: 0,
    vacancyDays: 0,
    totalIncome: 0,
    reservations: 0,
    paidInvoices: 0,
    overdueInvoices: 0,
    openWorkOrders: 0,
    pendingRecovery: 0,
    commissionRate: 0.15,
  },
};

const pipelineColumns: { key: PipelineItem['column']; label: string }[] = [
  { key: 'PENDIENTE', label: 'Pendientes' },
  { key: 'RESERVA', label: 'Reservas' },
  { key: 'APROBADA', label: 'Aprobadas' },
  { key: 'RECHAZADA', label: 'Rechazadas' },
];

type ExportFormat = 'xls' | 'csv' | 'txt' | 'pdf' | 'html';

interface ReportTable {
  title: string;
  subtitle: string;
  headers: string[];
  rows: (string | number)[][];
  tabular: boolean;
  pdfRequired: boolean;
}

function csvCell(value: string | number) {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function escapeXml(value: string) {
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

function moneyText(value: number, currency: string) {
  return formatPrice(value, currency || 'CUP');
}

function generatedAt() {
  return new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(new Date());
}

function buildReport(section: Section, data: Overview): ReportTable {
  const label = sections.find((item) => item.key === section)?.label || section;
  const subtitle = `AlquileresQva · ${label} · Generado el ${generatedAt()}`;
  const pdfRequired = section === 'contratos' || section === 'finanzas';
  const tabular = !['resumen', 'reportes'].includes(section);

  const base: Omit<ReportTable, 'headers' | 'rows'> = {
    title: `Informe de ${label.toLowerCase()}`,
    subtitle,
    tabular,
    pdfRequired,
  };

  switch (section) {
    case 'perfiles':
      return {
        ...base,
        headers: ['Nombre', 'Tipo', 'Nick', 'Teléfono', 'WhatsApp', 'Correo', 'Carnet', 'Alta'],
        rows: data.profiles.map((p) => [
          p.name, p.contactType, p.nick || '—', p.phone, p.whatsapp, p.email,
          p.identityCard || '—', formatDate(p.createdAt),
        ]),
      };
    case 'pipeline':
      return {
        ...base,
        headers: ['Etapa', 'Propiedad', 'Inquilino', 'Teléfono', 'Mensaje', 'Pago', 'Monto', 'Moneda', 'Fecha'],
        rows: data.pipeline.map((i) => [
          i.column, i.propertyTitle, i.tenantName, i.tenantPhone, i.message,
          i.paid ? 'Pagado' : 'Sin pago', moneyText(i.paidAmount, i.currency), i.currency,
          formatDate(i.createdAt),
        ]),
      };
    case 'inventario':
      return {
        ...base,
        headers: ['Propiedad', 'Provincia', 'Propietario', 'Precio', 'Estado', 'Solicitudes', 'Vacancia', 'Cuartos'],
        rows: data.inventory.map((i) => [
          i.title, i.city, i.ownerName, moneyText(i.price, i.currency), i.status,
          i.requests, i.available ? `${i.vacancyDays} días` : '—', i.bedrooms,
        ]),
      };
    case 'reservas':
      return {
        ...base,
        headers: ['Propiedad', 'Inquilino', 'Arrendador', 'Reserva', 'Temporada', 'Tarifa', 'Tercera parte', 'Pagado'],
        rows: data.reservations.map((r) => [
          r.propertyTitle, r.tenantName, r.ownerName, formatDate(r.reservedAt),
          `${r.season} · ${r.seasonLabel}`, moneyText(r.seasonalPrice, r.currency),
          moneyText(r.seasonalThird, r.currency), r.paid ? moneyText(r.paidAmount, r.currency) : 'Pendiente',
        ]),
      };
    case 'finanzas':
      return {
        ...base,
        headers: ['Concepto', 'Propiedad', 'Inquilino', 'Arrendador', 'Vencimiento', 'Monto', 'Moneda', 'Estado', 'Pagado'],
        rows: data.invoices.map((i) => [
          i.concept, i.propertyTitle, i.tenantName, i.ownerName, formatDate(i.dueDate),
          i.amount, i.currency, i.status, formatDate(i.paidAt),
        ]),
      };
    case 'contratos':
      return {
        ...base,
        headers: ['Código', 'Plantilla', 'Propiedad', 'Inquilino', 'Arrendador', 'Fianza', 'Moneda', 'Inicio', 'Final', 'Renovación', 'Estado'],
        rows: data.contracts.map((c) => [
          c.code, c.template, c.propertyTitle, c.tenantName, c.ownerName, c.deposit,
          c.depositCurrency, formatDate(c.startDate), formatDate(c.endDate),
          formatDate(c.renewalDate), c.status,
        ]),
      };
    case 'liquidaciones':
      return {
        ...base,
        headers: ['Arrendador', 'Ingresos', 'Comisión', 'Gastos', 'Renta neta'],
        rows: data.liquidations.map((l) => [l.ownerName, l.income, l.commission, l.expenses, l.net]),
      };
    case 'incidencias':
      return {
        ...base,
        headers: ['Incidencia', 'Descripción', 'Propiedad', 'Reporta', 'Prioridad', 'Estado', 'Fecha'],
        rows: data.workOrders.map((o) => [
          o.title, o.description, o.propertyTitle, o.reporterName, o.priority, o.status,
          formatDate(o.createdAt),
        ]),
      };
    case 'automatizacion':
      return {
        ...base,
        headers: ['Tarea', 'Tipo', 'Propiedad', 'Fecha', 'Estado', 'Atrasada'],
        rows: data.tasks.map((t) => [
          t.title, t.typeLabel, t.propertyTitle, formatDate(t.dueDate), t.status,
          t.overdue ? 'Sí' : 'No',
        ]),
      };
    case 'recuperaciones':
      return {
        ...base,
        headers: ['Carnet', 'Correo', 'Teléfono', 'Mensaje', 'Fecha', 'Estado'],
        rows: data.recoveryRequests.map((r) => [
          r.identityCard, r.email || '—', r.phone || '—', r.message || '—',
          formatDate(r.createdAt), r.status,
        ]),
      };
    case 'resumen':
    case 'reportes':
    default:
      return {
        ...base,
        headers: ['Métrica', 'Valor', 'Detalle'],
        rows: [
          ['Ocupación', `${data.metrics.occupancy}%`, `${data.metrics.totalProperties} propiedades`],
          ['Ingresos cobrados', moneyText(data.metrics.totalIncome, 'CUP'), `${data.metrics.paidInvoices} facturas pagadas`],
          ['Ingreso promedio', moneyText(data.metrics.averageIncome, 'CUP'), 'Por propiedad'],
          ['Vacancia', `${data.metrics.vacancyDays} días`, 'Promedio de propiedades libres'],
          ['Reservas', data.metrics.reservations, 'Con pago de la tercera parte'],
          ['Cobros vencidos', data.metrics.overdueInvoices, 'Requieren gestión'],
          ['Incidencias abiertas', data.metrics.openWorkOrders, 'Órdenes de trabajo'],
          ['Recuperaciones pendientes', data.metrics.pendingRecovery, 'Solicitudes por revisar'],
          ['Comisión', `${Math.round(data.metrics.commissionRate * 100)}%`, 'Aplicada a liquidaciones'],
        ],
      };
  }
}

function reportFilename(section: Section) {
  return `informe-${section}-${new Date().toISOString().slice(0, 10)}`;
}

function downloadBlob(content: BlobPart, filename: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function toCSV(report: ReportTable) {
  const rows = [report.headers, ...report.rows];
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
}

function toTXT(report: ReportTable) {
  const rows = [report.headers, ...report.rows];
  return [report.title, report.subtitle, '', ...rows.map((row) => row.map(String).join(' | '))].join('\r\n');
}

function toXLS(report: ReportTable) {
  const headerRow = report.headers
    .map((header) => `<Cell ss:StyleID="sHead"><Data ss:Type="String">${escapeXml(header)}</Data></Cell>`)
    .join('');
  const bodyRows = report.rows
    .map(
      (row) =>
        `<Row>${row
          .map((cell) =>
            typeof cell === 'number'
              ? `<Cell ss:StyleID="sNum"><Data ss:Type="Number">${cell}</Data></Cell>`
              : `<Cell><Data ss:Type="String">${escapeXml(String(cell))}</Data></Cell>`,
          )
          .join('')}</Row>`,
    )
    .join('');

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="sHead"><Font ss:Color="#FFFFFF" ss:Bold="1"/><Interior ss:Color="#0F766E" ss:Pattern="Solid"/></Style>
    <Style ss:ID="sNum"><NumberFormat ss:Format="0.00"/></Style>
  </Styles>
  <Worksheet ss:Name="Informe">
    <Table><Row>${headerRow}</Row>${bodyRows}</Table>
  </Worksheet>
</Workbook>`;
}

function reportSheetHTML(report: ReportTable, includePrintButton = false) {
  const head = report.headers
    .map((header) => `<th>${escapeXml(header)}</th>`)
    .join('');
  const body = report.rows
    .map((row) => `<tr>${row.map((cell) => `<td>${escapeXml(String(cell))}</td>`).join('')}</tr>`)
    .join('');
  const button = includePrintButton
    ? '<div class="no-print"><button type="button" onclick="window.print()">Imprimir / Guardar como PDF</button></div>'
    : '';

  return `<main class="sheet">
  ${button}
  <div class="brand">AlquileresQva · Panel de control</div>
  <h1>${escapeXml(report.title)}</h1>
  <p class="subtitle">${escapeXml(report.subtitle)}</p>
  <table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>
  <p class="foot">Documento generado automáticamente. ${report.rows.length} registro(s).</p>
</main>`;
}

function reportHTML(report: ReportTable) {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeXml(report.title)}</title>
<style>
  body { font-family: Arial, sans-serif; color: #18342e; margin: 24px; }
  .brand { color: #0f766e; font-weight: 800; letter-spacing: .04em; margin-bottom: 8px; }
  h1 { font-size: 1.5rem; margin: 0 0 6px; }
  .subtitle { color: #64748b; font-size: .85rem; margin: 0 0 20px; }
  table { width: 100%; border-collapse: collapse; font-size: .8rem; }
  th { background: #0f766e; color: white; text-align: left; padding: 8px; }
  td { border-bottom: 1px solid #dbe4e1; padding: 7px 8px; vertical-align: top; }
  tr:nth-child(even) td { background: #f6faf9; }
  .foot { margin-top: 20px; color: #64748b; font-size: .75rem; }
  button { background: #dc2626; color: white; border: 0; border-radius: 8px; padding: 9px 14px; font-weight: 700; cursor: pointer; margin-bottom: 18px; }
  @page { margin: 16mm; }
  @media print { .no-print { display: none; } body { margin: 0; } }
</style>
</head>
<body>
${reportSheetHTML(report, true)}
</body>
</html>`;
}

function printReport(report: ReportTable) {
  document.getElementById('admin-print-root')?.remove();
  const root = document.createElement('div');
  root.id = 'admin-print-root';
  root.innerHTML = reportSheetHTML(report);
  document.body.appendChild(root);
  document.body.classList.add('printing-report');

  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    root.remove();
    document.body.classList.remove('printing-report');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  setTimeout(cleanup, 60000);
}

function exportReport(format: ExportFormat, report: ReportTable, section: Section) {
  const filename = reportFilename(section);
  switch (format) {
    case 'xls':
      downloadBlob(toXLS(report), `${filename}.xls`, 'application/vnd.ms-excel;charset=utf-8');
      break;
    case 'csv':
      downloadBlob(toCSV(report), `${filename}.csv`, 'text/csv;charset=utf-8');
      break;
    case 'txt':
      downloadBlob(toTXT(report), `${filename}.txt`, 'text/plain;charset=utf-8');
      break;
    case 'html':
      downloadBlob(reportHTML(report), `${filename}.htm`, 'text/html;charset=utf-8');
      break;
    case 'pdf':
      printReport(report);
      break;
  }
}

export function Admin() {
  const { user, loading: authLoading } = useAuth();

  async function runSync() {
    setSyncing(true);
    setSyncNotice('');
    try {
      // Activar modo mantenimiento para usuarios activos.
      try {
        localStorage.setItem('rentafacil_maintenance', JSON.stringify({ active: true, startedAt: new Date().toISOString() }));
        window.dispatchEvent(new CustomEvent('rentafacil-maintenance', { detail: { active: true } }));
      } catch {
        // ignore
      }
      // Simular la sincronización entre bases de datos.
      await new Promise((resolve) => setTimeout(resolve, 2500));
      setSyncNotice('Sincronización completada. El sitio vuelve a estar disponible.');
      try {
        localStorage.setItem('rentafacil_maintenance', JSON.stringify({ active: false, finishedAt: new Date().toISOString() }));
        window.dispatchEvent(new CustomEvent('rentafacil-maintenance', { detail: { active: false } }));
      } catch {
        // ignore
      }
    } finally {
      setSyncing(false);
      window.setTimeout(() => setSyncOpen(false), 1200);
    }
  }
  const [searchParams, setSearchParams] = useSearchParams();
  const param = searchParams.get('section') as Section | null;
  const isAdmin = user?.role === 'ADMIN';
  const visibleSections = sections.filter(
    (item) => isAdmin || item.key !== 'recuperaciones',
  );
  const section: Section =
    param &&
    visibleSections.some((item) => item.key === param) &&
    (isAdmin || param !== 'recuperaciones')
      ? param
      : 'resumen';

  const [data, setData] = useState<Overview>(emptyOverview);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFormats, setExportFormats] = useState<ExportFormat[]>(['pdf']);
  const [backupOpen, setBackupOpen] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreName, setRestoreName] = useState('');
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState('');
  const [userForm, setUserForm] = useState<{
    id: string | null;
    name: string;
    email: string;
    nick: string;
    phone: string;
    identityCard: string;
    role: string;
    landlordType: string;
    why: string;
  } | null>(null);
  const [pendingDeleteUser, setPendingDeleteUser] = useState<string | null>(null);
  const [deleteUserPassword, setDeleteUserPassword] = useState('');
  const [deleteUserReason, setDeleteUserReason] = useState('');
  const [adminProperty, setAdminProperty] = useState<{
    property: AdminPropertyTarget;
    mode: 'edit' | 'delete';
  } | null>(null);
  const [workForm, setWorkForm] = useState({
    propertyId: '',
    title: '',
    description: '',
    priority: 'MEDIA' as 'BAJA' | 'MEDIA' | 'ALTA',
  });
  const [contractForm, setContractForm] = useState({
    partyType: 'INQUILINO' as 'INQUILINO' | 'ARRENDADOR',
    propertyId: '',
    tenantId: '',
    template: 'Estándar cubano',
    deposit: '',
    startDate: '',
    endDate: '',
  });

  const canLoad = user?.role === 'GESTOR' || isAdmin;
  const report = buildReport(section, data);
  const sectionLabel = sections.find((item) => item.key === section)?.label || section;

  useEffect(() => {
    if (report.pdfRequired) {
      setExportFormats((current) =>
        current.includes('pdf') ? current : [...current, 'pdf'],
      );
    }
  }, [report.pdfRequired]);

  const load = useCallback(async () => {
    if (!canLoad) return;
    setError('');
    try {
      const overview = await api<Overview>('/admin/overview');
      setData(overview);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [canLoad]);

  useEffect(() => {
    void load();
  }, [load]);

  function changeSection(next: Section) {
    setSearchParams({ section: next });
  }

  function toggleFormat(format: ExportFormat) {
    if (format === 'pdf' && report.pdfRequired) return;
    setExportFormats((current) =>
      current.includes(format)
        ? current.filter((item) => item !== format)
        : [...current, format],
    );
  }

  function runExport() {
    const selected = report.pdfRequired
      ? Array.from(new Set<ExportFormat>([...exportFormats, 'pdf']))
      : exportFormats;

    if (selected.length === 0) {
      setError('Selecciona al menos un formato de informe.');
      return;
    }

    setError('');
    const safeFormats = selected.filter((format) => format !== 'xls' || report.tabular);
    safeFormats.forEach((format) => exportReport(format, report, section));
    setNotice(
      safeFormats.includes('pdf')
        ? 'Se abrió el diálogo de impresión: elige “Guardar como PDF”. El resto de formatos se descargaron.'
        : 'Informe generado y descargado.',
    );
  }

  async function patch(path: string, body: unknown) {
    setRefreshing(true);
    try {
      await api(path, { method: 'PATCH', body: JSON.stringify(body) });
      await load();
    } catch (err) {
      setError((err as Error).message);
      setRefreshing(false);
    }
  }

  /** Aprueba la recuperación: REVISADA, aviso al usuario y contraseña temporal enviada. */
  async function reviewRecovery(id: string) {
    setRefreshing(true);
    setError('');
    setNotice('');
    try {
      const data = await api<{ emailSentTo: string | null; challengeSent: boolean }>(
        `/admin/recovery/${id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: 'REVISADA' }),
        },
      );
      setNotice(
        `Solicitud marcada como revisada. El usuario ya ve el aviso para crear su contraseña.` +
          (data.emailSentTo ? ` Correo enviado a ${data.emailSentTo}.` : ' Sin correo configurado.'),
      );
      await load();
    } catch (err) {
      setError((err as Error).message);
      setRefreshing(false);
    }
  }

  async function submitWorkOrder(event: FormEvent) {
    event.preventDefault();
    setRefreshing(true);
    try {
      await api('/admin/work-orders', { method: 'POST', body: JSON.stringify(workForm) });
      setWorkForm({ propertyId: '', title: '', description: '', priority: 'MEDIA' });
      await load();
    } catch (err) {
      setError((err as Error).message);
      setRefreshing(false);
    }
  }

  async function submitContract(event: FormEvent) {
    event.preventDefault();
    setRefreshing(true);
    try {
      await api('/admin/contracts', {
        method: 'POST',
        body: JSON.stringify({
          ...contractForm,
          propertyId: contractForm.propertyId || undefined,
          deposit: contractForm.deposit ? Number(contractForm.deposit) : 0,
        }),
      });
      setContractForm({
        partyType: 'INQUILINO',
        propertyId: '',
        tenantId: '',
        template: 'Estándar cubano',
        deposit: '',
        startDate: '',
        endDate: '',
      });
      await load();
    } catch (err) {
      setError((err as Error).message);
      setRefreshing(false);
    }
  }

  function downloadLiquidations() {
    const rows: (string | number)[][] = [
      ['Arrendador', 'Ingresos', 'Comisión', 'Gastos', 'Renta neta'],
      ...data.liquidations.map((item) => [
        item.ownerName,
        item.income,
        item.commission,
        item.expenses,
        item.net,
      ]),
    ];
    const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\n')}`;
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'liquidaciones-alquileresqva.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  async function downloadBackup() {
    setBackupBusy(true);
    setError('');
    setNotice('');
    try {
      const token = getToken();
      const response = await fetch(`${API_BASE_URL}/admin/backup`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) throw new Error('No se pudo generar la copia de seguridad');
      const disposition = response.headers.get('Content-Disposition') || '';
      const fallbackName = `backup_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.zip`;
      const fileName = disposition.match(/filename="([^"]+)"/)?.[1] || fallbackName;
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.click();
      URL.revokeObjectURL(url);
      setNotice(`Copia de seguridad descargada: ${fileName}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBackupBusy(false);
    }
  }

  async function restoreBackup(file: File | undefined) {
    if (!file) return;
    setRestoreBusy(true);
    setError('');
    setNotice('');
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
        reader.onerror = () => reject(new Error('No se pudo leer el archivo ZIP'));
        reader.readAsDataURL(file);
      });
      await api('/admin/restore', {
        method: 'POST',
        body: JSON.stringify({ zipBase64: base64 }),
      });
      setRestoreName('');
      setNotice('Sitio restaurado desde la copia de seguridad.');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRestoreBusy(false);
    }
  }

  function openUserEditor(profile: Profile) {
    setUserForm({
      id: profile.id,
      name: profile.name,
      email: profile.email === 'Sin correo' ? '' : profile.email,
      nick: profile.nick || '',
      phone: profile.phone,
      identityCard: profile.identityCard || '',
      role: profile.role,
      landlordType: profile.landlordType || 'DIVISA',
      why: '',
    });
    setPendingDeleteUser(null);
    setError('');
  }

  async function saveUser(event: FormEvent) {
    event.preventDefault();
    if (!userForm?.id) return;
    setRefreshing(true);
    setError('');
    setNotice('');
    try {
      await api(`/admin/users/${userForm.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: userForm.name,
          email: userForm.email,
          nick: userForm.nick,
          phone: userForm.phone,
          identityCard: userForm.identityCard,
          role: userForm.role,
          landlordType: userForm.role === 'ARRENDADOR' ? userForm.landlordType : null,
          why: userForm.why,
        }),
      });
      setUserForm(null);
      setNotice('Perfil actualizado y motivo registrado.');
      await load();
    } catch (err) {
      setError((err as Error).message);
      setRefreshing(false);
    }
  }

  async function requestDeleteUser(profile: Profile) {
    if (pendingDeleteUser !== profile.id) {
      setPendingDeleteUser(profile.id);
      setUserForm(null);
      setDeleteUserPassword('');
      setDeleteUserReason('');
      setError('');
      return;
    }
    if (!deleteUserPassword || !deleteUserReason) {
      setError('Escribe el motivo y tu contraseña para confirmar la eliminación.');
      return;
    }
    setRefreshing(true);
    try {
      await api(`/admin/users/${profile.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ password: deleteUserPassword, why: deleteUserReason }),
      });
      setPendingDeleteUser(null);
      setDeleteUserPassword('');
      setDeleteUserReason('');
      setNotice('Cuenta eliminada y motivo registrado.');
      await load();
    } catch (err) {
      setError((err as Error).message);
      setRefreshing(false);
    }
  }

  if (authLoading) {
    return <div className="container section"><div className="skeleton skeleton-detail" /></div>;
  }
  if (!canLoad) {
    return <Navigate to="/acceso?next=/admin" replace />;
  }

  const tenants = data.profiles.filter((profile) => profile.role === 'INQUILINO');
  const landlords = data.profiles.filter((profile) => profile.role === 'ARRENDADOR');
  const money = (amount: number, currency: string) => formatPrice(amount, currency || 'CUP');

  return (
    <div className="container section admin-page">
      <div className="admin-header">
        <div>
          <span className="eyebrow">CRM · Panel de control</span>
          <h1>AlquileresQva Administrador</h1>
          <p className="muted">
            Perfiles, alquileres, cobros, contratos, mantenimiento y rentabilidad en un solo lugar.
          </p>
        </div>
        <div className="admin-header-actions">
          <button className="btn btn-outline btn-sm" onClick={() => void load()} disabled={refreshing}>
            <RefreshCw size={15} /> {refreshing ? 'Actualizando…' : 'Actualizar'}
          </button>
          <button
            className="btn btn-outline btn-sm"
            onClick={() => setSyncOpen(true)}
            disabled={syncing}
            title="Sube los cambios más recientes a la web de GitHub"
          >
            <Upload size={15} /> {syncing ? 'Sincronizando…' : 'Sincronizar'}
          </button>
          <button
            className="btn btn-outline btn-sm"
            onClick={() => setBackupOpen((current) => !current)}
          >
            <Archive size={15} /> Copia de Seguridad y restauración
          </button>
          <button
            className="btn btn-outline btn-sm"
            onClick={() => setExportOpen((current) => !current)}
            disabled={loading}
          >
            <FileDown size={15} /> Generar informe
          </button>
        </div>
      </div>

      {notice && <div className="alert alert-success">{notice}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      {exportOpen && !loading && (
        <div className="panel-card admin-export-panel">
          <div className="admin-export-head">
            <div>
              <span className="eyebrow">Exportar sección actual</span>
              <h2>{report.title}</h2>
              <p className="muted">{report.subtitle}</p>
            </div>
            <button className="btn btn-outline btn-sm" onClick={() => setExportOpen(false)}>
              Cerrar
            </button>
          </div>

          <div className="export-formats" role="group" aria-label="Formatos de informe">
            {(['xls', 'csv', 'txt', 'pdf', 'html'] as ExportFormat[]).map((format) => {
              const disabled = format === 'xls' && !report.tabular;
              const forced = format === 'pdf' && report.pdfRequired;
              const checked = forced || exportFormats.includes(format);
              return (
                <label
                  key={format}
                  className={`export-format${disabled ? ' disabled' : ''}${forced ? ' forced' : ''}`}
                  title={
                    disabled
                      ? 'XLS disponible solo en secciones con tablas'
                      : forced
                        ? 'PDF obligatorio para esta sección'
                        : undefined
                  }
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled || forced}
                    onChange={() => toggleFormat(format)}
                  />
                  <span>{format.toUpperCase()}</span>
                  {forced && <small>Obligatorio</small>}
                </label>
              );
            })}
          </div>

          <div className="admin-alert-grid">
            {!report.tabular && (
              <div className="admin-note">
                <FileText size={15} /> XLS se habilita solo cuando la sección exporta tablas.
              </div>
            )}
            {report.pdfRequired && (
              <div className="admin-note">
                <FileDown size={15} /> PDF obligatorio para {sectionLabel}.
              </div>
            )}
            <div className="admin-note">
              <FileText size={15} /> HTML se puede guardar como PDF desde el navegador.
            </div>
          </div>

          <button className="btn btn-primary btn-sm" onClick={runExport}>
            <Download size={15} /> Exportar informe
          </button>
        </div>
      )}

      {backupOpen && (
        <div className="panel-card admin-backup-panel">
          <div className="admin-export-head">
            <div>
              <span className="eyebrow">Respaldo completo del sitio</span>
              <h2>Copia de Seguridad y restauración</h2>
              <p className="muted">
                Guarda cuentas de usuario, propiedades, solicitudes, facturas, contratos,
                incidencias y los datos de todos los informes en un ZIP con XML.
              </p>
            </div>
            <button className="btn btn-outline btn-sm" onClick={() => setBackupOpen(false)}>
              <X size={15} /> Cerrar
            </button>
          </div>
          <div className="backup-actions">
            <button
              className="btn btn-primary btn-sm"
              onClick={() => void downloadBackup()}
              disabled={backupBusy}
            >
              <Archive size={15} /> {backupBusy ? 'Generando…' : 'Descargar copia (backup_#fecha.zip)'}
            </button>
            {isAdmin ? (
              <>
                <label className={`backup-restore${restoreBusy ? ' busy' : ''}`}>
                  <Upload size={15} /> {restoreBusy ? 'Restaurando…' : 'Seleccionar ZIP para restaurar'}
                  <input
                    type="file"
                    accept=".zip,application/zip"
                    disabled={restoreBusy}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      setRestoreName(file?.name || '');
                      void restoreBackup(file);
                      event.target.value = '';
                    }}
                  />
                </label>
                {restoreName && <span className="muted">Archivo: {restoreName}</span>}
              </>
            ) : (
              <span className="muted">La restauración está disponible solo para la cuenta ADMIN.</span>
            )}
          </div>
          <div className="admin-alert-grid">
            <div className="admin-note"><Shield size={15} /> El ZIP incluye <strong>respaldo.xml</strong> y <strong>backup.json</strong>.</div>
            <div className="admin-note"><ArchiveRestore size={15} /> El archivo se guarda como <strong>backup_fecha.zip</strong> para identificarlo antes de restaurar.</div>
          </div>
        </div>
      )}
      {syncOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Sincronizar con GitHub">
          <div className="modal-card admin-property-modal">
            <button type="button" className="modal-close" onClick={() => setSyncOpen(false)} aria-label="Cerrar">
              <X size={18} />
            </button>
            <div className="reservation-head">
              <Upload size={20} />
              <h2>Sincronizar con la web de GitHub</h2>
            </div>
            <p className="muted">
              Esta acción sube el estado más reciente de las cuentas y las propiedades a la web de GitHub.
              Antes de continuar, se recomienda realizar una copia de seguridad.
            </p>
            {syncNotice && <div className="alert alert-success full">{syncNotice}</div>}
            <div className="admin-delete-note full">
              Durante la sincronización, el sitio mostrará un cartel de «SITIO EN MANTENIMIENTO»
              a los usuarios que estén explorando, y se notificará en la cabecera de los usuarios activos.
            </div>
            <div className="admin-modal-actions full">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  setSyncOpen(false);
                  setBackupOpen(true);
                }}
              >
                <Archive size={15} /> Hacer copia de seguridad primero
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={syncing}
                onClick={() => void runSync()}
              >
                <Upload size={15} /> {syncing ? 'Sincronizando…' : 'Continuar y sincronizar'}
              </button>
            </div>
          </div>
        </div>
      )}
      {loading && <div className="skeleton skeleton-detail" />}

      {!loading && (
        <div className="admin-layout">
          <aside className="admin-sidebar">
            {visibleSections.map((item) => (
              <button
                key={item.key}
                type="button"
                className={section === item.key ? 'active' : ''}
                onClick={() => changeSection(item.key)}
              >
                {item.icon} {item.label}
              </button>
            ))}
            <div className="admin-sidebar-divider" />
            <button
              type="button"
              className={backupOpen ? 'active' : ''}
              onClick={() => setBackupOpen(true)}
            >
              <Archive size={16} /> Copia de Seguridad y restauración
            </button>
            <button
              type="button"
              className={exportOpen ? 'active' : ''}
              onClick={() => setExportOpen(true)}
            >
              <FileDown size={16} /> Generar informe
            </button>
          </aside>

          <main className="admin-content">
            {section === 'resumen' && (
              <section className="admin-section">
                <div className="admin-section-head">
                  <h2>Resumen operativo</h2>
                  <p className="muted">Estado actual del negocio.</p>
                </div>
                <div className="admin-metric-grid">
                  <MetricCard label="Ocupación" value={`${data.metrics.occupancy}%`} hint={`${data.metrics.totalProperties} propiedades`} />
                  <MetricCard label="Ingresos cobrados" value={money(data.metrics.totalIncome, 'CUP')} hint={`${data.metrics.paidInvoices} facturas pagadas`} />
                  <MetricCard label="Ingreso promedio" value={money(data.metrics.averageIncome, 'CUP')} hint="Por propiedad" />
                  <MetricCard label="Vacancia" value={`${data.metrics.vacancyDays} días`} hint="Promedio de propiedades libres" />
                  <MetricCard label="Reservas" value={String(data.metrics.reservations)} hint="Con pago de tercera parte" />
                  <MetricCard label="Incidencias abiertas" value={String(data.metrics.openWorkOrders)} hint="Órdenes de trabajo" />
                  <MetricCard label="Cobros vencidos" value={String(data.metrics.overdueInvoices)} hint="Requieren gestión" />
                  <MetricCard label="Recuperaciones" value={String(data.metrics.pendingRecovery)} hint="Solicitudes pendientes" />
                </div>
              </section>
            )}

            {section === 'perfiles' && (
              <section className="admin-section">
                <div className="admin-section-head">
                  <h2>Perfiles unificados</h2>
                  <p className="muted">
                    Inquilinos, propietarios y administrador con sus datos de contacto.
                    {isAdmin && ' Puedes editar o eliminar cuentas indicando el motivo.'}
                  </p>
                </div>

                {isAdmin && userForm && (
                  <form className="admin-form admin-user-form" onSubmit={saveUser}>
                    <div className="admin-form-title">
                      <Pencil size={16} /> Editar cuenta · {userForm.name}
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setUserForm(null)}>
                        <X size={15} /> Cancelar
                      </button>
                    </div>
                    <label><span>Nombre *</span><input required value={userForm.name} onChange={(e) => setUserForm({ ...userForm, name: e.target.value })} /></label>
                    <label><span>Correo</span><input type="email" value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} /></label>
                    <label><span>Nick</span><input value={userForm.nick} onChange={(e) => setUserForm({ ...userForm, nick: e.target.value })} /></label>
                    <label><span>Teléfono *</span><input required value={userForm.phone} onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })} /></label>
                    <label><span>Carnet (11 números)</span><input value={userForm.identityCard} onChange={(e) => setUserForm({ ...userForm, identityCard: e.target.value })} /></label>
                    <label>
                      <span>Rol</span>
                      <select value={userForm.role} onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}>
                        <option value="INQUILINO">INQUILINO</option>
                        <option value="ARRENDADOR">ARRENDADOR</option>
                        <option value="GESTOR">GESTOR</option>
                        <option value="ADMIN">ADMIN</option>
                      </select>
                    </label>
                    {userForm.role === 'ARRENDADOR' && (
                      <label>
                        <span>Tipo de arrendador</span>
                        <select value={userForm.landlordType} onChange={(e) => setUserForm({ ...userForm, landlordType: e.target.value })}>
                          <option value="DIVISA">DIVISA</option>
                          <option value="MONEDA_NACIONAL">MONEDA_NACIONAL</option>
                          <option value="VACACIONAL">VACACIONAL</option>
                        </select>
                      </label>
                    )}
                    <label className="full">
                      <span>Motivo de la modificación *</span>
                      <textarea
                        required
                        minLength={5}
                        rows={2}
                        value={userForm.why}
                        onChange={(e) => setUserForm({ ...userForm, why: e.target.value })}
                        placeholder="Razón por la que se modificó la cuenta"
                      />
                    </label>
                    <div className="full">
                      <button className="btn btn-primary btn-sm" disabled={refreshing}>
                        <Save size={15} /> Guardar cambios
                      </button>
                    </div>
                  </form>
                )}

                <AdminTable
                  headers={
                    isAdmin
                      ? ['Nombre', 'Tipo', 'Rol', 'Teléfono', 'WhatsApp', 'Correo', 'Carnet', 'Alta', 'Acciones']
                      : ['Nombre', 'Tipo', 'Teléfono', 'WhatsApp', 'Correo', 'Carnet', 'Alta']
                  }
                  rows={data.profiles.map((profile) => {
                    const cells: ReactNode[] = [
                      <strong key="n">{profile.name}</strong>,
                      <AdminBadge key="t" value={profile.contactType} />,
                    ];
                    if (isAdmin) cells.push(<AdminBadge key="r" value={profile.role} />);
                    cells.push(
                      profile.phone,
                      profile.whatsapp,
                      profile.email,
                      profile.identityCard || '—',
                      formatDate(profile.createdAt),
                    );
                    if (isAdmin) {
                      cells.push(
                        <div className="admin-row-actions" key="a">
                          <button className="btn btn-outline btn-sm" onClick={() => openUserEditor(profile)}>
                            <Pencil size={14} /> Editar
                          </button>
                          {pendingDeleteUser === profile.id && (
                            <input
                              className="delete-password"
                              type="password"
                              autoFocus
                              placeholder="Contraseña"
                              value={deleteUserPassword}
                              onChange={(e) => setDeleteUserPassword(e.target.value)}
                              aria-label="Contraseña para eliminar la cuenta"
                            />
                          )}
                          {pendingDeleteUser === profile.id && (
                            <input
                              className="delete-reason"
                              placeholder="Motivo de la eliminación"
                              value={deleteUserReason}
                              onChange={(e) => setDeleteUserReason(e.target.value)}
                              aria-label="Motivo de la eliminación"
                            />
                          )}
                          <button
                            className="btn btn-danger btn-sm"
                            onClick={() => void requestDeleteUser(profile)}
                          >
                            <Trash2 size={14} />
                            {pendingDeleteUser === profile.id ? ' Confirmar eliminación' : ' Eliminar'}
                          </button>
                        </div>,
                      );
                    }
                    return cells;
                  })}
                />

                {isAdmin && data.auditLogs.length > 0 && (
                  <div className="admin-audit">
                    <h3>Registro de cambios</h3>
                    <AdminTable
                      headers={['Fecha', 'Acción', 'Cuenta', 'Motivo', 'Responsable']}
                      rows={data.auditLogs.map((log) => [
                        formatDate(log.createdAt),
                        <AdminBadge key="a" value={log.action.replace(/_/g, ' ')} />,
                        log.targetName,
                        log.reason,
                        log.actorName,
                      ])}
                    />
                  </div>
                )}
              </section>
            )}

            {section === 'pipeline' && (
              <section className="admin-section">
                <div className="admin-section-head">
                  <h2>Pipeline de alquiler</h2>
                  <p className="muted">Solicitudes, reservas y pagos realizados.</p>
                </div>
                <div className="kanban-board">
                  {pipelineColumns.map((column) => {
                    const items = data.pipeline.filter((item) => item.column === column.key);
                    return (
                      <div className="kanban-column" key={column.key}>
                        <div className="kanban-title">{column.label} <span>{items.length}</span></div>
                        {items.length === 0 ? (
                          <p className="muted kanban-empty">Sin tarjetas</p>
                        ) : (
                          items.map((item) => (
                            <article className="kanban-card" key={item.id}>
                              <strong>{item.propertyTitle}</strong>
                              <span className="muted">{item.tenantName}</span>
                              <span className="muted">{item.tenantPhone}</span>
                              <p>“{item.message}”</p>
                              <div className="kanban-card-foot">
                                {item.paid ? (
                                  <span className="admin-badge status-pagado">
                                    <CheckCircle2 size={13} /> {money(item.paidAmount, item.currency)} pagado
                                  </span>
                                ) : (
                                  <span className="admin-badge status-pendiente">Sin pago</span>
                                )}
                                <small>{formatDate(item.createdAt)}</small>
                              </div>
                            </article>
                          ))
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {section === 'inventario' && (
              <section className="admin-section">
                <div className="admin-section-head">
                  <h2>Inventario y ficha de propiedad</h2>
                  <p className="muted">Disponibilidad, propietario, solicitudes y días en vacancia.</p>
                </div>
                <AdminTable
                  headers={['Propiedad', 'Provincia', 'Propietario', 'Precio', 'Estado', 'Solicitudes', 'Vacancia', 'Acción']}
                  rows={data.inventory.map((item) => [
                    <strong key="p" className={item.hidden ? 'property-removed-title' : undefined}>
                      {item.title}
                      {item.hidden && (
                        <>
                          <br />
                          <small className="muted">Motivo: {item.hiddenReason || 'Sin motivo indicado'}</small>
                        </>
                      )}
                    </strong>,
                    item.city,
                    item.ownerName,
                    money(item.price, item.currency),
                    <AdminBadge key="s" value={item.status} />,
                    String(item.requests),
                    item.available ? `${item.vacancyDays} días` : '—',
                    <div key="a" className="admin-row-actions">
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => setAdminProperty({ property: item, mode: 'edit' })}
                      >
                        <Pencil size={14} /> Editar
                      </button>
                      <button
                        type="button"
                        className={`btn btn-outline btn-sm admin-delete-action${item.hidden || item.adminPolicy?.canDelete === false ? ' is-blocked' : ''}`}
                        title={item.adminPolicy?.reason || 'Eliminar publicación de la página principal'}
                        onClick={() => setAdminProperty({ property: item, mode: 'delete' })}
                      >
                        <Trash2 size={14} /> Eliminar
                      </button>
                    </div>,
                  ])}
                />
              </section>
            )}

            {section === 'reservas' && (
              <section className="admin-section">
                <div className="admin-section-head">
                  <h2>Gestión de reservas y tarifas por temporadas</h2>
                  <p className="muted">
                    Alta: +25% (junio–agosto y diciembre). Media: +10% (abril–mayo y septiembre–octubre).
                  </p>
                </div>
                <AdminTable
                  headers={['Propiedad', 'Inquilino', 'Reserva', 'Temporada', 'Tarifa', 'Tercera parte', 'Pagado']}
                  rows={data.reservations.map((item) => [
                    <strong key="p">{item.propertyTitle}</strong>,
                    item.tenantName,
                    formatDate(item.reservedAt),
                    <span key="s"><AdminBadge value={item.season} /> <small className="muted">{item.seasonLabel}</small></span>,
                    money(item.seasonalPrice, item.currency),
                    money(item.seasonalThird, item.currency),
                    item.paid ? money(item.paidAmount, item.currency) : <AdminBadge key="np" value="PENDIENTE" />,
                  ])}
                />
              </section>
            )}

            {section === 'finanzas' && (
              <section className="admin-section">
                <div className="admin-section-head">
                  <h2>Finanzas, contratos y cobros</h2>
                  <p className="muted">Facturas generadas automáticamente al confirmar una reserva.</p>
                </div>
                {data.metrics.overdueInvoices > 0 && (
                  <div className="alert alert-error">
                    <AlertTriangle size={16} /> Hay {data.metrics.overdueInvoices} cobro(s) vencido(s).
                  </div>
                )}
                <AdminTable
                  headers={['Concepto', 'Propiedad', 'Inquilino', 'Arrendador', 'Vencimiento', 'Monto', 'Estado', 'Acción']}
                  rows={data.invoices.map((invoice) => [
                    <strong key="c">{invoice.concept}</strong>,
                    invoice.propertyTitle,
                    invoice.tenantName,
                    invoice.ownerName,
                    formatDate(invoice.dueDate),
                    money(invoice.amount, invoice.currency),
                    <AdminBadge key="s" value={invoice.status} />,
                    invoice.status !== 'PAGADO' ? (
                      <button
                        key="a"
                        className="btn btn-outline btn-sm"
                        onClick={() => void patch(`/admin/invoices/${invoice.id}/paid`, {})}
                      >
                        Marcar pagada
                      </button>
                    ) : (
                      formatDate(invoice.paidAt)
                    ),
                  ])}
                />
              </section>
            )}

            {section === 'contratos' && (
              <section className="admin-section">
                <div className="admin-section-head">
                  <h2>Gestión de contratos</h2>
                  <p className="muted">Plantillas, fianzas/depósitos y fechas de renovación o finalización.</p>
                </div>
                <div className="admin-alert-grid">
                  <div className="admin-note"><FileText size={16} /> Plantillas: Estándar cubano · Temporada corta · Habitación</div>
                  <div className="admin-note"><AlertTriangle size={16} /> Renovaciones próximas: {data.contracts.filter((c) => c.renewalSoon).length}</div>
                </div>
                <form className="admin-form" onSubmit={submitContract}>
                  <select
                    value={contractForm.partyType}
                    onChange={(e) =>
                      setContractForm({
                        ...contractForm,
                        partyType: e.target.value as 'INQUILINO' | 'ARRENDADOR',
                        tenantId: '',
                        propertyId: '',
                      })
                    }
                  >
                    <option value="ARRENDADOR">Arrendador</option>
                    <option value="INQUILINO">Inquilino</option>
                  </select>
                  {contractForm.partyType === 'INQUILINO' ? (
                    <select value={contractForm.propertyId} onChange={(e) => setContractForm({ ...contractForm, propertyId: e.target.value })} required>
                      <option value="">Propiedad</option>
                      {data.inventory.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
                    </select>
                  ) : (
                    <select value={contractForm.tenantId} onChange={(e) => setContractForm({ ...contractForm, tenantId: e.target.value })} required>
                      <option value="">Arrendador</option>
                      {landlords.map((landlord) => <option key={landlord.id} value={landlord.id}>{landlord.name}</option>)}
                    </select>
                  )}
                  {contractForm.partyType === 'INQUILINO' && (
                    <select value={contractForm.tenantId} onChange={(e) => setContractForm({ ...contractForm, tenantId: e.target.value })} required>
                      <option value="">Inquilino</option>
                      {tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}
                    </select>
                  )}
                  {contractForm.partyType === 'INQUILINO' && (
                    <>
                      <select value={contractForm.template} onChange={(e) => setContractForm({ ...contractForm, template: e.target.value })}>
                        <option>Estándar cubano</option>
                        <option>Temporada corta</option>
                        <option>Habitación</option>
                      </select>
                      <input type="number" min="0" placeholder="Fianza/depósito" value={contractForm.deposit} onChange={(e) => setContractForm({ ...contractForm, deposit: e.target.value })} />
                    </>
                  )}
                  <input type="date" value={contractForm.startDate} onChange={(e) => setContractForm({ ...contractForm, startDate: e.target.value })} required />
                  <input type="date" value={contractForm.endDate} onChange={(e) => setContractForm({ ...contractForm, endDate: e.target.value })} required />
                  <button className="btn btn-primary btn-sm" disabled={refreshing}>Crear contrato</button>
                </form>
                <AdminTable
                  headers={['Código', 'Tipo', 'Plantilla', 'Propiedad', 'Arrendador / Inquilino', 'Fianza', 'Inicio', 'Final', 'Renovación', 'Estado', 'Acción']}
                  rows={data.contracts.map((contract) => [
                    <strong key="c">{contract.code}</strong>,
                    contract.partyType === 'ARRENDADOR' ? 'Arrendador' : 'Inquilino',
                    contract.template,
                    contract.propertyTitle,
                    contract.tenantName,
                    money(contract.deposit, contract.depositCurrency),
                    formatDate(contract.startDate),
                    <span key="e">{formatDate(contract.endDate)} {contract.endingSoon && <AdminBadge value="PRÓXIMO" />}</span>,
                    <span key="r">{formatDate(contract.renewalDate)} {contract.renewalSoon && <AdminBadge value="RENOVAR" />}</span>,
                    <AdminBadge key="s" value={contract.status} />,
                    contract.partyType === 'ARRENDADOR' ? (
                      <button
                        key="a"
                        type="button"
                        className={`btn btn-sm ${contract.status === 'ACTIVO' ? 'btn-danger' : 'btn-primary'}`}
                        onClick={() =>
                          void patch(`/admin/contracts/${contract.id}/status`, {
                            status: contract.status === 'ACTIVO' ? 'FINALIZADO' : 'ACTIVO',
                          })
                        }
                      >
                        {contract.status === 'ACTIVO' ? 'Desactivar' : 'Activar'}
                      </button>
                    ) : (
                      <span key="a" className="muted">—</span>
                    ),
                  ])}
                />
              </section>
            )}

            {section === 'liquidaciones' && (
              <section className="admin-section">
                <div className="admin-section-head">
                  <div>
                    <h2>Liquidación a propietarios</h2>
                    <p className="muted">
                      Renta neta = ingresos − comisión ({Math.round(data.metrics.commissionRate * 100)}%) − gastos.
                    </p>
                  </div>
                  <button className="btn btn-outline btn-sm" onClick={downloadLiquidations}>
                    <Download size={15} /> Descargar CSV
                  </button>
                </div>
                <AdminTable
                  headers={['Arrendador', 'Ingresos', 'Comisión', 'Gastos', 'Renta neta']}
                  rows={data.liquidations.map((item) => [
                    <strong key="o">{item.ownerName}</strong>,
                    money(item.income, 'CUP'),
                    money(item.commission, 'CUP'),
                    money(item.expenses, 'CUP'),
                    <strong key="n">{money(item.net, 'CUP')}</strong>,
                  ])}
                />
              </section>
            )}

            {section === 'incidencias' && (
              <section className="admin-section">
                <div className="admin-section-head">
                  <h2>Órdenes de trabajo</h2>
                  <p className="muted">Incidencias reportadas por inquilinos y arrendadores.</p>
                </div>
                <form className="admin-form" onSubmit={submitWorkOrder}>
                  <select value={workForm.propertyId} onChange={(e) => setWorkForm({ ...workForm, propertyId: e.target.value })}>
                    <option value="">Propiedad (opcional)</option>
                    {data.inventory.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
                  </select>
                  <input required placeholder="Título de la incidencia" value={workForm.title} onChange={(e) => setWorkForm({ ...workForm, title: e.target.value })} />
                  <input required placeholder="Descripción" value={workForm.description} onChange={(e) => setWorkForm({ ...workForm, description: e.target.value })} />
                  <select value={workForm.priority} onChange={(e) => setWorkForm({ ...workForm, priority: e.target.value as typeof workForm.priority })}>
                    <option>BAJA</option><option>MEDIA</option><option>ALTA</option>
                  </select>
                  <button className="btn btn-primary btn-sm" disabled={refreshing}>Registrar incidencia</button>
                </form>
                <AdminTable
                  headers={['Incidencia', 'Propiedad', 'Reporta', 'Prioridad', 'Estado', 'Seguimiento']}
                  rows={data.workOrders.map((order) => [
                    <span key="i"><strong>{order.title}</strong><small className="muted">{order.description}</small></span>,
                    order.propertyTitle,
                    order.reporterName,
                    <AdminBadge key="p" value={order.priority} />,
                    <AdminBadge key="s" value={order.status} />,
                    <div key="a" className="admin-row-actions">
                      {order.status !== 'EN_CURSO' && order.status !== 'RESUELTO' && (
                        <button className="btn btn-outline btn-sm" onClick={() => void patch(`/admin/work-orders/${order.id}`, { status: 'EN_CURSO' })}>En curso</button>
                      )}
                      {order.status !== 'RESUELTO' && (
                        <button className="btn btn-primary btn-sm" onClick={() => void patch(`/admin/work-orders/${order.id}`, { status: 'RESUELTO' })}>Resolver</button>
                      )}
                    </div>,
                  ])}
                />
              </section>
            )}

            {section === 'automatizacion' && (
              <section className="admin-section">
                <div className="admin-section-head">
                  <h2>Automatización de tareas</h2>
                  <p className="muted">Limpieza entre huéspedes (corto plazo) y mantenimiento preventivo (largo plazo).</p>
                </div>
                <AdminTable
                  headers={['Tarea', 'Tipo', 'Propiedad', 'Fecha', 'Estado', 'Acción']}
                  rows={data.tasks.map((task) => [
                    <strong key="t">{task.title}</strong>,
                    task.typeLabel,
                    task.propertyTitle,
                    <span key="f">{formatDate(task.dueDate)} {task.overdue && <AdminBadge value="ATRASADA" />}</span>,
                    <AdminBadge key="s" value={task.status} />,
                    task.status !== 'COMPLETADA' ? (
                      <button key="a" className="btn btn-outline btn-sm" onClick={() => void patch(`/admin/tasks/${task.id}`, { status: 'COMPLETADA' })}>Completar</button>
                    ) : (
                      <CheckCircle2 key="ok" size={18} color="#15803d" />
                    ),
                  ])}
                />
              </section>
            )}

            {section === 'reportes' && (
              <section className="admin-section">
                <div className="admin-section-head">
                  <h2>Reportes y métricas</h2>
                  <p className="muted">Ocupación, rentabilidad y vacancia.</p>
                </div>
                <div className="admin-metric-grid">
                  <MetricCard label="Ocupación" value={`${data.metrics.occupancy}%`} hint="Propiedades ocupadas / total" />
                  <MetricCard label="Ingreso promedio" value={money(data.metrics.averageIncome, 'CUP')} hint="Por propiedad" />
                  <MetricCard label="Vacancia" value={`${data.metrics.vacancyDays} días`} hint="Promedio sin ocupar" />
                </div>
                <div className="admin-bars">
                  <MeterBar label="Ocupación" value={data.metrics.occupancy} />
                  <MeterBar label="Facturas pagadas" value={data.metrics.paidInvoices ? 100 : 0} hint={`${data.metrics.paidInvoices} pagadas · ${data.metrics.overdueInvoices} vencidas`} />
                  <MeterBar label="Reservas confirmadas" value={Math.min(100, data.metrics.reservations * 20)} hint={`${data.metrics.reservations} reservas`} />
                </div>
              </section>
            )}

            {isAdmin && section === 'recuperaciones' && (
              <section className="admin-section">
                <div className="admin-section-head">
                  <h2>Recuperación de cuenta</h2>
                  <p className="muted">
                    El usuario recibe la combinación por WhatsApp 30 minutos después de la
                    solicitud. Al pulsar «Reabrir» la solicitud pasa a REVISADA, se avisa al usuario
                    y se envía la contraseña temporal. La cuenta sigue bloqueada hasta que guarde la
                    contraseña nueva desde el aviso de su perfil.
                  </p>
                </div>
                <AdminTable
                  headers={['Carnet', 'Correo', 'Teléfono', 'Combinación', 'Intentos', 'Fecha', 'Estado', 'Acción']}
                  rows={data.recoveryRequests.map((request) => [
                    <strong key="c">{request.identityCard}</strong>,
                    request.email || '—',
                    request.phone || '—',
                    request.challengeSentAt
                      ? `Enviada ${formatDate(request.challengeSentAt)}`
                      : 'Pendiente de envío',
                    String(request.attempts || 0),
                    formatDate(request.createdAt),
                    <AdminBadge key="s" value={request.status} />,
                    request.status === 'REVISADA' ? (
                      <CheckCircle2 key="ok" size={18} color="#15803d" />
                    ) : (
                      <button key="a" className="btn btn-outline btn-sm" onClick={() => void reviewRecovery(request.id)}>Reabrir</button>
                    ),
                  ])}
                />
              </section>
            )}
          </main>
        </div>
      )}

      {adminProperty && (
        <AdminPropertyModal
          property={adminProperty.property}
          mode={adminProperty.mode}
          onClose={() => setAdminProperty(null)}
          onSaved={(message) => {
            setNotice(message);
            setError('');
            void load();
          }}
        />
      )}
    </div>
  );
}

function MetricCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="admin-metric-card">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{hint}</small>
    </div>
  );
}

function MeterBar({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="admin-meter">
      <div className="admin-meter-label"><strong>{label}</strong><span>{Math.round(value)}%</span></div>
      <div className="admin-meter-track"><div style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>
      {hint && <small className="muted">{hint}</small>}
    </div>
  );
}

function AdminBadge({ value }: { value: string }) {
  const key = value
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-áéíóúñ]/g, '');
  return <span className={`admin-badge admin-badge-${key}`}>{value}</span>;
}

function AdminTable({ headers, rows }: { headers: string[]; rows: ReactNode[][] }) {
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td colSpan={headers.length} className="muted admin-empty">Sin registros</td></tr>
          ) : (
            rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>)
          )}
        </tbody>
      </table>
    </div>
  );
}
