// =============================================================================
// Terminal User · centro de control operativo protegido de GateFlow
// =============================================================================

const TERMINAL_PLANES_CLAVE = "gateflow_planes_terminal_v1";
const TERMINAL_DWELL_ALIADO_URL = "https://osmarborel16-hub.github.io/Proyecto-semestral-de-mediciones-y-rendimiento-portuario/?v=c8d62d4&utm_source=gateflow&utm_medium=partner_link";
const TERMINAL_ESTADO = {
  vista: "resumen",
  carriles: 5,
  servicioMin: 4,
  demandaPicoPct: 0,
  tas: false,
  colaVirtual: false,
  doble: false,
  teuPorCamion: 1.5,
  retirosPatioDia: 120,
  mensaje: "",
};

const TERMINAL_VISTAS = [
  { id: "resumen", nombre: "Dashboard" },
  { id: "llegadas", nombre: "Llegadas" },
  { id: "patio", nombre: "Patio + Flujo" },
  { id: "operacion", nombre: "Capacidad y cola" },
  { id: "ttt", nombre: "TTT" },
  { id: "citas", nombre: "Citas TAS" },
  { id: "cargas", nombre: "Expedientes" },
  { id: "registros", nombre: "Registros" },
  { id: "mejora", nombre: "Mejora A3" },
  { id: "fundamento", nombre: "Fundamento KPI" },
  { id: "usuarios", nombre: "Usuarios" },
  { id: "integraciones", nombre: "Integraciones" },
];

function turnoTerminalActual() {
  const hora = new Date().getHours();
  if (hora >= 6 && hora < 14) return "Turno A · 06:00–14:00";
  if (hora >= 14 && hora < 22) return "Turno B · 14:00–22:00";
  return "Turno nocturno · 22:00–06:00";
}

function leerPlanesTerminal() {
  try { return JSON.parse(localStorage.getItem(TERMINAL_PLANES_CLAVE) || "[]"); }
  catch (_) { return []; }
}

function guardarPlanTerminal(plan) {
  const planes = leerPlanesTerminal();
  planes.push(plan);
  localStorage.setItem(TERMINAL_PLANES_CLAVE, JSON.stringify(planes.slice(-20)));
}

function escenarioControlTerminal() {
  const citas = typeof CITAS_ESTADO !== "undefined" ? CITAS_ESTADO : ESCENARIO_BASE.tas;
  return escenario({
    carriles: TERMINAL_ESTADO.carriles,
    servicioMin: TERMINAL_ESTADO.servicioMin,
    extraPicoPct: TERMINAL_ESTADO.demandaPicoPct,
    tas: {
      activo: TERMINAL_ESTADO.tas,
      modo: "dinamica",
      pctCita: citas.pctCita,
      puntualidad: citas.puntualidad,
      noShow: citas.noShow,
      flexibilidadH: citas.flexibilidadH,
    },
    colaVirtual: { activo: TERMINAL_ESTADO.colaVirtual, capacidadPreEst: 60 },
    doble: { activo: TERMINAL_ESTADO.doble, pct: 30 },
  });
}

function estadoOperacionTerminal(k) {
  const critico = k.horasDesborde > 0 || k.rhoPico >= 100;
  const advertencia = !critico && (k.wqPromedio > KPI.METAS.wq_min || k.rhoPico > KPI.METAS.rho_pct);
  return {
    clase: critico ? "critico" : advertencia ? "advertencia" : "estable",
    texto: critico ? "Atención operativa" : advertencia ? "Operación bajo vigilancia" : "Operación estable",
  };
}

function recomendacionesTerminal(actual, propuesta) {
  const alertas = [];
  if (propuesta.rhoPico > KPI.METAS.rho_pct) alertas.push({ tipo: "alta", titulo: "Capacidad insuficiente", texto: `La utilización proyectada queda en ${fmt(propuesta.rhoPico)} %. Aumente capacidad o distribuya las llegadas con citas.` });
  if (propuesta.wqPromedio > KPI.METAS.wq_min) alertas.push({ tipo: "media", titulo: "Espera sobre la meta", texto: `El escenario reduce la espera a ${fmt(propuesta.wqPromedio)} min, pero la meta es ${KPI.METAS.wq_min} min.` });
  if (propuesta.horasDesborde > 0) alertas.push({ tipo: "alta", titulo: "Riesgo en la vía pública", texto: `Todavía se proyectan ${fmt(propuesta.horasDesborde)} horas de desborde y hasta ${fmt(propuesta.viaPublicaMax)} camiones fuera del acceso.` });
  if (propuesta.tttPromedio > KPI.METAS.ttt_min) alertas.push({ tipo: "media", titulo: "TTT requiere intervención", texto: `El Truck Turn Time proyectado es ${fmt(propuesta.tttPromedio)} min frente a la meta de ${KPI.METAS.ttt_min} min.` });
  if (propuesta.wqPromedio > actual.wqPromedio || propuesta.lqMax > actual.lqMax) alertas.push({ tipo: "alta", titulo: "El cambio empeora la operación", texto: "No guarde este escenario como plan. Restablezca los controles o active medidas adicionales." });
  if (!alertas.length) alertas.push({ tipo: "ok", titulo: "Escenario dentro de las metas", texto: "Los indicadores principales quedan controlados. El plan puede pasar a revisión del supervisor." });
  return alertas;
}

