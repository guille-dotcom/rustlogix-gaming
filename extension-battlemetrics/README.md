# RustLogix – BattleMetrics Overview

Extensión de Chrome/Edge Manifest V3 para leer el tiempo total de Rust que BattleMetrics muestra en el Overview.

## Instalar
1. Abre `chrome://extensions` en Chrome o `edge://extensions` en Edge.
2. Activa **Modo de desarrollador**.
3. Pulsa **Cargar descomprimida** y selecciona esta carpeta.
4. Abre https://www.battlemetrics.com/players/974273763.
5. Espera a que cargue Overview y pulsa **Enviar a RustLogix** en el panel inferior derecho.

## Qué hace
- Lee elementos `<time datetime="PT...">` visibles en la sección Rust.
- Envía el total en segundos a la API de RustLogix.
- No lee ni envía cookies, contraseñas ni tokens de BattleMetrics.

## Limitación
El backend de esta primera versión conserva el último dato en memoria durante 24 horas. Se perderá si Render reinicia o despliega una nueva instancia. Primero validaremos el flujo con Lysdexic y luego añadiremos almacenamiento persistente.
