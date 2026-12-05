// Mis clases: las que manda Repasos (título, enlace y subtítulos) y la guía que se crea con IA.
// La guía se guarda en el servidor: volver a leerla no gasta créditos.
import { useEffect, useState } from "react";
import { useAuth } from "./auth";

export interface Linea {
  t: number;
  texto: string;
}

export interface TemaGuia {
  titulo: string;
  t: number;
  detalle?: string;
  /** Tema del banco (por ejemplo `mat-proporcion`): lo elige la IA al crear la guía. */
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
  async crearGuia(id: string, temas: { id: string; nombre: string }[] = [], avisar?: (paso: string) => void): Promise<Guia> {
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
        temas,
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

// —— Clases dentro del repaso de temas ——
// La guía marca cada tema con un id del banco; en las guías viejas (sin id) se compara por palabras.

const SIN_TILDE = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const MUY_COMUNES = new Set([
  "para", "como", "con", "los", "las", "del", "que", "por", "una", "uno", "unos", "unas", "sus", "mas",
  "muy", "entre", "sobre", "desde", "hasta", "este", "esta", "estos", "estas", "otro", "otra",
]);

const palabrasClave = (s: string) =>
  SIN_TILDE(s)
    .split(/[^a-z0-9ñ]+/)
    .filter((w) => w.length >= 5 && !MUY_COMUNES.has(w));

const raiz = (w: string) => w.slice(0, 5);

const palabrasDe = (s: string) =>
  SIN_TILDE(s)
    .split(/[^a-z0-9ñ]+/)
    .filter(Boolean);

/** Temas de la guía de una clase que tratan el tema del banco que se está repasando. */
export function temasDeClaseEn(c: Clase, tema: { id: string; nombre: string }): TemaGuia[] {
  const temas = c.guia?.temas ?? [];
  if (!temas.length) return [];
  const directos = temas.filter((t) => t.tema === tema.id);
  if (directos.length) return directos;
  const sinMarca = temas.filter((t) => !t.tema);
  if (!sinMarca.length) return [];
  const nombre = SIN_TILDE(tema.nombre);
  const claves = palabrasClave(tema.nombre).map(raiz);
  return sinMarca.filter((t) => {
    const texto = SIN_TILDE(`${t.titulo} ${t.detalle ?? ""}`);
    if (nombre.length >= 6 && texto.includes(nombre)) return true;
    const dichas = palabrasDe(`${t.titulo} ${t.detalle ?? ""}`);
    return claves.some((k) => dichas.some((w) => w.startsWith(k)));
  });
}

export interface ClaseEnTema {
  clase: Clase;
  temas: TemaGuia[];
}

/** Clases de la cuenta que hablan de este tema (con el minuto de cada una). */
export function useClasesDelTema(tema: { id: string; nombre: string } | null): ClaseEnTema[] {
  const { cuenta } = useAuth();
  const [lista, setLista] = useState<ClaseEnTema[]>([]);
  const id = tema?.id ?? "";
  const nombre = tema?.nombre ?? "";

  useEffect(() => {
    if (!cuenta || !id) {
      setLista([]);
      return;
    }
    let cancelado = false;
    clases
      .listar()
      .then((xs) => {
        if (cancelado) return;
        setLista(
          xs
            .map((c) => ({ clase: c, temas: temasDeClaseEn(c, { id, nombre }) }))
            .filter((x) => x.temas.length > 0),
        );
      })
      .catch(() => {
        if (!cancelado) setLista([]);
      });
    return () => {
      cancelado = true;
    };
  }, [cuenta?.id, id, nombre]);

  return lista;
}