function renderResumenTerminal(panel, estado, usuario) {
  const actual = simularDia(estado.dia, escenario());
  const propuesta = simularDia(estado.dia, escenarioControlTerminal());
  const dia = DATOS.dias[estado.dia - 1];
  const citasDia = DATOS.citas_piloto.find((item) => item.dia === estado.dia);
  const cumplimientoActual = KPI.cumplimientoCitas(citasDia.dentro_franja, citasDia.usadas);
  const noShowActual = KPI.noShow(citasDia.reservadas - citasDia.usadas, citasDia.reservadas);
  const cumplimiento = propuesta.cumplimiento ?? cumplimientoActual;
  const noShow = propuesta.noShow ?? noShowActual;
  const horaPico = propuesta.horaPico;
  const lambdaPico = propuesta.llegadas[horaPico];
  const capacidadPico = propuesta.capacidades[horaPico];
  const alertas = recomendacionesTerminal(actual, propuesta);
  const cumplePlan = propuesta.rhoPico <= KPI.METAS.rho_pct
    && propuesta.wqPromedio <= KPI.METAS.wq_min
    && propuesta.lqMax <= KPI.METAS.lq_max
    && propuesta.tttPromedio <= KPI.METAS.ttt_min
    && propuesta.horasDesborde <= KPI.METAS.desborde_h;
  const horas = registrosDelDia(estado.dia).filter((item) => item.hora >= 5 && item.hora <= 22).map((item) => item.hora);
  const planes = leerPlanesTerminal().slice(-3).reverse();

  const tarjeta = (nombre, simbolo, valor, detalle, cumple, destino) => `
    <a class="terminal-kpi ${cumple ? "bien" : "fuera"}" href="#terminal/${destino}" aria-label="${nombre}: ${valor}. Abrir detalle">
      <span>${nombre}${simbolo ? ` · ${simbolo}` : ""}</span><strong>${valor}</strong><small>${detalle}</small>
      <b>Ver detalle →</b>
    </a>`;

  panel.innerHTML = `
    <section class="terminal-kpis terminal-kpis-completos" aria-label="Indicadores operativos del escenario">
      ${tarjeta("Llegadas en hora pico", "λ", `${fmt(lambdaPico)} cam/h`, `${horaTexto(horaPico)} · antes ${fmt(actual.llegadas[actual.horaPico])}`, lambdaPico <= capacidadPico, "llegadas")}
      ${tarjeta("Capacidad de garita", "μ·c", `${fmt(capacidadPico)} cam/h`, `${TERMINAL_ESTADO.carriles} ventanillas · ${fmt(TERMINAL_ESTADO.servicioMin, 1)} min`, capacidadPico >= lambdaPico, "operacion")}
      ${tarjeta("Utilización", "ρ", `${fmt(propuesta.rhoPico)} %`, `Antes ${fmt(actual.rhoPico)} % · meta ≤ ${KPI.METAS.rho_pct} %`, propuesta.rhoPico <= KPI.METAS.rho_pct, "operacion")}
      ${tarjeta("Cola máxima", "Lq", `${fmt(propuesta.lqMax)} cam.`, `Antes ${fmt(actual.lqMax)} · meta ≤ ${KPI.METAS.lq_max}`, propuesta.lqMax <= KPI.METAS.lq_max, "operacion")}
      ${tarjeta("Espera promedio", "Wq", `${fmt(propuesta.wqPromedio)} min`, `Antes ${fmt(actual.wqPromedio)} · meta ≤ ${KPI.METAS.wq_min}`, propuesta.wqPromedio <= KPI.METAS.wq_min, "ttt")}
      ${tarjeta("Truck Turn Time", "TTT", `${fmt(propuesta.tttPromedio)} min`, `Antes ${fmt(actual.tttPromedio)} · meta ≤ ${KPI.METAS.ttt_min}`, propuesta.tttPromedio <= KPI.METAS.ttt_min, "ttt")}
      ${tarjeta("Desborde vial", "", `${fmt(propuesta.horasDesborde)} h`, `${fmt(propuesta.viaPublicaMax)} camiones fuera · meta 0`, propuesta.horasDesborde <= KPI.METAS.desborde_h, "operacion")}
      ${tarjeta("Cumplimiento de citas", "", `${fmt(cumplimiento, 1)} %`, `No-show ${fmt(noShow, 1)} % · meta ≥ ${KPI.METAS.cumplimiento_pct} %`, cumplimiento >= KPI.METAS.cumplimiento_pct, "citas")}
    </section>

    <section class="terminal-operacion-grid">
      <article class="terminal-controles-panel">
        <div class="terminal-panel-cabecera"><div><span class="seccion-etiqueta">ESCENARIO OPERATIVO</span><h3>Probar cambios antes de decidir</h3></div><span class="terminal-dia">Día ${estado.dia} · ${dia.dia_semana}</span></div>
        <div class="terminal-controles">
          <label><span>Ventanillas abiertas <strong data-terminal-valor="carriles">${TERMINAL_ESTADO.carriles}</strong></span><input type="range" min="3" max="6" step="1" value="${TERMINAL_ESTADO.carriles}" data-terminal-control="carriles"></label>
          <label><span>Tiempo por atención <strong data-terminal-valor="servicioMin">${fmt(TERMINAL_ESTADO.servicioMin, 1)} min</strong></span><input type="range" min="2.5" max="6" step="0.5" value="${TERMINAL_ESTADO.servicioMin}" data-terminal-control="servicioMin"></label>
          <label><span>Variación de demanda pico <strong data-terminal-valor="demandaPicoPct">${TERMINAL_ESTADO.demandaPicoPct} %</strong></span><input type="range" min="-20" max="30" step="5" value="${TERMINAL_ESTADO.demandaPicoPct}" data-terminal-control="demandaPicoPct"></label>
        </div>
        <div class="terminal-palancas">
          <label><input type="checkbox" data-terminal-check="tas" ${TERMINAL_ESTADO.tas ? "checked" : ""}> Citas TAS dinámicas</label>
          <label><input type="checkbox" data-terminal-check="colaVirtual" ${TERMINAL_ESTADO.colaVirtual ? "checked" : ""}> Cola virtual</label>
          <label><input type="checkbox" data-terminal-check="doble" ${TERMINAL_ESTADO.doble ? "checked" : ""}> Doble transacción</label>
        </div>
        <div class="terminal-acciones-operacion">
          <button type="button" class="boton" data-terminal-recomendado>Usar recomendación</button>
          <button type="button" class="boton secundario" data-terminal-restablecer>Restablecer</button>
        </div>
        <p class="terminal-control-nota">Los controles recalculan el día completo con las fórmulas KPI del proyecto. No modifican sistemas oficiales.</p>
      </article>

      <article class="terminal-decision-panel">
        <span class="seccion-etiqueta">DECISIÓN DEL TURNO</span>
        <div class="terminal-decision ${cumplePlan ? "aprobable" : "revisar"}"><i></i><div><strong>${cumplePlan ? "Escenario listo para revisión" : "Ajuste adicional requerido"}</strong><p>${cumplePlan ? "Los cinco límites operativos principales cumplen la meta configurada." : `${alertas.filter((item) => item.tipo !== "ok").length} condiciones necesitan atención antes de aprobar el plan.`}</p></div></div>
        <div class="terminal-alertas">${alertas.map((alerta) => `<div class="terminal-alerta ${alerta.tipo}"><i></i><div><strong>${alerta.titulo}</strong><p>${alerta.texto}</p></div></div>`).join("")}</div>
        <button type="button" class="boton terminal-guardar-plan" data-terminal-guardar>${cumplePlan ? "Guardar plan para aprobación" : "Guardar como borrador para ajustar"}</button>
        <p class="terminal-mensaje-plan" data-terminal-mensaje>${TERMINAL_ESTADO.mensaje}</p>
      </article>
    </section>

    <section class="terminal-paneles terminal-graficas-decision">
      <article class="terminal-grafico-panel">
        <div class="terminal-panel-cabecera"><div><span class="seccion-etiqueta">FLUJO Y COLA</span><h3>Llegadas, capacidad y cola por hora</h3></div></div>
        <div class="terminal-grafico"><canvas id="terminal-flujo-grafico"></canvas></div>
        <div class="terminal-leyenda"><span><i class="llegadas"></i>Llegadas</span><span><i class="capacidad"></i>Capacidad</span><span><i class="cola"></i>Cola proyectada</span></div>
      </article>
      <article class="terminal-grafico-panel">
        <div class="terminal-panel-cabecera"><div><span class="seccion-etiqueta">IMPACTO DE LA DECISIÓN</span><h3>Actual frente al escenario</h3></div></div>
        <div class="terminal-grafico"><canvas id="terminal-impacto-grafico"></canvas></div>
        <p class="terminal-control-nota">Las unidades se muestran en cada indicador: minutos, camiones, porcentaje y horas.</p>
      </article>
    </section>

    <section class="terminal-historial">
      <div class="terminal-panel-cabecera"><div><span class="seccion-etiqueta">TRAZABILIDAD</span><h3>Planes guardados para aprobación</h3></div></div>
      <div class="terminal-planes">${planes.length ? planes.map((plan) => `
        <article><div><strong>${GateFlowAcceso.escapar(plan.id)}</strong><span>${GateFlowAcceso.escapar(plan.estado)}</span></div><p>Día ${plan.dia} · ${plan.carriles} ventanillas · ${fmt(plan.servicioMin, 1)} min por atención</p><small>${GateFlowAcceso.escapar(plan.autor)} · ${new Date(plan.creado).toLocaleString("es-PA")}</small></article>`).join("") : `<p class="terminal-sin-planes">Todavía no hay planes guardados en este navegador.</p>`}</div>
    </section>
    <p class="terminal-referencia">Centro de decisión del prototipo académico GateFlow. Para operar en producción se requiere integración autorizada con los sistemas de la terminal.</p>`;

  panel.querySelectorAll("[data-terminal-control]").forEach((input) => {
    const clave = input.dataset.terminalControl;
    const salida = panel.querySelector(`[data-terminal-valor="${clave}"]`);
    input.addEventListener("input", () => {
      salida.textContent = clave === "carriles" ? input.value : clave === "servicioMin" ? `${Number(input.value).toFixed(1)} min` : `${input.value} %`;
    });
    input.addEventListener("change", () => {
      TERMINAL_ESTADO[clave] = Number(input.value);
      renderTerminalUser(panel.closest("#contenido-modulo") || panel.parentElement, estado);
    });
  });
  panel.querySelectorAll("[data-terminal-check]").forEach((input) => input.addEventListener("change", () => {
    TERMINAL_ESTADO[input.dataset.terminalCheck] = input.checked;
    renderTerminalUser(panel.closest("#contenido-modulo") || panel.parentElement, estado);
  }));
  panel.querySelector("[data-terminal-recomendado]").addEventListener("click", () => {
    Object.assign(TERMINAL_ESTADO, { carriles: 6, servicioMin: 3.5, demandaPicoPct: 0, tas: true, colaVirtual: true, doble: true, mensaje: "Recomendación cargada. Revise los KPI antes de guardar." });
    renderTerminalUser(panel.closest("#contenido-modulo") || panel.parentElement, estado);
  });
  panel.querySelector("[data-terminal-restablecer]").addEventListener("click", () => {
    Object.assign(TERMINAL_ESTADO, { carriles: 5, servicioMin: 4, demandaPicoPct: 0, tas: false, colaVirtual: false, doble: false, mensaje: "Escenario restablecido." });
    renderTerminalUser(panel.closest("#contenido-modulo") || panel.parentElement, estado);
  });
  panel.querySelector("[data-terminal-guardar]").addEventListener("click", () => {
    const plan = {
      id: `PLAN-${Date.now().toString(36).toUpperCase().slice(-7)}`,
      estado: cumplePlan ? "Pendiente de aprobación" : "Borrador · requiere ajustes",
      dia: estado.dia,
      autor: usuario.nombre,
      usuarioId: usuario.id,
      carriles: TERMINAL_ESTADO.carriles,
      servicioMin: TERMINAL_ESTADO.servicioMin,
      demandaPicoPct: TERMINAL_ESTADO.demandaPicoPct,
      tas: TERMINAL_ESTADO.tas,
      colaVirtual: TERMINAL_ESTADO.colaVirtual,
      doble: TERMINAL_ESTADO.doble,
      kpi: { rhoPico: propuesta.rhoPico, wqPromedio: propuesta.wqPromedio, lqMax: propuesta.lqMax, tttPromedio: propuesta.tttPromedio, horasDesborde: propuesta.horasDesborde },
      creado: new Date().toISOString(),
    };
    guardarPlanTerminal(plan);
    TERMINAL_ESTADO.mensaje = cumplePlan
      ? `${plan.id} guardado para revisión del supervisor.`
      : `${plan.id} guardado como borrador. Corrige las alertas antes de solicitar aprobación.`;
    renderTerminalUser(panel.closest("#contenido-modulo") || panel.parentElement, estado);
  });

  crearGrafico("terminal-flujo-grafico", {
    type: "bar",
    data: {
      labels: horas.map(horaTexto),
      datasets: [
        { label: "Llegadas", data: horas.map((hora) => propuesta.llegadas[hora]), backgroundColor: "rgba(243,179,64,.78)", borderRadius: 4, maxBarThickness: 22, yAxisID: "y" },
        { type: "line", label: "Capacidad", data: horas.map((hora) => propuesta.capacidades[hora]), borderColor: "#65d3c9", backgroundColor: "#65d3c9", pointRadius: 2, tension: .25, yAxisID: "y" },
        { type: "line", label: "Cola", data: horas.map((hora) => propuesta.colas[hora]), borderColor: "#f46b6b", backgroundColor: "rgba(244,107,107,.16)", fill: true, pointRadius: 2, tension: .25, yAxisID: "yCola" },
      ],
    },
    options: {
      plugins: { legend: { display: false }, tooltip: { mode: "index", intersect: false } },
      scales: {
        x: { grid: { display: false }, ticks: { maxTicksLimit: 9, color: "rgba(255,255,255,.62)" } },
        y: { beginAtZero: true, position: "left", title: { display: true, text: "camiones/h", color: "rgba(255,255,255,.55)" }, grid: { color: "rgba(255,255,255,.08)" }, ticks: { color: "rgba(255,255,255,.62)" } },
        yCola: { beginAtZero: true, position: "right", title: { display: true, text: "cola", color: "rgba(255,255,255,.55)" }, grid: { drawOnChartArea: false }, ticks: { color: "rgba(255,255,255,.62)" } },
      },
    },
  });

  crearGrafico("terminal-impacto-grafico", {
    type: "bar",
    data: {
      labels: ["Espera", "Cola", "Utilización", "TTT", "Desborde"],
      datasets: [
        { label: "Actual", data: [actual.wqPromedio, actual.lqMax, actual.rhoPico, actual.tttPromedio, actual.horasDesborde], backgroundColor: "rgba(255,255,255,.25)", borderRadius: 5 },
        { label: "Escenario", data: [propuesta.wqPromedio, propuesta.lqMax, propuesta.rhoPico, propuesta.tttPromedio, propuesta.horasDesborde], backgroundColor: "rgba(101,211,201,.78)", borderRadius: 5 },
      ],
    },
    options: {
      indexAxis: "y",
      plugins: { legend: { labels: { color: "rgba(255,255,255,.70)" } } },
      scales: {
        x: { beginAtZero: true, grid: { color: "rgba(255,255,255,.08)" }, ticks: { color: "rgba(255,255,255,.62)" } },
        y: { grid: { display: false }, ticks: { color: "rgba(255,255,255,.72)" } },
      },
    },
  });
}

