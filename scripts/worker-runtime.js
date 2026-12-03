const RECURSOS = __RECURSOS__;
const TIPOS = __TIPOS__;
const ITERACIONES_CLAVE_CLIENTE = 100000;
const DOCUMENTOS_CARGA_REQUERIDOS = [
  { id: "bill_of_lading", label: "Documento de transporte (BL)" },
  { id: "carrier_release", label: "Liberación de naviera / orden de retiro" },
  { id: "customs_clearance", label: "Autorización o levante aduanero" },
];
const TIPOS_DOCUMENTO_CARGA = new Map(DOCUMENTOS_CARGA_REQUERIDOS.map((item) => [item.id, item.label]));
const ESTADOS_DOCUMENTO_CARGA = {
  missing: "Pendiente de cargar",
  uploaded: "En revisión",
  approved: "Aprobado",
  observed: "Requiere corrección",
};

const CABECERAS_JSON = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store, max-age=0",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

function respuestaJson(datos, estado = 200) {
  return new Response(JSON.stringify(datos), { status: estado, headers: CABECERAS_JSON });
}

function decodificar(base64) {
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

function correoNormalizado(valor) {
  return String(valor || "").trim().toLowerCase();
}

function correoValido(valor) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor) && valor.length <= 190;
}

function correosTerminal(env) {
  return new Set(String(env.TERMINAL_ALLOWED_EMAILS || "")
    .split(",").map((item) => correoNormalizado(item)).filter(Boolean));
}

function correosAdministradoresTerminal(env) {
  const configurados = String(env.TERMINAL_ADMIN_EMAILS || env.TERMINAL_ALLOWED_EMAILS || "");
  return new Set(configurados.split(",").map((item) => correoNormalizado(item)).filter(Boolean));
}

function esAdministradorTerminal(env, correo) {
  return correosAdministradoresTerminal(env).has(correoNormalizado(correo));
}

async function estaAutorizadoTerminal(env, correo) {
  const normalizado = correoNormalizado(correo);
  if (correosTerminal(env).has(normalizado)) return true;
  const autorizacion = await env.DB.prepare(
    "SELECT status FROM terminal_authorizations WHERE email = ? LIMIT 1",
  ).bind(normalizado).first();
  return autorizacion?.status === "active";
}

async function leerJson(request) {
  try { return await request.json(); }
  catch (_) { return null; }
}

