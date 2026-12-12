export type PropertyType = 'APARTMENT' | 'HOUSE';
export type ApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
}

export interface Property {
  id: string;
  title: string;
  description: string;
  type: PropertyType;
  price: number;
  city: string;
  address: string;
  bedrooms: number;
  bathrooms: number;
  area: number;
  imageUrl: string | null;
  available: boolean;
  createdAt: string;
  owner: { id: string; name: string; phone?: string | null };
  favorite?: boolean;
  applied?: boolean;
  applicationsCount?: number;
}

export interface Application {
  id: string;
  propertyId: string;
  tenantId: string;
  message: string;
  monthlyIncome: number | null;
  moveInDate: string | null;
  status: ApplicationStatus;
  createdAt: string;
  property?: Pick<Property, 'id' | 'title' | 'price' | 'city' | 'imageUrl' | 'type'>;
  tenant?: User;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