function renderAnalisisTerminal(panel, vista, estado) {
  const mapa = { llegadas: "llegadas", operacion: "simulador", ttt: "ttt", citas: "citas", mejora: "mejora" };
  const modulo = MODULOS.find((item) => item.id === mapa[vista]);
  panel.className = "terminal-vista terminal-modulo-embebido";
  if (!modulo) {
    panel.innerHTML = "<p>No se encontró el área operativa solicitada.</p>";
    return;
  }
  modulo.render.call(modulo, panel, estado);
}

function renderPatioFlujoTerminal(panel, estado) {
  const patio = PATIO_ALIADO_REMOTO || PATIO_ALIADO;
  const flujo = simularDia(estado.dia, escenarioControlTerminal());
  const excesoTeu = Math.max(0, patio.inventarioTeu - (patio.capacidadTeu * patio.metas.densidadPct / 100));
  const viajesBase = Math.ceil(excesoTeu / TERMINAL_ESTADO.teuPorCamion);
  const viajesMin = Math.ceil(excesoTeu / 2);
  const viajesMax = Math.ceil(excesoTeu);
  const horas = registrosDelDia(estado.dia).filter((item) => item.hora >= 5 && item.hora <= 22).map((item) => item.hora);
  const cuposGateSeguros = horas.reduce((total, hora) => total + Math.max(0, Math.floor(flujo.capacidades[hora] * .85) - Math.ceil(flujo.llegadas[hora])), 0);
  const cupoDiario = Math.max(1, Math.min(cuposGateSeguros, TERMINAL_ESTADO.retirosPatioDia));
  const diasPlan = Math.ceil(viajesBase / cupoDiario);
  const camionesDia = Math.round(flujo.llegadas.reduce((total, valor) => total + valor, 0));
  const categoriaCritica = [...patio.categorias].sort((a, b) => (b.dwellDias / b.metaDias) - (a.dwellDias / a.metaDias))[0];

  const estadoKpi = (valor, meta, inverso = false) => inverso ? valor >= meta : valor <= meta;
  const tarjeta = (nombre, valor, meta, cumple, fuente) => `
    <article class="patio-kpi ${cumple ? "bien" : "alerta"}"><span>${nombre}</span><strong>${valor}</strong><small>${meta}</small><i>${fuente}</i></article>`;

  panel.className = "terminal-vista terminal-patio-vista";
  panel.innerHTML = `
    <section class="patio-flujo-hero">
      <div>
        <span class="seccion-etiqueta">DECISIÓN CONECTADA · PATIO → CAMIONES → GATE</span>
        <h3>Patio y flujo en una sola decisión.</h3>
        <p>GateFlow combina el corte verificado de Dwell Time del proyecto aliado con la capacidad de acceso del día seleccionado. El resultado no es otro gráfico: es un plan de retiros, citas y control de llegada.</p>
      </div>
      <aside><span>PRIORIDAD DEL PATIO</span><strong>${categoriaCritica.nombre}</strong><small>${fmt(categoriaCritica.dwellDias, 2)} días frente a meta de ${fmt(categoriaCritica.metaDias, 0)}</small></aside>
    </section>

    <section class="patio-fuentes" aria-label="Calidad y origen de los datos">
      <div><span>PATIO EN FLUJO</span><strong>Corte verificado</strong><small>${patio.periodo} · ${patio.actualizado}</small></div>
      <div><span>GATEFLOW</span><strong>Día operativo ${estado.dia}</strong><small>${camionesDia} camiones modelados · pico ${horaTexto(flujo.horaPico)}</small></div>
      <div><span>ALCANCE</span><strong>Planificación académica</strong><small>No es telemetría en vivo ni modifica sistemas oficiales.</small></div>
    </section>

    <section class="patio-kpis" aria-label="Indicadores integrados de patio y camiones">
      ${tarjeta("Yard Density", `${fmt(patio.densidadPct, 1)} %`, `Meta ≤ ${patio.metas.densidadPct} %`, estadoKpi(patio.densidadPct, patio.metas.densidadPct), "Patio en Flujo")}
      ${tarjeta("Dwell global", `${fmt(patio.dwellGlobalDias, 2)} días`, `Meta ≤ ${patio.metas.dwellGlobalDias} días`, estadoKpi(patio.dwellGlobalDias, patio.metas.dwellGlobalDias), "Patio en Flujo")}
      ${tarjeta("Remanejos", `${fmt(patio.remanejosPct, 1)} %`, `Meta ≤ ${patio.metas.remanejosPct} %`, estadoKpi(patio.remanejosPct, patio.metas.remanejosPct), "Patio en Flujo")}
      ${tarjeta("Alerta roja", `${fmt(patio.diasAlertaRoja, 0)} días`, `Meta ≥ ${patio.metas.diasAlertaRoja}`, estadoKpi(patio.diasAlertaRoja, patio.metas.diasAlertaRoja, true), "Patio en Flujo")}
      ${tarjeta("Cola máxima", `${fmt(flujo.lqMax)} cam.`, `Meta ≤ ${KPI.METAS.lq_max}`, estadoKpi(flujo.lqMax, KPI.METAS.lq_max), "GateFlow")}
      ${tarjeta("Espera", `${fmt(flujo.wqPromedio)} min`, `Meta ≤ ${KPI.METAS.wq_min}`, estadoKpi(flujo.wqPromedio, KPI.METAS.wq_min), "GateFlow")}
      ${tarjeta("TTT", `${fmt(flujo.tttPromedio)} min`, `Meta ≤ ${KPI.METAS.ttt_min}`, estadoKpi(flujo.tttPromedio, KPI.METAS.ttt_min), "GateFlow")}
      ${tarjeta("Cupos gate seguros", `${fmt(cuposGateSeguros)} / día`, `Hasta 85 % de utilización`, cuposGateSeguros > 0, "GateFlow")}
    </section>

    <section class="patio-plan-grid">
      <article class="patio-plan">
        <span class="seccion-etiqueta">PLAN DE DESCONGESTIÓN</span>
        <h3>Liberar ${fmt(excesoTeu)} TEU para regresar a 70 %.</h3>
        <p>Según la mezcla de contenedores, esto representa entre <strong>${fmt(viajesMin)} y ${fmt(viajesMax)} retiros</strong>. Con el supuesto editable de ${fmt(TERMINAL_ESTADO.teuPorCamion, 1)} TEU por viaje, GateFlow programa <strong>${fmt(viajesBase)} retiros</strong>.</p>
        <div class="patio-plan-resultado">
          <div><span>Retiros por día</span><strong>${fmt(cupoDiario)}</strong><small>El menor límite entre gate y patio</small></div>
          <div><span>Duración estimada</span><strong>${fmt(diasPlan)} ${diasPlan === 1 ? "día" : "días"}</strong><small>Sin superar la capacidad configurada</small></div>
          <div><span>Cuello de botella</span><strong>${TERMINAL_ESTADO.retirosPatioDia <= cuposGateSeguros ? "Patio" : "Gate"}</strong><small>${TERMINAL_ESTADO.retirosPatioDia <= cuposGateSeguros ? "Equipos y carga lista" : "Capacidad de acceso"}</small></div>
        </div>
        <div class="patio-controles">
          <label><span>TEU promedio por camión <strong data-patio-valor="teuPorCamion">${fmt(TERMINAL_ESTADO.teuPorCamion, 1)}</strong></span><input type="range" min="1" max="2" step="0.1" value="${TERMINAL_ESTADO.teuPorCamion}" data-patio-control="teuPorCamion"></label>
          <label><span>Retiros que el patio puede entregar al día <strong data-patio-valor="retirosPatioDia">${fmt(TERMINAL_ESTADO.retirosPatioDia)}</strong></span><input type="range" min="40" max="400" step="10" value="${TERMINAL_ESTADO.retirosPatioDia}" data-patio-control="retirosPatioDia"></label>
        </div>
      </article>

      <article class="patio-prioridades">
        <span class="seccion-etiqueta">ORDEN DE ATENCIÓN</span>
        <h3>Dwell por categoría</h3>
        <div>${patio.categorias.map((categoria) => {
          const pct = Math.min(100, categoria.dwellDias / Math.max(categoria.dwellDias, categoria.metaDias) * 100);
          const cumple = categoria.dwellDias <= categoria.metaDias;
          return `<div class="patio-categoria ${cumple ? "bien" : "alerta"}"><header><strong>${categoria.nombre}</strong><span>${fmt(categoria.dwellDias, 2)} / ${fmt(categoria.metaDias)} días</span></header><i><b style="width:${pct}%"></b></i><small>${cumple ? "Dentro de meta" : `${fmt(categoria.dwellDias - categoria.metaDias, 2)} días sobre la meta`}</small></div>`;
        }).join("")}</div>
      </article>
    </section>

    <section class="patio-ruta-decision">
      <a href="#terminal/citas"><span>1</span><strong>Asignar citas de retiro</strong><small>Distribuir ${fmt(cupoDiario)} retiros diarios en franjas con capacidad.</small><b>Abrir Citas TAS →</b></a>
      <a href="#terminal/operacion"><span>2</span><strong>Validar capacidad del gate</strong><small>Comprobar cola, utilización y desborde antes de autorizar.</small><b>Abrir Capacidad y cola →</b></a>
      <a href="#pase"><span>3</span><strong>Autorizar por Pase QR</strong><small>Acercar únicamente los camiones cuyo expediente esté completo.</small><b>Abrir Pase QR →</b></a>
      <a href="${TERMINAL_DWELL_ALIADO_URL}" target="_blank" rel="noopener noreferrer"><span>4</span><strong>Auditar el dato de patio</strong><small>Revisar metodología, categorías y verificación del proyecto aliado.</small><b>Abrir Dwell Time ↗</b></a>
    </section>
    <p class="patio-nota">La estimación usa un rango de 1–2 TEU por viaje y limita el plan por la menor capacidad entre gate y patio. Para producción deben conectarse inventario, disponibilidad del contenedor, equipos de patio, citas y lecturas de garita en tiempo real.</p>`;

  panel.querySelectorAll("[data-patio-control]").forEach((input) => {
    const clave = input.dataset.patioControl;
    const salida = panel.querySelector(`[data-patio-valor="${clave}"]`);
    input.addEventListener("input", () => { salida.textContent = clave === "teuPorCamion" ? Number(input.value).toFixed(1) : input.value; });
    input.addEventListener("change", () => {
      TERMINAL_ESTADO[clave] = Number(input.value);
      renderPatioFlujoTerminal(panel, estado);
    });
  });

  if (!PATIO_ALIADO_REMOTO) {
    cargarPatioAliado().then((remoto) => {
      if (remoto !== PATIO_ALIADO && panel.isConnected && TERMINAL_ESTADO.vista === "patio") {
        renderPatioFlujoTerminal(panel, estado);
      }
    });
  }
}