async function hashHex(valor) {
  const bytes = new TextEncoder().encode(valor);
  const resumen = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(resumen), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function codigoSeisDigitos() {
  const valores = new Uint32Array(1);
  crypto.getRandomValues(valores);
  return String(valores[0] % 1000000).padStart(6, "0");
}

function tokenSeguro() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binario = "";
  for (const byte of bytes) binario += String.fromCharCode(byte);
  return btoa(binario).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function bytesBase64(bytes) {
  let binario = "";
  for (const byte of bytes) binario += String.fromCharCode(byte);
  return btoa(binario);
}

function base64Bytes(valor) {
  const binario = atob(valor);
  return Uint8Array.from(binario, (caracter) => caracter.charCodeAt(0));
}

function comparacionConstante(a, b) {
  const izquierda = String(a || "");
  const derecha = String(b || "");
  let diferencia = izquierda.length ^ derecha.length;
  const longitud = Math.max(izquierda.length, derecha.length);
  for (let i = 0; i < longitud; i += 1) diferencia |= (izquierda.charCodeAt(i) || 0) ^ (derecha.charCodeAt(i) || 0);
  return diferencia === 0;
}

async function hashClaveCliente(env, clave, saltBase64) {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(`${String(env.OTP_PEPPER || "")}:${clave}`),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits({
    name: "PBKDF2",
    hash: "SHA-256",
    salt: base64Bytes(saltBase64),
    // Cloudflare Workers admite hasta 100,000 iteraciones de PBKDF2.
    iterations: ITERACIONES_CLAVE_CLIENTE,
  }, material, 256);
  return bytesBase64(new Uint8Array(bits));
}

function claveClienteValida(clave) {
  return typeof clave === "string" && clave.length >= 8 && clave.length <= 128
    && /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(clave) && /[0-9]/.test(clave);
}

async function asegurarEsquema(env) {
  if (!env.DB) throw new Error("DB_UNAVAILABLE");
  const db = env.DB;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS otp_codes (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      role TEXT NOT NULL,
      purpose TEXT NOT NULL,
      requested_name TEXT NOT NULL DEFAULT '',
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      consumed_at TEXT,
      created_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS customer_requests (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      container_number TEXT NOT NULL,
      reference TEXT NOT NULL,
      operation TEXT NOT NULL,
      preferred_date TEXT NOT NULL,
      time_slot TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pendiente de validación',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS customer_cargo_links (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      container_number TEXT NOT NULL,
      booking_reference TEXT NOT NULL,
      document_type TEXT NOT NULL,
      document_reference TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      current_location TEXT NOT NULL DEFAULT 'Pendiente de validación con terminal',
      eta TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS customer_credentials (
      user_id TEXT PRIMARY KEY,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS cargo_events (
      id TEXT PRIMARY KEY,
      cargo_link_id TEXT NOT NULL,
      status TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'GateFlow',
      event_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS cargo_documents (
      id TEXT PRIMARY KEY,
      cargo_link_id TEXT NOT NULL,
      customer_user_id TEXT NOT NULL,
      document_type TEXT NOT NULL,
      original_name TEXT NOT NULL,
      content_type TEXT NOT NULL,
      object_key TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'uploaded',
      review_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS terminal_authorizations (
      email TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      authorized_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS gateflow_operations (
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
      whatsapp_opt_in_at TEXT,
      authorized_at TEXT,
      expires_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS operation_events (
      id TEXT PRIMARY KEY,
      operation_id TEXT NOT NULL,
      status TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT NOT NULL,
      actor TEXT NOT NULL,
      event_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS whatsapp_notifications (
      id TEXT PRIMARY KEY,
      operation_id TEXT NOT NULL,
      event_key TEXT NOT NULL,
      recipient TEXT NOT NULL,
      template_name TEXT NOT NULL,
      meta_message_id TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      error_code TEXT NOT NULL DEFAULT '',
      error_message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
    db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_otp_email_created ON otp_codes(email, created_at)"),
    db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_customer_requests_user_created ON customer_requests(user_id, created_at)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_customer_requests_container ON customer_requests(container_number)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_customer_cargo_user_created ON customer_cargo_links(user_id, created_at)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_customer_cargo_container_status ON customer_cargo_links(container_number, status)"),
    db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_customer_cargo_owner_booking ON customer_cargo_links(user_id, container_number, booking_reference)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_cargo_events_link_event ON cargo_events(cargo_link_id, event_at)"),
    db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_cargo_documents_type ON cargo_documents(cargo_link_id, document_type)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_cargo_documents_customer_updated ON cargo_documents(customer_user_id, updated_at)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_terminal_authorizations_status_updated ON terminal_authorizations(status, updated_at)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_operations_customer_created ON gateflow_operations(customer_user_id, created_at)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_operations_status_date ON gateflow_operations(status, requested_date, time_slot)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_operations_cargo ON gateflow_operations(cargo_link_id, updated_at)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_operation_events_operation ON operation_events(operation_id, event_at)"),
    db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_whatsapp_operation_event ON whatsapp_notifications(operation_id, event_key)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_whatsapp_meta_message ON whatsapp_notifications(meta_message_id)"),
  ]);
}

async function limpiarExpirados(env) {
  const ahora = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM otp_codes WHERE expires_at < ? OR consumed_at IS NOT NULL").bind(ahora),
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(ahora),
  ]);
}

function nombreSesion(request) {
  const codificado = request.headers.get("oai-authenticated-user-full-name") || "";
  const encoding = request.headers.get("oai-authenticated-user-full-name-encoding") || "";
  if (!codificado || encoding !== "percent-encoded-utf-8") return "";
  try { return decodeURIComponent(codificado); }
  catch (_) { return ""; }
}

async function enviarCodigo(env, correo, codigo, rol, proposito = "login") {
  if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL) throw new Error("EMAIL_UNAVAILABLE");
  const destino = rol === "terminal" ? "Terminal User" : "Customer User";
  const esRecuperacion = proposito === "reset";
  const asunto = esRecuperacion ? "Recupera tu clave de GateFlow" : "Tu código de acceso a GateFlow";
  const accion = esRecuperacion ? "restablecer la clave de" : "entrar a";
  const respuesta = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: "Bearer " + env.RESEND_API_KEY,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from: env.RESEND_FROM_EMAIL,
      to: [correo],
      subject: asunto,
      text: "Tu código para " + accion + " " + destino + " es " + codigo + ". Vence en 10 minutos. Si no solicitaste este cambio, ignora este mensaje.",
      html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:28px;color:#082c3b">
        <div style="font-size:12px;font-weight:800;letter-spacing:.12em;color:#c8172c">GATEFLOW · ${esRecuperacion ? "RECUPERACIÓN SEGURA" : "ACCESO SEGURO"}</div>
        <h1 style="margin:14px 0 8px;font-size:25px">${esRecuperacion ? "Recupera tu clave" : "Código de acceso"}</h1>
        <p style="line-height:1.6;color:#465b64">Utiliza este código para ${accion} <strong>${destino}</strong>.</p>
        <div style="margin:22px 0;padding:18px;border-radius:12px;background:#082c3b;color:white;text-align:center;font-size:32px;font-weight:800;letter-spacing:.22em">${codigo}</div>
        <p style="font-size:13px;color:#60747c">Vence en 10 minutos y solo puede utilizarse una vez.</p>
      </div>`,
    }),
  });
  if (!respuesta.ok) throw new Error("EMAIL_REJECTED");
}

async function solicitarCodigo(request, env) {
  const datos = await leerJson(request);
  if (!datos) return respuestaJson({ ok: false, message: "Solicitud inválida." }, 400);

  const correo = correoNormalizado(datos.email);
  const rol = datos.role === "terminal" ? "terminal" : "cliente";
  const proposito = datos.purpose === "register" ? "register" : datos.purpose === "reset" ? "reset" : "login";
  const nombreSolicitado = String(datos.name || "").trim().slice(0, 100);
  if (!correoValido(correo)) return respuestaJson({ ok: false, message: "Escribe un correo válido." }, 400);
  if (proposito === "register" && rol !== "cliente") return respuestaJson({ ok: false, message: "Los usuarios del terminal requieren autorización administrativa." }, 403);
  if (proposito === "register" && nombreSolicitado.length < 3) return respuestaJson({ ok: false, message: "Escribe el nombre completo." }, 400);

  await asegurarEsquema(env);
  await limpiarExpirados(env);
  const usuario = await env.DB.prepare("SELECT id, name, email, role, status FROM users WHERE email = ? LIMIT 1").bind(correo).first();
  const autorizadoTerminal = rol === "terminal" && await estaAutorizadoTerminal(env, correo);

  if (rol === "terminal" && !autorizadoTerminal) {
    return respuestaJson({ ok: false, message: "Este correo requiere aprobación previa de un administrador de la terminal." }, 403);
  }
  if (proposito === "register" && usuario) return respuestaJson({ ok: false, message: "Ya existe un usuario con este correo. Utiliza Iniciar sesión." }, 409);
  if (proposito === "login" && rol === "cliente" && (!usuario || usuario.role !== "cliente" || usuario.status !== "active")) {
    return respuestaJson({ ok: false, message: "No existe una cuenta Customer User con este correo." }, 404);
  }
  if (proposito === "reset") {
    if (rol !== "cliente" || !usuario || usuario.role !== "cliente" || usuario.status !== "active") {
      return respuestaJson({ ok: false, message: "No existe una cuenta Customer User activa con este correo." }, 404);
    }
    const credencial = await env.DB.prepare("SELECT user_id FROM customer_credentials WHERE user_id = ? LIMIT 1").bind(usuario.id).first();
    if (!credencial) {
      return respuestaJson({ ok: false, message: "Esta cuenta anterior todavía no tiene clave. Elige Crear usuario y completa el registro con el mismo correo." }, 409);
    }
  }

  const ultimo = await env.DB.prepare("SELECT created_at FROM otp_codes WHERE email = ? AND role = ? ORDER BY created_at DESC LIMIT 1").bind(correo, rol).first();
  if (ultimo && Date.now() - Date.parse(ultimo.created_at) < 45000) {
    return respuestaJson({ ok: false, message: "Espera 45 segundos antes de solicitar otro código." }, 429);
  }

  const codigo = codigoSeisDigitos();
  const id = crypto.randomUUID();
  const creado = new Date().toISOString();
  const vence = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const hash = await hashHex(String(env.OTP_PEPPER || "") + ":" + correo + ":" + rol + ":" + proposito + ":" + codigo);
  const nombre = nombreSolicitado || nombreSesion(request) || correo.split("@")[0];

  await env.DB.prepare(`INSERT INTO otp_codes
    (id, email, role, purpose, requested_name, code_hash, expires_at, attempts, consumed_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)`)
    .bind(id, correo, rol, proposito, nombre, hash, vence, creado).run();

  try {
    await enviarCodigo(env, correo, codigo, rol, proposito);
  } catch (_) {
    await env.DB.prepare("DELETE FROM otp_codes WHERE id = ?").bind(id).run();
    return respuestaJson({
      ok: false,
      message: "No fue posible enviar el código. Mientras GateFlow usa el remitente de prueba, solo el correo propietario de Resend puede recibirlo.",
    }, 502);
  }

  return respuestaJson({ ok: true, message: "Código enviado. Revisa tu correo; vence en 10 minutos." });
}

async function verificarCodigo(request, env) {
  const datos = await leerJson(request);
  if (!datos) return respuestaJson({ ok: false, message: "Solicitud inválida." }, 400);
  const correo = correoNormalizado(datos.email);
  const rol = datos.role === "terminal" ? "terminal" : "cliente";
  const proposito = datos.purpose === "register" ? "register" : "login";
  const codigo = String(datos.code || "").replace(/\D/g, "").slice(0, 6);
  if (!correoValido(correo) || codigo.length !== 6) return respuestaJson({ ok: false, message: "Escribe el código de seis dígitos." }, 400);

  await asegurarEsquema(env);
  if (rol === "terminal" && !(await estaAutorizadoTerminal(env, correo))) {
    return respuestaJson({ ok: false, message: "La autorización de este correo no está activa." }, 403);
  }
  const registro = await env.DB.prepare(`SELECT id, requested_name, code_hash, expires_at, attempts
    FROM otp_codes WHERE email = ? AND role = ? AND purpose = ? AND consumed_at IS NULL
    ORDER BY created_at DESC LIMIT 1`).bind(correo, rol, proposito).first();
  if (!registro) return respuestaJson({ ok: false, message: "Solicita un código nuevo." }, 404);
  if (Date.parse(registro.expires_at) < Date.now()) return respuestaJson({ ok: false, message: "El código venció. Solicita uno nuevo." }, 410);
  if (Number(registro.attempts) >= 5) return respuestaJson({ ok: false, message: "Superaste el número de intentos. Solicita otro código." }, 429);

  const esperado = await hashHex(String(env.OTP_PEPPER || "") + ":" + correo + ":" + rol + ":" + proposito + ":" + codigo);
  if (esperado !== registro.code_hash) {
    await env.DB.prepare("UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?").bind(registro.id).run();
    return respuestaJson({ ok: false, message: "El código no es correcto." }, 401);
  }

  await env.DB.prepare("UPDATE otp_codes SET consumed_at = ? WHERE id = ?").bind(new Date().toISOString(), registro.id).run();
  let usuario = await env.DB.prepare("SELECT id, name, email, role, status FROM users WHERE email = ? LIMIT 1").bind(correo).first();

  if (!usuario) {
    if (rol === "terminal" && !(await estaAutorizadoTerminal(env, correo))) return respuestaJson({ ok: false, message: "Este correo no está autorizado para Terminal User." }, 403);
    if (rol === "cliente" && proposito !== "register") return respuestaJson({ ok: false, message: "Primero debes crear tu usuario." }, 404);
    const idUsuario = "GFU-" + crypto.randomUUID();
    const creado = new Date().toISOString();
    await env.DB.prepare("INSERT INTO users (id, name, email, role, status, created_at) VALUES (?, ?, ?, ?, 'active', ?)")
      .bind(idUsuario, registro.requested_name || correo.split("@")[0], correo, rol, creado).run();
    usuario = { id: idUsuario, name: registro.requested_name || correo.split("@")[0], email: correo, role: rol, status: "active" };
  }

  if (usuario.role !== rol || usuario.status !== "active") return respuestaJson({ ok: false, message: "La cuenta no tiene permiso para esta sección." }, 403);
  const token = tokenSeguro();
  const tokenHash = await hashHex(String(env.OTP_PEPPER || "") + ":session:" + token);
  const creado = new Date().toISOString();
  const vence = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
  await env.DB.prepare("INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), usuario.id, tokenHash, vence, creado).run();

  return respuestaJson({
    ok: true,
    token,
    expiresAt: vence,
    user: {
      id: usuario.id,
      name: usuario.name,
      email: usuario.email,
      role: usuario.role,
      canManageUsers: usuario.role === "terminal" && esAdministradorTerminal(env, usuario.email),
    },
  });
}

function tokenAutorizacion(request) {
  const cabecera = request.headers.get("authorization") || "";
  return cabecera.startsWith("Bearer ") ? cabecera.slice(7).trim() : "";
}

async function obtenerSesion(request, env) {
  const token = tokenAutorizacion(request);
  if (!token) return null;
  await asegurarEsquema(env);
  const tokenHash = await hashHex(String(env.OTP_PEPPER || "") + ":session:" + token);
  return env.DB.prepare(`SELECT u.id, u.name, u.email, u.role, u.status, s.expires_at
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ? LIMIT 1`)
    .bind(tokenHash, new Date().toISOString()).first();
}

async function cerrarSesionApi(request, env) {
  const token = tokenAutorizacion(request);
  if (token && env.DB) {
    const tokenHash = await hashHex(String(env.OTP_PEPPER || "") + ":session:" + token);
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
  }
  return respuestaJson({ ok: true });
}

async function crearSesionRespuesta(env, usuario, estado = 200) {
  const token = tokenSeguro();
  const tokenHash = await hashHex(String(env.OTP_PEPPER || "") + ":session:" + token);
  const creado = new Date().toISOString();
  const vence = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
  await env.DB.prepare("INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), usuario.id, tokenHash, vence, creado).run();
  return respuestaJson({
    ok: true,
    token,
    expiresAt: vence,
    user: { id: usuario.id, name: usuario.name, email: usuario.email, role: usuario.role, canManageUsers: false },
  }, estado);
}

async function registrarClienteConClave(request, env) {
  const datos = await leerJson(request);
  if (!datos) return respuestaJson({ ok: false, message: "Solicitud inválida." }, 400);
  const nombre = textoSeguro(datos.name, 100);
  const correo = correoNormalizado(datos.email);
  const clave = String(datos.password || "");
  if (nombre.length < 3) return respuestaJson({ ok: false, message: "Escribe tu nombre completo." }, 400);
  if (!correoValido(correo)) return respuestaJson({ ok: false, message: "Escribe un correo válido." }, 400);
  if (!claveClienteValida(clave)) return respuestaJson({ ok: false, message: "La clave debe tener entre 8 y 128 caracteres, con al menos una letra y un número." }, 400);

  await asegurarEsquema(env);
  let usuario = await env.DB.prepare("SELECT id, name, email, role, status FROM users WHERE email = ? LIMIT 1").bind(correo).first();
  if (usuario && usuario.role !== "cliente") return respuestaJson({ ok: false, message: "Este correo está reservado para Terminal User." }, 409);
  if (usuario) {
    const credencial = await env.DB.prepare("SELECT user_id FROM customer_credentials WHERE user_id = ? LIMIT 1").bind(usuario.id).first();
    if (credencial) return respuestaJson({ ok: false, message: "Ya existe una cuenta con este correo. Utiliza Iniciar sesión." }, 409);
    const actividad = await env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM customer_requests WHERE user_id = ?) AS solicitudes,
      (SELECT COUNT(*) FROM customer_cargo_links WHERE user_id = ?) AS cargas`).bind(usuario.id, usuario.id).first();
    if (Number(actividad?.solicitudes || 0) > 0 || Number(actividad?.cargas || 0) > 0) {
      return respuestaJson({ ok: false, message: "Esta cuenta anterior contiene actividad. Utiliza Recuperar clave para proteger y conservar su información." }, 409);
    }
  }

  const ahora = new Date().toISOString();
  if (usuario) {
    await env.DB.prepare("UPDATE users SET name = ?, status = 'active' WHERE id = ?").bind(nombre, usuario.id).run();
    usuario = { ...usuario, name: nombre, status: "active" };
  } else {
    const id = `GFU-${crypto.randomUUID()}`;
    await env.DB.prepare("INSERT INTO users (id, name, email, role, status, created_at) VALUES (?, ?, ?, 'cliente', 'active', ?)")
      .bind(id, nombre, correo, ahora).run();
    usuario = { id, name: nombre, email: correo, role: "cliente", status: "active" };
  }

  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const saltBase64 = bytesBase64(salt);
  const claveHash = await hashClaveCliente(env, clave, saltBase64);
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO customer_credentials
      (user_id, password_salt, password_hash, failed_attempts, locked_until, created_at, updated_at)
      VALUES (?, ?, ?, 0, NULL, ?, ?)`)
      .bind(usuario.id, saltBase64, claveHash, ahora, ahora),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(usuario.id),
    env.DB.prepare("DELETE FROM otp_codes WHERE email = ? AND role = 'cliente'").bind(correo),
  ]);
  return crearSesionRespuesta(env, usuario, 201);
}

async function iniciarClienteConClave(request, env) {
  const datos = await leerJson(request);
  if (!datos) return respuestaJson({ ok: false, message: "Solicitud inválida." }, 400);
  const correo = correoNormalizado(datos.email);
  const clave = String(datos.password || "");
  if (!correoValido(correo) || !clave) return respuestaJson({ ok: false, message: "Escribe tu correo y clave." }, 400);
  await asegurarEsquema(env);
  const usuario = await env.DB.prepare(`SELECT u.id, u.name, u.email, u.role, u.status,
      c.password_salt, c.password_hash, c.failed_attempts, c.locked_until
    FROM users u JOIN customer_credentials c ON c.user_id = u.id
    WHERE u.email = ? AND u.role = 'cliente' LIMIT 1`).bind(correo).first();
  if (!usuario || usuario.status !== "active") return respuestaJson({ ok: false, message: "Correo o clave incorrectos." }, 401);
  if (usuario.locked_until && Date.parse(usuario.locked_until) > Date.now()) {
    return respuestaJson({ ok: false, message: "Acceso bloqueado temporalmente por varios intentos. Espera 15 minutos." }, 429);
  }

  const calculado = await hashClaveCliente(env, clave, usuario.password_salt);
  if (!comparacionConstante(calculado, usuario.password_hash)) {
    const intentos = Number(usuario.failed_attempts || 0) + 1;
    const bloquear = intentos >= 5;
    const bloqueo = bloquear ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
    await env.DB.prepare("UPDATE customer_credentials SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE user_id = ?")
      .bind(bloquear ? 0 : intentos, bloqueo, new Date().toISOString(), usuario.id).run();
    return respuestaJson({ ok: false, message: bloquear ? "Acceso bloqueado durante 15 minutos por varios intentos." : "Correo o clave incorrectos." }, bloquear ? 429 : 401);
  }

  await env.DB.prepare("UPDATE customer_credentials SET failed_attempts = 0, locked_until = NULL, updated_at = ? WHERE user_id = ?")
    .bind(new Date().toISOString(), usuario.id).run();
  return crearSesionRespuesta(env, usuario);
}

async function restablecerClaveCliente(request, env) {
  const datos = await leerJson(request);
  if (!datos) return respuestaJson({ ok: false, message: "Solicitud inválida." }, 400);
  const correo = correoNormalizado(datos.email);
  const codigo = String(datos.code || "").replace(/\D/g, "").slice(0, 6);
  const clave = String(datos.password || "");
  if (!correoValido(correo) || codigo.length !== 6) return respuestaJson({ ok: false, message: "Escribe el correo y el código de seis dígitos." }, 400);
  if (!claveClienteValida(clave)) return respuestaJson({ ok: false, message: "La nueva clave debe tener entre 8 y 128 caracteres, con al menos una letra y un número." }, 400);

  await asegurarEsquema(env);
  const usuario = await env.DB.prepare(`SELECT u.id, u.name, u.email, u.role, u.status
    FROM users u JOIN customer_credentials c ON c.user_id = u.id
    WHERE u.email = ? AND u.role = 'cliente' LIMIT 1`).bind(correo).first();
  if (!usuario || usuario.status !== "active") return respuestaJson({ ok: false, message: "No existe una cuenta Customer User activa con este correo." }, 404);

  const registro = await env.DB.prepare(`SELECT id, code_hash, expires_at, attempts
    FROM otp_codes WHERE email = ? AND role = 'cliente' AND purpose = 'reset' AND consumed_at IS NULL
    ORDER BY created_at DESC LIMIT 1`).bind(correo).first();
  if (!registro) return respuestaJson({ ok: false, message: "Solicita un código de recuperación nuevo." }, 404);
  if (Date.parse(registro.expires_at) < Date.now()) return respuestaJson({ ok: false, message: "El código venció. Solicita uno nuevo." }, 410);
  if (Number(registro.attempts) >= 5) return respuestaJson({ ok: false, message: "Superaste el número de intentos. Solicita otro código." }, 429);

  const esperado = await hashHex(String(env.OTP_PEPPER || "") + ":" + correo + ":cliente:reset:" + codigo);
  if (!comparacionConstante(esperado, registro.code_hash)) {
    await env.DB.prepare("UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?").bind(registro.id).run();
    return respuestaJson({ ok: false, message: "El código no es correcto." }, 401);
  }

  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const saltBase64 = bytesBase64(salt);
  const claveHash = await hashClaveCliente(env, clave, saltBase64);
  const ahora = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare("UPDATE otp_codes SET consumed_at = ? WHERE id = ?").bind(ahora, registro.id),
    env.DB.prepare(`UPDATE customer_credentials SET password_salt = ?, password_hash = ?,
      failed_attempts = 0, locked_until = NULL, updated_at = ? WHERE user_id = ?`)
      .bind(saltBase64, claveHash, ahora, usuario.id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(usuario.id),
  ]);
  return crearSesionRespuesta(env, usuario);
}

async function terminalSesionPlataforma(request, env) {
  const email = correoNormalizado(request.headers.get("oai-authenticated-user-email"));
  const userId = String(request.headers.get("oai-authenticated-user-id") || "").trim();
  const name = nombreSesion(request);
  const authenticated = Boolean(email && userId);
  await asegurarEsquema(env);
  const authorized = authenticated && await estaAutorizadoTerminal(env, email);
  return respuestaJson({
    authenticated,
    authorized,
    email: authenticated ? email : "",
    id: authorized ? userId : "",
    name: authorized ? name : "",
  }, authenticated ? (authorized ? 200 : 403) : 401);
}

async function requerirAdministradorTerminal(request, env) {
  const sesion = await obtenerSesion(request, env);
  if (!sesion || sesion.status !== "active" || sesion.role !== "terminal") return null;
  if (!(await estaAutorizadoTerminal(env, sesion.email))) return null;
  return esAdministradorTerminal(env, sesion.email) ? sesion : null;
}

async function listarAutorizacionesTerminal(request, env) {
  const administrador = await requerirAdministradorTerminal(request, env);
  if (!administrador) return respuestaJson({ ok: false, message: "Solo un administrador puede gestionar accesos del terminal." }, 403);

  const resultado = await env.DB.prepare(`SELECT a.email, a.name, a.status, a.authorized_by,
      a.created_at, a.updated_at, u.id AS user_id, u.status AS user_status
    FROM terminal_authorizations a
    LEFT JOIN users u ON u.email = a.email AND u.role = 'terminal'
    ORDER BY CASE a.status WHEN 'active' THEN 0 ELSE 1 END, a.updated_at DESC`).all();
  const autorizaciones = (resultado.results || []).map((item) => ({ ...item, configured: false }));
  const registrados = new Set(autorizaciones.map((item) => item.email));

  for (const email of correosTerminal(env)) {
    if (registrados.has(email)) continue;
    const usuario = await env.DB.prepare(
      "SELECT id, name, status FROM users WHERE email = ? AND role = 'terminal' LIMIT 1",
    ).bind(email).first();
    autorizaciones.unshift({
      email,
      name: usuario?.name || email.split("@")[0],
      status: "active",
      authorized_by: "Configuración maestra",
      created_at: "",
      updated_at: "",
      user_id: usuario?.id || null,
      user_status: usuario?.status || null,
      configured: true,
    });
  }

  return respuestaJson({ ok: true, authorizations: autorizaciones });
}

async function gestionarAutorizacionTerminal(request, env) {
  const administrador = await requerirAdministradorTerminal(request, env);
  if (!administrador) return respuestaJson({ ok: false, message: "Solo un administrador puede gestionar accesos del terminal." }, 403);

  const datos = await leerJson(request);
  if (!datos) return respuestaJson({ ok: false, message: "Solicitud inválida." }, 400);
  const correo = correoNormalizado(datos.email);
  const nombre = textoSeguro(datos.name, 100);
  const accion = datos.action === "revoke" ? "revoke" : "authorize";
  if (!correoValido(correo)) return respuestaJson({ ok: false, message: "Escribe un correo válido." }, 400);
  if (accion === "authorize" && nombre.length < 3) return respuestaJson({ ok: false, message: "Escribe el nombre del colaborador." }, 400);

  const usuario = await env.DB.prepare(
    "SELECT id, role, status FROM users WHERE email = ? LIMIT 1",
  ).bind(correo).first();
  if (usuario && usuario.role !== "terminal") {
    return respuestaJson({ ok: false, message: "Este correo ya pertenece a una cuenta Customer User." }, 409);
  }

  if (accion === "revoke") {
    if (correo === correoNormalizado(administrador.email) || correosTerminal(env).has(correo)) {
      return respuestaJson({ ok: false, message: "El acceso maestro no puede revocarse desde el panel." }, 400);
    }
    const ahora = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO terminal_authorizations
        (email, name, status, authorized_by, created_at, updated_at)
        VALUES (?, ?, 'revoked', ?, ?, ?)
        ON CONFLICT(email) DO UPDATE SET status = 'revoked', authorized_by = excluded.authorized_by, updated_at = excluded.updated_at`)
        .bind(correo, nombre || correo.split("@")[0], administrador.email, ahora, ahora),
      env.DB.prepare("UPDATE users SET status = 'suspended' WHERE email = ? AND role = 'terminal'").bind(correo),
      env.DB.prepare("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email = ? AND role = 'terminal')").bind(correo),
    ]);
    return respuestaJson({ ok: true, message: "Acceso revocado y sesiones cerradas." });
  }

  const ahora = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO terminal_authorizations
      (email, name, status, authorized_by, created_at, updated_at)
      VALUES (?, ?, 'active', ?, ?, ?)
      ON CONFLICT(email) DO UPDATE SET name = excluded.name, status = 'active', authorized_by = excluded.authorized_by, updated_at = excluded.updated_at`)
      .bind(correo, nombre, administrador.email, ahora, ahora),
    env.DB.prepare("UPDATE users SET name = ?, status = 'active' WHERE email = ? AND role = 'terminal'").bind(nombre, correo),
  ]);
  return respuestaJson({ ok: true, message: "Correo autorizado. Ya puede solicitar su código de acceso." }, 201);
}

function textoSeguro(valor, maximo) {
  return String(valor || "").trim().slice(0, maximo);
}

function contenedorValido(valor) {
  return /^[A-Z]{4}[0-9]{7}$/.test(valor);
}

const ESTADOS_CARGA = {
  pending: {
    label: "Pendiente de validación",
    location: "Validación documental GateFlow",
    detail: "La solicitud fue recibida y espera confirmación de titularidad por la terminal.",
  },
  verified: {
    label: "Titularidad validada",
    location: "Expediente confirmado",
    detail: "La terminal confirmó la relación entre el cliente, la reserva y el contenedor.",
  },
  customs: {
    label: "En revisión aduanera",
    location: "Proceso documental de Aduanas",
    detail: "La carga se encuentra en revisión documental. GateFlow todavía no autoriza el retiro.",
  },
  ready: {
    label: "Disponible para retiro",
    location: "Terminal portuaria · carga disponible",
    detail: "La carga está disponible para coordinar cita, transportista y pase de acceso.",
  },
  scheduled: {
    label: "Retiro coordinado",
    location: "Cita y acceso en preparación",
    detail: "La operación tiene una gestión de retiro coordinada en GateFlow.",
  },
  completed: {
    label: "Carga retirada",
    location: "Operación completada",
    detail: "El movimiento fue marcado como completado por la terminal.",
  },
  observed: {
    label: "Requiere corrección",
    location: "Validación documental observada",
    detail: "La terminal necesita que el cliente revise las referencias suministradas.",
  },
};

function referenciaCarga(valor, maximo = 50) {
  return textoSeguro(valor, maximo).toUpperCase().replace(/\s+/g, "");
}

function referenciaEnmascarada(valor) {
  const limpia = String(valor || "");
  if (limpia.length <= 4) return "••••";
  return `${"•".repeat(Math.min(8, limpia.length - 4))}${limpia.slice(-4)}`;
}

async function exigirSesionCliente(request, env) {
  const sesion = await obtenerSesion(request, env);
  if (!sesion || sesion.status !== "active" || sesion.role !== "cliente") return null;
  return sesion;
}

async function exigirSesionTerminal(request, env) {
  const sesion = await obtenerSesion(request, env);
  if (!sesion || sesion.status !== "active" || sesion.role !== "terminal") return null;
  if (!(await estaAutorizadoTerminal(env, sesion.email))) return null;
  return sesion;
}

async function estadoIntegracionesTerminal(request, env) {
  const sesion = await exigirSesionTerminal(request, env);
  if (!sesion) return respuestaJson({ ok: false, message: "Se requiere acceso autorizado de Terminal User." }, 403);

  const remitente = String(env.RESEND_FROM_EMAIL || "").trim();
  const correoCompleto = Boolean(env.RESEND_API_KEY && remitente);
  const correoPrueba = correoCompleto && remitente.toLowerCase().includes("onboarding@resend.dev");
  const correoParcial = Boolean(env.RESEND_API_KEY || remitente);
  const mapaCompleto = Boolean(env.GOOGLE_MAPS_API_KEY && env.GOOGLE_MAP_ID);
  const mapaParcial = Boolean(env.GOOGLE_MAPS_API_KEY || env.GOOGLE_MAP_ID);
  const whatsapp = configuracionWhatsapp(env);
  const whatsappParcial = Boolean(env.WHATSAPP_ACCESS_TOKEN || env.WHATSAPP_PHONE_NUMBER_ID
    || env.WHATSAPP_BUSINESS_ACCOUNT_ID || env.WHATSAPP_APP_SECRET || env.WHATSAPP_VERIFY_TOKEN);
  const webhookWhatsAppVerificado = Boolean(env.WHATSAPP_VERIFY_TOKEN);
  const documentosActivos = Boolean(env.DOCUMENTS);

  const integrations = [
    {
      id: "email",
      name: "Correo transaccional",
      status: correoPrueba ? "test" : correoCompleto ? "connected" : correoParcial ? "partial" : "pending",
      status_label: correoPrueba ? "Modo de prueba" : correoCompleto ? "Configurado" : correoParcial ? "Configuración incompleta" : "Pendiente",
      summary: correoPrueba
        ? "Resend funciona con su remitente de prueba, limitado al correo propietario de la cuenta."
        : correoCompleto
          ? "GateFlow tiene un remitente propio configurado para códigos y recuperación de acceso."
          : "Aún no existe una configuración completa para enviar correos desde GateFlow.",
      next_step: correoPrueba || !correoCompleto
        ? "Verificar un dominio en Resend y cambiar el remitente de producción."
        : "Realizar una prueba de entrega y revisar SPF, DKIM y DMARC.",
    },
    {
      id: "maps",
      name: "Google Maps y tráfico",
      status: mapaCompleto ? "connected" : mapaParcial ? "partial" : "pending",
      status_label: mapaCompleto ? "Configurado" : mapaParcial ? "Configuración incompleta" : "Pendiente",
      summary: mapaCompleto
        ? "La clave y el identificador del mapa están disponibles para la vista operativa."
        : "El mapa real 3D y la capa de tráfico todavía no tienen todas sus credenciales.",
      next_step: mapaCompleto
        ? "Validar restricciones de dominio, facturación y carga de la capa de tráfico."
        : "Crear la clave restringida y el Map ID en Google Cloud.",
    },
    {
      id: "whatsapp",
      name: "WhatsApp Business",
      status: whatsapp.ready ? "connected" : whatsappParcial ? "partial" : "pending",
      status_label: whatsapp.ready ? "Conectado" : whatsappParcial ? "Configuración incompleta" : "Pendiente",
      summary: whatsapp.ready
        ? "Meta Cloud API y el webhook están configurados para enviar avisos y recibir estados de entrega."
        : webhookWhatsAppVerificado
          ? "El webhook de Meta ya está verificado. El modo asistido permite enviar los avisos desde cada expediente mientras Meta habilita el remitente automático."
          : "Las alertas actuales son una demostración y no se envían automáticamente por WhatsApp.",
      next_step: whatsapp.ready
        ? "Realizar un envío controlado y comprobar los estados enviado, entregado y leído."
        : webhookWhatsAppVerificado
          ? "Registrar el número autorizado, generar la credencial permanente, añadir el secreto de la app y aprobar la plantilla."
          : "Configurar Meta Cloud API, aprobar la plantilla y validar el webhook de estados.",
    },
    {
      id: "documents",
      name: "Expediente documental",
      status: documentosActivos ? "connected" : "pending",
      status_label: documentosActivos ? "Configurado" : "Pendiente",
      summary: documentosActivos
        ? "Los archivos del Customer User se almacenan de forma privada y la terminal controla su aprobación."
        : "Falta habilitar el almacenamiento privado para los documentos de carga.",
      next_step: documentosActivos
        ? "Probar carga, visualización, observación y aprobación de los tres documentos."
        : "Habilitar el vínculo DOCUMENTS del alojamiento antes de recibir archivos.",
    },
    {
      id: "dwell",
      name: "Dwell Time del patio",
      status: "partial",
      status_label: "Referencia conectada",
      summary: "GateFlow utiliza el corte académico aliado como referencia de planificación, no como telemetría en vivo.",
      next_step: "Definir un intercambio API bidireccional con inventario, ubicación y disponibilidad del contenedor.",
    },
    {
      id: "port",
      name: "TOS, Aduanas y navieras",
      status: "pending",
      status_label: "Pendiente",
      summary: "No existe todavía conexión con sistemas oficiales de terminal, Aduanas o líneas navieras.",
      next_step: "Acordar acceso institucional, campos, frecuencia, seguridad y responsables de cada fuente.",
    },
  ];

  return respuestaJson({
    ok: true,
    checked_at: new Date().toISOString(),
    scope: "Estado de configuración del servidor; no sustituye una prueba de disponibilidad del proveedor.",
    integrations,
  });
}

async function documentosCarga(env, cargoLinkId) {
  const resultado = await env.DB.prepare(`SELECT id, document_type, original_name, content_type,
      size_bytes, status, review_note, created_at, updated_at
    FROM cargo_documents WHERE cargo_link_id = ? ORDER BY updated_at DESC`)
    .bind(cargoLinkId).all();
  const porTipo = new Map((resultado.results || []).map((item) => [item.document_type, item]));
  return DOCUMENTOS_CARGA_REQUERIDOS.map((requerido) => {
    const documento = porTipo.get(requerido.id);
    return documento ? {
      id: documento.id,
      type: requerido.id,
      label: requerido.label,
      original_name: documento.original_name,
      content_type: documento.content_type,
      size_bytes: Number(documento.size_bytes || 0),
      status: documento.status,
      status_label: ESTADOS_DOCUMENTO_CARGA[documento.status] || documento.status,
      review_note: documento.review_note || "",
      created_at: documento.created_at,
      updated_at: documento.updated_at,
    } : {
      id: "",
      type: requerido.id,
      label: requerido.label,
      original_name: "",
      content_type: "",
      size_bytes: 0,
      status: "missing",
      status_label: ESTADOS_DOCUMENTO_CARGA.missing,
      review_note: "",
      created_at: "",
      updated_at: "",
    };
  });
}

function resumenDocumentos(documentos) {
  const aprobados = documentos.filter((item) => item.status === "approved").length;
  const cargados = documentos.filter((item) => item.status !== "missing").length;
  const observados = documentos.filter((item) => item.status === "observed").length;
  return {
    required: DOCUMENTOS_CARGA_REQUERIDOS.length,
    uploaded: cargados,
    approved: aprobados,
    observed: observados,
    ready: aprobados === DOCUMENTOS_CARGA_REQUERIDOS.length,
  };
}

async function expedienteDocumentalCompleto(env, cargoLinkId) {
  return resumenDocumentos(await documentosCarga(env, cargoLinkId)).ready;
}

function nombreArchivoSeguro(valor) {
  const limpio = String(valor || "documento").replace(/[^a-zA-Z0-9._-]/g, "-").replace(/-+/g, "-");
  return limpio.slice(-120) || "documento";
}

async function subirDocumentoCarga(request, env) {
  const sesion = await exigirSesionCliente(request, env);
  if (!sesion) return respuestaJson({ ok: false, message: "Inicia sesión como Customer User." }, 401);
  if (!env.DOCUMENTS) return respuestaJson({ ok: false, message: "El almacenamiento documental todavía no está disponible." }, 503);
  let formulario;
  try { formulario = await request.formData(); }
  catch (_) { return respuestaJson({ ok: false, message: "No fue posible leer el archivo seleccionado." }, 400); }
  const cargoLinkId = textoSeguro(formulario.get("cargoId"), 40);
  const tipo = textoSeguro(formulario.get("documentType"), 40);
  const archivo = formulario.get("file");
  if (!TIPOS_DOCUMENTO_CARGA.has(tipo)) return respuestaJson({ ok: false, message: "Selecciona un documento requerido." }, 400);
  if (!archivo || typeof archivo.arrayBuffer !== "function" || !archivo.name) {
    return respuestaJson({ ok: false, message: "Selecciona un archivo PDF, JPG o PNG." }, 400);
  }
  const permitidos = new Set(["application/pdf", "image/jpeg", "image/png"]);
  if (!permitidos.has(archivo.type) || archivo.size < 1 || archivo.size > 8 * 1024 * 1024) {
    return respuestaJson({ ok: false, message: "El archivo debe ser PDF, JPG o PNG y no superar 8 MB." }, 400);
  }
  const carga = await env.DB.prepare(`SELECT id FROM customer_cargo_links
    WHERE id = ? AND user_id = ? LIMIT 1`).bind(cargoLinkId, sesion.id).first();
  if (!carga) return respuestaJson({ ok: false, message: "La carga seleccionada no pertenece a tu cuenta." }, 404);

  const anterior = await env.DB.prepare(`SELECT id, object_key FROM cargo_documents
    WHERE cargo_link_id = ? AND document_type = ? LIMIT 1`).bind(cargoLinkId, tipo).first();
  const ahora = new Date().toISOString();
  const id = anterior?.id || `GFD-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
  const nombre = nombreArchivoSeguro(archivo.name);
  const clave = `cargo/${sesion.id}/${cargoLinkId}/${tipo}/${crypto.randomUUID()}-${nombre}`;
  await env.DOCUMENTS.put(clave, await archivo.arrayBuffer(), {
    httpMetadata: { contentType: archivo.type },
    customMetadata: { cargoLinkId, customerUserId: sesion.id, documentType: tipo },
  });
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO cargo_documents
        (id, cargo_link_id, customer_user_id, document_type, original_name, content_type,
         object_key, size_bytes, status, review_note, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'uploaded', '', ?, ?)
        ON CONFLICT(cargo_link_id, document_type) DO UPDATE SET
          original_name = excluded.original_name, content_type = excluded.content_type,
          object_key = excluded.object_key, size_bytes = excluded.size_bytes,
          status = 'uploaded', review_note = '', updated_at = excluded.updated_at`)
        .bind(id, cargoLinkId, sesion.id, tipo, nombre, archivo.type, clave, archivo.size, ahora, ahora),
      env.DB.prepare(`UPDATE customer_cargo_links SET status = 'pending',
        current_location = 'Expediente documental en revisión', updated_at = ? WHERE id = ?`)
        .bind(ahora, cargoLinkId),
      env.DB.prepare(`INSERT INTO cargo_events
        (id, cargo_link_id, status, title, detail, source, event_at)
        VALUES (?, ?, 'pending', 'Documento cargado', ?, 'Customer User', ?)`)
        .bind(`GFE-${crypto.randomUUID().slice(0, 10).toUpperCase()}`, cargoLinkId,
          `${TIPOS_DOCUMENTO_CARGA.get(tipo)} cargado para revisión.`, ahora),
    ]);
  } catch (error) {
    await env.DOCUMENTS.delete(clave);
    throw error;
  }
  if (anterior?.object_key && anterior.object_key !== clave) await env.DOCUMENTS.delete(anterior.object_key);
  return respuestaJson({ ok: true, message: `${TIPOS_DOCUMENTO_CARGA.get(tipo)} cargado. La terminal debe revisarlo antes de habilitar el QR.` }, 201);
}

async function abrirDocumentoCarga(request, env, url, rol) {
  const sesion = rol === "terminal" ? await exigirSesionTerminal(request, env) : await exigirSesionCliente(request, env);
  if (!sesion) return respuestaJson({ ok: false, message: "No tienes autorización para abrir este documento." }, 403);
  if (!env.DOCUMENTS) return respuestaJson({ ok: false, message: "El almacenamiento documental no está disponible." }, 503);
  const id = textoSeguro(url.searchParams.get("id"), 50);
  const documento = await env.DB.prepare(`SELECT id, customer_user_id, original_name, content_type, object_key
    FROM cargo_documents WHERE id = ? LIMIT 1`).bind(id).first();
  if (!documento || (rol === "customer" && documento.customer_user_id !== sesion.id)) {
    return respuestaJson({ ok: false, message: "Documento no encontrado." }, 404);
  }
  const objeto = await env.DOCUMENTS.get(documento.object_key);
  if (!objeto) return respuestaJson({ ok: false, message: "El archivo ya no está disponible." }, 404);
  const nombre = nombreArchivoSeguro(documento.original_name);
  return new Response(objeto.body, { headers: {
    "content-type": documento.content_type || "application/octet-stream",
    "content-disposition": `inline; filename="${nombre}"`,
    "x-gateflow-file-name": encodeURIComponent(nombre),
    "cache-control": "private, no-store, max-age=0",
    "x-content-type-options": "nosniff",
  } });
}

async function revisarDocumentoCarga(request, env) {
  const sesion = await exigirSesionTerminal(request, env);
  if (!sesion) return respuestaJson({ ok: false, message: "Se requiere acceso autorizado de Terminal User." }, 403);
  const datos = await leerJson(request);
  if (!datos) return respuestaJson({ ok: false, message: "Solicitud inválida." }, 400);
  const id = textoSeguro(datos.id, 50);
  const estado = textoSeguro(datos.status, 20);
  const nota = textoSeguro(datos.note, 220);
  if (!new Set(["approved", "observed"]).has(estado)) {
    return respuestaJson({ ok: false, message: "Selecciona Aprobado o Requiere corrección." }, 400);
  }
  const documento = await env.DB.prepare(`SELECT id, cargo_link_id, document_type
    FROM cargo_documents WHERE id = ? LIMIT 1`).bind(id).first();
  if (!documento) return respuestaJson({ ok: false, message: "El documento solicitado no existe." }, 404);
  const ahora = new Date().toISOString();
  await env.DB.prepare(`UPDATE cargo_documents SET status = ?, review_note = ?, updated_at = ? WHERE id = ?`)
    .bind(estado, nota, ahora, id).run();
  const documentos = await documentosCarga(env, documento.cargo_link_id);
  const resumen = resumenDocumentos(documentos);
  const estadoCarga = resumen.ready ? "ready" : estado === "observed" ? "observed" : "pending";
  const ubicacion = resumen.ready ? "Expediente aprobado · carga lista para coordinar" :
    estado === "observed" ? "Corrección documental requerida" : "Expediente documental en revisión";
  const titulo = resumen.ready ? "Expediente documental aprobado" :
    estado === "observed" ? "Documento observado" : "Documento aprobado";
  const detalle = resumen.ready ? "Los tres documentos requeridos están aprobados. GateFlow ya permite solicitar la operación y generar el pase QR." :
    nota || `${TIPOS_DOCUMENTO_CARGA.get(documento.document_type)} actualizado: ${ESTADOS_DOCUMENTO_CARGA[estado]}.`;
  await env.DB.batch([
    env.DB.prepare(`UPDATE customer_cargo_links SET status = ?, current_location = ?, updated_at = ? WHERE id = ?`)
      .bind(estadoCarga, ubicacion, ahora, documento.cargo_link_id),
    env.DB.prepare(`INSERT INTO cargo_events
      (id, cargo_link_id, status, title, detail, source, event_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(`GFE-${crypto.randomUUID().slice(0, 10).toUpperCase()}`, documento.cargo_link_id,
        estadoCarga, titulo, detalle, sesion.email, ahora),
  ]);
  return respuestaJson({ ok: true, message: resumen.ready ? "Expediente completo. La carga ya puede generar una operación y su QR." : `${TIPOS_DOCUMENTO_CARGA.get(documento.document_type)}: ${ESTADOS_DOCUMENTO_CARGA[estado]}.` });
}

