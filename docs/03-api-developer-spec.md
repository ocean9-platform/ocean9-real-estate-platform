# Ocean@9 Platform — Complete API Developer Specification & Data Models

This document is the end-to-end API specification for frontend and backend developers building on the **Ocean@9** real estate platform. It includes exact endpoints, request payloads, TypeScript response interfaces, and realistic sample data for every operation.

---

## 1. Global Standards & Data Types

- **Base URL:** `/api`
- **Header for Authenticated Endpoints:** `Authorization: Bearer <jwt_token>`
- **Content-Type:** `application/json` (except file uploads which use `multipart/form-data` and CSV imports which use `text/csv`)

### Common TypeScript Enums & Utility Types

```typescript
export type Role =
  | "buyer"
  | "seller"
  | "broker"
  | "developer"
  | "crm"
  | "agent"
  | "legal"
  | "media"
  | "admin"
  | "management";

export type PropertyType = "plot" | "house" | "flat" | "farm_land" | "commercial" | "industrial";
export type Purpose = "sale" | "rent";
export type PropertyStatus = "submitted" | "being_verified" | "approved" | "live" | "sold" | "rented" | "withdrawn";
export type LeadStatus = "new" | "contacted" | "qualified" | "converted" | "dropped";
export type LeadSource = "direct" | "referral" | "social" | "broker" | "campaign" | "website";
export type DealStage = "interest" | "token_advance" | "agreement" | "registration" | "title_transfer" | "done" | "cancelled";
export type TaskStatus = "not_started" | "in_progress" | "done" | "skipped";
export type InteractionChannel = "call" | "message" | "email" | "whatsapp" | "social" | "visit" | "note";
export type UserTier = "platinum" | "gold" | "silver" | "regular";

export interface ApiErrorResponse {
  error: string;
  requestId: string;
  fields?: { field: string; message: string }[];
}
```

---

## 2. Authentication & Session API (`/api/auth`)

### 2.1 Request OTP
- **URL:** `POST /api/auth/otp/request`
- **Access:** Public (Rate limit: 10 per 15 min)
- **Request Payload:**
```json
{
  "phone": "9845000001"
}
```
- **Response Model (`TypeScript`):**
```typescript
export interface OtpRequestResponse {
  sent: boolean;
  devCode?: string; // Only present in development mode
}
```
- **Sample Response (`200 OK`):**
```json
{
  "sent": true,
  "devCode": "123456"
}
```

---

### 2.2 Verify OTP & Login / Signup
- **URL:** `POST /api/auth/otp/verify`
- **Access:** Public
- **Request Payload:**
```json
{
  "phone": "9845000001",
  "code": "123456",
  "name": "Ramesh Kumar",     // Required for new user registration (min 2 chars)
  "role": "buyer",            // Optional: "buyer" | "seller" | "broker" | "developer"
  "consent": true             // Required for new user registration
}
```
- **Response Model (`TypeScript`):**
```typescript
export interface UserPayload {
  id: number;
  name: string;
  phone: string | null;
  email: string | null;
  role: Role;
  tier: UserTier;
  cityId: number | null;
}

export interface AuthVerifyResponse {
  token: string;
  user: UserPayload;
}
```
- **Sample Response (`200 OK`):**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": 1,
    "name": "Ramesh Kumar",
    "phone": "9845000001",
    "email": null,
    "role": "buyer",
    "tier": "regular",
    "cityId": 1
  }
}
```

---

### 2.3 Staff Password Login
- **URL:** `POST /api/auth/login`
- **Access:** Public (Staff accounts: `crm`, `agent`, `legal`, `media`, `admin`, `management`)
- **Request Payload:**
```json
{
  "email": "crm@ocean9.in",
  "password": "Ocean@9demo"
}
```
- **Response Model (`TypeScript`):** Same as `AuthVerifyResponse`.
- **Sample Response (`200 OK`):**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": 3,
    "name": "Siddharth Rao",
    "phone": "9845000003",
    "email": "crm@ocean9.in",
    "role": "crm",
    "tier": "gold",
    "cityId": 1
  }
}
```

---

### 2.4 Get Current User Profile
- **URL:** `GET /api/auth/me`
- **Access:** Any signed-in user (`Bearer <token>`)
- **Response Model:** `{ user: UserPayload }`

---

## 3. Public Website API (`/api/public`)

