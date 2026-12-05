// Mis clases: las que manda Repasos (título, enlace y subtítulos) y la guía que se crea con IA.
// La guía se guarda en el servidor: volver a leerla no gasta créditos.
export interface Linea {
  t: number;
  texto: string;
}

export interface TemaGuia {
  titulo: string;
  t: number;
  detalle?: string;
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
  estado: EstadoClase;
  lineas: number;
  minutos: number;
  creado: number;
  actualizado: number;
  guia: Guia | null;
  /** Solo llega al pedir la clase completa (`ver`). */
  subtitulos?: Linea[];
}

export const mmss = (t: number) => {
  const s = Math.max(0, Math.round(Number(t) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const seg = s % 60;
  const dos = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${dos(m)}:${dos(seg)}` : `${m}:${dos(seg)}`;
};

export function videoDe(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (host === "youtu.be") return u.pathname.split("/")[1] || null;
    if (/(^|\.)youtube(-nocookie)?\.com$/.test(host)) {
      const v = u.searchParams.get("v");
      if (v) return v;
      return u.pathname.match(/^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{6,20})/)?.[1] ?? null;
    }
  } catch {
    /* no es un enlace */
  }
  return null;
}

/** Enlace que abre el mismo video en ese minuto (null si no es de YouTube). */
export function enlaceTiempo(c: { videoId?: string | null; url?: string | null }, t: number) {
  const id = c.videoId ?? videoDe(c.url);
  return id ? `https://www.youtube.com/watch?v=${id}&t=${Math.max(0, Math.round(t))}s` : null;
}

async function pedir<T>(ruta: string, cuerpo?: unknown, metodo?: string): Promise<T> {
  const res = await fetch(ruta, {
    method: metodo ?? (cuerpo === undefined ? "GET" : "POST"),
    headers: cuerpo === undefined ? undefined : { "content-type": "application/json" },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    cache: "no-store",
  });
  const datos = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((datos as { error?: string })?.error ?? "No se pudo completar la operación.");
  return datos as T;
}

const espera = (ms: number) => new Promise((listo) => setTimeout(listo, ms));

export const clases = {
  listar: () => pedir<Clase[]>("/api/clases"),

  ver: (id: string) => pedir<Clase>(`/api/clases/${id}`),

  vincular: () => pedir<{ codigo: string; vence: number; minutos: number }>("/api/clases/vinculo", {}),

  /** Respaldo: un .vtt pegado o una transcripción con tiempos («[12:40] …»). */
  importar: (id: string, texto: string) => pedir<Clase>(`/api/clases/${id}`, { vtt: texto }, "PUT"),

  guardarGuia: (id: string, guia: Guia) => pedir<Clase>(`/api/clases/${id}`, { guia }, "PUT"),

  /** Pide la guía a la IA y la guarda en la clase. Devuelve la guía ya guardada. */
  async crearGuia(id: string, avisar?: (paso: string) => void): Promise<Guia> {
    avisar?.("Leyendo los subtítulos…");
    const clase = await clases.ver(id);
    if (!clase.subtitulos?.length)
      throw new Error("Esta clase todavía no tiene subtítulos. Impórtalos abajo y vuelve a intentarlo.");

    const job = `g${id.replace(/[^a-zA-Z0-9_-]/g, "")}${Date.now().toString(36)}`.slice(0, 64);
    avisar?.("Buscando los temas…");
    const res = await fetch(`/api/ia/${job}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        tipo: "guia",
        titulo: clase.titulo,
        enlace: clase.url,
        subtitulos: clase.subtitulos,
      }),
    }).catch(() => null);
    if (!res) throw new Error("Sin conexión. Revisa el internet e inténtalo otra vez.");
    const inicio = await res.json().catch(() => null);
    if (!res.ok) throw new Error(String((inicio as { error?: string } | null)?.error ?? "No se pudo empezar la guía."));

    // Mientras la IA trabaja el trabajo queda pendiente en el servidor: se consulta cada pocos segundos.
    const limite = Date.now() + 8 * 60_000;
    while (Date.now() < limite) {
      await espera(3000);
      const r = await fetch(`/api/ia/${job}`, { cache: "no-store" }).catch(() => null);
      if (!r) continue;
      const d = await r.json().catch(() => null);
      if (d?.estado === "listo") {
        avisar?.("Guardando la guía…");
        const bruta = d.resultado as Guia;
        if (!bruta || !Array.isArray(bruta.temas) || !bruta.temas.length)
          throw new Error("La IA devolvió una guía vacía. Inténtalo otra vez.");
        const guardada = await clases.guardarGuia(id, bruta);
        return guardada.guia ?? bruta;
      }
      if (d?.estado === "error") throw new Error(String(d.error ?? "La IA no pudo crear la guía."));
    }
    throw new Error("La guía está tardando más de lo normal. Inténtalo otra vez en un momento.");
  },
};