async function listarCargasCliente(request, env) {
  const sesion = await exigirSesionCliente(request, env);
  if (!sesion) return respuestaJson({ ok: false, message: "Inicia sesión como Customer User." }, 401);

  const resultado = await env.DB.prepare(`SELECT id, container_number, booking_reference,
      document_type, document_reference, status, current_location, eta, created_at, updated_at
    FROM customer_cargo_links WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`)
    .bind(sesion.id).all();
  const cargas = [];
  for (const item of resultado.results || []) {
    const eventos = await env.DB.prepare(`SELECT id, status, title, detail, source, event_at
      FROM cargo_events WHERE cargo_link_id = ? ORDER BY event_at ASC, id ASC LIMIT 50`)
      .bind(item.id).all();
    const documentos = await documentosCarga(env, item.id);
    const documentosResumen = resumenDocumentos(documentos);
    const estado = ESTADOS_CARGA[item.status] || ESTADOS_CARGA.pending;
    cargas.push({
      id: item.id,
      container_number: item.container_number,
      booking_reference: item.booking_reference,
      document_type: item.document_type,
      document_reference_masked: referenciaEnmascarada(item.document_reference),
      status: item.status,
      status_label: estado.label,
      current_location: item.current_location || estado.location,
      eta: item.eta || "",
      created_at: item.created_at,
      updated_at: item.updated_at,
      documents: documentos,
      documents_summary: documentosResumen,
      events: eventos.results || [],
    });
  }
  return respuestaJson({ ok: true, cargo: cargas });
}