### 3.1 Get Master Metadata
- **URL:** `GET /api/public/meta`
- **Access:** Public
- **Response Model (`TypeScript`):**
```typescript
export interface PublicMetaResponse {
  cities: { id: number; name: string; state: string; lat: number; lng: number }[];
  localities: { id: number; cityId: number; name: string }[];
  propertyTypes: PropertyType[];
  purposes: Purpose[];
}
```
- **Sample Response (`200 OK`):**
```json
{
  "cities": [
    { "id": 1, "name": "Mysore", "state": "Karnataka", "lat": 12.2958, "lng": 76.6394 }
  ],
  "localities": [
    { "id": 1, "cityId": 1, "name": "Gokulam" },
    { "id": 2, "cityId": 1, "name": "Vijayanagar" },
    { "id": 3, "cityId": 1, "name": "Jayalakshmipuram" }
  ],
  "propertyTypes": ["plot", "house", "flat", "farm_land", "commercial", "industrial"],
  "purposes": ["sale", "rent"]
}
```

---

### 3.2 Search & Filter Live Properties
- **URL:** `GET /api/public/properties`
- **Access:** Public
- **Query Parameters:**
  - `city` *(number)*: City ID (e.g. `1`)
  - `type` *(string)*: `plot` | `house` | `flat` | `farm_land` | `commercial` | `industrial`
  - `purpose` *(string)*: `sale` | `rent`
  - `locality` *(number)*: Locality ID
  - `minPrice`, `maxPrice` *(number)*: Price range in INR
  - `minArea`, `maxArea` *(number)*: Square feet
  - `q` *(string)*: Free text keyword search
  - `sort` *(string)*: `newest` | `price_asc` | `price_desc` | `area_desc` (default `newest`)
  - `page` *(number)*: Page number (default `1`)
  - `pageSize` *(number)*: Items per page (default `12`, max `50`)

- **Response Model (`TypeScript`):**
```typescript
export interface PublicPropertySummary {
  id: number;
  title: string;
  type: PropertyType;
  purpose: Purpose;
  area: number;
  widthFt: number | null;
  lengthFt: number | null;
  price: number;
  facing: string | null;
  khata: string | null;
  approval: string | null;
  lat: number | null;
  lng: number | null;
  status: PropertyStatus;
  projectId: number | null;
  city: string;
  locality: string | null;
  cover: string | null;
  pricePerSqft: number | null;
}

export interface PublicPropertyListResponse {
  items: PublicPropertySummary[];
  total: number;
  page: number;
  pageSize: number;
}
```
- **Sample Response (`200 OK`):**
```json
{
  "items": [
    {
      "id": 101,
      "title": "East Facing Plot in Gokulam 3rd Stage",
      "type": "plot",
      "purpose": "sale",
      "area": 2400,
      "widthFt": 40,
      "lengthFt": 60,
      "price": 12000000,
      "facing": "East",
      "khata": "A Khata",
      "approval": "MUDA Approved",
      "lat": 12.332,
      "lng": 76.638,
      "status": "live",
      "projectId": null,
      "city": "Mysore",
      "locality": "Gokulam",
      "cover": "/uploads/8a1b2c3d-cover.jpg",
      "pricePerSqft": 5000
    }
  ],
  "total": 35,
  "page": 1,
  "pageSize": 12
}
```

---

### 3.3 Property Detail Page
- **URL:** `GET /api/public/properties/:id`
- **Access:** Public (Returns `404` for non-live listings unless caller is staff)
- **Response Model (`TypeScript`):**
```typescript
export interface PropertyMedia {
  id: number;
  type: "photo" | "video";
  url: string;
}

export interface PropertyUnitSummary {
  id: number;
  title: string;
  area: number;
  facing: string | null;
  price: number;
  status: PropertyStatus;
}

export interface PublicPropertyDetailResponse extends PublicPropertySummary {
  description: string | null;
  address: string | null; // Obscured if vault is locked for the customer
  media: PropertyMedia[];
  checks: {
    fieldVisit: boolean;
    legalCheck: boolean;
    managementApproval: boolean;
  };
  project: {
    id: number;
    name: string;
    approvalAuthority: string;
    reraNumber: string;
    description: string;
  } | null;
  units: PropertyUnitSummary[];
  legalOpinion: {
    verdict: "clear" | "clear_with_conditions" | "not_clear";
    summary: string;
  } | null;
  vaultUnlocked: boolean;
}
```

---

## 4. Customer Account Portal API (`/api/account`)

All endpoints in this section require `Authorization: Bearer <customer_token>`.

### 4.1 Shortlist
- **`GET /api/account/shortlist`** -> Returns `PublicPropertySummary[]`
- **`PUT /api/account/shortlist/:propertyId`** -> `{ "shortlisted": true }`
- **`DELETE /api/account/shortlist/:propertyId`** -> `{ "shortlisted": false }`

---

