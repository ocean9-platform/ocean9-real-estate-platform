export interface User {
  id: number;
  name: string;
  phone: string | null;
  email: string | null;
  role: Role;
  tier: string;
  cityId: number | null;
}

export type Role = "buyer" | "seller" | "broker" | "developer" | "crm" | "agent" | "legal" | "media" | "admin" | "management";
export const INTERNAL: Role[] = ["crm", "agent", "legal", "media", "admin", "management"];
export const isInternal = (r?: Role) => !!r && INTERNAL.includes(r);

export interface Listing {
  id: number;
  title: string;
  type: string;
  purpose: string;
  area: number | null;
  widthFt?: number | null;
  lengthFt?: number | null;
  price: number | null;
  facing: string | null;
  khata: string | null;
  approval: string | null;
  lat: number | null;
  lng: number | null;
  status: string;
  projectId: number | null;
  city: string;
  locality: string | null;
  cover: string | null;
  pricePerSqft: number | null;
}

export interface Meta {
  cities: { id: number; name: string; state: string; lat: number; lng: number }[];
  localities: { id: number; cityId: number; name: string }[];
  propertyTypes: string[];
  purposes: string[];
}
