// Mis clases: Repasos manda el título, el enlace y los subtítulos de cada clase; aquí se guardan
// por cuenta y la guía de estudio se crea solo cuando el estudiante la pide.
// POST /api/clases/vinculo   → código temporal para conectar Repasos (hace falta la cuenta)
// POST /api/clases | /enviar → alta o actualización (con el código, o con la cuenta para importar)
// GET  /api/clases           → índice de mis clases
// GET  /api/clases/:id       → una clase con sus subtítulos
// PUT  /api/clases/:id       → guardar la guía o reemplazar los subtítulos
import type { Almacen } from "./almacen.ts";
import { sesionDe } from "./auth.ts";
import { error, json } from "./respuesta.ts";
import { leerTiempo, normalizar as normalizarSubtitulos, type Linea } from "./subtitulos.ts";

const MAX_CUERPO = 6_000_000;
const MAX_TITULO = 200;
const MAX_CLASES = 200;
const VIGENCIA_CODIGO = 30 * 60_000;
const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sin 0/O ni 1/I
const ID_VALIDO = /^[a-z0-9][a-z0-9_-]{5,47}$/;
const CODIGO_VALIDO = /^[A-Z0-9]{6,12}$/;

export interface TemaGuia {
  titulo: string;
  t: number;
  detalle?: string;
  /** Tema del banco (por ejemplo `mat-proporcion`) para enlazarlo en Reforzar. */
  tema?: string;
}

export interface Guia {
  resumen?: string;
  temas: TemaGuia[];
  creado: number;
}

export type EstadoClase = "esperando" | "lista" | "guia";

export interface Clase {
  id: string;
  titulo: string;
  url: string | null;
  videoId: string | null;
  subtitulos: Linea[];
  guia: Guia | null;
  creado: number;
  actualizado: number;
}

export interface ResumenClase {
  id: string;
  titulo: string;
  url: string | null;
  videoId: string | null;
  estado: EstadoClase;
  lineas: number;
  minutos: number;
  creado: number;
  actualizado: number;
  guia: Guia | null;
}

const indice = (uid: string) => `l/${uid}/_indice`;
const claveDe = (uid: string, id: string) => `l/${uid}/${id}`;

const cuerpo = async (req: Request): Promise<any> => {
  try {
    return await req.json();
  } catch {
    return null;
  }
};