### 4.2 Submit Interest Enquiry ("I'm Interested")
- **URL:** `POST /api/account/enquiries`
- **Request Payload:**
```json
{
  "propertyId": 101,
  "message": "Looking for physical site inspection this Sunday."
}
```
- **Response Model (`TypeScript`):**
```typescript
export interface EnquiryCreateResponse {
  enquiryId: number;
  alreadySent?: boolean;
}
```

---

### 4.3 Post Property ("Sell with Ocean@9")
- **URL:** `POST /api/account/properties`
- **Request Payload:**
```json
{
  "iAm": "owner",
  "propertyType": "plot",
  "purpose": "sale",
  "localityId": 1,
  "locality": "Gokulam",
  "areaSqft": 2400,
  "widthFt": 40,
  "lengthFt": 60,
  "price": 12000000,
  "address": "Site #45, 2nd Cross, Gokulam",
  "description": "Direct owner clear title plot."
}
```
- **Response Model:** `{ "propertyId": 102 }`

---

### 4.4 Digilocker Document Vault (Customer View)
- **URL:** `GET /api/account/properties/:id/vault`
- **Access:** Only unlocked when staff unlocks deal after token payment / waiver.
- **Response Model (`TypeScript`):**
```typescript
export interface VaultDocumentItem {
  id: number;
  category: string;
  name: string;
  mimeType: string;
  createdAt: string;
}

export interface CustomerVaultResponse {
  documents: VaultDocumentItem[];
  legalOpinion: {
    verdict: "clear" | "clear_with_conditions" | "not_clear";
    summary: string;
    updatedAt: string;
  } | null;
}
```

---

## 5. Console CRM Leads API (`/api/console/leads`)

**Roles Allowed:** `crm`, `admin`, `management`

### 5.1 List Leads
- **URL:** `GET /api/console/leads`
- **Query Params:** `status`, `source`, `assignedTo`, `type`, `mine=1`
- **Response Model (`TypeScript`):**
```typescript
export interface LeadListItem {
  id: number;
  name: string;
  phone: string | null;
  email: string | null;
  type: "buyer" | "seller";
  source: LeadSource;
  budget: number | null;
  status: LeadStatus;
  nextFollowUp: string | null;
  assignedTo: number | null;
  assignedName: string | null;
  city: string;
  createdAt: string;
}
```

---

### 5.2 Create Manual Lead
- **URL:** `POST /api/console/leads`
- **Request Payload:**
```json
{
  "name": "Anand Murthy",
  "phone": "9845000050",
  "email": "anand@example.com",
  "type": "buyer",
  "source": "referral",
  "budget": 8500000,
  "location": "Vijayanagar 2nd Stage",
  "propertyType": "house",
  "urgency": "High",
  "notes": "Looking for ready-to-move house.",
  "assignedTo": 3,
  "nextFollowUp": "2025-02-15"
}
```
- **Response Model:** `{ "id": 14 }`

---

### 5.3 Convert Lead to Customer (LD-6)
- **URL:** `POST /api/console/leads/:id/convert`
- **Response Model:** `{ "customerId": 8 }`

---

## 6. Console Property Verification & Digilocker (`/api/console/properties`)

**Roles Allowed:** Internal Staff (`crm`, `agent`, `legal`, `media`, `admin`, `management`)

### 6.1 Property Verification Workspace
- **URL:** `GET /api/console/properties/:id`
- **Response Model (`TypeScript`):**
```typescript
export interface TaskItem {
  id: number;
  stepKey: string;
  title: string;
  position: number;
  parallelGroup: number;
  assigneeRole: Role;
  assigneeId: number | null;
  assigneeName: string | null;
  deadline: string | null;
  status: TaskStatus;
  findings: string | null;
  escalated: number;
  optional: number;
  completedAt: string | null;
}

export interface ChecklistItem {
  category: string;
  required: number;
  received: number;
}

export interface DocumentItem {
  id: number;
  category: string;
  name: string;
  size: number;
  version: number;
  createdAt: string;
  uploadedBy: string;
}

export interface PropertyConsoleDetailResponse {
  property: any;
  tasks: TaskItem[];
  checklist: ChecklistItem[];
  documents: DocumentItem[];
  legalOpinion: {
    verdict: "clear" | "clear_with_conditions" | "not_clear";
    summary: string;
    updatedAt: string;
    author: string;
  } | null;
  media: { id: number; type: "photo" | "video"; url: string; isCover: number }[];
  owners: { id: number; relationship: string; customerId: number; name: string; phone: string }[];
  activity: { id: number; action: string; createdAt: string; role: Role; user: string; after: any }[];
  readyForApproval: boolean;
}
```

---

### 6.2 Approve Listing (Go-Live)
- **URL:** `POST /api/console/properties/:id/approve`
- **Roles Allowed:** `management`, `admin`
- **Request Payload:**
```json
{
  "comment": "Legal opinion clear and site boundaries verified."
}
```
- **Response Model:** `{ "ok": true, "status": "live" }`

