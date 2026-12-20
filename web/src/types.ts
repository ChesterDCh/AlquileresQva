export type PropertyType = 'APARTMENT' | 'HOUSE';
export type RentalType = 'HOURLY' | 'DAILY' | 'MONTHS' | 'INDEFINITE';
export type LandlordType = 'DIVISA' | 'MONEDA_NACIONAL' | 'VACACIONAL';
export type VacationKind = 'PLAYA' | 'PISCINA';
export type Currency = 'CUP' | 'USD' | 'EUR';
export type ApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type UserRole = 'ARRENDADOR' | 'INQUILINO' | 'GESTOR' | 'ADMIN';

export interface RecoveryStatus {
  status: string;
  pending: boolean;
  reviewed: boolean;
  challengeSentAt: string | null;
  expiresAt: string | null;
  canDelete: boolean;
  canSetPassword: boolean;
  notification: string | null;
  verifiedAt: string | null;
}

export interface User {
  id: string;
  name: string;
  email?: string | null;
  nick?: string | null;
  role?: UserRole;
  landlordType?: LandlordType | null;
  phone: string;
  identityCard?: string | null;
  identityDocumentUrl?: string | null;
  avatarUrl?: string | null;
  oauthProvider?: string | null;
  location?: string | null;
  whatsappPhone?: string | null;
  whatsappAlerts?: boolean;
  residentNational?: boolean;
  createdAt?: string;
}

export interface Owner {
  id: string;
  name: string;
  phone?: string | null;
}

export interface Property {
  id: string;
  title: string;
  description: string;
  type: PropertyType;
  rentalType?: RentalType;
  landlordType?: LandlordType;
  currency?: Currency;
  price: number;
  city: string; // Provincia
  address: string;
  bedrooms: number;
  bathrooms?: number | null;
  area?: number | null;
  imageUrl: string | null;
  imageUrls?: string[] | null;
  available: boolean;
  createdAt: string;
  owner: Owner;
  favorite?: boolean;
  viewedAt?: string | null;
  viewStatus?: 'NO_VISTO' | 'VISTO_RECIENTEMENTE' | 'VISTO';
  status?: 'DISPONIBLE' | 'RESERVADA' | 'OCUPADA' | 'RECHAZADA';
  canEdit?: boolean;
  editBlockedUntil?: string | null;
  editBlockReason?: string | null;
  applied?: boolean;
  applicationsCount?: number;
  favoritesCount?: number;
  hidden?: boolean;
  hiddenReason?: string | null;
  hiddenByName?: string | null;
  adminEditAt?: string | null;
  adminEditReason?: string | null;
  adminEditChanges?: string[];
  adminEditByName?: string | null;
  adminPolicy?: AdminDeletePolicy | null;
}

export interface AdminDeletePolicy {
  status: 'DISPONIBLE' | 'RESERVADA' | 'OCUPADA' | 'RECHAZADA';
  canDelete: boolean;
  reason: string | null;
  viewsCount: number;
  isRecent: boolean;
  isAvailable: boolean;
}

export interface Application {
  id: string;
  propertyId: string;
  tenantId: string;
  message: string;
  monthlyIncome: number | null;
  moveInDate: string | null;
  status: ApplicationStatus;
  reservationConfirmed?: boolean | null;
  reservedAt?: string | null;
  reservationAmount?: number | null;
  reservationCurrency?: string | null;
  createdAt: string;
  property?: Pick<Property, 'id' | 'title' | 'price' | 'currency' | 'city' | 'address' | 'imageUrl' | 'type'>;
  tenant?: User;
}

/** Aviso de una publicación nueva (propiedad o novedad del sitio). */
export interface PublicationNotice {
  id: string;
  title: string;
  summary: string;
  createdAt: string;
  kind?: 'PROPIEDAD' | 'WEB';
  propertyId?: string;
  url?: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface FeedAd {
  id: string;
  title: string;
  price: number;
  currency: string;
  location: string;
  phone: string;
  imageUrl: string | null;
  /** Renta vacacional: se avisa en el detalle del anuncio. */
  vacation?: boolean;
  beach?: boolean;
  pool?: boolean;
}

export interface FeedResponse {
  landlordType: LandlordType;
  sourceUrl: string;
  fetchedAt: string;
  snapshotAt?: string;
  live: boolean;
  items: FeedAd[];
}
