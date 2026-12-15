// Coordinar: registro diario de Johann y Clemente.
// Los datos viven en el propio repo de GitHub, en registro/AAAA-MM-DD/<persona>.json
// los mensajes en mensajes/<persona>.json y la lista de proyectos en proyectos.json.
// Cada persona escribe solo sus archivos (salvo proyectos.json, que es compartido).

const PERSONAS = ["johann", "clemente"];
const NOMBRES = { johann: "Johann", clemente: "Clemente" };
const ICONOS = { hecho: "✅", "en-curso": "🔄", bloqueado: "⛔" };
const CICLO = ["hecho", "en-curso", "bloqueado"];
const DIAS_HISTORIAL = 28;
const COLORES_PROYECTO = ["#6fbf73", "#ea7fae", "#7fa6e8", "#f0b45c", "#a98be0", "#5cc4c0", "#e57f62", "#b5c35a"];
const RUTA_PROYECTOS = "proyectos.json";
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const $ = (s, el = document) => el.querySelector(s);

let cfg = JSON.parse(localStorage.getItem("coordinar-cfg") || "null");
let rama = null;            // rama por defecto del repo
let arbol = {};             // ruta -> sha de cada archivo en registro/
let diaActual = hoyISO();
let proyectos = [];         // [{ id, nombre, color }]
const yaVisto = new Set();  // para animar solo los elementos nuevos
function animarSiNuevo(el, clave) {
  if (!yaVisto.has(clave)) { el.classList.add("aparece"); yaVisto.add(clave); }
}
let calendarioAnimado = false;

// ---------- utilidades ----------
function hoyISO(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function sumarDias(iso, n) {
  const [a, m, d] = iso.split("-").map(Number);
  return hoyISO(new Date(a, m - 1, d + n));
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
      if (n.type === "blob" && (n.path.startsWith("registro/") || n.path.startsWith("mensajes/") || n.path === RUTA_PROYECTOS)) arbol[n.path] = n.sha;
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
  const cols = $(".columnas");
  if (cols.dataset.dia && cols.dataset.dia !== diaActual) {
    cols.classList.remove("cambia-dia"); void cols.offsetWidth; cols.classList.add("cambia-dia");
  }
  cols.dataset.dia = diaActual;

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
      animarSiNuevo(li, `t|${diaActual}|${persona}|${e.hora}|${e.texto}`);
      li.innerHTML = `<span class="estado" title="${e.estado}">${ICONOS[e.estado] || "•"}</span>
        <span class="texto"></span><span class="hora">${e.hora || ""}</span>`;
      li.querySelector(".texto").textContent = e.texto;
      const pr = proyectos.find((x) => x.id === e.proyecto);
      if (pr) li.querySelector(".texto").prepend(chipProyecto(pr), " ");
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
    await mostrarProyectos();
    await mostrarHistorial();
    return true;
  } catch (e) {
    aviso(e.status === 409 ? "Hubo un conflicto, recarga e inténtalo de nuevo." : "Error al guardar: " + e.message);
  }
}

// ---------- proyectos ----------
function chipProyecto(p) {
  const c = document.createElement("span");
  c.className = "chip";
  c.style.setProperty("--color-chip", p.color);
  c.textContent = p.nombre;
  return c;
}

async function cargarProyectos() {
  proyectos = (await leerArchivo(RUTA_PROYECTOS)).proyectos || [];
  // El selector de proyecto en el formulario de cada día.
  document.querySelectorAll("form.nuevo select[name=proyecto]").forEach((sel) => {
    const previo = sel.value;
    sel.innerHTML = `<option value="">Sin proyecto</option>` +
      proyectos.map((p) => `<option value="${p.id}"></option>`).join("");
    [...sel.options].slice(1).forEach((o, i) => (o.textContent = proyectos[i].nombre));
    sel.value = proyectos.some((p) => p.id === previo) ? previo : "";
  });
}