---

### 6.3 Upload Document to Digilocker
- **URL:** `POST /api/console/properties/:id/documents`
- **Roles:** `crm`, `agent`, `legal`, `admin`, `management`
- **Content-Type:** `multipart/form-data`
- **Form Fields:** `file` (binary PDF/JPG/PNG <= 15MB), `category` (string, e.g. "Sale Deed")
- **Response Model:** `{ "id": 22 }`

---

### 6.4 Write / Update Legal Opinion
- **URL:** `PUT /api/console/properties/:id/legal-opinion`
- **Roles:** `legal`, `admin`
- **Request Payload:**
```json
{
  "verdict": "clear",
  "summary": "Mother deed from 1985 inspected along with Nil EC for 35 years. Khata is in order with Mysore City Corporation."
}
```
- **Response Model:** `{ "ok": true }`

---

## 7. Deals & Transaction Closing API (`/api/console/deals`)

**Roles Allowed:** `crm`, `admin`, `management`

### 7.1 Record Offline Token Advance Payment
- **URL:** `POST /api/console/deals/:id/tokens`
- **Request Payload:**
```json
{
  "amount": 100000,
  "mode": "NEFT / Bank Transfer",
  "reference": "HDFC000123984",
  "note": "Initial token advance received from buyer."
}
```
- **Response Model:** `{ "ok": true }`

---

### 7.2 Grant Buyer Access to Digilocker Vault
- **URL:** `POST /api/console/deals/:id/documents-access`
- **Request Payload:**
```json
{
  "unlocked": true
}
```
- **Response Model:** `{ "ok": true }`

---

### 7.3 Move Deal Stage / Record Agreement & Registration
- **URL:** `PATCH /api/console/deals/:id`
- **Request Payload:**
```json
{
  "stage": "registration",
  "agreedPrice": 11800000,
  "agreementDate": "2025-02-01",
  "registrationDate": "2025-02-20",
  "notes": "Sub-registrar slot booked for 20th Feb."
}
```
- **Response Model:** `{ "ok": true }`

---

## 8. Management Dashboard API (`/api/console/dashboard`)

**Roles Allowed:** `management`, `admin`, `crm`
- **URL:** `GET /api/console/dashboard`
- **Response Model (`TypeScript`):**
```typescript
export interface DashboardMetricsResponse {
  totals: {
    liveListings: number;
    openLeads: number;
    activeDeals: number;
    tokenHeld: number;
    followUpsDue: number;
  };
  leadPipeline: { status: LeadStatus; n: number }[];
  leadSources: { source: LeadSource; n: number; converted: number }[];
  listingPipeline: { status: PropertyStatus; n: number }[];
  dealStages: { stage: DealStage; n: number }[];
  stuck: {
    id: number;
    title: string;
    deadline: string;
    assigneeRole: Role;
    assigneeName: string;
    propertyId: number;
    propertyTitle: string;
  }[];
  approvalQueue: {
    id: number;
    title: string;
    price: number;
    city: string;
  }[];
  team: {
    id: number;
    name: string;
    role: Role;
    open: number;
    done: number;
    avgDays: number;
  }[];
  crmLoad: {
    id: number;
    name: string;
    openLeads: number;
  }[];
  recentActivity: {
    id: number;
    action: string;
    entity: string;
    entityId: number;
    createdAt: string;
    user: string;
    role: Role;
  }[];
}
```

---

## 9. Admin Masters & Bulk Import API (`/api/console/admin`)

**Roles Allowed:** `admin` (or `admin` + `management` where specified)

| Endpoint | Method | Request Payload | Response Model |
|---|---|---|---|
| `/api/console/admin/users` | `GET` | None | `UserPayload[]` |
| `/api/console/admin/users` | `POST` | `{ "name": "...", "role": "agent", "email": "agent@ocean9.in", "password": "Password123", "cityId": 1 }` | `{ "id": 5 }` |
| `/api/console/admin/cities` | `POST` | `{ "name": "Mysore", "state": "Karnataka", "lat": 12.29, "lng": 76.63 }` | `{ "id": 1 }` |
| `/api/console/admin/localities` | `POST` | `{ "cityId": 1, "name": "Saraswathipuram", "lat": 12.30, "lng": 76.62 }` | `{ "id": 10 }` |
| `/api/console/admin/import/properties` | `POST` | Raw CSV Text (`Content-Type: text/csv`), `?dryRun=1` | `{ "total": 10, "created": 10, "skipped": 0, "errors": [] }` |
| `/api/console/admin/audit` | `GET` | Query `?entity=property` | `AuditLogEntry[]` |