async function renderUsuariosTerminal(panel, usuario, aviso = "") {
  panel.className = "terminal-vista terminal-usuarios-vista";
  if (!usuario.puedeAdministrarUsuarios) {
    panel.innerHTML = `
      <section class="terminal-usuarios-bloqueado">
        <span class="seccion-etiqueta">CONTROL DE ACCESO</span>
        <h3>Área reservada al administrador.</h3>
        <p>Tu cuenta puede operar el dashboard, pero no autorizar ni revocar usuarios del terminal.</p>
      </section>`;
    return;
  }

  panel.innerHTML = `<section class="terminal-usuarios-cargando" aria-live="polite">Consultando autorizaciones del terminal…</section>`;
  try {
    const datos = await GateFlowAcceso.api("/api/terminal/authorizations");
    if (!panel.isConnected) return;
    const autorizaciones = datos.authorizations || [];
    panel.innerHTML = `
      <section class="terminal-usuarios-cabecera">
        <div>
          <span class="seccion-etiqueta">SEGURIDAD · AUTORIZACIÓN PREVIA</span>
          <h3>Control de usuarios del terminal</h3>
          <p>Autoriza el correo antes de que el colaborador solicite su código. Revocar un acceso cierra también sus sesiones activas.</p>
        </div>
        <aside><strong>${autorizaciones.filter((item) => item.status === "active").length}</strong><span>correos autorizados</span></aside>
      </section>
      <section class="terminal-usuarios-grid">
        <form class="terminal-usuario-form" data-terminal-usuario-form>
          <span class="seccion-etiqueta">NUEVA AUTORIZACIÓN</span>
          <h4>Aprobar colaborador</h4>
          <label>Nombre completo<input name="nombre" required minlength="3" maxlength="100" autocomplete="name" placeholder="Nombre del colaborador"></label>
          <label>Correo corporativo<input name="correo" required type="email" autocomplete="email" placeholder="usuario@empresa.com"></label>
          <button class="boton" type="submit">Autorizar correo</button>
          <p class="terminal-usuario-mensaje ${aviso ? "ok" : ""}" data-terminal-usuario-mensaje aria-live="polite">${GateFlowAcceso.escapar(aviso)}</p>
          <small>Autorizar no abre el dashboard automáticamente: el usuario todavía deberá validar el código temporal enviado a su correo.</small>
        </form>
        <div class="terminal-autorizaciones">
          <div class="terminal-panel-cabecera"><div><span class="seccion-etiqueta">REGISTRO DE ACCESOS</span><h3>Personal autorizado</h3></div></div>
          <div class="terminal-autorizaciones-lista">
            ${autorizaciones.length ? autorizaciones.map((item) => {
              const activo = item.status === "active";
              const registrado = Boolean(item.user_id);
              const fecha = item.updated_at ? new Date(item.updated_at).toLocaleString("es-PA") : "Configuración principal";
              return `<article class="terminal-autorizacion ${activo ? "activa" : "revocada"}">
                <div><strong>${GateFlowAcceso.escapar(item.name)}</strong><span>${activo ? "Autorizado" : "Revocado"}</span></div>
                <p>${GateFlowAcceso.escapar(item.email)}</p>
                <small>${registrado ? "Cuenta creada" : "Pendiente de primer acceso"} · ${GateFlowAcceso.escapar(fecha)}</small>
                ${activo && !item.configured ? `<button type="button" data-revocar-terminal="${GateFlowAcceso.escapar(item.email)}" data-revocar-nombre="${GateFlowAcceso.escapar(item.name)}">Revocar acceso</button>` : item.configured ? `<b>Acceso maestro</b>` : `<button type="button" data-reactivar-terminal="${GateFlowAcceso.escapar(item.email)}" data-reactivar-nombre="${GateFlowAcceso.escapar(item.name)}">Reactivar</button>`}
              </article>`;
            }).join("") : `<p class="terminal-sin-planes">Todavía no hay autorizaciones adicionales.</p>`}
          </div>
        </div>
      </section>`;

    const formulario = panel.querySelector("[data-terminal-usuario-form]");
    const mensaje = panel.querySelector("[data-terminal-usuario-mensaje]");
    formulario.addEventListener("submit", async (evento) => {
      evento.preventDefault();
      const boton = formulario.querySelector("button[type='submit']");
      const form = new FormData(formulario);
      boton.disabled = true;
      mensaje.className = "terminal-usuario-mensaje";
      mensaje.textContent = "Guardando autorización…";
      try {
        const respuesta = await GateFlowAcceso.api("/api/terminal/authorizations", {
          body: { action: "authorize", name: form.get("nombre"), email: form.get("correo") },
        });
        await renderUsuariosTerminal(panel, usuario, respuesta.message);
      } catch (error) {
        mensaje.className = "terminal-usuario-mensaje error";
        mensaje.textContent = error.message;
        boton.disabled = false;
      }
    });

    panel.querySelectorAll("[data-revocar-terminal]").forEach((boton) => boton.addEventListener("click", async () => {
      if (!window.confirm(`¿Revocar el acceso de ${boton.dataset.revocarNombre}? Sus sesiones activas se cerrarán.`)) return;
      boton.disabled = true;
      try {
        const respuesta = await GateFlowAcceso.api("/api/terminal/authorizations", {
          body: { action: "revoke", name: boton.dataset.revocarNombre, email: boton.dataset.revocarTerminal },
        });
        await renderUsuariosTerminal(panel, usuario, respuesta.message);
      } catch (error) {
        window.alert(error.message);
        boton.disabled = false;
      }
    }));

    panel.querySelectorAll("[data-reactivar-terminal]").forEach((boton) => boton.addEventListener("click", async () => {
      boton.disabled = true;
      try {
        const respuesta = await GateFlowAcceso.api("/api/terminal/authorizations", {
          body: { action: "authorize", name: boton.dataset.reactivarNombre, email: boton.dataset.reactivarTerminal },
        });
        await renderUsuariosTerminal(panel, usuario, respuesta.message);
      } catch (error) {
        window.alert(error.message);
        boton.disabled = false;
      }
    }));
  } catch (error) {
    panel.innerHTML = `<section class="terminal-usuarios-bloqueado"><h3>No fue posible abrir el control de usuarios.</h3><p>${GateFlowAcceso.escapar(error.message)}</p></section>`;
  }
}

