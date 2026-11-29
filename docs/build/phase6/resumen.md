# Fase 6: la pantalla de qbit-shell y los comandos `/qbit:*` (resumen)

Escrito el 2026-11-28. Solo documentos: no hay código todavía. El detalle está en `00-plan.md` y en una hoja por pieza (`unit-a` a `unit-j`). Las decisiones técnicas están en `docs/decisions.md`, entrada S7 ("decidida por Opus, pendiente de tu revisión").

## Qué vas a tener

La pantalla del artboard "1. Riel lateral" que elegiste, en tu terminal: tema oscuro por defecto y claro si querés, riel a la derecha con tareas, workers, trabajos, cambios y uso (desde 140 columnas; más angosto, todo se pliega en una sola fila y `alt+p` abre el panel), la tarjeta "bit0 pregunta" cuando el agente espera tu OK (`y` una vez, `s` en la sesión, `n` no, `tab` para decir qué cambiar), barra de estado, y todos los textos en español con voseo (inglés si lo elegís). Además: paleta de comandos (`alt+k`), modos Normal / Auto / YOLO, perfiles de modelo con respaldo, historial de prompts, Vim y mensajes entre sesiones.

Son 15 pasos de construcción, cada uno de menos de unas 800 líneas con sus tests, en este orden: tema, base y tests contra el artboard; textos; barra de estado; banner; riel (dos partes); paleta; tarjeta de OK; modos; perfiles; uso y estadísticas; historial; Vim; mensajes. Total estimado: unas 9.800 líneas. Los primeros 9 pasos dejan la pantalla completa; los otros 6 son el control y los extras, al final como pediste.

## Lo que encontré y que cambia lo que el artboard promete

- Pi no tiene un lugar oficial para una columna al costado. Lo resuelvo reordenando el diseño interno de Pi, que es una pieza privada: si una versión nueva de Pi la rompe, se pierde la columna y queda la fila plegada con el panel, con los mismos datos.
- El artboard muestra "142 pass" en un trabajo y las ventanas de uso de 5 h y 7 d. No hay de dónde sacarlos hoy, así que no los dibujo ni los invento: aparecen cuando haya una fuente verificada.
- La tarjeta de OK va a mostrar `ejecutar`, `destino` y `tamaño` cuando pueda calcularlos (por ejemplo un push). El `motivo` solo aparece si qbit-ai se lo pasa; eso es un pedido chico para qbit-ai, no bloquea nada.
- Los tokens y el costo de cada worker salen del archivo de sesión del propio worker, porque qbit-ai no los guarda.
- En Windows `alt+p` ya lo usa Pi (cambiar de modelo hacia atrás); ahí el panel va con `alt+o`. Los textos de ayuda muestran siempre la tecla real.
- Los textos propios de Pi (`/model`, `/settings`) no se pueden traducir y siguen en inglés.

## Lo que tenés que decidir (cada uno con mi recomendación; ninguno está decidido)

1. **Si se acaba la cuota o vence el login a mitad de tarea, ¿qbit cambia solo de modelo?** Recomiendo que sí, solo a modelos de tu propia lista del perfil, avisando en una línea, una vez por mensaje tuyo, y que pregunte antes si el siguiente sale más del doble por token.
2. **¿Trabajos en segundo plano ahora?** (un servidor de desarrollo o un test largo que siga corriendo mientras el agente habla). Necesita una herramienta nueva para el agente y más cuidado con procesos. Recomiendo que no en esta fase: el riel lista los comandos que están corriendo en este momento y los últimos cinco.
3. **¿El historial de prompts se guarda por defecto?** Es un archivo local con lo que escribiste, con búsqueda; Pi ya guarda lo mismo dentro de sus sesiones. Recomiendo que sí, solo local, con un interruptor para apagarlo y un comando para borrarlo.
4. **Modos de permiso.** ¿Auto con reglas fijas (gratis) o con un segundo modelo que juzgue cada acción (hace llamadas extra que se cobran)? ¿YOLO dura una sesión o se recuerda? En todos los modos lo destructivo sigue preguntando. Recomiendo reglas fijas y YOLO de una sola sesión.
5. **Mensajes entre sesiones: ¿solo vos o también el agente?** Recomiendo solo vos, y que la sesión que recibe te pregunte antes de pasárselo al agente.
6. **¿Cuánto Vim ahora?** Recomiendo lo de todos los días (modos, moverse, borrar, copiar, pegar, deshacer) y dejar modo visual y objetos de texto para después.

## Qué tenés que leer antes de publicar

El español de las pantallas está en `unit-e-i18n.md` (tabla con inglés y español). Leelo una vez, en especial `bit0 pregunta` (el artboard dice `bit0 asks`) y los textos del ancho de 44 columnas, donde el español, más largo, es lo que más se corta. El tema, la UI y el idioma ya los decidiste (S6); el resto de las decisiones técnicas las tomé yo con la opción recomendada.

## Cómo se va a comprobar

Los tests comparan cada pantalla (150, 80 y 44 columnas, los seis estados) con la grilla del artboard, extraída del propio HTML, sin abrir un navegador. Al final de cada hito hago la mirada con Playwright a 1440 y 390 px y te cuento si corrió. Las aprobaciones y la publicación siguen siendo tuyas.