async function vincularCargaCliente(request, env) {
  const sesion = await exigirSesionCliente(request, env);
  if (!sesion) return respuestaJson({ ok: false, message: "Inicia sesión como Customer User." }, 401);
  const datos = await leerJson(request);
  if (!datos) return respuestaJson({ ok: false, message: "Solicitud inválida." }, 400);

  const contenedor = referenciaCarga(datos.container, 14);
  const booking = referenciaCarga(datos.bookingReference, 40);
  const tipoDocumento = textoSeguro(datos.documentType, 20);
  const documento = referenciaCarga(datos.documentReference, 50);
  const tipos = new Set(["Bill of Lading", "PIN de retiro", "Referencia aduanera"]);
  if (!contenedorValido(contenedor)) return respuestaJson({ ok: false, message: "El contenedor debe tener cuatro letras y siete números." }, 400);
  if (booking.length < 4) return respuestaJson({ ok: false, message: "Escribe un booking válido." }, 400);
  if (!tipos.has(tipoDocumento) || documento.length < 4) {
    return respuestaJson({ ok: false, message: "Selecciona y completa una segunda referencia de seguridad." }, 400);
  }

  const existente = await env.DB.prepare(`SELECT id FROM customer_cargo_links
    WHERE user_id = ? AND container_number = ? AND booking_reference = ? LIMIT 1`)
    .bind(sesion.id, contenedor, booking).first();
  if (existente) return respuestaJson({ ok: false, message: "Esta carga ya está vinculada a tu cuenta." }, 409);

  const ahora = new Date().toISOString();
  const id = `GFC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const eventoId = `GFE-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO customer_cargo_links
      (id, user_id, container_number, booking_reference, document_type, document_reference,
       status, current_location, eta, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, '', ?, ?)`)
      .bind(id, sesion.id, contenedor, booking, tipoDocumento, documento, ESTADOS_CARGA.pending.location, ahora, ahora),
    env.DB.prepare(`INSERT INTO cargo_events
      (id, cargo_link_id, status, title, detail, source, event_at)
      VALUES (?, ?, 'pending', ?, ?, 'Customer User', ?)`)
      .bind(eventoId, id, "Solicitud de vinculación recibida", ESTADOS_CARGA.pending.detail, ahora),
  ]);
  return respuestaJson({ ok: true, message: "Carga vinculada. La terminal debe validar las referencias antes de habilitar el seguimiento completo.", id }, 201);
}

async function consultaPublicaCarga(url, env) {
  await asegurarEsquema(env);
  const contenedor = referenciaCarga(url.searchParams.get("container"), 14);
  if (!contenedorValido(contenedor)) return respuestaJson({ ok: false, message: "Escribe un número de contenedor válido." }, 400);
  const carga = await env.DB.prepare(`SELECT status, updated_at FROM customer_cargo_links
    WHERE container_number = ? ORDER BY updated_at DESC LIMIT 1`).bind(contenedor).first();
  if (!carga) {
    return respuestaJson({ ok: true, found: false, message: "No hay un estado público disponible. El titular puede iniciar sesión y vincular la carga." });
  }
  const estado = ESTADOS_CARGA[carga.status] || ESTADOS_CARGA.pending;
  return respuestaJson({
    ok: true,
    found: true,
    container: contenedor,
    status: estado.label,
    message: carga.status === "observed" ? "El seguimiento detallado requiere acceso del titular." : estado.detail,
    updatedAt: carga.updated_at,
  });
}

async function listarCargasTerminal(request, env) {
  const sesion = await exigirSesionTerminal(request, env);
  if (!sesion) return respuestaJson({ ok: false, message: "Se requiere acceso autorizado de Terminal User." }, 403);
  const resultado = await env.DB.prepare(`SELECT c.id, c.container_number, c.booking_reference,
      c.document_type, c.document_reference, c.status, c.current_location, c.eta,
      c.created_at, c.updated_at, u.name AS customer_name, u.email AS customer_email
    FROM customer_cargo_links c JOIN users u ON u.id = c.user_id
    ORDER BY CASE c.status WHEN 'pending' THEN 0 WHEN 'observed' THEN 1 ELSE 2 END, c.updated_at DESC
    LIMIT 150`).all();
  const cargas = [];
  for (const item of resultado.results || []) {
    const documentos = await documentosCarga(env, item.id);
    cargas.push({
      ...item,
      status_label: (ESTADOS_CARGA[item.status] || ESTADOS_CARGA.pending).label,
      documents: documentos,
      documents_summary: resumenDocumentos(documentos),
    });
  }
  return respuestaJson({ ok: true, cargo: cargas });
}

async function actualizarCargaTerminal(request, env) {
  const sesion = await exigirSesionTerminal(request, env);
  if (!sesion) return respuestaJson({ ok: false, message: "Se requiere acceso autorizado de Terminal User." }, 403);
  const datos = await leerJson(request);
  if (!datos) return respuestaJson({ ok: false, message: "Solicitud inválida." }, 400);
  const id = textoSeguro(datos.id, 40);
  const estadoClave = textoSeguro(datos.status, 20);
  const estado = ESTADOS_CARGA[estadoClave];
  const nota = textoSeguro(datos.note, 220);
  const ubicacion = textoSeguro(datos.currentLocation, 100) || estado?.location || "";
  const eta = textoSeguro(datos.eta, 32);
  if (!id || !estado) return respuestaJson({ ok: false, message: "Selecciona una carga y un estado válido." }, 400);
  const carga = await env.DB.prepare("SELECT id FROM customer_cargo_links WHERE id = ? LIMIT 1").bind(id).first();
  if (!carga) return respuestaJson({ ok: false, message: "La carga solicitada no existe." }, 404);

  const ahora = new Date().toISOString();
  const eventoId = `GFE-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
  await env.DB.batch([
    env.DB.prepare(`UPDATE customer_cargo_links SET status = ?, current_location = ?, eta = ?, updated_at = ? WHERE id = ?`)
      .bind(estadoClave, ubicacion, eta, ahora, id),
    env.DB.prepare(`INSERT INTO cargo_events
      (id, cargo_link_id, status, title, detail, source, event_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(eventoId, id, estadoClave, estado.label, nota || estado.detail, sesion.email, ahora),
  ]);
  return respuestaJson({ ok: true, message: `Estado actualizado: ${estado.label}.` });
}

const ESTADOS_OPERACION = {
  requested: { label: "Solicitud recibida", qr: "red", instruction: "No acercarse a la terminal." },
  observed: { label: "Requiere corrección", qr: "red", instruction: "Corrige la información antes de continuar." },
  approved: { label: "Cita aprobada", qr: "red", instruction: "Espera la activación de la fila virtual." },
  queued: { label: "Fila virtual activa", qr: "red", instruction: "Permanece en tu ubicación mientras avanza el turno." },
  called: { label: "Prepararse para salir", qr: "yellow", instruction: "Prepárate para iniciar el traslado, pero todavía no ingreses." },
  authorized: { label: "Ingreso autorizado", qr: "green", instruction: "Dirígete al carril asignado dentro de la vigencia del pase." },
  completed: { label: "Operación completada", qr: "closed", instruction: "El pase fue utilizado y ya no permite otro ingreso." },
  cancelled: { label: "Operación cancelada", qr: "closed", instruction: "El pase fue cancelado por la terminal." },
};

const TRANSICIONES_OPERACION = {
  requested: new Set(["requested", "approved", "observed", "cancelled"]),
  observed: new Set(["observed", "requested", "approved", "cancelled"]),
  approved: new Set(["approved", "queued", "observed", "cancelled"]),
  queued: new Set(["queued", "called", "approved", "cancelled"]),
  called: new Set(["called", "authorized", "queued", "cancelled"]),
  authorized: new Set(["authorized", "called", "completed", "cancelled"]),
  completed: new Set(["completed"]),
  cancelled: new Set(["cancelled", "requested"]),
};

async function tokenPaseOperacion(env, id) {
  const secreto = String(env.GATEFLOW_QR_SECRET || env.OTP_PEPPER || "");
  if (!secreto) throw new Error("QR_SECRET_UNAVAILABLE");
  return (await hashHex(`${secreto}:gateflow-pass:${id}`)).slice(0, 36);
}

function numeroWhatsapp(valor) {
  let numero = String(valor || "").replace(/\D/g, "");
  if (numero.startsWith("00")) numero = numero.slice(2);
  return numero.length >= 8 && numero.length <= 15 ? numero : "";
}

function configuracionWhatsapp(env) {
  const config = {
    accessToken: String(env.WHATSAPP_ACCESS_TOKEN || "").trim(),
    phoneNumberId: String(env.WHATSAPP_PHONE_NUMBER_ID || "").trim(),
    businessAccountId: String(env.WHATSAPP_BUSINESS_ACCOUNT_ID || "").trim(),
    appSecret: String(env.WHATSAPP_APP_SECRET || "").trim(),
    verifyToken: String(env.WHATSAPP_VERIFY_TOKEN || "").trim(),
    templateName: String(env.WHATSAPP_TEMPLATE_NAME || "gateflow_operational_update").trim(),
    templateLanguage: String(env.WHATSAPP_TEMPLATE_LANGUAGE || "es").trim(),
    graphVersion: String(env.WHATSAPP_GRAPH_VERSION || "v27.0").trim().replace(/^\/+|\/+$/g, ""),
  };
  config.outboundReady = Boolean(config.accessToken && config.phoneNumberId && config.templateName);
  config.webhookReady = Boolean(config.appSecret && config.verifyToken);
  config.ready = config.outboundReady && config.webhookReady;
  return config;
}

async function firmaHmacSha256Hex(secreto, bytes) {
  const clave = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secreto),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const firma = await crypto.subtle.sign("HMAC", clave, bytes);
  return Array.from(new Uint8Array(firma), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function notificarWhatsappOperacion(env, request, operacion) {
  const posicion = Number(operacion.queue_position || 0);
  let eventKey = "";
  let evento = "";
  let instruccion = "";
  if (["queued", "called"].includes(operacion.status) && posicion >= 1 && posicion <= 10) {
    eventKey = `queue:${posicion}`;
    evento = `Posición ${posicion} en la fila virtual`;
    instruccion = posicion <= 3
      ? "Prepárate para iniciar el traslado cuando GateFlow lo autorice."
      : "Permanece en tu ubicación y espera el siguiente aviso.";
  } else if (operacion.status === "authorized") {
    eventKey = "status:authorized";
    evento = "Ingreso autorizado";
    instruccion = `Dirígete al carril ${operacion.gate_lane || "asignado"} dentro de la vigencia del pase.`;
  } else {
    return { status: "irrelevant" };
  }

  if (!operacion.whatsapp_opt_in_at) return { status: "no_consent" };
  const destinatario = numeroWhatsapp(operacion.driver_phone);
  if (!destinatario) return { status: "invalid_recipient" };
  const config = configuracionWhatsapp(env);
  if (!config.outboundReady) return { status: "not_configured" };

  const existente = await env.DB.prepare(`SELECT id, status FROM whatsapp_notifications
    WHERE operation_id = ? AND event_key = ? LIMIT 1`).bind(operacion.id, eventKey).first();
  if (existente) return { status: "duplicate", notificationStatus: existente.status };

  const ahora = new Date().toISOString();
  const notificacionId = `GFW-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
  await env.DB.prepare(`INSERT INTO whatsapp_notifications
    (id, operation_id, event_key, recipient, template_name, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`)
    .bind(notificacionId, operacion.id, eventKey, destinatario, config.templateName, ahora, ahora).run();

  const url = new URL(request.url);
  const firmaPase = await tokenPaseOperacion(env, operacion.id);
  const enlacePase = `${url.origin}/?pass=${encodeURIComponent(operacion.qr_public_id)}&token=${encodeURIComponent(firmaPase)}#pase`;
  const cuerpo = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: destinatario,
    type: "template",
    template: {
      name: config.templateName,
      language: { code: config.templateLanguage },
      components: [{
        type: "body",
        parameters: [
          { type: "text", text: operacion.id },
          { type: "text", text: operacion.driver_name || "Transportista" },
          { type: "text", text: evento },
          { type: "text", text: instruccion },
          { type: "text", text: enlacePase },
        ],
      }],
    },
  };

  try {
    const respuesta = await fetch(`https://graph.facebook.com/${config.graphVersion}/${encodeURIComponent(config.phoneNumberId)}/messages`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${config.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(cuerpo),
    });
    let resultado = {};
    try { resultado = await respuesta.json(); } catch (_) { resultado = {}; }
    if (!respuesta.ok || !resultado.messages?.[0]?.id) {
      const codigo = textoSeguro(resultado.error?.code || respuesta.status, 40);
      const mensaje = textoSeguro(resultado.error?.message || "Meta no confirmó el envío.", 240);
      await env.DB.prepare(`UPDATE whatsapp_notifications SET status = 'failed', error_code = ?,
        error_message = ?, updated_at = ? WHERE id = ?`).bind(codigo, mensaje, new Date().toISOString(), notificacionId).run();
      return { status: "failed", errorCode: codigo };
    }
    const metaMessageId = textoSeguro(resultado.messages[0].id, 190);
    await env.DB.prepare(`UPDATE whatsapp_notifications SET status = 'sent', meta_message_id = ?,
      updated_at = ? WHERE id = ?`).bind(metaMessageId, new Date().toISOString(), notificacionId).run();
    return { status: "sent", metaMessageId };
  } catch (error) {
    const mensaje = textoSeguro(error?.message || "No fue posible contactar a Meta.", 240);
    await env.DB.prepare(`UPDATE whatsapp_notifications SET status = 'failed', error_message = ?,
      updated_at = ? WHERE id = ?`).bind(mensaje, new Date().toISOString(), notificacionId).run();
    return { status: "failed" };
  }
}

function estadoPublicoWhatsapp(env) {
  const configuracion = configuracionWhatsapp(env);
  return respuestaJson({
    ok: true,
    enabled: configuracion.outboundReady,
    assisted: !configuracion.outboundReady,
    mode: configuracion.outboundReady ? "automatic" : "assisted",
  });
}

async function webhookWhatsapp(request, env, url) {
  const config = configuracionWhatsapp(env);
  if (request.method === "GET") {
    const modo = url.searchParams.get("hub.mode") || "";
    const reto = url.searchParams.get("hub.challenge") || "";
    const token = url.searchParams.get("hub.verify_token") || "";
    if (modo === "subscribe" && config.verifyToken && comparacionConstante(token, config.verifyToken)) {
      return new Response(reto, { status: 200, headers: { "content-type": "text/plain; charset=utf-8" } });
    }
    return respuestaJson({ ok: false, message: "No fue posible verificar el webhook." }, 403);
  }
  if (request.method !== "POST" || !config.appSecret) return respuestaJson({ ok: false }, 403);
  await asegurarEsquema(env);

  const bytes = new Uint8Array(await request.arrayBuffer());
  const recibida = String(request.headers.get("x-hub-signature-256") || "").replace(/^sha256=/i, "");
  const esperada = await firmaHmacSha256Hex(config.appSecret, bytes);
  if (!recibida || !comparacionConstante(recibida, esperada)) {
    return respuestaJson({ ok: false, message: "Firma de webhook inválida." }, 401);
  }

  let contenido;
  try { contenido = JSON.parse(new TextDecoder().decode(bytes)); }
  catch (_) { return respuestaJson({ ok: false, message: "Carga de webhook inválida." }, 400); }
  const rangos = { pending: 0, sent: 1, delivered: 2, read: 3, failed: 4 };
  for (const entrada of contenido.entry || []) {
    for (const cambio of entrada.changes || []) {
      for (const estadoMeta of cambio.value?.statuses || []) {
        const metaMessageId = textoSeguro(estadoMeta.id, 190);
        const nuevoEstado = textoSeguro(estadoMeta.status, 20).toLowerCase();
        if (!metaMessageId || !(nuevoEstado in rangos)) continue;
        const actual = await env.DB.prepare(`SELECT id, status FROM whatsapp_notifications
          WHERE meta_message_id = ? LIMIT 1`).bind(metaMessageId).first();
        if (!actual || (rangos[actual.status] ?? 0) > rangos[nuevoEstado]) continue;
        const error = estadoMeta.errors?.[0] || {};
        await env.DB.prepare(`UPDATE whatsapp_notifications SET status = ?, error_code = ?,
          error_message = ?, updated_at = ? WHERE id = ?`)
          .bind(nuevoEstado, textoSeguro(error.code, 40), textoSeguro(error.title || error.message, 240), new Date().toISOString(), actual.id).run();
      }
    }
  }
  return respuestaJson({ ok: true });
}

async function eventosOperacion(env, id) {
  const resultado = await env.DB.prepare(`SELECT id, status, title, detail, actor, event_at
    FROM operation_events WHERE operation_id = ? ORDER BY event_at ASC, id ASC LIMIT 100`)
    .bind(id).all();
  return resultado.results || [];
}

async function operacionParaCliente(env, item, incluirEventos = true, incluirActor = false) {
  const estado = ESTADOS_OPERACION[item.status] || ESTADOS_OPERACION.requested;
  const eventos = incluirEventos ? await eventosOperacion(env, item.id) : [];
  const documentosListos = await expedienteDocumentalCompleto(env, item.cargo_link_id);
  return {
    ...item,
    status_label: estado.label,
    qr_status: estado.qr,
    instruction: estado.instruction,
    documents_ready: documentosListos,
    qr_token: documentosListos ? await tokenPaseOperacion(env, item.id) : "",
    events: incluirActor ? eventos : eventos.map(({ actor, ...evento }) => ({ ...evento, actor: "GateFlow" })),
  };
}

async function sincronizarOperacionesLegadas(env) {
  const pendientes = await env.DB.prepare(`SELECT r.id AS request_id, r.user_id, r.operation,
      r.preferred_date, r.time_slot, r.created_at, r.updated_at, c.id AS cargo_link_id
    FROM customer_requests r
    JOIN customer_cargo_links c ON c.user_id = r.user_id
      AND c.container_number = r.container_number
      AND c.booking_reference = REPLACE(r.reference, ' ', '')
    LEFT JOIN gateflow_operations o ON o.customer_request_id = r.id
    WHERE o.id IS NULL ORDER BY r.created_at ASC LIMIT 100`).all();
  for (const item of pendientes.results || []) {
    const operacionId = `GFO-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const paseId = `GFP-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
    const eventoId = `GFOE-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO gateflow_operations
        (id, cargo_link_id, customer_request_id, customer_user_id, operation_type,
         requested_date, time_slot, status, qr_public_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'requested', ?, ?, ?)`)
        .bind(operacionId, item.cargo_link_id, item.request_id, item.user_id, item.operation,
          item.preferred_date, item.time_slot, paseId, item.created_at, item.updated_at),
      env.DB.prepare(`INSERT INTO operation_events
        (id, operation_id, status, title, detail, actor, event_at)
        VALUES (?, ?, 'requested', 'Solicitud importada al expediente único', ?, 'GateFlow', ?)`)
        .bind(eventoId, operacionId, "La gestión existente quedó conectada con Terminal User y Pase QR.", item.updated_at),
    ]);
  }
}

