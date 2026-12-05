// Los subtítulos de Repasos pueden llegar de varias formas: un .vtt/.srt completo, una
// transcripción con marcas de tiempo o una lista de segmentos. Todo se guarda igual: [{ t, texto }].

export interface Linea {
  /** Segundo en que empieza la línea. */
  t: number;
  texto: string;
}

const MAX_LINEAS = 8000;
const MAX_TEXTO = 500_000; // caracteres en total, para no guardar una clase entera de más de una hora sin control

/** «1:02:03,500», «12:34», «00:12:34.200» o «734.5» → segundos. */
export function leerTiempo(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
  const t = String(v ?? "").trim().replace(",", ".");
  if (!t) return null;
  const hms = t.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/);
  if (hms) {
    const h = Number(hms[1] ?? 0);
    const m = Number(hms[2]);
    const s = Number(hms[3]);
    if (m > 59 || s >= 60) return null;
    return Math.floor(h * 3600 + m * 60 + s);
  }
  if (/^\d+(?:\.\d+)?$/.test(t)) return Math.floor(Number(t));
  return null;
}

/** 760 → «12:40»; 3725 → «1:02:05». */
export function mmss(t: number) {
  const s = Math.max(0, Math.round(Number(t) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const seg = s % 60;
  const dos = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${dos(m)}:${dos(seg)}` : `${m}:${dos(seg)}`;
}

/** Quita etiquetas y entidades que traen los subtítulos de YouTube. */
function limpiar(s: string) {
  return String(s ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\{\\[^}]*\}/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function depurar(lineas: Linea[]): Linea[] {
  const salida: Linea[] = [];
  let total = 0;
  for (const l of lineas) {
    const texto = limpiar(l.texto).slice(0, 1200);
    if (!texto) continue;
    const previa = salida[salida.length - 1];
    if (previa && previa.t === Math.floor(Number(l.t) || 0) && previa.texto === texto) continue;
    if (salida.length >= MAX_LINEAS || total > MAX_TEXTO) break;
    total += texto.length;
    salida.push({ t: Math.max(0, Math.floor(Number(l.t) || 0)), texto });
  }
  salida.sort((a, b) => a.t - b.t);
  return salida;
}

/**
 * Texto plano: bloques .vtt/.srt (con «-->») o renglones que empiezan por su tiempo
 * («[12:40] …», «12:40 - …»). Un texto sin ninguna marca de tiempo devuelve [].
 */
export function desdeTexto(texto: string): Linea[] {
  const bruto = String(texto ?? "").replace(/\r\n?/g, "\n").replace(/^\uFEFF/, "");
  if (!bruto.trim()) return [];
  const renglones = bruto.split("\n");
  const salida: Linea[] = [];

  if (bruto.includes("-->")) {
    let actual: { t: number; partes: string[] } | null = null;
    const cerrar = () => {
      if (actual) salida.push({ t: actual.t, texto: actual.partes.join(" ") });
      actual = null;
    };
    for (const renglon of renglones) {
      const marca = renglon.match(/(\d{1,2}:\d{2}(?::\d{2})?[.,]?\d*)\s*-->/);
      if (marca) {
        cerrar();
        const t = leerTiempo(marca[1]);
        if (t != null) actual = { t, partes: [] };
        continue;
      }
      const limpio = renglon.trim();
      if (!limpio) {
        cerrar();
        continue;
      }
      if (!actual) continue; // cabecera: WEBVTT, NOTE, Kind:, Language:…
      if (/^(WEBVTT|NOTE|STYLE|REGION|Kind:|Language:)/i.test(limpio)) continue;
      if (/^\d+$/.test(limpio) && !actual.partes.length) continue; // número de bloque del .srt
      actual.partes.push(limpio);
    }
    cerrar();
  } else {
    const prefijo = /^\s*[[(]?((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d+)?)[\])]?\s*(?:[-–—:·|]\s*)?(.*)$/;
    for (const renglon of renglones) {
      const m = renglon.match(prefijo);
      if (!m || !m[2].trim()) continue;
      const t = leerTiempo(m[1]);
      if (t == null) continue;
      salida.push({ t, texto: m[2] });
    }
  }

  return depurar(salida);
}

/** Cualquier forma que mande Repasos o que pegue el estudiante. */
export function normalizar(entrada: unknown): Linea[] {
  if (entrada == null) return [];

  if (typeof entrada === "string") {
    const texto = entrada.trim();
    if (!texto) return [];
    // Hay programas que mandan el JSON como texto.
    if (/^[[{]/.test(texto)) {
      try {
        return normalizar(JSON.parse(texto));
      } catch {
        /* sigue como texto normal */
      }
    }
    return desdeTexto(texto);
  }

  if (Array.isArray(entrada)) {
    const lineas: Linea[] = [];
    for (const x of entrada) {
      if (Array.isArray(x)) {
        const t = leerTiempo(x[0]);
        if (t != null) lineas.push({ t, texto: String(x[1] ?? "") });
        continue;
      }
      if (!x || typeof x !== "object") continue;
      const o = x as Record<string, unknown>;
      if (typeof o.tStartMs === "number") {
        // Formato json3 de YouTube.
        const segs = Array.isArray(o.segs) ? o.segs : [];
        lineas.push({ t: Math.floor(o.tStartMs / 1000), texto: segs.map((s: any) => String(s?.utf8 ?? "")).join("") });
        continue;
      }
      const t = leerTiempo(
        o.t ?? o.inicio ?? o.start ?? o.startTime ?? o.time ?? o.desde ?? o.segundos ?? o.seconds ?? o.from,
      );
      if (t == null) continue;
      const texto = o.texto ?? o.text ?? o.subtitulo ?? o.linea ?? o.caption ?? o.content ?? o.value ?? "";
      lineas.push({ t, texto: String(texto) });
    }
    return depurar(lineas);
  }

  if (typeof entrada === "object") {
    const o = entrada as Record<string, unknown>;
    const lista = o.eventos ?? o.events ?? o.lineas ?? o.lines ?? o.subtitulos ?? o.subtitles;
    if (lista) return normalizar(lista);
  }

  return [];
}
