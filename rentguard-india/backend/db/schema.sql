-- RentGuard India schema (idempotent; swap for a migration tool such as node-pg-migrate before real production use)
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text UNIQUE NOT NULL,
  phone text,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('tenant','landlord','bank')),
  organization text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS kyc (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  dob date NOT NULL,
  pan_enc text NOT NULL,            -- AES-256-GCM encrypted PAN
  pan_masked text NOT NULL,
  aadhaar_last4 char(4) NOT NULL,   -- full Aadhaar is never stored
  status text NOT NULL CHECK (status IN ('verified','failed')),
  failure_reason text,
  verified_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tenancies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES users(id),
  landlord_id uuid NOT NULL REFERENCES users(id),
  bank_id uuid REFERENCES users(id),
  property_address text NOT NULL,
  city text NOT NULL,
  monthly_rent numeric(14,2) NOT NULL CHECK (monthly_rent > 0),
  deposit_months int NOT NULL CHECK (deposit_months BETWEEN 1 AND 12),
  cash_deposit_amount numeric(14,2) NOT NULL,
  lease_start date NOT NULL,
  lease_months int NOT NULL CHECK (lease_months BETWEEN 1 AND 60),
  option text NOT NULL CHECK (option IN ('cash','rentguard')),
  status text NOT NULL CHECK (status IN ('cash_deposit','draft','pending_bank_review','awaiting_fee','rejected','guarantee_issued','active','declined','closed')),
  fee_amount numeric(14,2),
  gst_amount numeric(14,2),
  payment_ref text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tenancies_tenant ON tenancies(tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenancies_landlord ON tenancies(landlord_id);
CREATE INDEX IF NOT EXISTS idx_tenancies_bank ON tenancies(bank_id);

CREATE TABLE IF NOT EXISTS assessments (
  tenancy_id uuid PRIMARY KEY REFERENCES tenancies(id) ON DELETE CASCADE,
  credit_score int NOT NULL,
  credit_band text NOT NULL,
  background_status text NOT NULL CHECK (background_status IN ('clear','flagged')),
  risk_notes text,
  bank_decision text NOT NULL CHECK (bank_decision IN ('pending','approved','rejected')),
  decision_reason text,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS guarantees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenancy_id uuid UNIQUE NOT NULL REFERENCES tenancies(id),
  bank_id uuid NOT NULL REFERENCES users(id),
  guarantee_number text UNIQUE NOT NULL,
  amount numeric(14,2) NOT NULL,
  utilized numeric(14,2) NOT NULL DEFAULT 0,
  status text NOT NULL CHECK (status IN ('issued','active','exhausted','released','expired')),
  valid_until date NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  landlord_accepted_at timestamptz
);

-- Fee-splitting ledger, relative to the RentGuard escrow account.
-- A fee payment = 1 'in' row (tenant) + 3 'out' rows (platform, bank, govt GST). Reversals swap direction.
CREATE TABLE IF NOT EXISTS fee_ledger (
  id bigserial PRIMARY KEY,
  tenancy_id uuid NOT NULL REFERENCES tenancies(id),
  entry_type text NOT NULL CHECK (entry_type IN ('fee_collected','platform_share','bank_share','gst','reversal')),
  party text NOT NULL CHECK (party IN ('tenant','platform','bank','govt')),
  direction text NOT NULL CHECK (direction IN ('in','out')),
  amount numeric(14,2) NOT NULL CHECK (amount >= 0),
  memo text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guarantee_id uuid NOT NULL REFERENCES guarantees(id),
  tenancy_id uuid NOT NULL REFERENCES tenancies(id),
  filed_by uuid NOT NULL REFERENCES users(id),
  claim_type text NOT NULL CHECK (claim_type IN ('rent_default','property_damage')),
  amount_claimed numeric(14,2) NOT NULL CHECK (amount_claimed > 0),
  description text NOT NULL,
  status text NOT NULL CHECK (status IN ('filed','rejected','paid')),
  amount_approved numeric(14,2),
  bank_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);

CREATE TABLE IF NOT EXISTS recoveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id uuid UNIQUE NOT NULL REFERENCES claims(id),
  tenant_id uuid NOT NULL REFERENCES users(id),
  bank_id uuid NOT NULL REFERENCES users(id),
  liability_amount numeric(14,2) NOT NULL,
  recovered_amount numeric(14,2) NOT NULL DEFAULT 0,
  status text NOT NULL CHECK (status IN ('open','in_progress','recovered','written_off')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS recovery_events (
  id bigserial PRIMARY KEY,
  recovery_id uuid NOT NULL REFERENCES recoveries(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('liability_logged','notice_sent','payment_received','legal_action','written_off')),
  amount numeric(14,2),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
