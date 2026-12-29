# PoC: Sam en el edge

Estado: experimental. Puede cancelarse; en ese caso queda documentado.

## Meta

Un flujo `.sb` que corre en un ESP32-WROOM conectado solo por USB: lee el botón
`BOOT`, consulta un modelo remoto, valida la respuesta contra un `schema` y
propone encender un LED (o lo imprime por serie si la placa no lo tiene).

## Decisiones

- Backend C generado desde la IR actual. El backend TypeScript no cambia.
- Runtime en C sobre una HAL propia (`hal.h`). Zephyr es una implementación,
  no una dependencia del runtime. POSIX es la segunda.
- Tope de tiempo: por definir antes de la fase 0 (referencia: 8 fines de semana).
- Rama aparte.

## Fases

| Fase | Entregable | Se aprueba si | Si falla |
|---|---|---|---|
| 0. Preparación | Zephyr en Arch, `hello_world` y `blinky` | La placa graba y responde por serie | Revisar cable, permisos y placa |
| 1. Factibilidad | Wi-Fi, HTTPS y JSON a mano, RAM medida | Funciona repetidamente y sobra RAM | ESP-IDF; si no, otra placa o parar |
| 2. Backend mínimo | Un `.sb` genera C y corre en PC | Mismo resultado que en TypeScript | Reducir el subconjunto |
| 3. En el chip | `if` y `gpio` | `BOOT` controla la salida | Revisar la HAL |
| 4. IA | Agente HTTP con `schema` | Una respuesta inválida nunca activa la salida | Simplificar el schema |
| 5. Autonomía | Proponer, aprobar, verificar, revertir | Cumple las reglas de abajo | Dejar solo el modo reactivo |
| 6. Cierre | Demo y resultados | Se decide seguir o parar | |

## Autonomía basada en resultados

Problema: la gente puede aprobar sin leer. Un "sí" no prueba que el agente acierte.

- Cada acción declara el resultado esperado, cómo se mide y en cuánto tiempo
  (ejemplo: la humedad supera el umbral en 30 minutos).
- Solo cuentan para subir de nivel las ejecuciones con resultado verificado.
- Sin medición o con resultado dudoso: no cuenta.
- Un resultado fallido o una reversión bajan la acción al modo reactivo.
- La subida de nivel la propone Sam y la confirma una persona.
- La subida es por acción, no por dispositivo.
- En el PoC el LED no tiene sensor propio: el resultado se simula desde la PC.
  Esto prueba la lógica, no la medición real.

Un resultado correcto no demuestra que la acción lo causó (pudo llover). Las
mediciones deben anotar esas condiciones cuando se conozcan.

## Riesgos y respuestas

| Riesgo | Respuesta |
|---|---|
| Dispersión | Tope de tiempo y rama aparte |
| Construir sin usuario | Antes de la fase 2, enviar propuestas a mano a una persona durante dos semanas usando Sam en PC |
| Aprobar sin leer | Autonomía basada en resultados |
| Fatiga de avisos | Medir propuestas ignoradas y reducir su frecuencia |
| Acciones irreversibles | Se quedan en modo reactivo; revertir no siempre deshace el efecto |
| Sin respuesta o sin red | Volver a un estado seguro definido por acción |
| El modelo propone valores peligrosos | Parámetros con mínimo, máximo y cambio máximo, comprobados en el chip |
| Seguridad física | Solo LED; sin relés ni motores |
| Poca RAM | Medir en la fase 1; buffers fijos y límites |
| Atarse a Zephyr o a una placa | HAL propia y POSIX. La portabilidad no queda demostrada sin una segunda placa |
| Tipos incompletos en la IR | Limitar el subconjunto a tipos conocidos; error de compilación en lo demás |
| Errores de memoria en C | `-Wall -Wextra` y sanitizers en PC |
| Claves de API | Se cargan al configurar el equipo, no van en el `.sb` |
| Competencia desconocida | Investigar antes de la fase 2 |

## Fuera del alcance

Cámara, paralelismo, máquina virtual, actualización remota, flota y segunda placa.

## Qué registrar

Decisiones y motivos, RAM y flash medidas, lo que no funcionó y qué haría falta
para retomarlo.
