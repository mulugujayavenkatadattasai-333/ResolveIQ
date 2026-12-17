-- ResolveIQ PostgreSQL Schema
-- Operational Database (Customers, Support Agents, Tickets, Messages, Resolution Outcomes, Hindsight Audit Telemetry)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Support Agents
CREATE TABLE IF NOT EXISTS support_agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  role VARCHAR(80) NOT NULL DEFAULT 'Support Specialist',
  avatar_initials VARCHAR(8),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Customers
CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(140) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  company VARCHAR(140),
  plan_tier VARCHAR(60) NOT NULL DEFAULT 'Business',
  status VARCHAR(40) NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'At Risk', 'VIP', 'Inactive')),
  hindsight_bank_id VARCHAR(180) UNIQUE,
  is_sample BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email);
CREATE INDEX IF NOT EXISTS idx_customers_status ON customers(status);

-- Tickets
CREATE TABLE IF NOT EXISTS tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number VARCHAR(24) NOT NULL UNIQUE,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  subject VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  category VARCHAR(80) NOT NULL DEFAULT 'General',
  status VARCHAR(40) NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'In Progress', 'Waiting for Customer', 'Resolved', 'Closed')),
  priority VARCHAR(20) NOT NULL DEFAULT 'Medium' CHECK (priority IN ('Low', 'Medium', 'High', 'Critical')),
  assigned_to UUID REFERENCES support_agents(id) ON DELETE SET NULL,
  is_sample BOOLEAN NOT NULL DEFAULT FALSE,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tickets_customer_id ON tickets(customer_id);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
CREATE INDEX IF NOT EXISTS idx_tickets_priority ON tickets(priority);
CREATE INDEX IF NOT EXISTS idx_tickets_assigned_to ON tickets(assigned_to);
CREATE INDEX IF NOT EXISTS idx_tickets_created_at ON tickets(created_at DESC);

-- Messages
CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  sender VARCHAR(40) NOT NULL CHECK (sender IN ('customer', 'ai_agent', 'support_agent', 'system')),
  sender_name VARCHAR(120),
  message TEXT NOT NULL,
  ai_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_ticket_id ON messages(ticket_id, created_at ASC);

-- Resolution Outcomes (Only recorded on explicit customer or support agent confirmation)
CREATE TABLE IF NOT EXISTS resolution_outcomes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  solution TEXT NOT NULL,
  outcome VARCHAR(30) NOT NULL CHECK (outcome IN ('worked', 'failed', 'partial')),
  feedback TEXT,
  satisfaction_score INTEGER CHECK (satisfaction_score BETWEEN 1 AND 5),
  confirmed_by VARCHAR(40) NOT NULL CHECK (confirmed_by IN ('customer', 'support_agent')),
  confirmed_by_name VARCHAR(120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_resolution_outcomes_ticket_id ON resolution_outcomes(ticket_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_resolution_outcomes_outcome ON resolution_outcomes(outcome);

-- Local Audit Log of Hindsight Memory Operations (Retain / Recall / Reflect)
-- Note: Hindsight itself stores and manages the semantic memories; this table logs operational calls & status.
CREATE TABLE IF NOT EXISTS memory_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES customers(id) ON DELETE CASCADE,
  ticket_id UUID REFERENCES tickets(id) ON DELETE SET NULL,
  bank_id VARCHAR(180) NOT NULL,
  operation VARCHAR(20) NOT NULL CHECK (operation IN ('retain', 'recall', 'reflect')),
  category VARCHAR(60) NOT NULL DEFAULT 'interaction',
  confidence_status VARCHAR(30) NOT NULL DEFAULT 'uncertain' CHECK (confidence_status IN ('confirmed', 'uncertain', 'failed_attempt', 'observation')),
  content_preview TEXT NOT NULL,
  hindsight_status VARCHAR(30) NOT NULL CHECK (hindsight_status IN ('synced', 'unavailable', 'error')),
  item_count INTEGER NOT NULL DEFAULT 0,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_memory_audit_customer_id ON memory_audit_logs(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_memory_audit_operation ON memory_audit_logs(operation, created_at DESC);

-- Updated_at trigger helper
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_customers_updated_at ON customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON customers
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_tickets_updated_at ON tickets;
CREATE TRIGGER trg_tickets_updated_at
  BEFORE UPDATE ON tickets
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