async function listarOperacionesCliente(request, env) {
  const sesion = await exigirSesionCliente(request, env);
  if (!sesion) return respuestaJson({ ok: false, message: "Inicia sesión como Customer User." }, 401);
  await sincronizarOperacionesLegadas(env);
  const resultado = await env.DB.prepare(`SELECT o.id, o.cargo_link_id, o.customer_request_id,
      o.operation_type, o.requested_date, o.time_slot, o.status, o.carrier_name,
      o.driver_name, o.driver_phone, o.vehicle_plate, o.queue_position, o.gate_lane,
      o.qr_public_id, o.whatsapp_opt_in_at, o.authorized_at, o.expires_at, o.completed_at, o.created_at,
      o.updated_at, c.container_number, c.booking_reference
    FROM gateflow_operations o
    JOIN customer_cargo_links c ON c.id = o.cargo_link_id
    WHERE o.customer_user_id = ? ORDER BY o.created_at DESC LIMIT 100`)
    .bind(sesion.id).all();
  const operations = [];
  for (const item of resultado.results || []) operations.push(await operacionParaCliente(env, item));
  return respuestaJson({ ok: true, operations });
}

async function listarRegistrosTerminal(request, env) {
  const sesion = await exigirSesionTerminal(request, env);
  if (!sesion) return respuestaJson({ ok: false, message: "Se requiere acceso autorizado de Terminal User." }, 403);
  await sincronizarOperacionesLegadas(env);

  const clientesResultado = await env.DB.prepare(`SELECT u.id, u.name, u.email, u.status, u.created_at,
      COUNT(DISTINCT c.id) AS cargo_count,
      COUNT(DISTINCT o.id) AS operation_count,
      MAX(COALESCE(o.updated_at, c.updated_at, u.created_at)) AS last_activity
    FROM users u
    LEFT JOIN customer_cargo_links c ON c.user_id = u.id
    LEFT JOIN gateflow_operations o ON o.customer_user_id = u.id
    WHERE u.role = 'cliente'
    GROUP BY u.id, u.name, u.email, u.status, u.created_at
    ORDER BY last_activity DESC, u.created_at DESC LIMIT 500`).all();

  const transportistasResultado = await env.DB.prepare(`SELECT driver_name, driver_phone, carrier_name,
      vehicle_plate, COUNT(*) AS operation_count, MAX(updated_at) AS last_activity,
      MAX(whatsapp_opt_in_at) AS whatsapp_opt_in_at
    FROM gateflow_operations
    WHERE TRIM(driver_name) <> '' OR TRIM(driver_phone) <> '' OR TRIM(vehicle_plate) <> ''
    GROUP BY driver_name, driver_phone, carrier_name, vehicle_plate
    ORDER BY last_activity DESC LIMIT 500`).all();

  const clientes = (clientesResultado.results || []).map((item) => ({
    id: item.id,
    name: item.name,
    email: item.email,
    status: item.status,
    created_at: item.created_at,
    cargo_count: Number(item.cargo_count || 0),
    operation_count: Number(item.operation_count || 0),
    last_activity: item.last_activity || item.created_at,
  }));
  const transportistas = (transportistasResultado.results || []).map((item) => ({
    driver_name: item.driver_name,
    driver_phone: item.driver_phone,
    carrier_name: item.carrier_name,
    vehicle_plate: item.vehicle_plate,
    operation_count: Number(item.operation_count || 0),
    whatsapp_opt_in_at: item.whatsapp_opt_in_at || "",
    last_activity: item.last_activity,
  }));

  return respuestaJson({
    ok: true,
    customers: clientes,
    carriers: transportistas,
    totals: { customers: clientes.length, carriers: transportistas.length },
  });
}