// Lista de proyectos con cuántas tareas tiene cada uno (por persona) en los últimos 28 días.
async function mostrarProyectos() {
  const ul = $("#lista-proyectos");
  const cuenta = {};
  for (let i = 0; i < DIAS_HISTORIAL; i++) {
    const dia = sumarDias(hoyISO(), -i);
    for (const persona of PERSONAS) {
      for (const e of (await leerArchivo(ruta(dia, persona))).entradas) {
        if (!e.proyecto) continue;
        cuenta[e.proyecto] ||= { johann: 0, clemente: 0 };
        cuenta[e.proyecto][persona]++;
      }
    }
  }
  ul.innerHTML = "";
  $("#num-proyectos").textContent = proyectos.length || "";
  if (!proyectos.length) ul.innerHTML = `<li class="vacio">Aún no hay proyectos. Agrega el primero.</li>`;
  for (const p of proyectos) {
    const c = cuenta[p.id] || { johann: 0, clemente: 0 };
    const li = document.createElement("li");
    li.className = "proyecto";
    li.style.setProperty("--color-chip", p.color);
    li.innerHTML = `<span class="nombre"></span>
      <span class="conteo"><span class="punto johann"></span>${c.johann}
      <span class="punto clemente"></span>${c.clemente}</span>`;
    li.querySelector(".nombre").textContent = p.nombre;
    const b = document.createElement("button");
    b.className = "borrar"; b.textContent = "✕"; b.title = "Quitar proyecto";
    b.onclick = () => confirm(`¿Quitar el proyecto "${p.nombre}"? Las tareas ya anotadas no se borran.`) &&
      modificarProyectos((l) => { const i = l.findIndex((x) => x.id === p.id); if (i >= 0) l.splice(i, 1); },
        `Quita proyecto ${p.nombre}`);
    li.append(b);
    ul.append(li);
  }
}

// proyectos.json es compartido: si el otro lo cambió justo antes, se reintenta con la versión nueva.
async function modificarProyectos(cambio, accion) {
  for (let intento = 0; intento < 3; intento++) {
    try {
      await cargarArbol();
      const datos = await leerArchivo(RUTA_PROYECTOS);
      datos.proyectos ||= [];
      delete datos.entradas;
      cambio(datos.proyectos);
      await guardarArchivo(RUTA_PROYECTOS, datos, `${NOMBRES[cfg.usuario]} · ${accion}`);
      await cargarProyectos();
      await mostrarProyectos();
      await mostrarDia();
      await mostrarHistorial();
      return true;
    } catch (e) {
      if (e.status !== 409 || intento === 2) {
        aviso("Error al guardar: " + e.message);
        return false;
      }
    }
  }
}

