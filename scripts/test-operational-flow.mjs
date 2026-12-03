import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { copyFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { tmpdir } from "node:os";

class D1Statement {
  constructor(database, sql, values = []) {
    this.database = database;
    this.sql = sql;
    this.values = values;
  }

  bind(...values) { return new D1Statement(this.database, this.sql, values); }
  run() { return this.database.prepare(this.sql).run(...this.values); }
  first() { return this.database.prepare(this.sql).get(...this.values) || null; }
  all() { return { results: this.database.prepare(this.sql).all(...this.values) }; }
}

class D1Mock {
  constructor() { this.database = new DatabaseSync(":memory:"); }
  prepare(sql) { return new D1Statement(this.database, sql); }
  batch(statements) { return statements.map((statement) => statement.run()); }
}

class R2Mock {
  constructor() { this.objects = new Map(); }
  async put(key, value, options = {}) {
    const bytes = value instanceof ArrayBuffer ? new Uint8Array(value) : new Uint8Array(await new Response(value).arrayBuffer());
    this.objects.set(key, { bytes, options });
  }
  async get(key) {
    const item = this.objects.get(key);
    return item ? { body: item.bytes } : null;
  }
  async delete(key) { this.objects.delete(key); }
}

const source = join(process.cwd(), "dist", "server", "index.js");
const modulePath = join(tmpdir(), `gateflow-worker-${Date.now()}.mjs`);
copyFileSync(source, modulePath);
const worker = (await import(`${pathToFileURL(modulePath).href}?v=${Date.now()}`)).default;
const DB = new D1Mock();
const DOCUMENTS = new R2Mock();
const env = { DB, DOCUMENTS, OTP_PEPPER: "gateflow-test-secret", TERMINAL_ADMIN_EMAILS: "admin@gateflow.test" };

async function api(path, { method = "GET", token = "", body, formData } = {}) {
  const headers = { accept: "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  if (body) headers["content-type"] = "application/json";
  const payload = formData || (body ? JSON.stringify(body) : undefined);
  const response = await worker.fetch(new Request(`https://gateflow.test${path}`, {
    method: payload ? "POST" : method,
    headers,
    body: payload,
  }), env);
  return { status: response.status, data: await response.json() };
}

async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hmacSha256(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const customerEmail = "cliente@gateflow.test";
let result = await api("/api/customer/register", { body: {
  name: "Cliente Prueba", email: customerEmail, password: "Clave1234", confirmPassword: "Clave1234",
} });
assert.equal(result.status, 201, JSON.stringify(result.data));

result = await api("/api/customer/login", { body: { email: customerEmail, password: "Clave1234" } });
assert.equal(result.status, 200, JSON.stringify(result.data));
const customerToken = result.data.token;
assert.ok(customerToken);

result = await api("/api/customer/cargo-links", { token: customerToken, body: {
  container: "ABCD1234567", bookingReference: "BOOK-001", documentType: "Bill of Lading", documentReference: "BL-TEST-001",
} });
assert.equal(result.status, 201, JSON.stringify(result.data));
const cargoId = result.data.id;

result = await api("/api/customer/requests", { token: customerToken, body: {
  container: "ABCD1234567", reference: "BOOK-001", operation: "Retiro de importación", preferredDate: "2026-12-15", timeSlot: "10:00–12:00",
} });
assert.equal(result.status, 409, "No debe generar QR sin expediente documental aprobado");

for (const type of ["bill_of_lading", "carrier_release", "customs_clearance"]) {
  const formData = new FormData();
  formData.set("cargoId", cargoId);
  formData.set("documentType", type);
  formData.set("file", new Blob([`Documento de prueba ${type}`], { type: "application/pdf" }), `${type}.pdf`);
  result = await api("/api/customer/cargo-documents", { token: customerToken, formData });
  assert.equal(result.status, 201, `${type}: ${JSON.stringify(result.data)}`);
}
assert.equal(DOCUMENTS.objects.size, 3);

const now = new Date().toISOString();
const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
const terminalToken = "terminal-test-token";
const terminalTokenHash = await sha256(`${env.OTP_PEPPER}:session:${terminalToken}`);
await DB.batch([
  DB.prepare("INSERT INTO users (id, name, email, role, status, created_at) VALUES (?, ?, ?, 'terminal', 'active', ?)")
    .bind("GFU-TERMINAL-TEST", "Administrador GateFlow", "admin@gateflow.test", now),
  DB.prepare("INSERT INTO terminal_authorizations (email, name, status, authorized_by, created_at, updated_at) VALUES (?, ?, 'active', ?, ?, ?)")
    .bind("admin@gateflow.test", "Administrador GateFlow", "test", now, now),
  DB.prepare("INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("GFS-TERMINAL-TEST", "GFU-TERMINAL-TEST", terminalTokenHash, future, now),
]);

result = await api("/api/terminal/integrations");
assert.equal(result.status, 403, "El estado de integraciones debe ser privado");

result = await api("/api/terminal/integrations", { token: terminalToken });
assert.equal(result.status, 200, JSON.stringify(result.data));
assert.equal(result.data.integrations.find((item) => item.id === "email").status, "pending");
assert.equal(result.data.integrations.find((item) => item.id === "maps").status, "pending");
assert.equal(result.data.integrations.find((item) => item.id === "whatsapp").status, "pending");
assert.equal(result.data.integrations.find((item) => item.id === "documents").status, "connected");
assert.ok(result.data.scope);

result = await api("/api/public/whatsapp-status");
assert.equal(result.status, 200);
assert.equal(result.data.enabled, false);
assert.equal(result.data.assisted, true);
assert.equal(result.data.mode, "assisted");

Object.assign(env, {
  WHATSAPP_ACCESS_TOKEN: "meta-test-token",
  WHATSAPP_PHONE_NUMBER_ID: "123456789",
  WHATSAPP_BUSINESS_ACCOUNT_ID: "987654321",
  WHATSAPP_APP_SECRET: "meta-test-app-secret",
  WHATSAPP_VERIFY_TOKEN: "gateflow-test-verify-token",
  WHATSAPP_TEMPLATE_NAME: "gateflow_operational_update",
  WHATSAPP_TEMPLATE_LANGUAGE: "es",
  WHATSAPP_GRAPH_VERSION: "v27.0",
});
const nativeFetch = globalThis.fetch;
const metaCalls = [];
globalThis.fetch = async (input, init = {}) => {
  const target = String(input);
  if (target.startsWith("https://graph.facebook.com/")) {
    metaCalls.push({ target, body: JSON.parse(String(init.body || "{}")) });
    return new Response(JSON.stringify({ messages: [{ id: `wamid.gateflow-${metaCalls.length}` }] }), {
      status: 200, headers: { "content-type": "application/json" },
    });
  }
  return nativeFetch(input, init);
};

result = await api("/api/public/whatsapp-status");
assert.equal(result.status, 200);
assert.equal(result.data.enabled, true);
assert.equal(result.data.assisted, false);
assert.equal(result.data.mode, "automatic");
result = await api("/api/terminal/integrations", { token: terminalToken });
assert.equal(result.data.integrations.find((item) => item.id === "whatsapp").status, "connected");

let webhookResponse = await worker.fetch(new Request(
  `https://gateflow.test/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${env.WHATSAPP_VERIFY_TOKEN}&hub.challenge=GATEFLOW_OK`,
), env);
assert.equal(webhookResponse.status, 200);
assert.equal(await webhookResponse.text(), "GATEFLOW_OK");

result = await api("/api/terminal/cargo-links", { token: terminalToken });
assert.equal(result.status, 200, JSON.stringify(result.data));
const uploadedDocuments = result.data.cargo[0].documents;
assert.equal(uploadedDocuments.filter((item) => item.status === "uploaded").length, 3);
for (const document of uploadedDocuments) {
  result = await api("/api/terminal/cargo-documents", { token: terminalToken, body: {
    id: document.id, status: "approved", note: "Documento validado en la prueba integral.",
  } });
  assert.equal(result.status, 200, `${document.type}: ${JSON.stringify(result.data)}`);
}

result = await api("/api/customer/cargo-links", { token: customerToken });
assert.equal(result.data.cargo[0].documents_summary.ready, true);
assert.equal(result.data.cargo[0].documents_summary.approved, 3);

result = await api("/api/terminal/cargo-links", { token: terminalToken, body: {
  id: cargoId, status: "ready", currentLocation: "Terminal Balboa · disponible", eta: "15 dic · 10:00", note: "Carga validada para la prueba integral.",
} });
assert.equal(result.status, 200, JSON.stringify(result.data));

result = await api("/api/customer/requests", { token: customerToken, body: {
  container: "ABCD1234567", reference: "BOOK-001", operation: "Retiro de importación", preferredDate: "2026-12-15", timeSlot: "10:00–12:00",
} });
assert.equal(result.status, 201, JSON.stringify(result.data));
assert.ok(result.data.operationId);

result = await api("/api/customer/operations", { token: customerToken });
assert.equal(result.status, 200, JSON.stringify(result.data));
assert.equal(result.data.operations.length, 1);
const operation = result.data.operations[0];
assert.equal(operation.status, "requested");
assert.equal(operation.qr_status, "red");
assert.ok(operation.qr_token);

result = await api("/api/public/pass/register", { body: {
  id: operation.qr_public_id, token: operation.qr_token,
  driverName: "Transportista Prueba", driverPhone: "+50760000000", vehiclePlate: "AB1234", consent: true,
} });
assert.equal(result.status, 200, JSON.stringify(result.data));

result = await api("/api/terminal/operations", { token: terminalToken });
assert.equal(result.status, 200, JSON.stringify(result.data));
assert.equal(result.data.operations[0].driver_name, "Transportista Prueba");
assert.equal(result.data.operations[0].vehicle_plate, "AB1234");

result = await api("/api/customer/operations", { token: customerToken });
assert.equal(result.status, 200, JSON.stringify(result.data));
assert.equal(result.data.operations[0].carrier_name, "Transportista Prueba");
assert.equal(result.data.operations[0].driver_phone, "+50760000000");
assert.equal(result.data.operations[0].vehicle_plate, "AB1234");

result = await api("/api/terminal/registries", { token: terminalToken });
assert.equal(result.status, 200, JSON.stringify(result.data));
assert.ok(result.data.customers.some((item) => item.email === customerEmail));
assert.ok(result.data.carriers.some((item) => item.driver_name === "Transportista Prueba" && item.vehicle_plate === "AB1234"));
assert.ok(result.data.totals.customers >= 1);
assert.ok(result.data.totals.carriers >= 1);

result = await api("/api/terminal/operations", { token: terminalToken, body: {
  id: operation.id, status: "authorized", driverName: "Transportista Prueba", driverPhone: "+50760000000", vehiclePlate: "AB1234", gateLane: "03",
} });
assert.equal(result.status, 409, "Debe impedir saltar de solicitud a autorización");

for (const [status, position] of [["approved", 0], ["queued", 10], ["called", 3], ["authorized", 0]]) {
  result = await api("/api/terminal/operations", { token: terminalToken, body: {
    id: operation.id, status, carrierName: "Transportes Prueba", driverName: "Transportista Prueba",
    driverPhone: "+50760000000", vehiclePlate: "AB1234", queuePosition: position, gateLane: "03", note: `Prueba de transición ${status}`,
  } });
  assert.equal(result.status, 200, `${status}: ${JSON.stringify(result.data)}`);
  if (status === "queued") {
    const repetido = await api("/api/terminal/operations", { token: terminalToken, body: {
      id: operation.id, status, carrierName: "Transportes Prueba", driverName: "Transportista Prueba",
      driverPhone: "+50760000000", vehiclePlate: "AB1234", queuePosition: position, gateLane: "03", note: "Aviso repetido",
    } });
    assert.equal(repetido.status, 200);
    assert.equal(repetido.data.whatsapp, "duplicate");
  }
}

assert.equal(metaCalls.length, 3, "Debe enviar posiciones 10, 3 y autorización sin duplicar");
assert.equal(metaCalls[0].body.type, "template");
assert.equal(metaCalls[0].body.template.name, "gateflow_operational_update");
assert.equal(metaCalls[0].body.template.components[0].parameters.length, 5);
assert.equal(metaCalls[2].body.to, "50760000000");

const deliveryPayload = JSON.stringify({ entry: [{ changes: [{ value: {
  statuses: [{ id: "wamid.gateflow-3", status: "delivered" }],
} }] }] });
const deliverySignature = await hmacSha256(deliveryPayload, env.WHATSAPP_APP_SECRET);
webhookResponse = await worker.fetch(new Request("https://gateflow.test/api/whatsapp/webhook", {
  method: "POST",
  headers: { "content-type": "application/json", "x-hub-signature-256": `sha256=${deliverySignature}` },
  body: deliveryPayload,
}), env);
assert.equal(webhookResponse.status, 200, await webhookResponse.text());
const delivered = DB.prepare("SELECT status FROM whatsapp_notifications WHERE meta_message_id = ?")
  .bind("wamid.gateflow-3").first();
assert.equal(delivered.status, "delivered");

result = await api(`/api/public/pass?id=${encodeURIComponent(operation.qr_public_id)}&token=${encodeURIComponent(operation.qr_token)}`);
assert.equal(result.status, 200, JSON.stringify(result.data));
assert.equal(result.data.pass.qr_status, "green");
assert.equal(result.data.pass.gate_lane, "03");
assert.equal(result.data.pass.customer_name, "Cliente Prueba");
assert.equal(result.data.pass.container_number, "ABCD1234567");

result = await api(`/api/public/pass?id=${encodeURIComponent(operation.qr_public_id)}&token=incorrecto`);
assert.equal(result.status, 404, "Debe rechazar una firma QR incorrecta");

result = await api("/api/terminal/operations", { token: terminalToken, body: {
  id: operation.id, status: "completed", carrierName: "Transportes Prueba", driverName: "Transportista Prueba",
  driverPhone: "+50760000000", vehiclePlate: "AB1234", queuePosition: 0, gateLane: "03", note: "Ingreso y retiro completados.",
} });
assert.equal(result.status, 200, JSON.stringify(result.data));

result = await api(`/api/public/pass?id=${encodeURIComponent(operation.qr_public_id)}&token=${encodeURIComponent(operation.qr_token)}`);
assert.equal(result.data.pass.qr_status, "closed");

globalThis.fetch = nativeFetch;

console.log("OK: cliente → documentos → aprobación → transportista mínimo → WhatsApp → QR verde → cierre");
