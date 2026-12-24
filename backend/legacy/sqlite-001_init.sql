-- 001_init.sql  Ocean@9 core schema (Phase 1 + design-in-from-day-one fields)
-- Conventions:
--   * every business record carries city_id (multi-city from day one)
--   * properties are permanent: never deleted, only status changes
--   * dates are ISO-8601 text; money is integer rupees
--   * audit_log is append-only (triggers below block UPDATE/DELETE)

CREATE TABLE cities (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  name      TEXT NOT NULL UNIQUE,
  state     TEXT,
  lat       REAL,
  lng       REAL,
  active    INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE localities (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  city_id   INTEGER NOT NULL REFERENCES cities(id),
  name      TEXT NOT NULL,
  lat       REAL,
  lng       REAL,
  UNIQUE (city_id, name)
);

CREATE TABLE users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  phone         TEXT UNIQUE,                 -- external users log in by phone OTP
  email         TEXT UNIQUE,                 -- internal users log in by email + password
  password_hash TEXT,
  role          TEXT NOT NULL CHECK (role IN ('buyer','seller','broker','developer','crm','agent','legal','media','admin','management')),
  tier          TEXT NOT NULL DEFAULT 'regular' CHECK (tier IN ('platinum','gold','silver','regular')),
  city_id       INTEGER REFERENCES cities(id),
  team          TEXT,
  active        INTEGER NOT NULL DEFAULT 1,
  consent_at    TEXT,                        -- terms/privacy consent record
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE otp_codes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  phone       TEXT NOT NULL,
  code_hash   TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  used        INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_otp_phone ON otp_codes(phone, created_at);

CREATE TABLE customers (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER UNIQUE REFERENCES users(id),
  city_id       INTEGER NOT NULL REFERENCES cities(id),
  name          TEXT NOT NULL,
  phone         TEXT UNIQUE,
  email         TEXT,
  preferences   TEXT,                        -- JSON text: budget, areas, types
  vetting_identity   INTEGER NOT NULL DEFAULT 0,   -- AC-5 buyer vetting checklist
  vetting_seriousness INTEGER NOT NULL DEFAULT 0,
  vetting_financial  INTEGER NOT NULL DEFAULT 0,
  vetting_notes TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE leads (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  city_id       INTEGER NOT NULL REFERENCES cities(id),
  name          TEXT NOT NULL,
  phone         TEXT,
  email         TEXT,
  lead_type     TEXT NOT NULL CHECK (lead_type IN ('buyer','seller')),
  source        TEXT NOT NULL DEFAULT 'direct' CHECK (source IN ('direct','referral','social','broker','campaign','website')),
  budget        INTEGER,
  location      TEXT,
  property_type TEXT,
  urgency       TEXT,
  status        TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','qualified','converted','dropped')),
  drop_reason   TEXT,
  assigned_to   INTEGER REFERENCES users(id),
  next_follow_up TEXT,
  customer_id   INTEGER REFERENCES customers(id),
  notes         TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
-- LD-2 duplicate blocking: one open lead per phone / email
CREATE UNIQUE INDEX uq_lead_phone ON leads(phone) WHERE phone IS NOT NULL AND status NOT IN ('converted','dropped');
CREATE UNIQUE INDEX uq_lead_email ON leads(email) WHERE email IS NOT NULL AND status NOT IN ('converted','dropped');
CREATE INDEX idx_lead_status ON leads(status, city_id);

-- P2 placeholder, kept so properties can already reference it
CREATE TABLE projects (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  city_id       INTEGER NOT NULL REFERENCES cities(id),
  name          TEXT NOT NULL,
  developer_customer_id INTEGER REFERENCES customers(id),
  approval_authority TEXT,
  rera_number   TEXT,
  description   TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE properties (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  city_id       INTEGER NOT NULL REFERENCES cities(id),
  locality_id   INTEGER REFERENCES localities(id),
  project_id    INTEGER REFERENCES projects(id),
  title         TEXT NOT NULL,
  property_type TEXT NOT NULL CHECK (property_type IN ('plot','house','flat','farm_land','commercial','industrial')),
  purpose       TEXT NOT NULL CHECK (purpose IN ('sale','rent')),
  address       TEXT,
  area_sqft     REAL,
  price         INTEGER,
  facing        TEXT,
  khata         TEXT,                        -- plots: khata type
  approval      TEXT,                        -- plots: approving authority
  description   TEXT,
  lat           REAL,
  lng           REAL,
  status        TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','being_verified','approved','live','sold','rented','withdrawn')),
  visibility    TEXT NOT NULL DEFAULT 'all' CHECK (visibility IN ('all','platinum','gold','silver')),  -- tier release (P2)
  company_investment INTEGER NOT NULL DEFAULT 0,   -- MG-5
  submitted_by  INTEGER REFERENCES users(id),
  live_at       TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_prop_search ON properties(city_id, status, property_type, purpose);

-- PR-3 ownership history: the property never changes identity, only owner
CREATE TABLE ownership_records (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  property_id   INTEGER NOT NULL REFERENCES properties(id),
  customer_id   INTEGER NOT NULL REFERENCES customers(id),
  relationship  TEXT NOT NULL CHECK (relationship IN ('owner','seller','prospective_buyer','buyer','broker','developer','builder','reseller','gpa_holder','tenant','landlord')),
  from_date     TEXT NOT NULL DEFAULT (date('now')),
  to_date       TEXT,
  note          TEXT
);
CREATE INDEX idx_own_prop ON ownership_records(property_id);
CREATE INDEX idx_own_cust ON ownership_records(customer_id);

-- WF-1/2 fixed workflow templates per property type
CREATE TABLE workflow_steps (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  property_type TEXT NOT NULL,
  step_key      TEXT NOT NULL,               -- submission, front_office, field_visit, legal_check, media_capture, management_approval
  title         TEXT NOT NULL,
  position      INTEGER NOT NULL,
  parallel_group TEXT,                       -- steps sharing a group run together
  assignee_role TEXT NOT NULL,
  optional      INTEGER NOT NULL DEFAULT 0,
  deadline_days INTEGER NOT NULL DEFAULT 3,
  UNIQUE (property_type, step_key)
);

CREATE TABLE tasks (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  property_id   INTEGER NOT NULL REFERENCES properties(id),
  city_id       INTEGER NOT NULL REFERENCES cities(id),
  step_key      TEXT NOT NULL,
  title         TEXT NOT NULL,
  position      INTEGER NOT NULL,
  parallel_group TEXT,
  assignee_role TEXT NOT NULL,
  assignee_id   INTEGER REFERENCES users(id),
  deadline      TEXT,
  status        TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started','in_progress','done','skipped')),
  optional      INTEGER NOT NULL DEFAULT 0,
  findings      TEXT,
  escalated     INTEGER NOT NULL DEFAULT 0,  -- WF-6
  completed_at  TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_task_prop ON tasks(property_id);
CREATE INDEX idx_task_assignee ON tasks(assignee_id, status);

CREATE TABLE document_checklists (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  property_type TEXT NOT NULL,
  category      TEXT NOT NULL,
  required      INTEGER NOT NULL DEFAULT 1,
  UNIQUE (property_type, category)
);

CREATE TABLE documents (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  property_id   INTEGER NOT NULL REFERENCES properties(id),
  city_id       INTEGER NOT NULL REFERENCES cities(id),
  category      TEXT NOT NULL,
  original_name TEXT NOT NULL,
  stored_name   TEXT NOT NULL,               -- never exposed to clients
  mime_type     TEXT,
  size_bytes    INTEGER,
  version       INTEGER NOT NULL DEFAULT 1,
  uploaded_by   INTEGER REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_doc_prop ON documents(property_id);

-- DL-3 one current legal opinion per property
CREATE TABLE legal_opinions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  property_id   INTEGER NOT NULL UNIQUE REFERENCES properties(id),
  author_id     INTEGER REFERENCES users(id),
  summary       TEXT NOT NULL,
  verdict       TEXT NOT NULL DEFAULT 'clear' CHECK (verdict IN ('clear','clear_with_conditions','not_clear')),
  document_id   INTEGER REFERENCES documents(id),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE media (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  property_id   INTEGER NOT NULL REFERENCES properties(id),
  media_type    TEXT NOT NULL CHECK (media_type IN ('photo','video')),
  stored_name   TEXT,
  url           TEXT NOT NULL,
  is_cover      INTEGER NOT NULL DEFAULT 0,
  uploaded_by   INTEGER REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_media_prop ON media(property_id);

CREATE TABLE interactions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  city_id       INTEGER NOT NULL REFERENCES cities(id),
  customer_id   INTEGER REFERENCES customers(id),
  lead_id       INTEGER REFERENCES leads(id),
  property_id   INTEGER REFERENCES properties(id),
  channel       TEXT NOT NULL CHECK (channel IN ('call','message','email','whatsapp','social','visit','note')),
  notes         TEXT NOT NULL,
  follow_up_date TEXT,
  created_by    INTEGER REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_int_cust ON interactions(customer_id);
CREATE INDEX idx_int_lead ON interactions(lead_id);

-- SD-4 "I'm interested" creates an enquiry (and a CRM lead)
CREATE TABLE enquiries (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  city_id       INTEGER NOT NULL REFERENCES cities(id),
  customer_id   INTEGER NOT NULL REFERENCES customers(id),
  property_id   INTEGER NOT NULL REFERENCES properties(id),
  lead_id       INTEGER REFERENCES leads(id),
  message       TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (customer_id, property_id)
);

-- SD-5 "Tell us what you want"
CREATE TABLE requirements (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  city_id       INTEGER NOT NULL REFERENCES cities(id),
  customer_id   INTEGER NOT NULL REFERENCES customers(id),
  lead_id       INTEGER REFERENCES leads(id),
  property_type TEXT,
  purpose       TEXT,
  locality      TEXT,
  budget_min    INTEGER,
  budget_max    INTEGER,
  area_min      REAL,
  notes         TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE shortlists (
  user_id       INTEGER NOT NULL REFERENCES users(id),
  property_id   INTEGER NOT NULL REFERENCES properties(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, property_id)
);

CREATE TABLE deals (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  city_id       INTEGER NOT NULL REFERENCES cities(id),
  property_id   INTEGER NOT NULL REFERENCES properties(id),
  buyer_customer_id  INTEGER NOT NULL REFERENCES customers(id),
  seller_customer_id INTEGER REFERENCES customers(id),
  stage         TEXT NOT NULL DEFAULT 'interest' CHECK (stage IN ('interest','token_advance','agreement','registration','title_transfer','done','cancelled')),
  agreed_price  INTEGER,
  agreement_date TEXT,
  registration_date TEXT,
  title_transfer_due TEXT,                   -- registration_date + 60 days
  documents_unlocked INTEGER NOT NULL DEFAULT 0,   -- DL-4 staff switch (P1)
  assigned_to   INTEGER REFERENCES users(id),
  notes         TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (property_id, buyer_customer_id)
);

CREATE TABLE token_payments (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  deal_id       INTEGER NOT NULL REFERENCES deals(id),
  amount        INTEGER NOT NULL DEFAULT 0,
  mode          TEXT,                        -- bank_transfer, cash, upi ...
  reference     TEXT,
  status        TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','waived','refunded','partially_refunded','retained')),
  refund_amount INTEGER NOT NULL DEFAULT 0,
  retained_amount INTEGER NOT NULL DEFAULT 0,
  waived_by     INTEGER REFERENCES users(id),
  note          TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- DL-5 who opened which document and when
CREATE TABLE document_access_log (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id   INTEGER NOT NULL REFERENCES documents(id),
  user_id       INTEGER NOT NULL REFERENCES users(id),
  action        TEXT NOT NULL,
  ip            TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Append-only audit log (WF-8, MG-9)
CREATE TABLE audit_log (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER REFERENCES users(id),
  user_role     TEXT,
  action        TEXT NOT NULL,
  entity        TEXT,
  entity_id     INTEGER,
  before_json   TEXT,
  after_json    TEXT,
  ip            TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_audit_entity ON audit_log(entity, entity_id);

CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

-- Properties are permanent records (PR-3)
CREATE TRIGGER properties_no_delete BEFORE DELETE ON properties
BEGIN SELECT RAISE(ABORT, 'properties are permanent; change status instead'); END;

-- P2 placeholder: subscription per customer
CREATE TABLE subscriptions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id),
  plan          TEXT NOT NULL CHECK (plan IN ('platinum','gold','silver','regular')),
  valid_from    TEXT,
  valid_to      TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
