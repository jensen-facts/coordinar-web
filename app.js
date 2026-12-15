// Coordinar: registro diario de Johann y Clemente.
// Los datos viven en el propio repo de GitHub, en registro/AAAA-MM-DD/<persona>.json
// y los mensajes en mensajes/<persona>.json.
// Cada persona escribe solo su archivo, así que nunca se pisan los cambios.

const PERSONAS = ["johann", "clemente"];
const NOMBRES = { johann: "Johann", clemente: "Clemente" };
const ICONOS = { hecho: "✅", "en-curso": "🔄", bloqueado: "⛔" };
const CICLO = ["hecho", "en-curso", "bloqueado"];
const DIAS_HISTORIAL = 28;

const $ = (s, el = document) => el.querySelector(s);

let cfg = JSON.parse(localStorage.getItem("coordinar-cfg") || "null");
let rama = null;            // rama por defecto del repo
let arbol = {};             // ruta -> sha de cada archivo en registro/
let diaActual = hoyISO();

// ---------- utilidades ----------
function hoyISO(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function sumarDias(iso, n) {
  const [a, m, d] = iso.split("-").map(Number);
  return hoyISO(new Date(a, m - 1, d + n));
}
function fechaLarga(iso) {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(a, m - 1, d).toLocaleDateString("es", {
    weekday: "long", day: "numeric", month: "long",
  });
}
function aBase64(texto) {
  const bytes = new TextEncoder().encode(texto);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}
function deBase64(b64) {
  const bin = atob(b64.replace(/\n/g, ""));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
function aviso(msg, ms = 3500) {
  const el = $("#aviso");
  el.textContent = msg;
  el.classList.remove("oculto");
  clearTimeout(aviso.t);
  aviso.t = setTimeout(() => el.classList.add("oculto"), ms);
}
const ruta = (dia, persona) => `registro/${dia}/${persona}.json`;

// ---------- GitHub API ----------
async function gh(path, opts = {}) {
  const res = await fetch(`https://api.github.com/repos/${cfg.repo}${path}`, {
    ...opts,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: "application/vnd.github+json",
      ...(opts.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  if (!res.ok) {
    const err = new Error(`GitHub ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

async function cargarArbol() {
  if (!rama) rama = (await gh("")).default_branch;
  try {
    const t = await gh(`/git/trees/${rama}?recursive=1`);
    arbol = {};
    for (const n of t.tree) {
      if (n.type === "blob" && (n.path.startsWith("registro/") || n.path.startsWith("mensajes/"))) arbol[n.path] = n.sha;
    }
  } catch (e) {
    if (e.status === 409 || e.status === 404) arbol = {}; // repo vacío
    else throw e;
  }
}

// Los blobs son inmutables: se guardan en caché por su sha.
async function leerArchivo(path) {
  const sha = arbol[path];
  if (!sha) return { entradas: [] };
  const clave = "coordinar-blob-" + sha;
  let txt = localStorage.getItem(clave);
  if (txt == null) {
    txt = deBase64((await gh(`/git/blobs/${sha}`)).content);
    try { localStorage.setItem(clave, txt); } catch { /* caché llena: no pasa nada */ }
  }
  return JSON.parse(txt);
}

async function guardarArchivo(path, datos, mensaje) {
  const texto = JSON.stringify(datos, null, 2) + "\n";
  const body = { message: mensaje, content: aBase64(texto), branch: rama };
  if (arbol[path]) body.sha = arbol[path];
  const r = await gh(`/contents/${path}`, { method: "PUT", body: JSON.stringify(body) });
  arbol[path] = r.content.sha;
  localStorage.setItem("coordinar-blob-" + r.content.sha, texto);
}

// ---------- vista del día ----------
async function mostrarDia() {
  $("#dia-sel").value = diaActual;
  $("#titulo-dia").textContent = fechaLarga(diaActual).replace(",", "") + (diaActual === hoyISO() ? " · hoy" : "");

  for (const persona of PERSONAS) {
    const col = $(`.persona[data-persona="${persona}"]`);
    const mio = persona === cfg.usuario;
    col.querySelector("form").classList.toggle("oculto", !mio);
    const ul = col.querySelector(".lista");
    const { entradas } = await leerArchivo(ruta(diaActual, persona));
    ul.innerHTML = "";
    if (!entradas.length) {
      ul.innerHTML = `<li class="vacio">Nada registrado.</li>`;
      continue;
    }
    entradas.forEach((e, i) => {
      const li = document.createElement("li");
      if (mio) li.className = "mio";
      li.innerHTML = `<span class="estado" title="${e.estado}">${ICONOS[e.estado] || "•"}</span>
        <span class="texto"></span><span class="hora">${e.hora || ""}</span>`;
      li.querySelector(".texto").textContent = e.texto;
      if (mio) {
        li.querySelector(".estado").title = "Cambiar estado";
        li.querySelector(".estado").onclick = () => modificar((l) => {
          l[i].estado = CICLO[(CICLO.indexOf(l[i].estado) + 1) % CICLO.length];
        }, "Actualiza estado");
        const b = document.createElement("button");
        b.className = "borrar"; b.textContent = "✕"; b.title = "Borrar";
        b.onclick = () => confirm("¿Borrar esta entrada?") &&
          modificar((l) => l.splice(i, 1), "Borra entrada");
        li.append(b);
      }
      ul.append(li);
    });
  }
  marcarCeldaActiva();
}

// Aplica un cambio a mi archivo del día actual y lo sube.
async function modificar(cambio, accion) {
  const path = ruta(diaActual, cfg.usuario);
  try {
    await cargarArbol(); // sha fresco por si edité desde otro dispositivo
    const datos = await leerArchivo(path);
    cambio(datos.entradas);
    await guardarArchivo(path, datos, `${NOMBRES[cfg.usuario]} · ${diaActual} · ${accion}`);
    await mostrarDia();
    await mostrarHistorial();
    return true;
  } catch (e) {
    aviso(e.status === 409 ? "Hubo un conflicto, recarga e inténtalo de nuevo." : "Error al guardar: " + e.message);
  }
}

// ---------- mensajes ----------
// Cada uno escribe en mensajes/<persona>.json (los que ENVÍA); se muestran juntos por fecha.
const rutaMensajes = (persona) => `mensajes/${persona}.json`;
const otro = () => PERSONAS.find((p) => p !== cfg.usuario);

async function mostrarMensajes() {
  const destinatario = NOMBRES[otro()];
  $("#titulo-mensajes").textContent = `Déjale un mensaje a ${destinatario}`;
  $("#form-mensaje").texto.placeholder = `Escríbele algo a ${destinatario}…`;

  const todos = [];
  for (const p of PERSONAS) {
    const { mensajes = [] } = await leerArchivo(rutaMensajes(p));
    mensajes.forEach((m, i) => todos.push({ ...m, autor: p, i }));
  }
  todos.sort((a, b) => b.fecha.localeCompare(a.fecha));

  const visto = localStorage.getItem("coordinar-visto") || "";
  const ul = $("#mensajes");
  ul.innerHTML = "";
  if (!todos.length) ul.innerHTML = `<li class="vacio">Todavía no hay mensajes.</li>`;
  for (const m of todos.slice(0, 50)) {
    const li = document.createElement("li");
    li.className = `mensaje ${m.autor}` + (m.autor !== cfg.usuario && m.fecha > visto ? " nuevo" : "");
    const f = new Date(m.fecha);
    li.innerHTML = `<div class="cabecera-mensaje"><span class="punto ${m.autor}"></span>
      <strong>${NOMBRES[m.autor]}</strong><span class="para">→ ${NOMBRES[PERSONAS.find((p) => p !== m.autor)]}</span>
      <span class="hora">${f.toLocaleDateString("es", { day: "numeric", month: "short" })} · ${f.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })}</span></div>
      <div class="texto"></div>`;
    li.querySelector(".texto").textContent = m.texto;
    if (m.autor === cfg.usuario) {
      const b = document.createElement("button");
      b.className = "borrar"; b.textContent = "✕"; b.title = "Borrar";
      b.onclick = () => confirm("¿Borrar este mensaje?") && modificarMensajes((l) => l.splice(m.i, 1), "Borra mensaje");
      li.querySelector(".cabecera-mensaje").append(b);
    }
    ul.append(li);
  }
  const ultimoDelOtro = todos.find((m) => m.autor !== cfg.usuario);
  if (ultimoDelOtro) localStorage.setItem("coordinar-visto", ultimoDelOtro.fecha);
}

async function modificarMensajes(cambio, accion) {
  const path = rutaMensajes(cfg.usuario);
  try {
    await cargarArbol();
    const datos = await leerArchivo(path);
    datos.mensajes ||= [];
    delete datos.entradas;
    cambio(datos.mensajes);
    await guardarArchivo(path, datos, `${NOMBRES[cfg.usuario]} · ${accion}`);
    await mostrarMensajes();
    return true;
  } catch (e) {
    aviso(e.status === 409 ? "Hubo un conflicto, recarga e inténtalo de nuevo." : "Error al guardar: " + e.message);
  }
}

$("#form-mensaje").onsubmit = async (ev) => {
  ev.preventDefault();
  const f = ev.target;
  const texto = f.texto.value.trim();
  if (!texto) return;
  const boton = f.querySelector("button");
  boton.disabled = true;
  const ok = await modificarMensajes((l) => l.push({ texto, fecha: new Date().toISOString() }), "Nuevo mensaje");
  if (ok) f.texto.value = "";
  boton.disabled = false;
};
// Enter envía, Shift+Enter hace salto de línea.
$("#form-mensaje").texto.onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#form-mensaje").requestSubmit(); }
};

// ---------- historial ----------
async function mostrarHistorial() {
  const cont = $("#historial");
  const dias = [];
  for (let i = DIAS_HISTORIAL - 1; i >= 0; i--) dias.push(sumarDias(hoyISO(), -i));
  const conteos = await Promise.all(dias.map(async (dia) => {
    const c = {};
    for (const p of PERSONAS) c[p] = (await leerArchivo(ruta(dia, p))).entradas.length;
    return c;
  }));
  const max = Math.max(1, ...conteos.flatMap((c) => Object.values(c)));
  cont.innerHTML = "";
  dias.forEach((dia, i) => {
    const celda = document.createElement("div");
    celda.className = "celda";
    celda.dataset.dia = dia;
    const [, m, d] = dia.split("-");
    celda.title = PERSONAS.map((p) => `${NOMBRES[p]}: ${conteos[i][p]}`).join(" · ");
    celda.innerHTML = `<div class="fecha">${d}/${m}</div><div class="barras">${PERSONAS.map((p) =>
      `<div class="barra ${p} ${conteos[i][p] ? "" : "cero"}" style="height:${(conteos[i][p] / max) * 100}%"></div>`
    ).join("")}</div>`;
    celda.onclick = () => { diaActual = dia; mostrarDia(); };
    cont.append(celda);
  });
  marcarCeldaActiva();
}
function marcarCeldaActiva() {
  document.querySelectorAll(".celda").forEach((c) =>
    c.classList.toggle("activa", c.dataset.dia === diaActual));
}

// ---------- arranque ----------
async function refrescar() {
  try {
    await cargarArbol();
    await mostrarDia();
    await mostrarMensajes();
    await mostrarHistorial();
  } catch (e) {
    aviso(e.status === 401 || e.status === 404
      ? "No se pudo acceder al repo: revisa el token y el nombre del repo."
      : "Error: " + e.message, 6000);
    if (e.status === 401 || e.status === 404) abrirConfig();
  }
}

function abrirConfig() {
  $("#config").classList.remove("oculto");
  $("#app").classList.add("oculto");
  if (cfg) {
    $("#cfg-usuario").value = cfg.usuario;
    $("#cfg-repo").value = cfg.repo;
    $("#cfg-token").value = cfg.token;
  }
}

function iniciar() {
  $("#config").classList.add("oculto");
  $("#app").classList.remove("oculto");
  $("#quien").textContent = `Conectado como ${NOMBRES[cfg.usuario]}`;
  refrescar();
}

// ---------- modo claro / oscuro ----------
function pintarBotonTema() {
  $("#btn-tema").textContent = document.documentElement.dataset.tema === "oscuro" ? "☀️" : "🌙";
}
$("#btn-tema").onclick = () => {
  const t = document.documentElement.dataset.tema === "oscuro" ? "claro" : "oscuro";
  document.documentElement.dataset.tema = t;
  localStorage.setItem("coordinar-tema", t);
  pintarBotonTema();
};
pintarBotonTema();

$("#btn-config").onclick = () =>
  $("#config").classList.contains("oculto") ? abrirConfig() : cfg && iniciar();

$("#cfg-guardar").onclick = async () => {
  const nuevo = {
    usuario: $("#cfg-usuario").value,
    repo: $("#cfg-repo").value.trim().replace(/^https:\/\/github\.com\//, "").replace(/\/$/, ""),
    token: $("#cfg-token").value.trim(),
  };
  if (!nuevo.repo.includes("/") || !nuevo.token) return aviso("Completa el repo y el token.");
  cfg = nuevo; rama = null;
  localStorage.setItem("coordinar-cfg", JSON.stringify(cfg));
  iniciar();
};

$("#dia-ant").onclick = () => { diaActual = sumarDias(diaActual, -1); mostrarDia(); };
$("#dia-sig").onclick = () => { diaActual = sumarDias(diaActual, 1); mostrarDia(); };
$("#dia-hoy").onclick = () => { diaActual = hoyISO(); mostrarDia(); };
$("#dia-sel").onchange = (e) => { if (e.target.value) { diaActual = e.target.value; mostrarDia(); } };

document.querySelectorAll("form.nuevo").forEach((f) => {
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const texto = f.texto.value.trim();
    if (!texto) return;
    const boton = f.querySelector("button");
    boton.disabled = true;
    const ahora = new Date();
    const hora = `${String(ahora.getHours()).padStart(2, "0")}:${String(ahora.getMinutes()).padStart(2, "0")}`;
    const ok = await modificar((l) => l.push({ texto, estado: f.estado.value, hora }), "Añade entrada");
    if (ok) f.texto.value = "";
    boton.disabled = false;
    f.texto.focus();
  };
});

// Ver lo que va subiendo el otro sin recargar la página.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && cfg && !$("#app").classList.contains("oculto")) refrescar();
});

cfg ? iniciar() : abrirConfig();
