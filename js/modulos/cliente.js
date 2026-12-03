// =============================================================================
// Customer User · vinculación segura, seguimiento y gestiones de carga
// =============================================================================

const CLIENTE_SOLICITUD_ACTIVA = "gateflow_solicitud_activa_v1";
const CLIENTE_ESTADOS_GESTIONABLES = new Set(["verified", "customs", "ready", "scheduled"]);
const CLIENTE_DOCUMENTOS = [
  ["bill_of_lading", "Documento de transporte (BL)"],
  ["carrier_release", "Liberación de naviera / orden de retiro"],
  ["customs_clearance", "Autorización o levante aduanero"],
];

function tamanoDocumentoCliente(bytes) {
  const valor = Number(bytes || 0);
  if (valor < 1024) return `${valor} B`;
  if (valor < 1024 * 1024) return `${(valor / 1024).toFixed(1)} KB`;
  return `${(valor / (1024 * 1024)).toFixed(1)} MB`;
}

async function abrirDocumentoProtegido(ruta) {
  const archivo = await GateFlowAcceso.archivo(ruta);
  const url = URL.createObjectURL(archivo.blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.target = "_blank";
  enlace.rel = "noopener";
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function fechaCliente(valor, incluirHora = false) {
  if (!valor) return "Sin fecha informada";
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return valor;
  return new Intl.DateTimeFormat("es-PA", incluirHora
    ? { dateStyle: "medium", timeStyle: "short" }
    : { dateStyle: "medium" }).format(fecha);
}

async function renderCustomerUser(contenedor, estado) {
  const modulo = MODULOS.find((item) => item.id === "cliente");
  const sesionLocal = GateFlowAcceso.usuarioActual("cliente");
  if (!sesionLocal) {
    GateFlowAcceso.mostrarAcceso(contenedor, "cliente", () => modulo.render(contenedor, estado));
    return;
  }

  contenedor.innerHTML = `<section class="cliente-validando" aria-live="polite">Validando tu cuenta Customer User…</section>`;
  const usuario = await GateFlowAcceso.validarSesion("cliente");
  if (!usuario) {
    GateFlowAcceso.mostrarAcceso(contenedor, "cliente", () => modulo.render(contenedor, estado));
    return;
  }

  let cargas = [];
  let operaciones = [];
  let vistaActiva = "seguimiento";

  contenedor.innerHTML = `
    <section class="cliente-hero">
      <div>
        <span class="seccion-etiqueta">GATEFLOW · VISIBILIDAD DE CARGA</span>
        <h2>Customer User</h2>
        <p>Vincula tus contenedores con referencias verificables y consulta cada avance sin exponer información sensible.</p>
      </div>
      <div class="cliente-sesion">
        <span>Cuenta verificada</span>
        <strong data-cliente-usuario></strong>
        <small data-cliente-correo></small>
        <button type="button" data-cliente-salir>Cerrar sesión</button>
      </div>
    </section>

    <nav class="cliente-subnav" aria-label="Áreas de Customer User">
      <button type="button" class="activo" data-cliente-vista="seguimiento">Mis cargas</button>
      <button type="button" data-cliente-vista="vincular">Vincular carga</button>
      <button type="button" data-cliente-vista="documentos">Documentos</button>
      <button type="button" data-cliente-vista="gestiones">Gestiones y citas</button>
    </nav>

    <section class="cliente-resumen" aria-label="Resumen de mi cuenta">
      <article><span>Cargas vinculadas</span><strong data-cliente-cargas>—</strong><small>Asociadas a esta cuenta</small></article>
      <article><span>Expedientes pendientes</span><strong data-cliente-validacion>—</strong><small>Falta carga o aprobación documental</small></article>
      <article><span>Expedientes listos</span><strong data-cliente-disponibles>—</strong><small>Los tres documentos aprobados</small></article>
      <article><span>Gestiones</span><strong data-cliente-total>—</strong><small data-cliente-pendientes>Solicitudes guardadas</small></article>
    </section>

    <section class="cliente-vista" data-cliente-contenido></section>

    <section class="cliente-acciones">
      <a href="#cliente" data-cliente-abrir-documentos><span>Expediente digital</span><strong>Completar documentos</strong><small>El QR se habilita después de que la terminal aprueba el expediente del cliente.</small><b>Abrir documentos →</b></a>
      <a href="#mapa"><span>Antes de salir</span><strong>Consultar acceso a Balboa</strong><small>Revisa el mapa, las vías próximas y el estado general del acceso.</small><b>Abrir mapa →</b></a>
      <a href="#inicio"><span>GateFlow</span><strong>Volver al centro de servicio</strong><small>Consulta cómo se conectan buque, flujo, garita y terminal.</small><b>Ir al inicio →</b></a>
    </section>
    <p class="cliente-referencia">El número de contenedor permite localizar la operación, pero no concede acceso. GateFlow exige una cuenta verificada y referencias adicionales. Los estados operativos deben ser confirmados por la terminal o por una integración oficial.</p>`;

  const panel = contenedor.querySelector("[data-cliente-contenido]");

  const pintarResumen = () => {
    const pendientes = cargas.filter((item) => !item.documents_summary?.ready).length;
    const disponibles = cargas.filter((item) => item.documents_summary?.ready).length;
    const solicitudesPendientes = operaciones.filter((item) => ["requested", "observed"].includes(item.status)).length;
    contenedor.querySelector("[data-cliente-cargas]").textContent = cargas.length;
    contenedor.querySelector("[data-cliente-validacion]").textContent = pendientes;
    contenedor.querySelector("[data-cliente-disponibles]").textContent = disponibles;
    contenedor.querySelector("[data-cliente-total]").textContent = operaciones.length;
    contenedor.querySelector("[data-cliente-pendientes]").textContent = `${solicitudesPendientes} ${solicitudesPendientes === 1 ? "por revisar" : "por revisar"}`;
  };

  const renderSeguimiento = () => {
    panel.innerHTML = `
      <section class="cliente-seccion-cabecera">
        <div><span class="seccion-etiqueta">SEGUIMIENTO PROTEGIDO</span><h3>Mis cargas vinculadas</h3><p>Cada evento proviene de tu solicitud o de un usuario autorizado del terminal.</p></div>
        <button type="button" class="boton" data-ir-vincular>Vincular otra carga</button>
      </section>
      <div class="cliente-cargas">
        ${cargas.length ? cargas.map((carga) => `
          <article class="cliente-carga estado-${GateFlowAcceso.escapar(carga.status)}">
            <header>
              <div><span>${GateFlowAcceso.escapar(carga.id)}</span><h4>${GateFlowAcceso.escapar(carga.container_number)}</h4></div>
              <b>${GateFlowAcceso.escapar(carga.status_label)}</b>
            </header>
            <div class="cliente-carga-datos">
              <div><span>Booking</span><strong>${GateFlowAcceso.escapar(carga.booking_reference)}</strong></div>
              <div><span>${GateFlowAcceso.escapar(carga.document_type)}</span><strong>${GateFlowAcceso.escapar(carga.document_reference_masked)}</strong></div>
              <div><span>Ubicación / etapa</span><strong>${GateFlowAcceso.escapar(carga.current_location)}</strong></div>
              <div><span>Fecha estimada</span><strong>${GateFlowAcceso.escapar(carga.eta || "Pendiente de terminal")}</strong></div>
            </div>
            <div class="cliente-documentos-resumen ${carga.documents_summary?.ready ? "listo" : carga.documents_summary?.observed ? "observado" : "pendiente"}">
              <div><span>EXPEDIENTE DOCUMENTAL</span><strong>${carga.documents_summary?.approved || 0} de ${carga.documents_summary?.required || 3} aprobados</strong><small>${carga.documents_summary?.ready ? "QR habilitado para la siguiente gestión" : carga.documents_summary?.observed ? "Hay documentos que requieren corrección" : "Completa y envía los documentos del cliente"}</small></div>
              <button type="button" data-ir-documentos="${GateFlowAcceso.escapar(carga.id)}">${carga.documents_summary?.ready ? "Ver expediente" : "Completar documentos"} →</button>
            </div>
            <div class="cliente-linea-tiempo">
              ${(carga.events || []).map((evento, indice) => `
                <div class="cliente-evento ${indice === carga.events.length - 1 ? "actual" : ""}">
                  <i aria-hidden="true"></i>
                  <div><span>${GateFlowAcceso.escapar(fechaCliente(evento.event_at, true))}</span><strong>${GateFlowAcceso.escapar(evento.title)}</strong><p>${GateFlowAcceso.escapar(evento.detail)}</p></div>
                </div>`).join("")}
            </div>
            ${CLIENTE_ESTADOS_GESTIONABLES.has(carga.status) && carga.documents_summary?.ready ? `<button type="button" class="cliente-carga-accion" data-ir-gestiones="${GateFlowAcceso.escapar(carga.id)}">Coordinar movimiento y generar pase →</button>` : ""}
          </article>`).join("") : `
          <div class="cliente-vacio"><strong>Todavía no has vinculado una carga</strong><p>Agrega el contenedor, booking y una segunda referencia. La terminal confirmará la titularidad antes de mostrar detalles.</p><button type="button" class="boton" data-ir-vincular>Vincular mi primera carga</button></div>`}
      </div>`;
    panel.querySelectorAll("[data-ir-vincular]").forEach((boton) => boton.addEventListener("click", () => cambiarVista("vincular")));
    panel.querySelectorAll("[data-ir-documentos]").forEach((boton) => boton.addEventListener("click", () => cambiarVista("documentos", boton.dataset.irDocumentos)));
    panel.querySelectorAll("[data-ir-gestiones]").forEach((boton) => boton.addEventListener("click", () => cambiarVista("gestiones", boton.dataset.irGestiones)));
  };

  const renderVincular = () => {
    panel.innerHTML = `
      <section class="cliente-seccion-cabecera">
        <div><span class="seccion-etiqueta">VINCULACIÓN SEGURA</span><h3>Agregar una carga a mi cuenta</h3><p>El contenedor identifica la operación; el booking y la segunda referencia demuestran tu relación con ella.</p></div>
        <span class="cliente-seguro">Validación en dos referencias</span>
      </section>
      <section class="cliente-vinculacion-grid">
        <form class="cliente-formulario-panel cliente-vincular-form" data-cliente-vincular>
          <label>Número de contenedor<input name="contenedor" required minlength="11" maxlength="14" placeholder="ABCD1234567" autocomplete="off"></label>
          <label>Booking o reserva<input name="booking" required minlength="4" maxlength="40" placeholder="BOOKING / RESERVA" autocomplete="off"></label>
          <label>Segunda referencia
            <select name="tipoDocumento" required>
              <option value="Bill of Lading">Bill of Lading</option>
              <option value="PIN de retiro">PIN de retiro</option>
              <option value="Referencia aduanera">Referencia aduanera</option>
            </select>
          </label>
          <label>Número de la segunda referencia<input name="documento" required minlength="4" maxlength="50" placeholder="BL / PIN / referencia" autocomplete="off"></label>
          <label class="cliente-confirmacion"><input type="checkbox" required> Confirmo que estoy autorizado para consultar esta carga y que los datos suministrados son correctos.</label>
          <button class="boton cliente-enviar" type="submit">Solicitar vinculación</button>
          <p class="cliente-mensaje" data-cliente-vincular-mensaje aria-live="polite"></p>
        </form>
        <aside class="cliente-proteccion">
          <span class="seccion-etiqueta">PROTECCIÓN DE INFORMACIÓN</span>
          <h4>Lo que GateFlow comprueba</h4>
          <ol>
            <li><b>Formato del contenedor</b><span>Cuatro letras y siete números.</span></li>
            <li><b>Coincidencia documental</b><span>Booking más BL, PIN o referencia aduanera.</span></li>
            <li><b>Confirmación del terminal</b><span>El seguimiento completo se habilita después de la validación.</span></li>
          </ol>
          <p>La segunda referencia se muestra enmascarada al cliente después de guardarla.</p>
        </aside>
      </section>`;

    panel.querySelector("[data-cliente-vincular]").addEventListener("submit", async (evento) => {
      evento.preventDefault();
      const datos = new FormData(evento.currentTarget);
      const boton = evento.currentTarget.querySelector("button[type='submit']");
      const mensaje = panel.querySelector("[data-cliente-vincular-mensaje]");
      boton.disabled = true;
      mensaje.textContent = "Registrando vinculación segura…";
      try {
        const respuesta = await GateFlowAcceso.api("/api/customer/cargo-links", { body: {
          container: String(datos.get("contenedor") || "").trim().toUpperCase(),
          bookingReference: String(datos.get("booking") || "").trim().toUpperCase(),
          documentType: String(datos.get("tipoDocumento") || ""),
          documentReference: String(datos.get("documento") || "").trim().toUpperCase(),
        } });
        evento.currentTarget.reset();
        mensaje.textContent = respuesta.message;
        mensaje.className = "cliente-mensaje ok";
        await cargarDatos();
        cambiarVista("seguimiento");
      } catch (error) {
        mensaje.textContent = error.message;
        mensaje.className = "cliente-mensaje error";
      } finally {
        boton.disabled = false;
      }
    });
  };

  const renderDocumentos = (cargaPreferida = "") => {
    panel.innerHTML = `
      <section class="cliente-seccion-cabecera">
        <div><span class="seccion-etiqueta">RESPONSABILIDAD DEL CUSTOMER USER</span><h3>Expediente documental de la carga</h3><p>El cliente carga y mantiene la documentación. El transportista no repite este papeleo: solo recibe el pase cuando el expediente está completo y aprobado.</p></div>
        <span class="cliente-seguro">3 documentos · máximo 8 MB cada uno</span>
      </section>
      <div class="cliente-documentos-lista">
        ${cargas.length ? cargas.map((carga) => `
          <article class="cliente-documentos-carga ${carga.id === cargaPreferida ? "destacado" : ""}">
            <header>
              <div><span>${GateFlowAcceso.escapar(carga.id)}</span><h4>${GateFlowAcceso.escapar(carga.container_number)}</h4><small>Booking ${GateFlowAcceso.escapar(carga.booking_reference)}</small></div>
              <b class="${carga.documents_summary?.ready ? "listo" : "pendiente"}">${carga.documents_summary?.ready ? "Expediente aprobado" : `${carga.documents_summary?.approved || 0}/3 aprobados`}</b>
            </header>
            <div class="cliente-documentos-checklist">
              ${(carga.documents || []).map((documento) => `
                <section class="cliente-documento estado-${GateFlowAcceso.escapar(documento.status)}">
                  <i aria-hidden="true"></i>
                  <div><strong>${GateFlowAcceso.escapar(documento.label)}</strong><span>${GateFlowAcceso.escapar(documento.status_label)}</span>
                    ${documento.original_name ? `<small>${GateFlowAcceso.escapar(documento.original_name)} · ${tamanoDocumentoCliente(documento.size_bytes)}</small>` : `<small>PDF, JPG o PNG</small>`}
                    ${documento.review_note ? `<p>${GateFlowAcceso.escapar(documento.review_note)}</p>` : ""}
                  </div>
                  ${documento.id ? `<button type="button" data-cliente-abrir-documento="${GateFlowAcceso.escapar(documento.id)}">Ver</button>` : ""}
                </section>`).join("")}
            </div>
            <form class="cliente-documento-form" data-cliente-documento-form>
              <input type="hidden" name="cargoId" value="${GateFlowAcceso.escapar(carga.id)}">
              <label>Documento
                <select name="documentType" required>${CLIENTE_DOCUMENTOS.map(([id, etiqueta]) => `<option value="${id}">${etiqueta}</option>`).join("")}</select>
              </label>
              <label>Archivo<input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" required></label>
              <button class="boton" type="submit">Cargar o reemplazar</button>
              <p data-cliente-documento-mensaje aria-live="polite"></p>
            </form>
          </article>`).join("") : `
          <div class="cliente-vacio"><strong>Primero vincula una carga</strong><p>Después podrás cargar el expediente documental correspondiente al contenedor.</p><button type="button" class="boton" data-ir-vincular>Vincular carga</button></div>`}
      </div>
      <p class="cliente-referencia">GateFlow no considera un archivo “aprobado” solo por haber sido cargado. Terminal User debe revisarlo; únicamente los tres estados aprobados habilitan la solicitud y la generación del QR.</p>`;

    panel.querySelectorAll("[data-ir-vincular]").forEach((boton) => boton.addEventListener("click", () => cambiarVista("vincular")));
    panel.querySelectorAll("[data-cliente-abrir-documento]").forEach((boton) => boton.addEventListener("click", async () => {
      boton.disabled = true;
      try { await abrirDocumentoProtegido(`/api/customer/cargo-documents/file?id=${encodeURIComponent(boton.dataset.clienteAbrirDocumento)}`); }
      catch (error) { window.alert(error.message); }
      finally { boton.disabled = false; }
    }));
    panel.querySelectorAll("[data-cliente-documento-form]").forEach((formulario) => formulario.addEventListener("submit", async (evento) => {
      evento.preventDefault();
      const datos = new FormData(evento.currentTarget);
      const boton = evento.currentTarget.querySelector("button[type='submit']");
      const mensaje = evento.currentTarget.querySelector("[data-cliente-documento-mensaje]");
      boton.disabled = true;
      boton.textContent = "Cargando documento…";
      mensaje.textContent = "El archivo se está guardando de forma protegida.";
      mensaje.className = "";
      try {
        const respuesta = await GateFlowAcceso.api("/api/customer/cargo-documents", { formData: datos });
        mensaje.textContent = respuesta.message;
        mensaje.className = "ok";
        await cargarDatos();
        renderDocumentos(String(datos.get("cargoId") || ""));
      } catch (error) {
        mensaje.textContent = error.message;
        mensaje.className = "error";
        boton.disabled = false;
        boton.textContent = "Cargar o reemplazar";
      }
    }));
  };

  const renderGestiones = (cargaPreferida = "") => {
    const elegibles = cargas.filter((carga) => CLIENTE_ESTADOS_GESTIONABLES.has(carga.status) && carga.documents_summary?.ready);
    panel.innerHTML = `
      <section class="cliente-seccion-cabecera">
        <div><span class="seccion-etiqueta">GESTIÓN DE MOVIMIENTO</span><h3>Coordinar cita y generar el pase</h3><p>Solo una carga con los tres documentos aprobados puede crear una operación y su QR.</p></div>
        <span class="cliente-seguro">Cuenta y expediente verificados</span>
      </section>
      <section class="cliente-paneles cliente-gestiones-grid">
        <article class="cliente-formulario-panel">
          ${elegibles.length ? `
            <form class="cliente-formulario" data-cliente-formulario>
              <label>Carga vinculada
                <select name="carga" required>
                  ${elegibles.map((carga) => `<option value="${GateFlowAcceso.escapar(carga.id)}" ${carga.id === cargaPreferida ? "selected" : ""}>${GateFlowAcceso.escapar(carga.container_number)} · ${GateFlowAcceso.escapar(carga.booking_reference)}</option>`).join("")}
                </select>
              </label>
              <label>Operación
                <select name="operacion" required>
                  <option value="Retiro de importación">Retiro de importación</option>
                  <option value="Entrega de exportación">Entrega de exportación</option>
                  <option value="Vacío / devolución">Vacío / devolución</option>
                  <option value="Doble transacción">Doble transacción</option>
                </select>
              </label>
              <label>Fecha preferida<input name="fecha" type="date" required min="${new Date().toISOString().slice(0, 10)}"></label>
              <label>Franja de llegada
                <select name="franja" required>
                  <option value="06:00–08:00">06:00–08:00</option><option value="08:00–10:00">08:00–10:00</option>
                  <option value="10:00–12:00">10:00–12:00</option><option value="13:00–15:00">13:00–15:00</option>
                  <option value="15:00–17:00">15:00–17:00</option><option value="17:00–19:00">17:00–19:00</option>
                </select>
              </label>
              <button class="boton cliente-enviar" type="submit">Enviar solicitud</button>
            </form>
            <p class="cliente-mensaje" data-cliente-mensaje aria-live="polite"></p>` : `
            <div class="cliente-vacio"><strong>No hay cargas habilitadas</strong><p>Vincula la carga, completa los tres documentos y espera su aprobación antes de solicitar una cita.</p><button type="button" class="boton" data-ir-documentos>Revisar documentos</button></div>`}
        </article>
        <article class="cliente-solicitudes-panel">
          <div class="cliente-panel-cabecera"><div><span class="seccion-etiqueta">EXPEDIENTE ÚNICO</span><h3>Mis operaciones y pases</h3></div></div>
          <div class="cliente-solicitudes">
            ${operaciones.length ? operaciones.map((item) => `
              <article class="cliente-solicitud cliente-operacion estado-${GateFlowAcceso.escapar(item.qr_status)}">
                <div><strong>${GateFlowAcceso.escapar(item.id)}</strong><span>${GateFlowAcceso.escapar(item.status_label)}</span></div>
                <p>${GateFlowAcceso.escapar(item.operation_type)} · ${GateFlowAcceso.escapar(item.container_number)}</p>
                <small>${GateFlowAcceso.escapar(item.requested_date)} · ${GateFlowAcceso.escapar(item.time_slot)}${item.documents_ready ? ` · Pase ${GateFlowAcceso.escapar(item.qr_public_id)}` : " · QR bloqueado"}</small>
                <div class="cliente-operacion-estado"><i></i><b>${GateFlowAcceso.escapar(item.instruction)}</b></div>
                ${item.queue_position > 0 ? `<em>${GateFlowAcceso.escapar(item.queue_position)} camiones por delante</em>` : ""}
                ${item.gate_lane ? `<em>Carril asignado: ${GateFlowAcceso.escapar(item.gate_lane)}</em>` : ""}
                <section class="cliente-operacion-transporte" aria-label="Transporte asignado">
                  <span>TRANSPORTE ASIGNADO</span>
                  ${item.driver_name || item.carrier_name || item.vehicle_plate ? `
                    <div><small>Empresa transportista</small><strong>${GateFlowAcceso.escapar(item.carrier_name || "Pendiente")}</strong></div>
                    <div><small>Transportista responsable</small><strong>${GateFlowAcceso.escapar(item.driver_name || "Pendiente")}</strong></div>
                    <div><small>WhatsApp operativo</small><strong>${GateFlowAcceso.escapar(item.driver_phone || "Pendiente")}</strong></div>
                    <div><small>Vehículo</small><strong>Placa ${GateFlowAcceso.escapar(item.vehicle_plate || "pendiente")}</strong></div>` : `
                    <p>El transportista aún no ha completado su registro en el pase firmado.</p>`}
                </section>
                ${item.documents_ready ? `<div class="cliente-operacion-qr" data-operacion-qr="${GateFlowAcceso.escapar(item.id)}"></div>
                <button type="button" data-cliente-continuar="${GateFlowAcceso.escapar(item.id)}">Abrir pase y trazabilidad →</button>` : `<div class="cliente-qr-bloqueado"><strong>QR bloqueado</strong><span>Completa y aprueba el expediente documental.</span></div>`}
              </article>`).join("") : `<div class="cliente-vacio"><strong>Sin gestiones creadas</strong><p>Las solicitudes de cita y movimiento aparecerán aquí.</p></div>`}
          </div>
        </article>
      </section>`;

    panel.querySelectorAll("[data-ir-vincular]").forEach((boton) => boton.addEventListener("click", () => cambiarVista("vincular")));
    panel.querySelectorAll("[data-ir-documentos]").forEach((boton) => boton.addEventListener("click", () => cambiarVista("documentos")));
    panel.querySelectorAll("[data-cliente-continuar]").forEach((boton) => boton.addEventListener("click", () => {
      const operacion = operaciones.find((item) => item.id === boton.dataset.clienteContinuar);
      if (!operacion) return;
      sessionStorage.setItem(CLIENTE_SOLICITUD_ACTIVA, JSON.stringify(operacion));
      location.hash = "#pase";
    }));
    panel.querySelectorAll("[data-operacion-qr]").forEach((caja) => {
      const operacion = operaciones.find((item) => item.id === caja.dataset.operacionQr);
      if (!operacion || !operacion.documents_ready || !operacion.qr_token || typeof qrcode !== "function") return;
      const enlace = `${location.origin}${location.pathname}?pass=${encodeURIComponent(operacion.qr_public_id)}&token=${encodeURIComponent(operacion.qr_token)}#pase`;
      const qr = qrcode(0, "M");
      qr.addData(enlace);
      qr.make();
      caja.innerHTML = qr.createImgTag(3, 6, `Pase ${operacion.qr_public_id}`);
    });

    const formulario = panel.querySelector("[data-cliente-formulario]");
    if (formulario) formulario.addEventListener("submit", async (evento) => {
      evento.preventDefault();
      const datos = new FormData(evento.currentTarget);
      const carga = cargas.find((item) => item.id === datos.get("carga"));
      const boton = evento.currentTarget.querySelector("button[type='submit']");
      const mensaje = panel.querySelector("[data-cliente-mensaje]");
      boton.disabled = true;
      mensaje.textContent = "Guardando solicitud…";
      try {
        const respuesta = await GateFlowAcceso.api("/api/customer/requests", { body: {
          container: carga.container_number,
          reference: carga.booking_reference,
          operation: String(datos.get("operacion")),
          preferredDate: String(datos.get("fecha")),
          timeSlot: String(datos.get("franja")),
        } });
        mensaje.textContent = `${respuesta.message} El pase quedó generado para registrar al transportista.`;
        mensaje.className = "cliente-mensaje ok";
        await cargarDatos();
        renderGestiones(carga.id);
      } catch (error) {
        mensaje.textContent = error.message;
        mensaje.className = "cliente-mensaje error";
      } finally {
        boton.disabled = false;
      }
    });
  };

  function cambiarVista(vista, cargaPreferida = "") {
    vistaActiva = vista;
    contenedor.querySelectorAll("[data-cliente-vista]").forEach((boton) => {
      const activo = boton.dataset.clienteVista === vista;
      boton.classList.toggle("activo", activo);
      if (activo) boton.setAttribute("aria-current", "page"); else boton.removeAttribute("aria-current");
    });
    if (vista === "vincular") renderVincular();
    else if (vista === "documentos") renderDocumentos(cargaPreferida);
    else if (vista === "gestiones") renderGestiones(cargaPreferida);
    else renderSeguimiento();
  }

  async function cargarDatos() {
    const [cargasRespuesta, operacionesRespuesta] = await Promise.all([
      GateFlowAcceso.api("/api/customer/cargo-links"),
      GateFlowAcceso.api("/api/customer/operations"),
    ]);
    cargas = Array.isArray(cargasRespuesta.cargo) ? cargasRespuesta.cargo : [];
    operaciones = Array.isArray(operacionesRespuesta.operations) ? operacionesRespuesta.operations : [];
    pintarResumen();
  }

  contenedor.querySelector("[data-cliente-usuario]").textContent = usuario.nombre;
  contenedor.querySelector("[data-cliente-correo]").textContent = usuario.correo;
  contenedor.querySelector("[data-cliente-salir]").addEventListener("click", () => GateFlowAcceso.cerrarSesion(() => modulo.render(contenedor, estado)));
  contenedor.querySelectorAll("[data-cliente-vista]").forEach((boton) => boton.addEventListener("click", () => cambiarVista(boton.dataset.clienteVista)));
  contenedor.querySelector("[data-cliente-abrir-documentos]").addEventListener("click", (evento) => {
    evento.preventDefault();
    cambiarVista("documentos");
  });

  panel.innerHTML = `<div class="cliente-vacio"><strong>Cargando tus operaciones…</strong><p>GateFlow está consultando tus cargas y gestiones protegidas.</p></div>`;
  try {
    await cargarDatos();
    cambiarVista(vistaActiva);
  } catch (error) {
    panel.innerHTML = `<div class="cliente-vacio cliente-error"><strong>No pudimos cargar tu cuenta</strong><p>${GateFlowAcceso.escapar(error.message)}</p></div>`;
  }
}

MODULOS.push({
  id: "cliente",
  titulo: "Customer User",
  dueno: "tejadaoperaciones-star",
  rama: "codex/tejada-simulador-cola",
  render: renderCustomerUser,
});