async function renderRegistrosTerminal(panel) {
  panel.className = "terminal-vista terminal-registros-vista";
  panel.innerHTML = `<section class="terminal-usuarios-cargando" aria-live="polite">Consultando clientes y transportistas registrados…</section>`;
  try {
    const datos = await GateFlowAcceso.api("/api/terminal/registries");
    if (!panel.isConnected) return;
    const clientes = Array.isArray(datos.customers) ? datos.customers : [];
    const transportistas = Array.isArray(datos.carriers) ? datos.carriers : [];
    const fecha = (valor) => valor ? new Date(valor).toLocaleString("es-PA") : "Sin actividad";
    const estadoCliente = (estado) => estado === "active" ? "Activo" : estado === "blocked" ? "Bloqueado" : "Pendiente";
    const tarjetasClientes = () => clientes.map((item) => `
      <article class="terminal-registro" data-registro-texto="${GateFlowAcceso.escapar(`${item.name} ${item.email} ${item.status}`.toLowerCase())}">
        <header><div><span>Customer User</span><h4>${GateFlowAcceso.escapar(item.name)}</h4></div><b class="estado-${GateFlowAcceso.escapar(item.status)}">${GateFlowAcceso.escapar(estadoCliente(item.status))}</b></header>
        <dl><div><dt>Correo</dt><dd>${GateFlowAcceso.escapar(item.email)}</dd></div><div><dt>Cargas vinculadas</dt><dd>${item.cargo_count}</dd></div><div><dt>Operaciones</dt><dd>${item.operation_count}</dd></div><div><dt>Registro</dt><dd>${GateFlowAcceso.escapar(fecha(item.created_at))}</dd></div></dl>
        <small>Última actividad: ${GateFlowAcceso.escapar(fecha(item.last_activity))}</small>
      </article>`).join("");
    const tarjetasTransportistas = () => transportistas.map((item) => `
      <article class="terminal-registro" data-registro-texto="${GateFlowAcceso.escapar(`${item.driver_name || ""} ${item.driver_phone || ""} ${item.carrier_name || ""} ${item.vehicle_plate || ""}`.toLowerCase())}">
        <header><div><span>Transportista</span><h4>${GateFlowAcceso.escapar(item.driver_name || "Responsable pendiente")}</h4></div><b class="${item.whatsapp_opt_in_at ? "estado-active" : "estado-pending"}">${item.whatsapp_opt_in_at ? "WhatsApp autorizado" : "Sin consentimiento"}</b></header>
        <dl><div><dt>Empresa</dt><dd>${GateFlowAcceso.escapar(item.carrier_name || "No indicada")}</dd></div><div><dt>WhatsApp</dt><dd>${GateFlowAcceso.escapar(item.driver_phone || "No registrado")}</dd></div><div><dt>Placa</dt><dd>${GateFlowAcceso.escapar(item.vehicle_plate || "Pendiente")}</dd></div><div><dt>Operaciones</dt><dd>${item.operation_count}</dd></div></dl>
        <small>Última actividad: ${GateFlowAcceso.escapar(fecha(item.last_activity))}</small>
      </article>`).join("");

    panel.innerHTML = `
      <section class="terminal-registros-cabecera">
        <div><span class="seccion-etiqueta">DIRECTORIO OPERATIVO</span><h3>Clientes y transportistas</h3><p>Consulta quién participa en cada operación. Los clientes nacen en Customer User; los transportistas se registran al completar su expediente y Pase QR.</p></div>
        <aside><article><strong>${clientes.length}</strong><span>Clientes</span></article><article><strong>${transportistas.length}</strong><span>Transportistas</span></article></aside>
      </section>
      <label class="terminal-registros-busqueda"><span>Buscar por nombre, correo, empresa, teléfono o placa</span><input type="search" data-registros-buscar placeholder="Ej. AB1234 o cliente@empresa.com" autocomplete="off"></label>
      <nav class="terminal-registros-tabs" aria-label="Tipo de registro">
        <button type="button" class="activo" data-registro-tab="clientes">Clientes <span>${clientes.length}</span></button>
        <button type="button" data-registro-tab="transportistas">Transportistas <span>${transportistas.length}</span></button>
      </nav>
      <section class="terminal-registros-lista" data-registro-panel="clientes">
        ${clientes.length ? tarjetasClientes() : `<div class="terminal-registros-vacio"><h4>No hay clientes registrados</h4><p>Las cuentas creadas desde Customer User aparecerán aquí.</p></div>`}
      </section>
      <section class="terminal-registros-lista" data-registro-panel="transportistas" hidden>
        ${transportistas.length ? tarjetasTransportistas() : `<div class="terminal-registros-vacio"><h4>No hay transportistas registrados</h4><p>Aparecerán cuando se complete un expediente operativo y su Pase QR.</p></div>`}
      </section>
      <p class="terminal-registros-sin-resultados" data-registros-sin-resultados hidden>No hay coincidencias con esa búsqueda.</p>`;

    const buscador = panel.querySelector("[data-registros-buscar]");
    const filtrar = () => {
      const activo = panel.querySelector("[data-registro-panel]:not([hidden])");
      const consulta = buscador.value.trim().toLowerCase();
      let visibles = 0;
      activo.querySelectorAll("[data-registro-texto]").forEach((tarjeta) => {
        const coincide = !consulta || tarjeta.dataset.registroTexto.includes(consulta);
        tarjeta.hidden = !coincide;
        if (coincide) visibles += 1;
      });
      panel.querySelector("[data-registros-sin-resultados]").hidden = visibles > 0 || !activo.querySelector("[data-registro-texto]");
    };
    buscador.addEventListener("input", filtrar);
    panel.querySelectorAll("[data-registro-tab]").forEach((boton) => boton.addEventListener("click", () => {
      panel.querySelectorAll("[data-registro-tab]").forEach((item) => item.classList.toggle("activo", item === boton));
      panel.querySelectorAll("[data-registro-panel]").forEach((item) => { item.hidden = item.dataset.registroPanel !== boton.dataset.registroTab; });
      filtrar();
    }));
  } catch (error) {
    panel.innerHTML = `<section class="terminal-usuarios-bloqueado"><h3>No fue posible abrir los registros.</h3><p>${GateFlowAcceso.escapar(error.message)}</p></section>`;
  }
}

function avisoWhatsappAsistido(item) {
  if (!item.whatsapp_opt_in_at) return null;
  const destinatario = String(item.driver_phone || "").replace(/\D/g, "");
  if (destinatario.length < 10) return null;

  const posicion = Number(item.queue_position || 0);
  let evento = "";
  let instruccion = "";
  let etiqueta = "";
  if (["queued", "called"].includes(item.status) && posicion >= 1 && posicion <= 10) {
    evento = `Posición ${posicion} en la fila virtual`;
    instruccion = posicion <= 3
      ? "Prepárate para iniciar el traslado cuando GateFlow lo autorice."
      : "Permanece en tu ubicación y espera el siguiente aviso.";
    etiqueta = `Enviar aviso ${posicion} por WhatsApp ↗`;
  } else if (item.status === "authorized") {
    evento = "Ingreso autorizado";
    instruccion = `Dirígete al carril ${item.gate_lane || "asignado"} dentro de la vigencia del pase.`;
    etiqueta = "Enviar autorización por WhatsApp ↗";
  } else {
    return null;
  }

  const enlacePase = `${window.location.origin}/?pass=${encodeURIComponent(item.qr_public_id || "")}&token=${encodeURIComponent(item.qr_token || "")}#pase`;
  const mensaje = [
    `GateFlow · ${item.id}`,
    `Hola ${item.driver_name || "Transportista"}.`,
    `${evento}. ${instruccion}`,
    `Operación: ${item.operation_type || "operación portuaria"}`,
    `Pase actualizado: ${enlacePase}`,
  ].join("\n");
  return { href: `https://wa.me/${destinatario}?text=${encodeURIComponent(mensaje)}`, etiqueta };
}

function botonWhatsappAsistido(item) {
  const aviso = avisoWhatsappAsistido(item);
  if (!aviso) return "";
  return `<a href="${GateFlowAcceso.escapar(aviso.href)}" target="_blank" rel="noopener">${GateFlowAcceso.escapar(aviso.etiqueta)}</a>`;
}

