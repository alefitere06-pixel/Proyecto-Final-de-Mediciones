# Guion de presentación · Dashboard GateFlow

## Explicación breve

GateFlow es un sistema de apoyo a decisiones para reducir la congestión de camiones en la entrada de la terminal de Balboa. El problema no consiste solamente en identificar al transportista mediante un QR: la terminal necesita controlar cuándo puede acercarse cada camión.

El dashboard compara la demanda de camiones con la capacidad de atención del gate, calcula la cola, la espera y el Truck Turn Time, y permite probar cambios antes de aprobar un plan operativo. La solución combina citas dinámicas, fila virtual, notificaciones y autorización mediante QR.

## Fundamento

1. Teoría de colas: compara llegadas `λ` con capacidad `μ·c`.
2. Ley de Little: relaciona longitud de cola `Lq`, llegadas y espera `Wq`.
3. Truck Appointment System: redistribuye las llegadas mediante franjas con capacidad.
4. Mejora Lean A3: problema, causa, desperdicio, propuesta, meta y verificación.

## Secuencia de demostración

1. Presentar el problema: la cola supera el acceso y afecta la vía pública.
2. Abrir **Terminal User → Fundamento KPI** y explicar las fórmulas principales.
3. Abrir **Dashboard** e identificar los KPI fuera de meta.
4. Cambiar carriles, servicio o activar el TAS y la fila virtual.
5. Comparar situación actual y escenario; no aprobar si algún límite crítico sigue incumplido.
6. Mostrar el portal del transportista: registro, turno, aviso y QR.
7. Cerrar con el KPI diferenciador: camiones en vía pública, cuya meta es cero.

## Ejemplo verificable

Para el día 2 a las 08:00:

- Llegadas: 106 camiones/h.
- Carriles: 5.
- Servicio: 4,08 min por camión.
- Cola anterior: 19,83 camiones.
- Capacidad: `(60 ÷ 4,08) × 5 = 73,53 camiones/h`.
- Utilización: `106 ÷ 73,53 × 100 = 144,2 %`.
- Cola final: `19,83 + 106 − 73,53 = 52,30 camiones`.
- Espera: `52,30 ÷ 106 × 60 = 29,6 min`.

La sexta ventanilla reduce la cola y la espera, pero la utilización continúa sobre la meta. La conclusión profesional es combinar capacidad, TAS, pre-registro y fila virtual, y volver a medir.

## Declaración sobre los datos

Los datos operativos de colas son simulados con semilla fija 42 y supuestos documentados, tal como solicita el proyecto académico. Las cifras oficiales de la AMP se utilizan como contexto. Las metas de 85 %, 30 minutos, 90 minutos y 10 % son políticas académicas propuestas por el grupo; no son normas oficiales atribuidas a la terminal.
