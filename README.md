# Coordinar

Web sencilla para que Johann y Clemente registren cada día lo que hicieron y vean cómo van avanzando.

- **Vista del día**: dos columnas (Johann | Clemente) con lo que hizo cada uno, con estado ✅ hecho / 🔄 en curso / ⛔ bloqueado.
- **Avance**: los últimos 28 días con barras de cuántas tareas registró cada uno; haz clic en un día para verlo.
- Cada uno solo puede editar su propia columna.

## Dónde se guardan los datos

En este mismo repo, en `registro/AAAA-MM-DD/johann.json` y `registro/AAAA-MM-DD/clemente.json`.
Cada cambio es un commit, así que el historial de git también sirve de registro.
No hay servidor ni base de datos: la web habla directamente con la API de GitHub.

## Configuración (una vez por persona)

1. **Dar acceso a Clemente**: en el repo → *Settings → Collaborators → Add people* → su usuario de GitHub.
2. **Crear un token** (cada uno el suyo): GitHub → *Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token*.
   - *Resource owner*: el dueño del repo (Clemente debe elegir la cuenta de Johann si aparece; si no, un token *classic* con permiso `repo`).
   - *Repository access*: solo este repo.
   - *Permissions → Contents*: **Read and write**.
3. Abrir la web, elegir quién eres, poner `usuario/coordinar` y el token. Se guarda solo en tu navegador.

## Cómo abrir la web

- **En local**: abre `index.html` en el navegador (doble clic). Funciona sin instalar nada.
- **Publicada** (para usarla desde el móvil):
  - GitHub Pages con repo privado requiere GitHub Pro/Team. Si lo tienes: *Settings → Pages → Deploy from branch → main / (root)*.
  - Gratis: conecta el repo en [Netlify](https://netlify.com), [Vercel](https://vercel.com) o [Cloudflare Pages](https://pages.cloudflare.com) (sin build, carpeta raíz).
  - La web publicada no expone datos: sin un token con acceso al repo privado no se ve nada.