async function listarOperacionesTerminal(request, env) {
  const sesion = await exigirSesionTerminal(request, env);
  if (!sesion) return respuestaJson({ ok: false, message: "Se requiere acceso autorizado de Terminal User." }, 403);
  await sincronizarOperacionesLegadas(env);
  const resultado = await env.DB.prepare(`SELECT o.id, o.cargo_link_id, o.customer_request_id,
      o.operation_type, o.requested_date, o.time_slot, o.status, o.carrier_name,
      o.driver_name, o.driver_phone, o.vehicle_plate, o.queue_position, o.gate_lane,
      o.qr_public_id, o.whatsapp_opt_in_at, o.authorized_at, o.expires_at, o.completed_at, o.created_at,
      o.updated_at, c.container_number, c.booking_reference,
      u.name AS customer_name, u.email AS customer_email,
      (SELECT n.status FROM whatsapp_notifications n WHERE n.operation_id = o.id
        ORDER BY n.updated_at DESC, n.id DESC LIMIT 1) AS whatsapp_status,
      (SELECT n.event_key FROM whatsapp_notifications n WHERE n.operation_id = o.id
        ORDER BY n.updated_at DESC, n.id DESC LIMIT 1) AS whatsapp_event_key,
      (SELECT n.error_message FROM whatsapp_notifications n WHERE n.operation_id = o.id
        ORDER BY n.updated_at DESC, n.id DESC LIMIT 1) AS whatsapp_error_message
    FROM gateflow_operations o
    JOIN customer_cargo_links c ON c.id = o.cargo_link_id
    JOIN users u ON u.id = o.customer_user_id
    ORDER BY CASE o.status
      WHEN 'requested' THEN 0 WHEN 'observed' THEN 1 WHEN 'called' THEN 2
      WHEN 'authorized' THEN 3 WHEN 'queued' THEN 4 ELSE 5 END,
      o.requested_date ASC, o.time_slot ASC, o.updated_at DESC LIMIT 250`).all();
  const operations = [];
  for (const item of resultado.results || []) operations.push(await operacionParaCliente(env, item, true, true));
  return respuestaJson({ ok: true, operations });
}