async function renderCargasClientesTerminal(panel, aviso = "") {
  const opcionesEstado = [
    ["pending", "Pendiente de validación"],
    ["verified", "Titularidad validada"],
    ["customs", "En revisión aduanera"],
    ["ready", "Disponible para retiro"],
    ["scheduled", "Retiro coordinado"],
    ["completed", "Carga retirada"],
    ["observed", "Requiere corrección"],
  ];
  const opcionesOperacion = [
    ["requested", "Solicitud recibida"], ["observed", "Requiere corrección"],
    ["approved", "Cita aprobada"], ["queued", "Fila virtual activa"],
    ["called", "Prepararse para salir"], ["authorized", "Ingreso autorizado"],
    ["completed", "Operación completada"], ["cancelled", "Operación cancelada"],
  ];
  const estadosWhatsapp = {
    pending: ["Pendiente", "Meta está procesando el aviso."],
    sent: ["Enviado", "Meta aceptó el mensaje."],
    delivered: ["Entregado", "El aviso llegó al dispositivo."],
    read: ["Leído", "El transportista abrió el aviso."],
    failed: ["Falló", "Revisa el detalle en Integraciones."],
  };
  panel.innerHTML = `<section class="terminal-usuarios-cargando" aria-live="polite">Consultando expedientes y cargas vinculadas…</section>`;
  try {
    const [datos, datosOperaciones] = await Promise.all([
      GateFlowAcceso.api("/api/terminal/cargo-links"),
      GateFlowAcceso.api("/api/terminal/operations"),
    ]);
    const cargas = Array.isArray(datos.cargo) ? datos.cargo : [];
    const operaciones = Array.isArray(datosOperaciones.operations) ? datosOperaciones.operations : [];
    const pendientes = cargas.filter((item) => item.status === "pending").length;
    const autorizados = operaciones.filter((item) => item.status === "authorized").length;
    const enFila = operaciones.filter((item) => ["queued", "called"].includes(item.status)).length;
    panel.innerHTML = `
      <section class="terminal-cargas-vista">
        <header class="terminal-cargas-cabecera">
          <div><span class="seccion-etiqueta">EXPEDIENTE OPERATIVO ÚNICO</span><h3>Cliente, transportista, carga, fila y QR</h3><p>La terminal controla la relación completa; Customer User y el Transportista reciben el mismo estado persistente.</p></div>
          <div class="terminal-cargas-metricas"><article><strong>${operaciones.length}</strong><span>Expedientes</span></article><article><strong>${enFila}</strong><span>En fila</span></article><article><strong>${autorizados}</strong><span>Autorizados</span></article></div>
        </header>
        ${aviso ? `<p class="terminal-cargas-aviso">${GateFlowAcceso.escapar(aviso)}</p>` : ""}
        <div class="terminal-expedientes-lista">
          ${operaciones.length ? operaciones.map((item) => `
            <article class="terminal-expediente estado-${GateFlowAcceso.escapar(item.qr_status)}">
              <header><div><span>${GateFlowAcceso.escapar(item.id)} · ${GateFlowAcceso.escapar(item.qr_public_id)}</span><h4>${GateFlowAcceso.escapar(item.container_number)}</h4></div><b>${GateFlowAcceso.escapar(item.status_label)}</b></header>
              <div class="terminal-expediente-documental ${item.documents_ready ? "listo" : "bloqueado"}"><strong>${item.documents_ready ? "Expediente documental aprobado" : "QR bloqueado por documentación"}</strong><span>${item.documents_ready ? "La operación puede avanzar a fila y autorización." : "El Customer User debe completar y aprobar sus documentos."}</span></div>
              <div class="terminal-carga-identidad">
                <p><span>Cliente</span><strong>${GateFlowAcceso.escapar(item.customer_name)}</strong><small>${GateFlowAcceso.escapar(item.customer_email)}</small></p>
                <p><span>Empresa transportista</span><strong>${GateFlowAcceso.escapar(item.carrier_name || "Pendiente")}</strong><small>${GateFlowAcceso.escapar(item.driver_name || "Responsable no registrado")}</small></p>
                <p><span>Operación</span><strong>${GateFlowAcceso.escapar(item.operation_type)}</strong><small>${GateFlowAcceso.escapar(item.requested_date)} · ${GateFlowAcceso.escapar(item.time_slot)}</small></p>
                <p><span>Fila virtual</span><strong>${GateFlowAcceso.escapar(item.queue_position)} por delante</strong><small>${GateFlowAcceso.escapar(item.instruction)}</small></p>
                <p><span>Acceso</span><strong>${GateFlowAcceso.escapar(item.gate_lane || "Sin carril")}</strong><small>Placa ${GateFlowAcceso.escapar(item.vehicle_plate || "pendiente")}</small></p>
                <p class="terminal-whatsapp-estado estado-${GateFlowAcceso.escapar(item.whatsapp_status || "none")}"><span>WhatsApp</span><strong>${GateFlowAcceso.escapar((estadosWhatsapp[item.whatsapp_status] || ["Modo asistido"])[0])}</strong><small>${GateFlowAcceso.escapar(item.whatsapp_error_message || (estadosWhatsapp[item.whatsapp_status] || ["", item.whatsapp_opt_in_at ? "El aviso está listo para enviarse desde esta pantalla." : "Consentimiento pendiente."])[1])}</small>${botonWhatsappAsistido(item)}</p>
              </div>
              <form class="terminal-expediente-form" data-actualizar-operacion>
                <input type="hidden" name="id" value="${GateFlowAcceso.escapar(item.id)}">
                <label>Estado operativo<select name="estado">${opcionesOperacion.map(([valor, etiqueta]) => `<option value="${valor}" ${item.status === valor ? "selected" : ""}>${etiqueta}</option>`).join("")}</select></label>
                <label>Empresa transportista<input name="transportista" maxlength="90" value="${GateFlowAcceso.escapar(item.carrier_name || "")}" placeholder="Empresa transportista"></label>
                <label>Nombre del transportista<input name="conductor" maxlength="90" value="${GateFlowAcceso.escapar(item.driver_name || "")}" placeholder="Nombre completo"></label>
                <label>WhatsApp<input name="telefono" maxlength="24" value="${GateFlowAcceso.escapar(item.driver_phone || "")}" placeholder="+507 6000-0000"></label>
                <label>Placa<input name="placa" maxlength="14" value="${GateFlowAcceso.escapar(item.vehicle_plate || "")}" placeholder="AB1234"></label>
                <label>Camiones por delante<input name="posicion" type="number" min="0" max="999" value="${GateFlowAcceso.escapar(item.queue_position)}"></label>
                <label>Carril<input name="carril" maxlength="12" value="${GateFlowAcceso.escapar(item.gate_lane || "")}" placeholder="03"></label>
                <label class="terminal-carga-nota">Nota trazable<textarea name="nota" maxlength="260" rows="2" placeholder="Motivo del cambio o instrucción al transportista"></textarea></label>
                <button class="boton" type="submit">Guardar estado del expediente</button>
              </form>
            </article>`).join("") : `<div class="terminal-usuarios-bloqueado"><h3>No hay expedientes operativos</h3><p>Aparecerán cuando un cliente validado solicite una cita para una carga habilitada.</p></div>`}
        </div>
        <div class="terminal-cargas-separador"><span class="seccion-etiqueta">VALIDACIÓN DOCUMENTAL</span><h3>Cargas vinculadas</h3><p>${pendientes} cargas requieren revisión de titularidad.</p></div>
        <div class="terminal-cargas-lista">
          ${cargas.length ? cargas.map((carga) => `
            <article class="terminal-carga estado-${GateFlowAcceso.escapar(carga.status)}" data-terminal-carga="${GateFlowAcceso.escapar(carga.id)}">
              <header><div><span>${GateFlowAcceso.escapar(carga.id)}</span><h4>${GateFlowAcceso.escapar(carga.container_number)}</h4></div><b>${GateFlowAcceso.escapar(carga.status_label)}</b></header>
              <div class="terminal-carga-identidad">
                <p><span>Cliente</span><strong>${GateFlowAcceso.escapar(carga.customer_name)}</strong><small>${GateFlowAcceso.escapar(carga.customer_email)}</small></p>
                <p><span>Booking</span><strong>${GateFlowAcceso.escapar(carga.booking_reference)}</strong></p>
                <p><span>${GateFlowAcceso.escapar(carga.document_type)}</span><strong>${GateFlowAcceso.escapar(carga.document_reference)}</strong></p>
                <p><span>Última actualización</span><strong>${GateFlowAcceso.escapar(new Date(carga.updated_at).toLocaleString("es-PA"))}</strong></p>
              </div>
              <section class="terminal-documentos-carga">
                <header><div><span>EXPEDIENTE DEL CUSTOMER USER</span><strong>${carga.documents_summary?.approved || 0} de ${carga.documents_summary?.required || 3} aprobados</strong></div><b class="${carga.documents_summary?.ready ? "listo" : "pendiente"}">${carga.documents_summary?.ready ? "QR habilitable" : "QR bloqueado"}</b></header>
                <div class="terminal-documentos-lista">
                  ${(carga.documents || []).map((documento) => `
                    <article class="terminal-documento estado-${GateFlowAcceso.escapar(documento.status)}">
                      <div><strong>${GateFlowAcceso.escapar(documento.label)}</strong><span>${GateFlowAcceso.escapar(documento.status_label)}</span><small>${GateFlowAcceso.escapar(documento.original_name || "No cargado")}</small>${documento.review_note ? `<p>${GateFlowAcceso.escapar(documento.review_note)}</p>` : ""}</div>
                      ${documento.id ? `<button type="button" data-terminal-abrir-documento="${GateFlowAcceso.escapar(documento.id)}">Ver archivo</button>
                      <form data-terminal-revisar-documento>
                        <input type="hidden" name="id" value="${GateFlowAcceso.escapar(documento.id)}">
                        <select name="estado" aria-label="Estado de ${GateFlowAcceso.escapar(documento.label)}"><option value="approved" ${documento.status === "approved" ? "selected" : ""}>Aprobado</option><option value="observed" ${documento.status === "observed" ? "selected" : ""}>Requiere corrección</option></select>
                        <input name="nota" maxlength="220" value="${GateFlowAcceso.escapar(documento.review_note || "")}" placeholder="Nota para el cliente">
                        <button type="submit">Guardar revisión</button>
                      </form>` : `<em>El cliente todavía no ha cargado este documento.</em>`}
                    </article>`).join("")}
                </div>
              </section>
              <form class="terminal-carga-form" data-actualizar-carga>
                <input type="hidden" name="id" value="${GateFlowAcceso.escapar(carga.id)}">
                <label>Estado confirmado<select name="estado">${opcionesEstado.map(([valor, etiqueta]) => `<option value="${valor}" ${carga.status === valor ? "selected" : ""}>${etiqueta}</option>`).join("")}</select></label>
                <label>Ubicación o etapa<input name="ubicacion" maxlength="100" value="${GateFlowAcceso.escapar(carga.current_location || "")}" placeholder="Etapa operacional confirmada"></label>
                <label>Fecha estimada<input name="eta" maxlength="32" value="${GateFlowAcceso.escapar(carga.eta || "")}" placeholder="Ej. 30 nov · 14:00"></label>
                <label class="terminal-carga-nota">Nota para el cliente<textarea name="nota" maxlength="220" rows="2" placeholder="Explica el cambio sin incluir información interna o sensible"></textarea></label>
                <button class="boton" type="submit">Guardar estado y notificar en el portal</button>
              </form>
            </article>`).join("") : `<div class="terminal-usuarios-bloqueado"><h3>No hay cargas pendientes</h3><p>Las solicitudes de vinculación creadas desde Customer User aparecerán en esta sección.</p></div>`}
        </div>
        <p class="cliente-referencia">GateFlow registra quién actualiza cada etapa. La conexión automática con TOS, Aduanas o navieras debe implementarse mediante sus interfaces oficiales.</p>
      </section>`;

    panel.querySelectorAll("[data-actualizar-operacion]").forEach((formulario) => formulario.addEventListener("submit", async (evento) => {
      evento.preventDefault();
      const valores = new FormData(evento.currentTarget);
      const boton = evento.currentTarget.querySelector("button[type='submit']");
      boton.disabled = true;
      boton.textContent = "Guardando expediente…";
      try {
        const respuesta = await GateFlowAcceso.api("/api/terminal/operations", { body: {
          id: String(valores.get("id") || ""), status: String(valores.get("estado") || ""),
          carrierName: String(valores.get("transportista") || "").trim(), driverName: String(valores.get("conductor") || "").trim(),
          driverPhone: String(valores.get("telefono") || "").trim(), vehiclePlate: String(valores.get("placa") || "").trim(),
          queuePosition: Number(valores.get("posicion") || 0), gateLane: String(valores.get("carril") || "").trim(),
          note: String(valores.get("nota") || "").trim(),
        } });
        await renderCargasClientesTerminal(panel, respuesta.message);
      } catch (error) {
        window.alert(error.message);
        boton.disabled = false;
        boton.textContent = "Guardar estado del expediente";
      }
    }));

    panel.querySelectorAll("[data-terminal-abrir-documento]").forEach((boton) => boton.addEventListener("click", async () => {
      boton.disabled = true;
      try {
        const archivo = await GateFlowAcceso.archivo(`/api/terminal/cargo-documents/file?id=${encodeURIComponent(boton.dataset.terminalAbrirDocumento)}`);
        const url = URL.createObjectURL(archivo.blob);
        const enlace = document.createElement("a");
        enlace.href = url;
        enlace.target = "_blank";
        enlace.rel = "noopener";
        enlace.click();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } catch (error) { window.alert(error.message); }
      finally { boton.disabled = false; }
    }));

    panel.querySelectorAll("[data-terminal-revisar-documento]").forEach((formulario) => formulario.addEventListener("submit", async (evento) => {
      evento.preventDefault();
      const valores = new FormData(evento.currentTarget);
      const boton = evento.currentTarget.querySelector("button[type='submit']");
      boton.disabled = true;
      boton.textContent = "Guardando…";
      try {
        const respuesta = await GateFlowAcceso.api("/api/terminal/cargo-documents", { body: {
          id: String(valores.get("id") || ""),
          status: String(valores.get("estado") || ""),
          note: String(valores.get("nota") || "").trim(),
        } });
        await renderCargasClientesTerminal(panel, respuesta.message);
      } catch (error) {
        window.alert(error.message);
        boton.disabled = false;
        boton.textContent = "Guardar revisión";
      }
    }));

    panel.querySelectorAll("[data-actualizar-carga]").forEach((formulario) => formulario.addEventListener("submit", async (evento) => {
      evento.preventDefault();
      const valores = new FormData(evento.currentTarget);
      const boton = evento.currentTarget.querySelector("button[type='submit']");
      boton.disabled = true;
      boton.textContent = "Guardando…";
      try {
        const respuesta = await GateFlowAcceso.api("/api/terminal/cargo-links", { body: {
          id: String(valores.get("id") || ""),
          status: String(valores.get("estado") || ""),
          currentLocation: String(valores.get("ubicacion") || "").trim(),
          eta: String(valores.get("eta") || "").trim(),
          note: String(valores.get("nota") || "").trim(),
        } });
        await renderCargasClientesTerminal(panel, respuesta.message);
      } catch (error) {
        window.alert(error.message);
        boton.disabled = false;
        boton.textContent = "Guardar estado y notificar en el portal";
      }
    }));
  } catch (error) {
    panel.innerHTML = `<section class="terminal-usuarios-bloqueado"><h3>No fue posible consultar las cargas.</h3><p>${GateFlowAcceso.escapar(error.message)}</p></section>`;
  }
}

