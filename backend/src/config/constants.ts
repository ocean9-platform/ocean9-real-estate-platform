/**
 * Business constants shared across modules. Change business rules here,
 * not inside route handlers.
 */
export const ROLES = [
  "buyer",
  "seller",
  "broker",
  "developer",
  "crm",
  "agent",
  "legal",
  "media",
  "admin",
  "management",
] as const;
export type Role = (typeof ROLES)[number];

export const INTERNAL_ROLES: Role[] = ["crm", "agent", "legal", "media", "admin", "management"];
export const EXTERNAL_ROLES: Role[] = ["buyer", "seller", "broker", "developer"];
/** Roles allowed to see the private document vault of any property. */
export const VAULT_ROLES: Role[] = ["crm", "agent", "legal", "admin", "management"];
/** Roles that run the whole business and are not limited to one city. */
export const GLOBAL_ROLES: Role[] = ["admin", "management"];

export const PROPERTY_TYPES = ["plot", "house", "flat", "farm_land", "commercial", "industrial"] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

export const PURPOSES = ["sale", "rent"] as const;

export const PROPERTY_STATUSES = [
  "submitted",
  "being_verified",
  "approved",
  "live",
  "sold",
  "rented",
  "withdrawn",
] as const;

export const LEAD_STATUSES = ["new", "contacted", "qualified", "converted", "dropped"] as const;
export const LEAD_SOURCES = ["direct", "referral", "social", "broker", "campaign", "website"] as const;

export const DEAL_STAGES = ["interest", "token_advance", "agreement", "registration", "title_transfer", "done", "cancelled"] as const;

export const RELATIONSHIPS = [
  "owner",
  "seller",
  "prospective_buyer",
  "buyer",
  "broker",
  "developer",
  "builder",
  "reseller",
  "gpa_holder",
  "tenant",
  "landlord",
] as const;

export const TIERS = ["platinum", "gold", "silver", "regular"] as const;

export const TASK_STATUSES = ["not_started", "in_progress", "done", "skipped"] as const;

/** Days after registration when ownership may be updated (requirement TX-5). */
export const TITLE_TRANSFER_DAYS = 60;

export const INTERACTION_CHANNELS = ["call", "message", "email", "whatsapp", "social", "visit", "note"] as const;