async function actualizarOperacionTerminal(request, env) {
  const sesion = await exigirSesionTerminal(request, env);
  if (!sesion) return respuestaJson({ ok: false, message: "Se requiere acceso autorizado de Terminal User." }, 403);
  const datos = await leerJson(request);
  if (!datos) return respuestaJson({ ok: false, message: "Solicitud inválida." }, 400);
  const id = textoSeguro(datos.id, 40);
  const nuevoEstado = textoSeguro(datos.status, 20);
  const estado = ESTADOS_OPERACION[nuevoEstado];
  const actual = await env.DB.prepare(`SELECT id, cargo_link_id, customer_request_id, status
    FROM gateflow_operations WHERE id = ? LIMIT 1`).bind(id).first();
  if (!actual || !estado) return respuestaJson({ ok: false, message: "Expediente o estado inválido." }, 400);
  if (!TRANSICIONES_OPERACION[actual.status]?.has(nuevoEstado)) {
    return respuestaJson({ ok: false, message: `No se puede pasar de ${ESTADOS_OPERACION[actual.status]?.label || actual.status} a ${estado.label}.` }, 409);
  }
  if (["approved", "queued", "called", "authorized"].includes(nuevoEstado)
    && !(await expedienteDocumentalCompleto(env, actual.cargo_link_id))) {
    return respuestaJson({ ok: false, message: "El Customer User debe cargar los tres documentos y la terminal debe aprobarlos antes de activar la cita, la fila o el QR." }, 409);
  }

  const transportista = textoSeguro(datos.carrierName, 90);
  const responsableTransporte = textoSeguro(datos.driverName, 90);
  const telefono = textoSeguro(datos.driverPhone, 24).replace(/[^0-9+]/g, "");
  const placa = referenciaCarga(datos.vehiclePlate, 14);
  const carril = textoSeguro(datos.gateLane, 12);
  const nota = textoSeguro(datos.note, 260);
  let posicion = Number.parseInt(datos.queuePosition, 10);
  if (!Number.isFinite(posicion)) posicion = 0;
  posicion = Math.max(0, Math.min(999, posicion));
  if (nuevoEstado === "authorized") posicion = 0;
  if (["queued", "called", "authorized"].includes(nuevoEstado) && (!responsableTransporte || telefono.length < 8 || !placa)) {
    return respuestaJson({ ok: false, message: "Asigna transportista responsable, WhatsApp y placa antes de activar la fila virtual." }, 400);
  }
  if (nuevoEstado === "authorized" && !carril) {
    return respuestaJson({ ok: false, message: "Asigna un carril antes de autorizar el ingreso." }, 400);
  }

  const ahora = new Date().toISOString();
  const autorizado = nuevoEstado === "authorized" ? ahora : null;
  const expiracion = nuevoEstado === "authorized" ? new Date(Date.now() + 30 * 60 * 1000).toISOString() : null;
  const completado = nuevoEstado === "completed" ? ahora : null;
  const eventoId = `GFOE-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
  const estadoCarga = nuevoEstado === "completed" ? "completed" : ["approved", "queued", "called", "authorized"].includes(nuevoEstado) ? "scheduled" : null;
  const operaciones = [
    env.DB.prepare(`UPDATE gateflow_operations SET status = ?, carrier_name = ?, driver_name = ?,
      driver_phone = ?, vehicle_plate = ?, queue_position = ?, gate_lane = ?,
      authorized_at = COALESCE(?, authorized_at), expires_at = COALESCE(?, expires_at),
      completed_at = COALESCE(?, completed_at), updated_at = ? WHERE id = ?`)
      .bind(nuevoEstado, transportista, responsableTransporte, telefono, placa, posicion, carril, autorizado, expiracion, completado, ahora, id),
    env.DB.prepare("UPDATE customer_requests SET status = ?, updated_at = ? WHERE id = ?")
      .bind(estado.label, ahora, actual.customer_request_id),
    env.DB.prepare(`INSERT INTO operation_events
      (id, operation_id, status, title, detail, actor, event_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(eventoId, id, nuevoEstado, estado.label, nota || estado.instruction, sesion.email, ahora),
  ];
  if (estadoCarga) operaciones.push(env.DB.prepare(`UPDATE customer_cargo_links SET status = ?,
    current_location = ?, updated_at = ? WHERE id = ?`).bind(estadoCarga, ESTADOS_CARGA[estadoCarga].location, ahora, actual.cargo_link_id));
  await env.DB.batch(operaciones);
  const operacionActualizada = await env.DB.prepare(`SELECT id, status, driver_name, driver_phone,
    queue_position, gate_lane, qr_public_id, whatsapp_opt_in_at FROM gateflow_operations
    WHERE id = ? LIMIT 1`).bind(id).first();
  const avisoWhatsapp = await notificarWhatsappOperacion(env, request, operacionActualizada);
  const mensajesWhatsapp = {
    sent: " Aviso de WhatsApp enviado.",
    duplicate: " Ese aviso de WhatsApp ya había sido enviado.",
    failed: " El expediente se guardó, pero WhatsApp no pudo enviarse; revisa Integraciones.",
    not_configured: " WhatsApp todavía requiere configuración en Integraciones.",
    no_consent: " El transportista aún no ha autorizado los avisos por WhatsApp.",
    invalid_recipient: " El número de WhatsApp no es válido.",
  };
  return respuestaJson({
    ok: true,
    message: `${id} actualizado: ${estado.label}.${mensajesWhatsapp[avisoWhatsapp.status] || ""}`,
    qrStatus: estado.qr,
    whatsapp: avisoWhatsapp.status,
  });
}

async function consultaPublicaPase(url, env) {
  await asegurarEsquema(env);
  const idPublico = textoSeguro(url.searchParams.get("id"), 40).toUpperCase();
  const token = textoSeguro(url.searchParams.get("token"), 80);
  const operacion = await env.DB.prepare(`SELECT o.id, o.operation_type, o.requested_date, o.time_slot,
      o.status, o.carrier_name, o.driver_name, o.vehicle_plate, o.queue_position, o.gate_lane,
      o.qr_public_id, o.authorized_at, o.expires_at, o.updated_at,
      u.name AS customer_name, c.id AS cargo_link_id, c.container_number
    FROM gateflow_operations o
    JOIN users u ON u.id = o.customer_user_id
    JOIN customer_cargo_links c ON c.id = o.cargo_link_id
    WHERE o.qr_public_id = ? LIMIT 1`)
    .bind(idPublico).first();
  if (!operacion || !comparacionConstante(token, await tokenPaseOperacion(env, operacion.id))) {
    return respuestaJson({ ok: false, message: "El pase no existe o su firma no es válida." }, 404);
  }
  if (!(await expedienteDocumentalCompleto(env, operacion.cargo_link_id))) {
    return respuestaJson({ ok: false, message: "El pase está bloqueado hasta que el expediente documental del cliente esté completo y aprobado." }, 409);
  }
  let estadoClave = operacion.status;
  if (estadoClave === "authorized" && operacion.expires_at && Date.parse(operacion.expires_at) < Date.now()) estadoClave = "cancelled";
  const estado = ESTADOS_OPERACION[estadoClave] || ESTADOS_OPERACION.requested;
  return respuestaJson({ ok: true, pass: {
    id: operacion.qr_public_id,
    status: estadoClave,
    status_label: estado.label,
    qr_status: estado.qr,
    instruction: estadoClave === "cancelled" && operacion.status === "authorized" ? "La ventana de ingreso expiró. Solicita una nueva autorización." : estado.instruction,
    operation_type: operacion.operation_type,
    customer_name: operacion.customer_name,
    container_number: operacion.container_number,
    requested_date: operacion.requested_date,
    time_slot: operacion.time_slot,
    carrier_name: operacion.carrier_name,
    driver_name: operacion.driver_name,
    vehicle_plate: operacion.vehicle_plate,
    queue_position: operacion.queue_position,
    gate_lane: operacion.gate_lane,
    authorized_at: operacion.authorized_at,
    expires_at: operacion.expires_at,
    updated_at: operacion.updated_at,
  } });
}