async function renderIntegracionesTerminal(panel) {
  panel.className = "terminal-vista terminal-integraciones-vista";
  panel.innerHTML = `
    <section class="terminal-integraciones-cargando" aria-live="polite">
      <span class="seccion-etiqueta">CONTROL TÉCNICO</span>
      <h3>Comprobando las conexiones de GateFlow…</h3>
    </section>`;

  try {
    const datos = await GateFlowAcceso.api("/api/terminal/integrations");
    const servicios = Array.isArray(datos.integrations) ? datos.integrations : [];
    const configurados = servicios.filter((item) => item.status === "connected").length;
    const parciales = servicios.filter((item) => ["test", "partial"].includes(item.status)).length;
    const pendientes = servicios.filter((item) => item.status === "pending").length;
    const siglas = { email: "MAIL", maps: "MAP", whatsapp: "WA", dwell: "DWELL", port: "PORT" };
    const escapar = (valor) => GateFlowAcceso.escapar(String(valor || ""));

    panel.innerHTML = `
      <section class="terminal-integraciones-cabecera">
        <div>
          <span class="seccion-etiqueta">GATEFLOW · ESTADO REAL DEL SISTEMA</span>
          <h3>Centro de integraciones</h3>
          <p>Esta pantalla distingue lo que está configurado, lo que funciona en modo de prueba y lo que aún requiere conexión. Las demostraciones nunca se presentan como servicios activos.</p>
        </div>
        <aside aria-label="Resumen de integraciones">
          <div><strong>${configurados}</strong><span>Configuradas</span></div>
          <div><strong>${parciales}</strong><span>En preparación</span></div>
          <div><strong>${pendientes}</strong><span>Pendientes</span></div>
        </aside>
      </section>

      <section class="terminal-integraciones-grid" aria-label="Servicios externos de GateFlow">
        ${servicios.map((servicio) => `
          <article class="terminal-integracion estado-${escapar(servicio.status)}">
            <header>
              <span class="terminal-integracion-sigla">${escapar(siglas[servicio.id] || servicio.id)}</span>
              <b>${escapar(servicio.status_label)}</b>
            </header>
            <h4>${escapar(servicio.name)}</h4>
            <p>${escapar(servicio.summary)}</p>
            <footer><span>Siguiente paso</span><strong>${escapar(servicio.next_step)}</strong></footer>
          </article>`).join("")}
      </section>

      <section class="terminal-integraciones-ruta">
        <div>
          <span class="seccion-etiqueta">RUTA DE PRODUCCIÓN</span>
          <h3>Activación en el orden correcto</h3>
          <p>Primero se habilitan identidad y comunicaciones; luego datos en vivo y, por último, automatización de decisiones.</p>
        </div>
        <ol>
          <li><span>01</span><div><strong>Correo de dominio propio</strong><small>Códigos de acceso y recuperación para usuarios reales.</small></div></li>
          <li><span>02</span><div><strong>Mapa y tráfico operativo</strong><small>Google Maps restringido al dominio público de GateFlow.</small></div></li>
          <li><span>03</span><div><strong>WhatsApp Business</strong><small>Plantillas, webhook y consentimiento del transportista.</small></div></li>
          <li><span>04</span><div><strong>Datos portuarios</strong><small>TOS, patio, Aduanas, navieras, GPS y lectura física del QR.</small></div></li>
        </ol>
      </section>
      <p class="terminal-integraciones-nota">${escapar(datos.scope)} GateFlow nunca muestra claves, tokens ni secretos en esta pantalla.</p>`;
  } catch (error) {
    panel.innerHTML = `
      <section class="terminal-integraciones-cargando">
        <span class="seccion-etiqueta">CONTROL TÉCNICO</span>
        <h3>No fue posible consultar las integraciones.</h3>
        <p>${GateFlowAcceso.escapar(error.message)}</p>
      </section>`;
  }
}

