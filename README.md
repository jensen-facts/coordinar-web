# Coordinar

Web sencilla para que Johann y Clemente registren cada día lo que hicieron y vean cómo van avanzando.

- **Vista del día**: dos columnas (Johann | Clemente) con lo que hizo cada uno, con estado ✅ hecho / 🔄 en curso / ⛔ bloqueado.
- **Avance**: los últimos 28 días con barras de cuántas tareas registró cada uno; haz clic en un día para verlo.
- Cada uno solo puede editar su propia columna.

Web: **https://jensen-facts.github.io/coordinar-web**

## Dónde se guardan los datos

Este repo (público) solo tiene el código de la página. Los datos van en el repo **privado** `jensen-facts/coordinar`, en `registro/AAAA-MM-DD/johann.json` y `registro/AAAA-MM-DD/clemente.json`.
Cada cambio es un commit, así que el historial de git también sirve de registro.
No hay servidor ni base de datos: la web habla directamente con la API de GitHub.

## Configuración (una vez por persona)

1. **Dar acceso a Clemente**: en el repo privado `coordinar` → *Settings → Collaborators → Add people* → su usuario de GitHub.
2. **Crear un token** (cada uno el suyo): GitHub → *Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token*.
   - *Resource owner*: el dueño del repo (Clemente debe elegir la cuenta de Johann si aparece; si no, un token *classic* con permiso `repo`).
   - *Repository access*: solo el repo `coordinar` (el privado).
   - *Permissions → Contents*: **Read and write**.
3. Abrir la web, elegir quién eres, dejar `jensen-facts/coordinar` y pegar el token. Se guarda solo en tu navegador.

## Publicación

GitHub Pages publica la rama `main` de este repo. Cada `git push` actualiza la web en un minuto aprox.
La página no contiene datos: sin un token con acceso al repo privado no se ve nada.
