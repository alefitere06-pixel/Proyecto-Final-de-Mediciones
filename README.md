# GateFlow · Plataforma inteligente de acceso portuario

Proyecto semestral · **Medición y Rendimiento de Terminales Portuarias** · Universidad Marítima Internacional de Panamá
**Idea 1 · Cola para entrar a la garita de Balboa** — Propuesta: **GateFlow (3 palancas)**

> ⚠️ Todos los datos del dashboard son **simulados**.

## Integrantes
| Nombre | Usuario GitHub |
|---|---|
| alefitere06-pixel | alefitere06-pixel |
| tejadaoperaciones-star | tejadaoperaciones-star |

El proyecto **no está dividido por integrante**: cada uno puede mejorar cualquier parte
(ver [Cómo trabajamos](#cómo-trabajamos-git)).

## El problema
En horas pico se forma una cola de camiones para entrar a la garita de la terminal de Balboa.
La causa está en el **diseño de la terminal**: no hay una vía de espera fuera de la terminal que no
afecte el tránsito del Puente de las Américas. Cuando la cola supera lo que cabe en la vía de acceso,
los camiones ocupan la vía pública.

Con los datos simulados, la situación actual muestra que **los días de buque** la llegada en hora
pico supera la capacidad de la garita (ρ > 100 %), la cola pasa el límite de la vía de acceso y hay
varias horas de desborde, mientras que los días sin buque la garita casi siempre alcanza.

## Nuestra propuesta: GateFlow (3 palancas)
1. **TAS dinámico** — el sistema de citas no usa una capacidad fija por franja: la calcula como
   *carriles abiertos × μ × 0,85*, para que ρ quede bajo la meta en cada franja.
2. **Cola virtual con pre-estacionamiento** — los camiones esperan en un área fuera de la vía y se
   llaman por app cuando hay espacio. KPI extra: **camiones en la vía pública**.
3. **Incentivo de doble transacción** — entregar exportación y retirar importación en la misma visita
   reduce las llegadas totales.

El módulo 5 mide cuánto aporta cada palanca (gráfico cascada).

## Fácil de entender (sin saber de puertos)
- Estilo visual **Logística** (elegido por el grupo).
- Todo el tablero usa palabras simples: *fila*, *puerta (garita)*, *fila en la calle*, *qué tan llena está la puerta*.
- **Inicio** explica el problema en 4 pasos y resume el día en dos frases (hoy vs con la propuesta).
- Botón **📖 ¿Qué significa?** y un ícono **(i)** junto a cada indicador: explican cada palabra y muestran
  su símbolo del curso (λ, μ·c, ρ, Lq, Wq, TTT), que se mantiene en las fichas y en la presentación.

## Lo más fácil de ver (para la defensa)
- **La fila en el mapa:** sobre el mapa de distribución del Puerto de Balboa (`img/mapa-puerto-balboa.png`)
  se dibuja un punto por cada camión esperando, desde la puerta principal hacia La Boca y la carretera al Puente
  de las Américas: morado = carril de espera (40), rojo = en la calle. Botones "Hoy" / "Con nuestra propuesta"
  (aparece el estacionamiento de espera en verde) y ▶ para reproducir el día. Funciona sin internet.
- **Botón ▶ Presentación** (arriba): diapositivas a pantalla completa para los 15 minutos de exposición, con los
  números calculados en vivo, la animación antes/después, un reloj y botones para ir a la demo de cada módulo.
  Teclas → ← y Esc. "Guardar PDF" imprime todas las diapositivas: copia en
  [`presentacion/presentacion_gate_balboa.pdf`](presentacion/presentacion_gate_balboa.pdf).

> La ruta de la fila y la ubicación del estacionamiento de espera son **supuestos del grupo** dibujados sobre el
> mapa (coordenadas en `RUTA_FILA` y `PRE_EST`, `js/mapaFila.js`). Citen la fuente del mapa en la presentación.

## Navegación (menos cargado)
- Cada sección es un **enlace** (`index.html#mapa`, `#terminal`, `#cliente`…): se puede compartir y el botón
  "atrás" del navegador funciona.
- **Inicio** muestra una ilustración original e interactiva del Puerto de Balboa y cuatro áreas de servicio:
  tráfico y accesos, Pase QR, control terminal y gestión del cliente. Los puntos sobre la escena explican buque,
  flujo y garita sin presentar la plataforma como un “generador de soluciones”.
- La barra superior deja visibles Inicio, Mapa, **Pase QR**, **Terminal User** y **Customer User**. Se eliminó
  **"Más análisis"**: Llegadas, Capacidad y cola, TTT, Citas TAS y Mejora A3 están integrados dentro de Terminal User y requieren una cuenta Terminal activa.
- **Dwell Time · Aliado** conecta Terminal User con el dashboard externo **Patio en Flujo**. GateFlow no duplica sus análisis: el proyecto aliado mide permanencia y presión del patio, mientras GateFlow coordina citas, fila virtual, notificaciones y el acceso QR.
- **Patio + Flujo** consolida el corte verificado del proyecto aliado con los KPI de acceso de GateFlow. Calcula los TEU que deben liberarse, el rango de viajes necesarios y un plan limitado por la menor capacidad entre patio y gate. El origen y la naturaleza académica de cada dato quedan visibles.
- Las áreas de **Terminal User** tienen enlaces directos y compartibles: `#terminal/resumen`, `#terminal/patio`, `#terminal/llegadas`, `#terminal/operacion`, `#terminal/ttt`, `#terminal/citas` y `#terminal/mejora`.
- Las solicitudes de **Customer User** se guardan en D1 por usuario y pueden recuperarse al volver a iniciar sesión. Cada solicitud puede continuar hacia el expediente y Pase QR sin volver a escribir contenedor, referencia y operación.
- Cada sección tiene una frase de introducción, migas "Inicio › Sección" y botones **← Anterior / Siguiente →**.
- Los detalles (tablas hora por hora, gráficos extra, análisis A3 completo) están en **"Ver más"** y los
  7 indicadores del día en un botón plegable.

## Cómo abrir el dashboard
1. Descargar o clonar el repositorio.
2. Abrir **`index.html` con doble clic** (Chrome o Edge). No hace falta instalar nada ni servidor:
   Chart.js está guardado en `js/lib/`, el mapa en `img/` y los datos en `data/llegadas.js`: funciona sin internet.

## Módulos
| # | Módulo | Qué muestra |
|---|---|---|
| 0 | Mapa y cola en vivo | Google Maps vectorial inclinado con tráfico real + modelo GateFlow de la fila |
| 1 | Llegadas | Perfil de llegadas por hora y día, horas pico, filtro por transacción |
| 2 | Simulador de cola | Carriles, servicio y llegadas → Lq, Wq, ρ y horas con desborde |
| 3 | Truck Turn Time | Desglose del TTT por etapa y por hora |
| 4 | Citas (TAS) | TAS dinámico: franjas, sin TAS vs con TAS, cumplimiento y no-show |
| 5 | Mejora | A3 Lean y gráfico cascada de las 3 palancas |
| 6 | Pase GateFlow | Registro mínimo del transportista, fila virtual y QR firmado verificable |
| 7 | Terminal User | Acceso por rol, ocho KPI operativos, dos gráficas de decisión, controles de escenario y todas las áreas de análisis |
| 8 | Customer User | Cuenta de cliente, expediente documental, solicitudes de movimiento, citas y acceso al Pase QR |

### Pase GateFlow: un solo trámite de retiro
El recorrido convierte las validaciones en un **expediente operativo persistente** que conecta Customer User,
Terminal User y el transportista. El **Customer User** carga el documento de transporte (BL), la liberación de
naviera u orden de retiro y la autorización o levante aduanero. El **Terminal User** revisa cada archivo y puede
aprobarlo u observarlo con una nota. Solo cuando los tres documentos están aprobados se habilitan la solicitud de
movimiento, la operación y el QR. El transportista completa únicamente nombre, WhatsApp, placa y consentimiento.

El QR oficial contiene un enlace público con identificador y firma, no documentos ni referencias de la carga.
Rojo significa no acercarse, amarillo prepararse, verde ingreso autorizado y cerrado impide reutilizarlo. La
ventana verde vence a los 30 minutos. Cada cambio queda guardado en `operation_events`, y el backend impide saltar
directamente de una solicitud a una autorización.

La sección conserva una demostración local para explicar el flujo durante la defensa. La consulta oficial utiliza
el expediente D1 y `qrcode-generator`, incluido en `js/lib/qrcode.js` bajo licencia MIT. El backend incluye el
conector de WhatsApp Cloud API: deduplica los avisos de las posiciones 10 a 1, envía la autorización verde y
registra los estados enviado, entregado, leído o fallido. Nunca envía sin el consentimiento guardado del transportista.

### Activación de WhatsApp Business
GateFlow necesita estas variables del entorno de producción; los secretos nunca se guardan en GitHub ni se muestran
en el navegador:

| Variable | Uso |
|---|---|
| `WHATSAPP_ACCESS_TOKEN` | Token permanente del usuario de sistema de Meta |
| `WHATSAPP_PHONE_NUMBER_ID` | Identificador del número emisor; no es el número visible |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | Identificador de la cuenta de WhatsApp Business |
| `WHATSAPP_APP_SECRET` | Verificación criptográfica de los webhooks |
| `WHATSAPP_VERIFY_TOKEN` | Token privado elegido para registrar el webhook |
| `WHATSAPP_TEMPLATE_NAME` | Plantilla aprobada; valor recomendado `gateflow_operational_update` |
| `WHATSAPP_TEMPLATE_LANGUAGE` | Idioma aprobado; por defecto `es` |
| `WHATSAPP_GRAPH_VERSION` | Versión de Graph API; por defecto `v27.0` |

El webhook que debe registrarse en Meta es
`https://smart-gate-balboa-tejada.whimsicalhen4.chatgpt.site/api/whatsapp/webhook`.
La plantilla Utility recomendada utiliza cinco variables, en este orden: identificador de operación, nombre del
transportista, evento o posición, instrucción y enlace firmado del pase. La activación final exige que Meta apruebe
la plantilla y una prueba controlada con un destinatario autorizado.

### Seguridad por tipo de usuario
- **Customer User:** registro libre con cualquier correo válido, clave derivada con PBKDF2, bloqueo temporal por
  intentos fallidos, recuperación por correo y responsabilidad sobre los documentos de liberación de la carga.
- **Terminal User:** el correo debe ser autorizado previamente por un administrador y después recibe un código
  temporal de seis dígitos. El código no sustituye la lista de autorización.
- **Transportista:** completa un registro mínimo —nombre, WhatsApp, placa y consentimiento— únicamente desde un
  pase firmado asociado a un expediente documental aprobado.
- **Consulta pública:** muestra solo el estado general de la carga o del pase; no expone documentos, booking,
  teléfono ni datos internos del terminal.

### Prueba integral reproducible
Después de construir el Worker, la prueba recorre registro, carga, subida y aprobación de documentos, registro
mínimo del transportista, fila, QR verde, rechazo de firma incorrecta y cierre:

```powershell
node scripts/build-static-worker.js
node scripts/test-operational-flow.mjs
```

Resultado esperado: `OK: cliente → documentos → aprobación → transportista mínimo → WhatsApp → QR verde → cierre`.

### Aporte de `tejadaoperaciones-star`: plan de ventanilla adicional
El Módulo 2 permite activar una **ventanilla adicional únicamente en horas pico**
(07:00–11:00 y 15:00–19:00), sin superar las 6 instaladas. El tablero compara antes/después
para espera promedio, fila máxima, horas de desborde y utilización pico. Si la medida no alcanza
la meta de ρ ≤ 85 %, recomienda combinarla con TAS, pre-registro o una reducción del tiempo de atención.
El cambio modifica solo la capacidad de entrada por hora; conserva las fórmulas KPI del curso.

## Datos simulados
Se generan con `python data/generar_datos.py` (Python 3, sin librerías extra). Usa **semilla fija (42)**:
si se ejecuta otra vez se obtienen exactamente los mismos datos. Produce `data/llegadas.json` y
`data/llegadas.js` (30 días × 24 horas + piloto de citas).

### Supuestos (justificación)
| Supuesto | Valor | Por qué |
|---|---|---|
| Periodo | 30 días desde el lunes 07-09-2026 | Pide el enunciado (30 días). |
| Horario de garita | 05:00–22:00; camiones llegan desde las 04:00 | Los camiones llegan antes de abrir para evitar la cola: se forma cola temprana. |
| Perfil de llegadas | Picos 07–10 y 15–18; ~920 camiones en un día normal (lunes a jueves) | Picos de mañana y tarde que pide el enunciado. _(Pendiente: comparar con una cifra publicada de Balboa y citar la fuente.)_ |
| Llegadas por hora | Distribución de Poisson alrededor del perfil | Llegadas independientes y aleatorias, modelo clásico de colas. |
| Días de buque | Martes, jueves y sábado + 15 % de probabilidad otros días; +20 % llegadas | El enunciado pide más llegadas los días de buque. |
| Día de la semana | Viernes +8 %, sábado −25 %, domingo −55 % | Menos actividad el fin de semana. |
| Mezcla de transacciones | 45 % importación, 35 % exportación, 20 % vacío | Supuesto del grupo, revisable. |
| Carriles | 6 instalados, 5 abiertos hoy | Supuesto del grupo; con 4 la cola no se vaciaba nunca (irreal). |
| Tiempo de servicio | Media 4 min (rango 2–6 min) | Rango que da el enunciado. |
| Tiempo en patio | 35 min (+10 min día de buque) ± 5 | Supuesto: patio más congestionado con buque. |
| Gate de salida | 3 min | Supuesto. |
| Capacidad de la vía de acceso | 40 camiones | Estimación académica: ~700 m de vía útil ÷ ~18 m por camión con separación. Debe calibrarse con medición autorizada antes de producción. |
| Piloto TAS | 60 % con cita, 80 % puntuales, 12 % no-show | Supuestos del grupo para el piloto de citas. |

### Supuestos de la propuesta (escenarios, `js/escenarios.js`)
| Supuesto | Valor por defecto | Por qué / cómo se modela |
|---|---|---|
| Camiones con cita | 70 % | Meta de adopción del TAS (el piloto simulado tiene 60 %). Ajustable en el módulo 4. |
| Puntualidad | 85 % | Igual a la meta de cumplimiento. Los impuntuales llegan a su hora original. |
| No-show | 10 % | Igual a la meta. Los no-show no usan su franja y llegan sin cita a su hora original (no estaban previstos). |
| Flexibilidad del transportista | ±2 h | Un transportista acepta mover su cita como máximo 2 horas; si no hay espacio, llega a su hora. |
| Capacidad por franja (TAS dinámico) | μ·c × 0,85 − camiones sin cita previstos | Para que ρ quede en la meta de 85 % en cada hora. |
| Capacidad por franja (TAS clásico) | 60 camiones/h fija | El TAS del ejemplo del profesor: no mira la capacidad real ni a los camiones sin cita. |
| Pre-estacionamiento (cola virtual) | 60 camiones | Supuesto: lote de ~1 ha fuera de la vía. Suma espacio de espera; no cambia la espera Wq. |
| Doble transacción | 30 % de camiones import/export | Cada par entrega + retiro se hace en una sola visita: las llegadas bajan en (imp + exp) × 30 % ÷ 2. |
| Extra en hora pico (módulo 2) | 0 % | Para probar picos más fuertes (07–10 y 15–18). |

Ningún escenario usa fórmulas nuevas: solo cambian las entradas (llegadas por hora, capacidad, espacio de
espera) y los KPI se calculan con las fórmulas del curso en `js/kpi.js`.

## Resultados principales (promedio de los días con buque, datos simulados)
| KPI | Actual | TAS clásico | GateFlow (3 palancas) | Meta |
|---|---|---|---|---|
| Espera promedio Wq | 31 min | 26 min | 1,5 min | ≤ 30 min |
| Cola máxima Lq | 80 camiones | 68 | 12 | ≤ 40 |
| Horas con desborde | 6,1 h/día | 5,3 | 0 | 0 |
| Camiones en vía pública (máx) | 46 | 37 | 0 | 0 |
| Truck Turn Time | 82 min | 78 | 53 | ≤ 90 |
| ρ en hora pico | 132 % | 119 % | 93 % | ≤ 85 % (aún no se cumple) |

## KPI
Fichas completas en [`docs/fichas_kpi.md`](docs/fichas_kpi.md). Fórmulas en `js/kpi.js`.
Verificación a mano en [`docs/verificacion_manual.md`](docs/verificacion_manual.md).

## Mapa e imágenes
- `img/gateflow-logo.png` es el logotipo oficial aportado por el equipo y se utiliza en la cabecera y el pie del sitio.
- La vista principal del módulo **Mapa** usa Google Maps vectorial con inclinación 3D, capa oficial de tráfico,
  calles/satélite y una huella interactiva del corredor de acceso. La huella cambia a verde, amarillo o rojo con
  el nivel de cola calculado por el tablero y puede ajustarse por hora.
- Necesita internet, una clave restringida de Maps JavaScript API y un Map ID vectorial con inclinación y rotación
  habilitadas. Si el servicio de rutas está disponible, Google ajusta la huella a calles transitables; de lo contrario,
  se usa una geometría de respaldo sobre el mapa real.
- Las credenciales no se guardan en Git: el sitio las recibe mediante las variables de ejecución
  `GOOGLE_MAPS_API_KEY` y `GOOGLE_MAP_ID`. Si no están configuradas, se muestra una explicación segura y los
  enlaces externos de Google Maps continúan funcionando.
- La clave de navegador debe restringirse al dominio publicado de GateFlow y únicamente a **Maps JavaScript API**.
  El Map ID no es secreto. Google actualiza la capa de tráfico periódicamente y su cobertura depende de la zona.
- `img/balboa-smart-gate-hero.png` y `img/pase-smart-gate-qr.png` son ilustraciones originales generadas para
  este proyecto. La segunda muestra al transportista usando el pase digital en una garita inteligente.
- `img/fondo-terminal-buque.webp`, `img/fondo-camion-muelle.webp` y `img/fondo-camion-contenedor.webp` fueron
  aportadas por el equipo y se usan como fondos temáticos. Antes de una publicación externa, el grupo debe
  confirmar su fuente, licencia y permiso de uso; la primera imagen conserva una marca de agua visible.
- Portada: *Puerto de Contenedores en Balboa*, Mdesanjur, Wikimedia Commons, CC BY-SA 4.0.

## Cómo trabajamos (Git)
- **Nadie es dueño de un módulo.** Cualquier integrante puede tomar cualquier tarea y mejorar cualquier parte.
- Lista de tareas en [`docs/tareas.md`](docs/tareas.md): antes de empezar, anoten su usuario en
  "Tomada por" para no trabajar los dos en lo mismo.
- La rama principal `main` siempre funciona. Cada mejora va en su propia rama (`mejora-<tema>`, por ejemplo
  `mejora-grafico-llegadas`) y entra por Pull Request.
- El **otro** integrante revisa el PR (abre el dashboard y verifica un número) antes del merge.
- Commits pequeños y frecuentes: así los dos quedan con commits propios en todo el proyecto.
- Ambos deben poder explicar cualquier KPI y cualquier módulo (lo exige la defensa).
- Prompts importantes y correcciones a la IA: [`docs/bitacora_ia.md`](docs/bitacora_ia.md).
