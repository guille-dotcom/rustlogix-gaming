# RustLogix – BattleMetrics automático

Extensión de Chrome/Edge Manifest V3 que permite que el buscador de RustLogix consulte automáticamente el tiempo total de Rust del Overview de BattleMetrics.

## Instalar o actualizar

1. Descarga o actualiza la carpeta `extension-battlemetrics` del repositorio.
2. Abre `chrome://extensions` en Chrome o `edge://extensions` en Edge.
3. Activa **Modo de desarrollador**.
4. Si ya tenías la versión anterior, pulsa **Actualizar** en la tarjeta de la extensión. Si no aparece la nueva estructura, elimina la versión anterior y vuelve a cargar esta carpeta con **Cargar descomprimida**.
5. Deja la extensión activada.

## Uso

1. Abre https://guille-dotcom.github.io/rustlogix-gaming/rust.html
2. Ve a **Buscador de jugadores** e introduce un SteamID64.
3. RustLogix consulta Steam y encuentra los perfiles de nombre idéntico en BattleMetrics.
4. La extensión abre cada perfil en una pestaña en segundo plano, lee el tiempo total de Rust asociado a **Rust / Total Time Played** y devuelve el dato a la tarjeta del jugador.
5. La pestaña temporal se cierra automáticamente al terminar.

No hace falta abrir BattleMetrics manualmente ni pulsar un botón dentro de su perfil.

## Privacidad y límites

- La extensión lee el tiempo visible del Overview; no lee cookies, contraseñas ni tokens.
- Usa la sesión normal de Chrome para abrir BattleMetrics. Si BattleMetrics no permite ver el Overview, el dato no estará disponible.
- Chrome debe estar abierto y la extensión instalada y activada.
- La extensión solo consulta perfiles que RustLogix encontró para el SteamID introducido.
- Si BattleMetrics cambia la estructura o el texto de su Overview, habrá que ajustar el detector.
