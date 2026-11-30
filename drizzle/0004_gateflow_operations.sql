CREATE TABLE IF NOT EXISTS gateflow_operations (
  id TEXT PRIMARY KEY,
  cargo_link_id TEXT NOT NULL,
  customer_request_id TEXT NOT NULL UNIQUE,
  customer_user_id TEXT NOT NULL,
  operation_type TEXT NOT NULL,
  requested_date TEXT NOT NULL,
  time_slot TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'requested',
  carrier_name TEXT NOT NULL DEFAULT '',
  driver_name TEXT NOT NULL DEFAULT '',
  driver_phone TEXT NOT NULL DEFAULT '',
  vehicle_plate TEXT NOT NULL DEFAULT '',
  queue_position INTEGER NOT NULL DEFAULT 0,
  gate_lane TEXT NOT NULL DEFAULT '',
  qr_public_id TEXT NOT NULL UNIQUE,
  authorized_at TEXT,
  expires_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS operation_events (
  id TEXT PRIMARY KEY,
  operation_id TEXT NOT NULL,
  status TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  actor TEXT NOT NULL,
  event_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_operations_customer_created
  ON gateflow_operations(customer_user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_operations_status_date
  ON gateflow_operations(status, requested_date, time_slot);
CREATE INDEX IF NOT EXISTS idx_operations_cargo
  ON gateflow_operations(cargo_link_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_operation_events_operation
  ON operation_events(operation_id, event_at);

PRAGMA optimize;