function limpiar(v: unknown, max = MAX_TITULO) {
  return String(v ?? "")
    .replace(/[\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** Solo enlaces http(s): un MP4 local del programa no sirve como enlace público. */
function enlace(v: unknown): string | null {
  const t = String(v ?? "").trim();
  return /^https?:\/\/\S+$/i.test(t) ? t.slice(0, 800) : null;
}

/** El id del video de YouTube, si el enlace lo es. */
export function videoDe(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const bueno = (x: string | null | undefined) => (x && /^[A-Za-z0-9_-]{6,20}$/.test(x) ? x : null);
  const host = u.hostname.replace(/^www\./, "");
  if (host === "youtu.be") return bueno(u.pathname.split("/")[1]);
  if (/(^|\.)youtube(-nocookie)?\.com$/.test(host) || host === "music.youtube.com") {
    const v = bueno(u.searchParams.get("v"));
    if (v) return v;
    const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{6,20})/);
    return m ? bueno(m[1]) : null;
  }
  return null;
}

function huella(...partes: (string | null | undefined)[]) {
  const s = partes.filter(Boolean).join("|").toLowerCase().trim();
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

const comparable = (s: string) =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function resumir(c: Clase): ResumenClase {
  const ultima = c.subtitulos.length ? c.subtitulos[c.subtitulos.length - 1].t : 0;
  return {
    id: c.id,
    titulo: c.titulo,
    url: c.url,
    videoId: c.videoId,
    estado: c.guia ? "guia" : c.subtitulos.length ? "lista" : "esperando",
    lineas: c.subtitulos.length,
    minutos: Math.max(0, Math.round(ultima / 60)),
    creado: c.creado,
    actualizado: c.actualizado,
    guia: c.guia,
  };
}

async function leerIndice(a: Almacen, uid: string): Promise<ResumenClase[]> {
  return (await a.get<ResumenClase[]>(indice(uid))) ?? [];
}

async function guardarEnIndice(a: Almacen, uid: string, r: ResumenClase) {
  const previo = await leerIndice(a, uid);
  const lista = [...previo.filter((x) => x.id !== r.id), r].sort((x, y) => y.actualizado - x.actualizado);
  await a.set(indice(uid), lista);
}

/** Una guía de la IA, sin campos raros ni tiempos inventados que no se puedan abrir. */
function limpiarGuia(v: unknown): Guia | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, any>;
  const temas: TemaGuia[] = [];
  for (const x of Array.isArray(r.temas) ? r.temas : Array.isArray(r.topicos) ? r.topicos : []) {
    const titulo = limpiar(x?.titulo ?? x?.tema ?? x?.title, 160);
    const t = leerTiempo(x?.t ?? x?.inicio ?? x?.start ?? x?.segundos ?? x?.time);
    if (!titulo || t == null) continue;
    const detalle = limpiar(x?.detalle ?? x?.explicacion ?? x?.summary ?? x?.detail, 1200);
    const tema = String(x?.tema ?? x?.temaId ?? "").trim().toLowerCase();
    temas.push({
      titulo,
      t,
      detalle: detalle || undefined,
      tema: /^[a-z]{3}-[a-z0-9-]{1,60}$/.test(tema) ? tema : undefined,
    });
    if (temas.length >= 60) break;
  }
  if (!temas.length) return null;
  const resumen = limpiar(r.resumen ?? r.summary, 1200);
  return { resumen: resumen || undefined, temas, creado: Date.now() };
}

async function nuevoCodigo(a: Almacen, uid: string) {
  for (let i = 0; i < 6; i++) {
    const codigo = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => ALFABETO[b % ALFABETO.length]).join("");
    if (await a.get(`v/${codigo}`)) continue;
    const vence = Date.now() + VIGENCIA_CODIGO;
    await a.set(`v/${codigo}`, { uid, vence });
    return { codigo, vence, minutos: VIGENCIA_CODIGO / 60_000 };
  }
  throw new Error("No se pudo crear el código. Inténtalo otra vez.");
}

/** Repasos (o la página, con la cuenta) manda la clase: se crea o se actualiza la misma. */
async function recibir(req: Request, a: Almacen, usuario: { id: string } | null) {
  if (req.method !== "POST") return error("Método no permitido", 405);
  const texto = await req.text();
  if (texto.length > MAX_CUERPO) return error("Los subtítulos son demasiado grandes. Manda una clase a la vez.", 413);
  let d: any;
  try {
    d = JSON.parse(texto);
  } catch {
    return error("Datos inválidos.");
  }
  if (!d || typeof d !== "object") return error("Datos inválidos.");

  let uid = usuario?.id ?? null;
  if (!uid) {
    const codigo = String(d.codigo ?? d.code ?? d.vinculo ?? "").trim().toUpperCase();
    if (!CODIGO_VALIDO.test(codigo)) return error("Falta el código de vínculo. Cópialo de «Mis clases».", 401);
    const v = await a.get<{ uid?: string; vence: number }>(`v/${codigo}`);
    if (!v || Number(v.vence) < Date.now())
      return error("Ese código no sirve o ya venció. Pide uno nuevo en «Mis clases».", 403);
    if (!v.uid) return error("Ese código no está asociado a ninguna cuenta.", 403);
    uid = v.uid;
  }

  const titulo = limpiar(d.titulo ?? d.title ?? d.nombre ?? d.name);
  const url = enlace(d.enlace ?? d.url ?? d.link ?? d.videoUrl ?? d.src);
  const declarado = String(d.videoId ?? d.youtube_id ?? d.youtubeId ?? "").trim();
  const videoId = (declarado && /^[A-Za-z0-9_-]{6,20}$/.test(declarado) ? declarado : null) ?? (url ? videoDe(url) : null);
  const subtitulos = normalizarSubtitulos(
    d.subtitulos ?? d.subtitles ?? d.captions ?? d.transcripcion ?? d.transcript ?? d.vtt ?? d.texto ?? d.lineas,
  );
  if (!titulo && !url) return error("Hace falta el título o el enlace de la clase.");

  const previo = await leerIndice(a, uid);
  const ya = previo.find(
    (x) =>
      (videoId && x.videoId === videoId) ||
      (url && x.url === url) ||
      (titulo && comparable(x.titulo) === comparable(titulo)),
  );
  if (!ya && previo.length >= MAX_CLASES)
    return error(`Ya tienes ${MAX_CLASES} clases guardadas. Borra alguna para añadir otra.`, 413);

  const guardada = ya ? await a.get<Clase>(claveDe(uid, ya.id)) : null;
  const id = ya?.id ?? (videoId ? `yt_${videoId.toLowerCase()}` : `cl_${huella(url, titulo)}`);
  const ahora = Date.now();
  const clase: Clase = {
    id,
    titulo: titulo || guardada?.titulo || "Clase sin título",
    url: url ?? guardada?.url ?? null,
    videoId: videoId ?? guardada?.videoId ?? null,
    subtitulos: subtitulos.length ? subtitulos : guardada?.subtitulos ?? [],
    guia: guardada?.guia ?? null,
    creado: guardada?.creado ?? ahora,
    actualizado: ahora,
  };
  await a.set(claveDe(uid, id), clase);
  const r = resumir(clase);
  await guardarEnIndice(a, uid, r);
  return json({ ok: true, ...r });
}