async function registrarTransportistaPase(request, env) {
  await asegurarEsquema(env);
  const datos = await leerJson(request);
  if (!datos) return respuestaJson({ ok: false, message: "Solicitud inválida." }, 400);
  const idPublico = textoSeguro(datos.id, 40).toUpperCase();
  const token = textoSeguro(datos.token, 80);
  const operacion = await env.DB.prepare(`SELECT id, cargo_link_id, status FROM gateflow_operations
    WHERE qr_public_id = ? LIMIT 1`).bind(idPublico).first();
  if (!operacion || !comparacionConstante(token, await tokenPaseOperacion(env, operacion.id))) {
    return respuestaJson({ ok: false, message: "El enlace de registro no es válido." }, 404);
  }
  if (["completed", "cancelled"].includes(operacion.status)) {
    return respuestaJson({ ok: false, message: "Esta operación ya no admite cambios de transportista." }, 409);
  }
  const responsableTransporte = textoSeguro(datos.driverName, 90);
  const telefono = textoSeguro(datos.driverPhone, 24).replace(/[^0-9+]/g, "");
  const placa = referenciaCarga(datos.vehiclePlate, 14);
  const transportista = textoSeguro(datos.carrierName, 90) || responsableTransporte || "Transportista independiente";
  if (!(await expedienteDocumentalCompleto(env, operacion.cargo_link_id))) {
    return respuestaJson({ ok: false, message: "El cliente todavía no tiene el expediente completo y aprobado." }, 409);
  }
  if (!datos.consent || responsableTransporte.length < 3 || telefono.length < 8 || placa.length < 4) {
    return respuestaJson({ ok: false, message: "Completa nombre del transportista, WhatsApp, placa y consentimiento." }, 400);
  }
  const ahora = new Date().toISOString();
  const eventoId = `GFOE-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
  await env.DB.batch([
    env.DB.prepare(`UPDATE gateflow_operations SET carrier_name = ?, driver_name = ?,
      driver_phone = ?, vehicle_plate = ?, whatsapp_opt_in_at = ?, updated_at = ? WHERE id = ?`)
      .bind(transportista, responsableTransporte, telefono, placa, ahora, ahora, operacion.id),
    env.DB.prepare(`INSERT INTO operation_events
      (id, operation_id, status, title, detail, actor, event_at)
      VALUES (?, ?, ?, 'Transportista registrado', ?, 'Transportista', ?)`)
      .bind(eventoId, operacion.id, operacion.status, `Transportista y vehículo asociados al pase ${idPublico}.`, ahora),
  ]);
  return respuestaJson({ ok: true, message: "Registro guardado. La terminal ya puede activar tu fila virtual." });
}

async function listarSolicitudesCliente(request, env) {
  const sesion = await obtenerSesion(request, env);
  if (!sesion || sesion.status !== "active" || sesion.role !== "cliente") {
    return respuestaJson({ ok: false, message: "Inicia sesión como Customer User." }, 401);
  }
  const resultado = await env.DB.prepare(`SELECT id, container_number, reference, operation,
      preferred_date, time_slot, status, created_at, updated_at
    FROM customer_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`)
    .bind(sesion.id).all();
  return respuestaJson({ ok: true, requests: resultado.results || [] });
}

async function crearSolicitudCliente(request, env) {
  const sesion = await obtenerSesion(request, env);
  if (!sesion || sesion.status !== "active" || sesion.role !== "cliente") {
    return respuestaJson({ ok: false, message: "Inicia sesión como Customer User." }, 401);
  }
  const datos = await leerJson(request);
  if (!datos) return respuestaJson({ ok: false, message: "Solicitud inválida." }, 400);

  const contenedor = textoSeguro(datos.container, 14).toUpperCase().replace(/\s/g, "");
  const referencia = textoSeguro(datos.reference, 24).toUpperCase();
  const operacion = textoSeguro(datos.operation, 40);
  const fecha = textoSeguro(datos.preferredDate, 10);
  const franja = textoSeguro(datos.timeSlot, 20);
  const operaciones = new Set(["Retiro de importación", "Entrega de exportación", "Vacío / devolución", "Doble transacción"]);
  const franjas = new Set(["06:00–08:00", "08:00–10:00", "10:00–12:00", "13:00–15:00", "15:00–17:00", "17:00–19:00"]);
  const fechaValida = /^\d{4}-\d{2}-\d{2}$/.test(fecha) && !Number.isNaN(Date.parse(`${fecha}T00:00:00Z`));

  if (!contenedorValido(contenedor)) return respuestaJson({ ok: false, message: "El contenedor debe tener cuatro letras y siete números." }, 400);
  if (referencia.length < 3) return respuestaJson({ ok: false, message: "Escribe un booking o referencia válido." }, 400);
  if (!operaciones.has(operacion) || !franjas.has(franja) || !fechaValida) return respuestaJson({ ok: false, message: "Revisa la operación, fecha y franja seleccionadas." }, 400);

  const cargaVinculada = await env.DB.prepare(`SELECT id, status FROM customer_cargo_links
    WHERE user_id = ? AND container_number = ? AND booking_reference = ? LIMIT 1`)
    .bind(sesion.id, contenedor, referencia.replace(/\s+/g, "")).first();
  if (!cargaVinculada || !new Set(["verified", "customs", "ready", "scheduled"]).has(cargaVinculada.status)) {
    return respuestaJson({ ok: false, message: "Primero vincula la carga y espera la validación de la terminal antes de solicitar el movimiento." }, 409);
  }
  if (!(await expedienteDocumentalCompleto(env, cargaVinculada.id))) {
    return respuestaJson({ ok: false, message: "Completa el expediente documental y espera la aprobación de la terminal. El QR solo se genera cuando los tres documentos están aprobados." }, 409);
  }

  const operacionActiva = await env.DB.prepare(`SELECT id FROM gateflow_operations
    WHERE cargo_link_id = ? AND status NOT IN ('completed', 'cancelled') LIMIT 1`)
    .bind(cargaVinculada.id).first();
  if (operacionActiva) {
    return respuestaJson({ ok: false, message: `La carga ya tiene el expediente activo ${operacionActiva.id}. Finalízalo o cancélalo antes de crear otro.` }, 409);
  }

  const ahora = new Date().toISOString();
  const id = `GFR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const operacionId = `GFO-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const paseId = `GFP-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
  const eventoId = `GFOE-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO customer_requests
      (id, user_id, container_number, reference, operation, preferred_date, time_slot, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Solicitud recibida', ?, ?)`)
      .bind(id, sesion.id, contenedor, referencia, operacion, fecha, franja, ahora, ahora),
    env.DB.prepare(`INSERT INTO gateflow_operations
      (id, cargo_link_id, customer_request_id, customer_user_id, operation_type,
       requested_date, time_slot, status, qr_public_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'requested', ?, ?, ?)`)
      .bind(operacionId, cargaVinculada.id, id, sesion.id, operacion, fecha, franja, paseId, ahora, ahora),
    env.DB.prepare(`INSERT INTO operation_events
      (id, operation_id, status, title, detail, actor, event_at)
      VALUES (?, ?, 'requested', 'Solicitud recibida', ?, ?, ?)`)
      .bind(eventoId, operacionId, "La terminal debe validar capacidad, documentación y ventana operativa.", sesion.email, ahora),
  ]);
  return respuestaJson({ ok: true, message: "Solicitud registrada como expediente operativo en GateFlow.", id, operationId: operacionId }, 201);
}

export default {
  async fetch(request, env = {}) {
    const url = new URL(request.url);
    let ruta = decodeURIComponent(url.pathname);

    try {
      if (ruta === "/api/maps-config") {
        const apiKey = env.GOOGLE_MAPS_API_KEY || "";
        const mapId = env.GOOGLE_MAP_ID || "";
        return respuestaJson({ enabled: Boolean(apiKey && mapId), apiKey, mapId });
      }
      if (ruta === "/api/public/whatsapp-status" && request.method === "GET") return estadoPublicoWhatsapp(env);
      if (ruta === "/api/whatsapp/webhook") return webhookWhatsapp(request, env, url);
      if (ruta === "/api/terminal-session") return terminalSesionPlataforma(request, env);
      if (ruta === "/api/customer/register" && request.method === "POST") return registrarClienteConClave(request, env);
      if (ruta === "/api/customer/login" && request.method === "POST") return iniciarClienteConClave(request, env);
      if (ruta === "/api/customer/reset-password" && request.method === "POST") return restablecerClaveCliente(request, env);
      if (ruta === "/api/auth/request-code" && request.method === "POST") return solicitarCodigo(request, env);
      if (ruta === "/api/auth/verify-code" && request.method === "POST") return verificarCodigo(request, env);
      if (ruta === "/api/auth/session" && request.method === "GET") {
        const sesion = await obtenerSesion(request, env);
        if (!sesion || sesion.status !== "active") return respuestaJson({ authenticated: false }, 401);
        if (sesion.role === "terminal" && !(await estaAutorizadoTerminal(env, sesion.email))) {
          const token = tokenAutorizacion(request);
          const tokenHash = await hashHex(String(env.OTP_PEPPER || "") + ":session:" + token);
          await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
          return respuestaJson({ authenticated: false, message: "La autorización de esta cuenta fue revocada." }, 403);
        }
        return respuestaJson({
          authenticated: true,
          user: {
            id: sesion.id,
            name: sesion.name,
            email: sesion.email,
            role: sesion.role,
            canManageUsers: sesion.role === "terminal" && esAdministradorTerminal(env, sesion.email),
          },
        });
      }
      if (ruta === "/api/auth/logout" && request.method === "POST") return cerrarSesionApi(request, env);
      if (ruta === "/api/public/cargo-status" && request.method === "GET") return consultaPublicaCarga(url, env);
      if (ruta === "/api/public/pass" && request.method === "GET") return consultaPublicaPase(url, env);
      if (ruta === "/api/public/pass/register" && request.method === "POST") return registrarTransportistaPase(request, env);
      if (ruta === "/api/terminal/authorizations" && request.method === "GET") return listarAutorizacionesTerminal(request, env);
      if (ruta === "/api/terminal/authorizations" && request.method === "POST") return gestionarAutorizacionTerminal(request, env);
      if (ruta === "/api/terminal/cargo-links" && request.method === "GET") return listarCargasTerminal(request, env);
      if (ruta === "/api/terminal/cargo-links" && request.method === "POST") return actualizarCargaTerminal(request, env);
      if (ruta === "/api/terminal/cargo-documents" && request.method === "POST") return revisarDocumentoCarga(request, env);
      if (ruta === "/api/terminal/cargo-documents/file" && request.method === "GET") return abrirDocumentoCarga(request, env, url, "terminal");
      if (ruta === "/api/terminal/operations" && request.method === "GET") return listarOperacionesTerminal(request, env);
      if (ruta === "/api/terminal/operations" && request.method === "POST") return actualizarOperacionTerminal(request, env);
      if (ruta === "/api/terminal/registries" && request.method === "GET") return listarRegistrosTerminal(request, env);
      if (ruta === "/api/terminal/integrations" && request.method === "GET") return estadoIntegracionesTerminal(request, env);
      if (ruta === "/api/customer/cargo-links" && request.method === "GET") return listarCargasCliente(request, env);
      if (ruta === "/api/customer/cargo-links" && request.method === "POST") return vincularCargaCliente(request, env);
      if (ruta === "/api/customer/cargo-documents" && request.method === "POST") return subirDocumentoCarga(request, env);
      if (ruta === "/api/customer/cargo-documents/file" && request.method === "GET") return abrirDocumentoCarga(request, env, url, "customer");
      if (ruta === "/api/customer/requests" && request.method === "GET") return listarSolicitudesCliente(request, env);
      if (ruta === "/api/customer/requests" && request.method === "POST") return crearSolicitudCliente(request, env);
      if (ruta === "/api/customer/operations" && request.method === "GET") return listarOperacionesCliente(request, env);
    } catch (error) {
      const sinBase = error && error.message === "DB_UNAVAILABLE";
      return respuestaJson({ ok: false, message: sinBase ? "El registro todavía se está habilitando. Intenta nuevamente en unos minutos." : "No fue posible completar la operación." }, 503);
    }

    if (ruta === "/" || ruta.endsWith("/")) ruta += "index.html";
    const recurso = RECURSOS[ruta];
    if (!recurso) return new Response("Página no encontrada", { status: 404 });
    const punto = ruta.lastIndexOf(".");
    const extension = punto >= 0 ? ruta.slice(punto).toLowerCase() : "";
    return new Response(decodificar(recurso), {
      headers: {
        "content-type": TIPOS[extension] || "application/octet-stream",
        "cache-control": "no-cache",
        "x-content-type-options": "nosniff",
        "referrer-policy": "strict-origin-when-cross-origin",
      },
    });
  },
};
