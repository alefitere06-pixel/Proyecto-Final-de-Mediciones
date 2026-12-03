// Esquema lógico de autenticación de GateFlow.
// La migración ejecutable se conserva en drizzle/0000_gateflow_users.sql.
export const gateflowAuthSchema = {
  users: ["id", "name", "email", "role", "status", "created_at"],
  otpCodes: ["id", "email", "role", "purpose", "requested_name", "code_hash", "expires_at", "attempts", "consumed_at", "created_at"],
  sessions: ["id", "user_id", "token_hash", "expires_at", "created_at"],
  customerRequests: ["id", "user_id", "container_number", "reference", "operation", "preferred_date", "time_slot", "status", "created_at", "updated_at"],
  cargoDocuments: ["id", "cargo_link_id", "customer_user_id", "document_type", "original_name", "content_type", "object_key", "size_bytes", "status", "review_note", "created_at", "updated_at"],
  gateflowOperations: ["id", "cargo_link_id", "customer_request_id", "customer_user_id", "operation_type", "requested_date", "time_slot", "status", "carrier_name", "driver_name", "driver_phone", "vehicle_plate", "queue_position", "gate_lane", "qr_public_id", "whatsapp_opt_in_at", "authorized_at", "expires_at", "completed_at", "created_at", "updated_at"],
  whatsappNotifications: ["id", "operation_id", "event_key", "recipient", "template_name", "meta_message_id", "status", "error_code", "error_message", "created_at", "updated_at"],
} as const;