async function actualizar(req: Request, a: Almacen, uid: string, c: Clase) {
  const d = await cuerpo(req);
  if (!d || typeof d !== "object") return error("Datos inválidos.");
  const nueva: Clase = { ...c };

  const entrada = d.vtt ?? d.texto ?? d.subtitulos ?? d.subtitles;
  if (entrada !== undefined) {
    const lineas = normalizarSubtitulos(entrada);
    if (!lineas.length)
      return error("No encontré los tiempos. Pega un .vtt o una transcripción con marcas como [12:40].");
    nueva.subtitulos = lineas;
  }
  if (d.titulo !== undefined || d.title !== undefined) {
    const t = limpiar(d.titulo ?? d.title);
    if (t) nueva.titulo = t;
  }
  if (d.guia !== undefined) {
    const g = limpiarGuia(d.guia);
    if (!g) return error("La guía llegó sin temas con tiempo.");
    nueva.guia = g;
  }
  nueva.actualizado = Date.now();
  await a.set(claveDe(uid, c.id), nueva);
  const r = resumir(nueva);
  await guardarEnIndice(a, uid, r);
  return json(r);
}

export async function manejarClases(
  req: Request,
  opciones: { almacen: Almacen; accion?: string | null },
): Promise<Response> {
  const a = opciones.almacen;
  const accion = String(opciones.accion ?? "").replace(/^\/+|\/+$/g, "");

  try {
    const usuario = await sesionDe(a, req);

    if (accion === "vinculo") {
      if (req.method !== "POST") return error("Método no permitido", 405);
      if (!usuario) return error("Entra a tu cuenta para vincular Repasos.", 401);
      return json(await nuevoCodigo(a, usuario.id));
    }

    if (accion === "enviar" || (accion === "" && req.method === "POST")) return await recibir(req, a, usuario);

    if (accion === "") {
      if (req.method !== "GET") return error("Método no permitido", 405);
      if (!usuario) return error("Entra a tu cuenta para ver tus clases.", 401);
      return json(await leerIndice(a, usuario.id));
    }

    if (!ID_VALIDO.test(accion)) return error("Clase inválida.");
    if (!usuario) return error("Entra a tu cuenta para abrir esa clase.", 401);
    const c = await a.get<Clase>(claveDe(usuario.id, accion));
    if (!c) return error("Esa clase no está en tu cuenta.", 404);
    if (req.method === "GET") return json(c);
    if (req.method === "PUT") return await actualizar(req, a, usuario.id, c);
    return error("Método no permitido", 405);
  } catch (e) {
    return error(e instanceof Error ? e.message : "Algo salió mal.");
  }
}