// Panel desplegable de proyectos en la cabecera.
function panelProyectos(abrir) {
  $("#panel-proyectos").classList.toggle("oculto", !abrir);
  $("#btn-proyectos").setAttribute("aria-expanded", abrir);
  if (abrir) $("#form-proyecto").nombre.focus();
}
$("#btn-proyectos").onclick = (e) => {
  e.stopPropagation();
  panelProyectos($("#panel-proyectos").classList.contains("oculto"));
};
document.addEventListener("click", (e) => {
  if (!e.target.closest(".menu-proyectos")) panelProyectos(false);
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") panelProyectos(false); });

$("#form-proyecto").onsubmit = async (ev) => {
  ev.preventDefault();
  const f = ev.target;
  const nombre = f.nombre.value.trim();
  if (!nombre) return;
  if (proyectos.some((p) => p.nombre.toLowerCase() === nombre.toLowerCase())) return aviso("Ese proyecto ya existe.");
  const boton = f.querySelector("button");
  boton.disabled = true;
  const ok = await modificarProyectos((l) => l.push({
    id: Date.now().toString(36),
    nombre,
    color: COLORES_PROYECTO[l.length % COLORES_PROYECTO.length],
  }), `Nuevo proyecto ${nombre}`);
  if (ok) f.nombre.value = "";
  boton.disabled = false;
};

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
    animarSiNuevo(li, `m|${m.autor}|${m.fecha}`);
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
// Calendario de 4 semanas (lunes a domingo) con lo que hizo cada uno escrito en cada día.
async function mostrarHistorial() {
  const cont = $("#historial");
  const hoy = hoyISO();
  const [a, m, d] = hoy.split("-").map(Number);
  const desdeLunes = (new Date(a, m - 1, d).getDay() + 6) % 7; // 0 = lunes
  const inicio = sumarDias(hoy, -desdeLunes - 21);
  const dias = Array.from({ length: 28 }, (_, i) => sumarDias(inicio, i));

  const datos = await Promise.all(dias.map(async (dia) => {
    const c = {};
    for (const p of PERSONAS) c[p] = dia > hoy ? [] : (await leerArchivo(ruta(dia, p))).entradas;
    return c;
  }));

  cont.innerHTML = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]
    .map((n) => `<div class="dia-semana">${n}</div>`).join("");
  dias.forEach((dia, i) => {
    const celda = document.createElement("div");
    celda.className = "celda" + (dia === hoy ? " hoy" : "") + (dia > hoy ? " futuro" : "");
    celda.dataset.dia = dia;
    if (!calendarioAnimado) {
      celda.classList.add("entra");
      celda.style.animationDelay = `${1500 + i * 45}ms`; // fila por fila, de izquierda a derecha
    }
    const [, mm, dd] = dia.split("-");
    celda.innerHTML = `<div class="fecha">${Number(dd)}${dd === "01" || i === 0 ? " " + MESES[Number(mm) - 1] : ""}${dia === hoy ? " · hoy" : ""}</div>`;
    const ul = document.createElement("ul");
    ul.className = "tareas-dia";
    for (const p of PERSONAS) {
      for (const e of datos[i][p]) {
        const li = document.createElement("li");
        li.className = `tarea-mini ${p}`;
        li.title = `${NOMBRES[p]}: ${e.texto}`;
        const pr = proyectos.find((x) => x.id === e.proyecto);
        if (pr) li.append(chipProyecto(pr), " ");
        li.append((ICONOS[e.estado] && e.estado !== "hecho" ? ICONOS[e.estado] + " " : "") + e.texto);
        ul.append(li);
      }
    }
    celda.append(ul);
    if (dia <= hoy) celda.onclick = () => { diaActual = dia; mostrarDia(); };
    cont.append(celda);
  });
  calendarioAnimado = true;
  marcarCeldaActiva();
}
function marcarCeldaActiva() {
  document.querySelectorAll(".celda").forEach((c) =>
    c.classList.toggle("activa", c.dataset.dia === diaActual));
}

// ---------- arranque ----------
// Descarga en paralelo todo lo que la página va a leer, para pintar todo de una vez.
async function precargar() {
  const rutas = new Set([RUTA_PROYECTOS, ...PERSONAS.map(rutaMensajes)]);
  for (let i = 0; i < 35; i++) {
    const dia = sumarDias(hoyISO(), -i);
    for (const p of PERSONAS) rutas.add(ruta(dia, p));
  }
  rutas.add(ruta(diaActual, "johann")); rutas.add(ruta(diaActual, "clemente"));
  await Promise.all([...rutas].filter((r) => arbol[r]).map(leerArchivo));
}

let primeraCarga = true;
let refrescando = false;
let introHasta = 0; // mientras dura la animación de entrada no se vuelve a pintar nada
async function refrescar() {
  if (refrescando || Date.now() < introHasta) return;
  refrescando = true;
  try {
    await cargarArbol();
    await precargar();
    await cargarProyectos();
    // De arriba hacia abajo: calendario, día, mensajes.
    await mostrarHistorial();
    await mostrarDia();
    await mostrarProyectos();
    await mostrarMensajes();
  } catch (e) {
    aviso(e.status === 401 || e.status === 404
      ? "No se pudo acceder al repo: revisa el token y el nombre del repo."
      : "Error: " + e.message, 6000);
    if (e.status === 401 || e.status === 404) abrirConfig();
  } finally {
    refrescando = false;
    if (primeraCarga) {
      primeraCarga = false;
      $("#cargando").classList.add("oculto");
      document.documentElement.classList.remove("cargando");
      document.documentElement.classList.add("listo");
      window.scrollTo(0, 0);
      introHasta = Date.now() + 4500;
      $("#app").classList.add("listo");
    }
  }
}

function abrirConfig() {
  $("#config").classList.remove("oculto");
  $("#app").classList.add("oculto");
  $(".menu-proyectos").classList.add("oculto");
  if (cfg) {
    $("#cfg-usuario").value = cfg.usuario;
    $("#cfg-repo").value = cfg.repo;
    $("#cfg-token").value = cfg.token;
  }
}

function iniciar() {
  $("#config").classList.add("oculto");
  $("#app").classList.remove("oculto");
  $(".menu-proyectos").classList.remove("oculto");
  $("#quien").textContent = `Conectado como ${NOMBRES[cfg.usuario]}`;
  if (primeraCarga) $("#cargando").classList.remove("oculto");
  refrescar();
}

// ---------- modo claro / oscuro ----------
function pintarBotonTema() {
  $("#btn-tema").textContent = document.documentElement.dataset.tema === "oscuro" ? "Modo claro" : "Modo oscuro";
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


document.querySelectorAll("form.nuevo").forEach((f) => {
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const texto = f.texto.value.trim();
    if (!texto) return;
    const boton = f.querySelector("button");
    boton.disabled = true;
    const ahora = new Date();
    const hora = `${String(ahora.getHours()).padStart(2, "0")}:${String(ahora.getMinutes()).padStart(2, "0")}`;
    const entrada = { texto, estado: f.estado.value, hora };
    if (f.proyecto.value) entrada.proyecto = f.proyecto.value;
    const ok = await modificar((l) => l.push(entrada), "Añade entrada");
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