function renderFundamentoTerminal(panel) {
  panel.className = "terminal-vista terminal-fundamento-vista";
  const kpis = [
    { simbolo: "λ", nombre: "Llegadas por hora", formula: "Conteo de camiones que llegan durante una hora", unidad: "camiones/h", meta: "Demanda observada", decision: "Identificar la hora pico y anticipar capacidad." },
    { simbolo: "μ·c", nombre: "Capacidad de garita", formula: "(60 ÷ servicio en minutos) × carriles abiertos", unidad: "camiones/h", meta: "Mayor que la demanda con margen", decision: "Definir cuántos carriles deben operar." },
    { simbolo: "ρ", nombre: "Utilización", formula: "λ ÷ (μ·c) × 100", unidad: "%", meta: "≤ 85 %", decision: "Detectar saturación antes de que la cola crezca." },
    { simbolo: "Lq", nombre: "Longitud de cola", formula: "máx(0, cola anterior + llegadas − capacidad)", unidad: "camiones", meta: "≤ 40", decision: "Comprobar si la fila cabe en el acceso." },
    { simbolo: "Wq", nombre: "Tiempo de espera", formula: "Lq ÷ λ × 60", unidad: "minutos", meta: "≤ 30 min", decision: "Medir el desperdicio por espera y el efecto del TAS." },
    { simbolo: "TTT", nombre: "Truck Turn Time", formula: "espera + entrada + patio + salida", unidad: "minutos", meta: "≤ 90 min", decision: "Localizar la etapa que alarga el ciclo del camión." },
    { simbolo: "H", nombre: "Horas con desborde", formula: "Conteo de horas en las que Lq supera 40", unidad: "h/día", meta: "0 h", decision: "Medir el impacto de la cola sobre la vía pública." },
    { simbolo: "TAS", nombre: "Cumplimiento de citas", formula: "dentro de franja ÷ citas usadas × 100", unidad: "%", meta: "≥ 85 %", decision: "Evaluar si las franjas organizan realmente las llegadas." },
    { simbolo: "NS", nombre: "No-show", formula: "citas no usadas ÷ citas reservadas × 100", unidad: "%", meta: "≤ 10 %", decision: "Ajustar cupos y reglas frente a reservas desperdiciadas." },
    { simbolo: "VP", nombre: "Camiones en vía pública", formula: "máx(0, Lq − capacidad de acceso)", unidad: "camiones", meta: "0", decision: "Cuantificar el problema que GateFlow debe evitar." },
  ];

  panel.innerHTML = `
    <section class="fundamento-hero">
      <div>
        <span class="seccion-etiqueta">TEMA 1 · COLA EN LA GARITA DE BALBOA</span>
        <h3>La base operativa detrás del dashboard</h3>
        <p>GateFlow convierte la llegada de camiones, la capacidad del gate y la formación de la cola en decisiones verificables. No es una colección de gráficas: permite medir, probar un cambio y comprobar si alcanza la meta.</p>
        <div class="fundamento-acciones">
          <a class="boton" href="#terminal/resumen">Abrir dashboard</a>
          <button class="boton secundario" type="button" data-fundamento-imprimir>Imprimir guía</button>
        </div>
      </div>
      <aside>
        <span>Objetivo operativo</span>
        <strong>0 camiones</strong>
        <p>fuera de la vía de acceso</p>
        <small>Base académica: teoría de colas, Ley de Little, TAS y mejora Lean A3.</small>
      </aside>
    </section>

    <section class="fundamento-flujo" aria-label="Flujo de decisión del dashboard">
      <article><span>01</span><strong>Medir demanda</strong><small>Llegadas λ</small></article><i>→</i>
      <article><span>02</span><strong>Medir capacidad</strong><small>Servicio μ·c</small></article><i>→</i>
      <article><span>03</span><strong>Diagnosticar</strong><small>ρ, Lq, Wq y TTT</small></article><i>→</i>
      <article><span>04</span><strong>Intervenir</strong><small>TAS, fila virtual y QR</small></article><i>→</i>
      <article><span>05</span><strong>Verificar</strong><small>Actual frente a propuesta</small></article>
    </section>

    <section class="fundamento-seccion">
      <header><div><span class="seccion-etiqueta">FÓRMULAS DEL CURSO</span><h3>Los KPI que utiliza GateFlow</h3></div><p>Cada indicador responde una pregunta operativa, conserva su unidad y se compara con una meta visible.</p></header>
      <div class="fundamento-kpis">
        ${kpis.map((kpi) => `
          <article>
            <header><b>${kpi.simbolo}</b><div><strong>${kpi.nombre}</strong><small>${kpi.unidad}</small></div></header>
            <code>${kpi.formula}</code>
            <p>${kpi.decision}</p>
            <footer><span>Meta del proyecto</span><strong>${kpi.meta}</strong></footer>
          </article>`).join("")}
      </div>
    </section>

    <section class="fundamento-ejemplo">
      <div class="fundamento-ejemplo-intro">
        <span class="seccion-etiqueta">VERIFICACIÓN MANUAL</span>
        <h3>Ejemplo: día 2 · 08:00</h3>
        <p>Con 106 llegadas, 5 carriles, 4,08 minutos por atención y una cola anterior de 19,83 camiones, el cálculo manual coincide con el dashboard.</p>
        <div class="fundamento-datos"><span><b>106</b> llegadas/h</span><span><b>5</b> carriles</span><span><b>4,08</b> min/atención</span><span><b>19,83</b> cola anterior</span></div>
      </div>
      <div class="fundamento-calculos">
        <article><span>Capacidad</span><code>(60 ÷ 4,08) × 5</code><strong>73,53 cam/h</strong></article>
        <article class="alerta"><span>Utilización</span><code>106 ÷ 73,53 × 100</code><strong>144,2 %</strong></article>
        <article class="alerta"><span>Cola final</span><code>19,83 + 106 − 73,53</code><strong>52,30 camiones</strong></article>
        <article><span>Espera</span><code>52,30 ÷ 106 × 60</code><strong>29,6 min</strong></article>
      </div>
    </section>

    <section class="fundamento-decision">
      <div>
        <span class="seccion-etiqueta">CÓMO DEFENDER LA DECISIÓN</span>
        <h3>Una sexta ventanilla mejora la operación, pero no resuelve todo.</h3>
        <p>La capacidad sube a 88,24 camiones/h, la cola baja a 23 y la espera a 13 minutos. Sin embargo, la utilización permanece en 120,1 %, por encima de la meta de 85 %. Por eso GateFlow recomienda combinar capacidad, citas dinámicas, pre-registro y fila virtual.</p>
      </div>
      <aside><span>Conclusión correcta</span><strong>Medir → intervenir → volver a medir</strong><small>El dashboard apoya una decisión; no presenta una mejora como exitosa si todavía incumple una meta.</small></aside>
    </section>

    <section class="fundamento-fuentes">
      <article><b>MODELO ACADÉMICO</b><strong>30 días reproducibles</strong><p>Datos operativos simulados con semilla fija 42, horas pico, variación diaria y días de buque.</p></article>
      <article><b>REFERENCIA OFICIAL</b><strong>Contexto AMP</strong><p>Las cifras públicas de movimiento portuario se muestran como contexto y nunca como registros internos del gate.</p></article>
      <article><b>METAS DEL GRUPO</b><strong>Política para comparar</strong><p>Los límites de 85 %, 30 min, 90 min y 10 % son metas académicas configurables; no se atribuyen a la terminal.</p></article>
    </section>

    <section class="fundamento-guion">
      <span class="seccion-etiqueta">GUION DE PRESENTACIÓN</span>
      <h3>Explícalo en cinco pasos</h3>
      <ol>
        <li><span>1</span><div><strong>Problema</strong><p>La cola de camiones supera el espacio del acceso y afecta la vía pública.</p></div></li>
        <li><span>2</span><div><strong>Medición</strong><p>Comparamos llegadas, capacidad, utilización, cola, espera y TTT.</p></div></li>
        <li><span>3</span><div><strong>Diagnóstico</strong><p>Si ρ supera 100 %, la demanda excede la capacidad y la cola seguirá creciendo.</p></div></li>
        <li><span>4</span><div><strong>Solución</strong><p>GateFlow organiza citas, mantiene una fila virtual y libera el QR solo cuando existe capacidad.</p></div></li>
        <li><span>5</span><div><strong>Resultado</strong><p>El escenario se aprueba únicamente si los KPI cumplen las metas configuradas.</p></div></li>
      </ol>
    </section>`;

  panel.querySelector("[data-fundamento-imprimir]")?.addEventListener("click", () => window.print());
}

async function renderTerminalUser(contenedor, estado) {
  const modulo = MODULOS.find((item) => item.id === "terminal");
  const vistaSolicitada = TERMINAL_VISTAS.some((item) => item.id === TERMINAL_ESTADO.vista) ? TERMINAL_ESTADO.vista : "resumen";
  TERMINAL_ESTADO.vista = vistaSolicitada;
  document.body.dataset.terminalVista = vistaSolicitada;
  const sesionLocal = GateFlowAcceso.usuarioActual("terminal");
  if (!sesionLocal) {
    GateFlowAcceso.mostrarAcceso(contenedor, "terminal", () => modulo.render(contenedor, estado));
    return;
  }

  contenedor.innerHTML = `<section class="terminal-validando" aria-live="polite">Validando autorización del terminal…</section>`;
  const usuario = await GateFlowAcceso.validarSesion("terminal");
  if (!usuario) {
    GateFlowAcceso.mostrarAcceso(contenedor, "terminal", () => modulo.render(contenedor, estado));
    return;
  }

  const actual = simularDia(estado.dia, escenario());
  const estadoOperacion = estadoOperacionTerminal(actual);
  const opcionesDia = DATOS.dias.map((dia) => `<option value="${dia.dia}" ${dia.dia === estado.dia ? "selected" : ""}>Día ${dia.dia} · ${dia.dia_semana} ${dia.fecha}${dia.dia_buque ? " · buque" : ""}</option>`).join("");
  contenedor.innerHTML = `
    <section class="terminal-hero">
      <div><span class="seccion-etiqueta">GATEFLOW · CONTROL OPERATIVO</span><h2>Terminal User</h2><p>Dashboard protegido para analizar indicadores, probar cambios y preparar decisiones del turno.</p></div>
      <div class="terminal-sesion">
        <span class="terminal-estado ${estadoOperacion.clase}"><i></i>${estadoOperacion.texto}</span>
        <strong data-terminal-usuario></strong>
        <small>${turnoTerminalActual()}</small>
        <label class="terminal-dia-control">Día operativo<select data-terminal-dia aria-label="Seleccionar día operativo">${opcionesDia}</select></label>
        <button type="button" data-terminal-salir>Cerrar sesión</button>
      </div>
    </section>
    <nav class="terminal-subnav" aria-label="Áreas de Terminal User">
      ${TERMINAL_VISTAS.filter((vista) => vista.id !== "usuarios" || usuario.puedeAdministrarUsuarios).map((vista) => `<a href="#terminal/${vista.id}" class="${vista.id === TERMINAL_ESTADO.vista ? "activo" : ""}" data-terminal-vista="${vista.id}" ${vista.id === TERMINAL_ESTADO.vista ? 'aria-current="page"' : ""}>${vista.nombre}</a>`).join("")}
    </nav>
    <section class="terminal-vista" data-terminal-contenido></section>`;

  contenedor.querySelector("[data-terminal-usuario]").textContent = usuario.nombre;
  contenedor.querySelector("[data-terminal-salir]").addEventListener("click", () => GateFlowAcceso.cerrarSesion(() => modulo.render(contenedor, estado)));
  contenedor.querySelector("[data-terminal-dia]").addEventListener("change", (evento) => {
    estado.dia = Number(evento.currentTarget.value);
    const filtroGlobal = document.getElementById("filtro-dia");
    if (filtroGlobal) filtroGlobal.value = String(estado.dia);
    modulo.render(contenedor, estado);
  });
  const panel = contenedor.querySelector("[data-terminal-contenido]");
  if (TERMINAL_ESTADO.vista === "resumen") renderResumenTerminal(panel, estado, usuario);
  else if (TERMINAL_ESTADO.vista === "patio") renderPatioFlujoTerminal(panel, estado);
  else if (TERMINAL_ESTADO.vista === "cargas") renderCargasClientesTerminal(panel);
  else if (TERMINAL_ESTADO.vista === "registros") renderRegistrosTerminal(panel);
  else if (TERMINAL_ESTADO.vista === "usuarios") renderUsuariosTerminal(panel, usuario);
  else if (TERMINAL_ESTADO.vista === "fundamento") renderFundamentoTerminal(panel);
  else if (TERMINAL_ESTADO.vista === "integraciones") renderIntegracionesTerminal(panel);
  else renderAnalisisTerminal(panel, TERMINAL_ESTADO.vista, estado);
}

MODULOS.push({
  id: "terminal",
  titulo: "Terminal User",
  dueno: "tejadaoperaciones-star",
  rama: "codex/tejada-simulador-cola",
  render: renderTerminalUser,
});
