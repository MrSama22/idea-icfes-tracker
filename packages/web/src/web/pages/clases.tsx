import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import {
  BookOpen,
  Check,
  ChevronLeft,
  Clock,
  Copy,
  FileUp,
  Loader2,
  LogIn,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Youtube,
} from "lucide-react";
import { Shell, SectionTitle } from "../components/shell";
import { Md } from "../components/md";
import { useAuth } from "../lib/auth";
import { clases as api, enlaceTiempo, mmss, type Clase } from "../lib/clases";
import { useBanco } from "../lib/banco";
import { cn } from "../lib/utils";

function Estado({ c }: { c: Clase }) {
  const etiqueta =
    c.guia ? "Guía guardada" : c.lineas ? "Lista para crear guía" : "Esperando subtítulos";
  const color = c.guia
    ? "bg-foreground text-background"
    : c.lineas
      ? "bg-[#2E7D4F]/15 text-[#1f5c39]"
      : "bg-[#D99A06]/20 text-[#7d5a00]";
  return (
    <span className={cn("shrink-0 rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider", color)}>
      {etiqueta}
    </span>
  );
}

function Guia({ c }: { c: Clase }) {
  if (!c.guia) return null;
  return (
    <div className="mt-3 rounded-lg border border-border bg-background/60 p-3.5">
      {c.guia.resumen && <Md className="text-[15px] text-muted-foreground">{c.guia.resumen}</Md>}
      <ol className="mt-3 space-y-2.5">
        {c.guia.temas.map((t, i) => {
          const href = enlaceTiempo(c, t.t);
          return (
            <li key={i} className="flex gap-3">
              <span className="w-14 shrink-0 pt-0.5 text-right">
                {href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    title={`Abrir el video en ${mmss(t.t)}`}
                    className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent hover:border-accent"
                  >
                    <Clock className="size-3" />
                    {mmss(t.t)}
                  </a>
                ) : (
                  <span className="font-mono text-[11px] text-muted-foreground">{mmss(t.t)}</span>
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-[15px] font-bold leading-snug">{t.titulo}</p>
                {t.detalle && <Md className="mt-0.5 text-sm text-muted-foreground">{t.detalle}</Md>}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
        Guardada · volver a leerla no gasta créditos
      </p>
    </div>
  );
}

export default function ClasesPage() {
  const { cuenta } = useAuth();
  const { banco } = useBanco();
  // Temas del banco: la guía marca cada tema con uno de estos ids para enlazarla en Reforzar.
  const temasBanco = useMemo(
    () => (banco ? Object.values(banco.temas).flat().map((t) => ({ id: t.id, nombre: t.nombre })) : []),
    [banco],
  );
  const [lista, setLista] = useState<Clase[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [codigo, setCodigo] = useState<{ codigo: string; vence: number } | null>(null);
  const [creandoCodigo, setCreandoCodigo] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [trabajando, setTrabajando] = useState<string | null>(null);
  const [paso, setPaso] = useState("");
  const [abierta, setAbierta] = useState<Record<string, boolean>>({});
  const [importando, setImportando] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [guardandoSubs, setGuardandoSubs] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      setLista(await api.listar());
      setError(null);
    } catch (e) {
      setError(String((e as Error).message ?? e));
      setLista([]);
    }
  }, []);

  useEffect(() => {
    if (!cuenta) {
      setLista(null);
      setCodigo(null);
      return;
    }
    void cargar();
  }, [cuenta?.id, cargar]);

  const vincular = async () => {
    setCreandoCodigo(true);
    setError(null);
    try {
      setCodigo(await api.vincular());
      setCopiado(false);
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setCreandoCodigo(false);
    }
  };

  const copiar = async () => {
    if (!codigo) return;
    try {
      await navigator.clipboard.writeText(codigo.codigo);
      setCopiado(true);
    } catch {
      /* el navegador no deja copiar: se puede seleccionar a mano */
    }
  };

  const crearGuia = async (c: Clase) => {
    setTrabajando(c.id);
    setError(null);
    setPaso("Leyendo los subtítulos…");
    try {
      const guia = await api.crearGuia(c.id, temasBanco, setPaso);
      setLista((xs) => (xs ?? []).map((x) => (x.id === c.id ? { ...x, estado: "guia" as const, guia } : x)));
      setAbierta((a) => ({ ...a, [c.id]: true }));
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setTrabajando(null);
      setPaso("");
    }
  };

  const guardarSubs = async (c: Clase) => {
    if (!texto.trim()) {
      setError("Pega el archivo .vtt o la transcripción con marcas como [12:40].");
      return;
    }
    setGuardandoSubs(c.id);
    setError(null);
    try {
      const r = await api.importar(c.id, texto);
      setLista((xs) => (xs ?? []).map((x) => (x.id === c.id ? { ...x, ...r, guia: r.guia ?? x.guia } : x)));
      setImportando(null);
      setTexto("");
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setGuardandoSubs(null);
    }
  };

  return (
    <Shell
      right={
        <Link to="/reforzar" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ChevronLeft className="size-4" /> Reforzar
        </Link>
      }
    >
      <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
        Mis clases<span className="text-accent">.</span>
      </h1>
      <p className="mt-1 max-w-2xl text-muted-foreground">
        Tus clases de Repasos con su enlace y sus subtítulos. Cuando quieras, la IA saca los temas con el minuto
        exacto y te queda la guía guardada para leerla sin gastar créditos. Con la guía, cada tema de «Reforzar»
        te muestra el minuto de tu clase donde lo explican.
      </p>

      {error && (
        <div className="mt-4 rounded-md border-l-4 border-accent bg-accent/5 px-3 py-2 text-sm">{error}</div>
      )}

      {!cuenta ? (
        <div className="mt-6 rounded-xl border-2 border-foreground bg-card p-6">
          <ShieldCheck className="size-7 text-[#2E7D4F]" />
          <h2 className="mt-3 font-display text-2xl font-extrabold">Entra para guardar tus clases</h2>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            Cada clase queda en tu cuenta, con su guía. Sin cuenta no se pueden recibir desde Repasos.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              to="/entrar"
              className="inline-flex h-11 items-center gap-2 rounded-md bg-accent px-4 font-semibold text-accent-foreground"
            >
              <LogIn className="size-4" /> Entrar o crear cuenta
            </Link>
            <Link to="/reforzar" className="inline-flex h-11 items-center rounded-md border border-border px-4 text-sm font-semibold">
              Volver a Reforzar
            </Link>
          </div>
        </div>
      ) : (
        <>
          <section className="mt-6">
            <SectionTitle n="01">Vincular Repasos</SectionTitle>
            <div className="rounded-xl border-2 border-foreground bg-card p-4">
              <p className="text-sm">
                Se vincula una sola vez. La página te da un código temporal para pegar en la opción 4 del programa;
                desde ahí Repasos manda el título, el enlace y los subtítulos de cada clase cuando los consiga. Si
                revisas la misma clase otra vez, se actualiza sin duplicarla.
              </p>
              <p className="mt-1.5 text-xs text-muted-foreground">
                No se envían el video ni tus credenciales de Google: solo el título, el enlace y la transcripción.
              </p>

              {codigo ? (
                <>
                <div className="mt-4 flex flex-col gap-3 rounded-lg border border-dashed border-foreground/40 bg-background/60 p-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                      Pega este código en Repasos → opción 4
                    </p>
                    <p className="mt-1 select-all font-mono text-3xl font-bold tracking-[0.18em] text-accent">
                      {codigo.codigo}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Vence a las{" "}
                      {new Date(codigo.vence).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}. Si se
                      vence, pide otro.
                    </p>
                  </div>
                  <button
                    onClick={() => void copiar()}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-md border-2 border-foreground px-4 font-semibold"
                  >
                    {copiado ? <Check className="size-4 text-[#2E7D4F]" /> : <Copy className="size-4" />}
                    {copiado ? "Copiado" : "Copiar"}
                  </button>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {"¿Venció o no llegó? "}
                  <button
                    onClick={() => void vincular()}
                    disabled={creandoCodigo}
                    className="font-semibold text-foreground underline underline-offset-2 hover:text-accent disabled:opacity-50"
                  >
                    {creandoCodigo ? "Creando el código…" : "Crear otro código"}
                  </button>
                </p>
                </>
              ) : (
                <button
                  onClick={() => void vincular()}
                  disabled={creandoCodigo}
                  className="mt-4 inline-flex h-11 items-center gap-2 rounded-md bg-accent px-4 font-semibold text-accent-foreground disabled:opacity-50"
                >
                  {creandoCodigo ? <Loader2 className="size-4 animate-spin" /> : <Youtube className="size-4" />}
                  {creandoCodigo ? "Creando el código…" : "Crear código temporal"}
                </button>
              )}

              <ol className="mt-4 grid gap-1.5 text-sm text-muted-foreground">
                <li>1. Abre Repasos y elige la opción 4.</li>
                <li>2. Pega el código y confirma.</li>
                <li>3. Usa la opción 2 con tu video y luego la 3 para buscar los subtítulos.</li>
                <li>4. Vuelve aquí: la clase aparece con su estado.</li>
              </ol>
            </div>
          </section>

          <section className="mt-8">
            <SectionTitle
              n="02"
              aside={
                <button
                  onClick={() => void cargar()}
                  className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
                >
                  <RefreshCw className="size-3.5" /> Actualizar
                </button>
              }
            >
              Tus clases
            </SectionTitle>

            {lista === null ? (
              <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Cargando…
              </p>
            ) : lista.length === 0 ? (
              <div className="rounded-xl border-2 border-dashed border-border p-5 text-sm">
                Todavía no hay clases. Vincula Repasos arriba y vuelve a esta página cuando el programa haya mandado
                una.
              </div>
            ) : (
              <ul className="space-y-3">
                {lista.map((c) => (
                  <li key={c.id} className="rounded-xl border-2 border-foreground bg-card p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-display text-lg font-bold leading-snug">{c.titulo}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                          <span>{c.lineas ? `${c.lineas} líneas de subtítulos` : "Sin subtítulos"}</span>
                          {c.minutos > 0 && (
                            <>
                              <span>·</span>
                              <span>{c.minutos} min</span>
                            </>
                          )}
                          {c.guia && (
                            <>
                              <span>·</span>
                              <span>{c.guia.temas.length} temas</span>
                            </>
                          )}
                        </p>
                      </div>
                      <Estado c={c} />
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {c.url && (
                        <a
                          href={c.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-sm font-medium hover:border-foreground"
                        >
                          <Youtube className="size-4 text-accent" /> Abrir en YouTube
                        </a>
                      )}
                      {!c.guia && c.lineas > 0 && (
                        <button
                          onClick={() => void crearGuia(c)}
                          disabled={trabajando === c.id}
                          className="inline-flex h-9 items-center gap-1.5 rounded-md bg-accent px-3 text-sm font-semibold text-accent-foreground disabled:opacity-60"
                        >
                          {trabajando === c.id ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <Sparkles className="size-4" />
                          )}
                          {trabajando === c.id ? paso || "Creando guía…" : "Crear guía"}
                        </button>
                      )}
                      {c.guia && (
                        <button
                          onClick={() => setAbierta((a) => ({ ...a, [c.id]: !a[c.id] }))}
                          className="inline-flex h-9 items-center gap-1.5 rounded-md border-2 border-foreground px-3 text-sm font-semibold"
                        >
                          <BookOpen className="size-4" /> {abierta[c.id] ? "Ocultar guía" : "Ver guía"}
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setImportando((x) => (x === c.id ? null : c.id));
                          setTexto("");
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground"
                      >
                        <FileUp className="size-4" /> Importar subtítulos
                      </button>
                    </div>

                    {trabajando === c.id && (
                      <p className="mt-2 flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                        <Loader2 className="size-3.5 animate-spin" /> {paso} Puede tardar un par de minutos.
                      </p>
                    )}

                    {abierta[c.id] && <Guia c={c} />}

                    {importando === c.id && (
                      <div className="mt-3 rounded-lg border border-dashed border-border bg-background/60 p-3">
                        <p className="text-sm font-semibold">Respaldo: subtítulos a mano</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Si YouTube no le entregó los subtítulos al programa, importa el .vtt/.srt o pega la
                          transcripción con tiempos: «[12:40] texto», «12:40 - texto» o los bloques del .vtt.
                        </p>
                        <label className="mt-2 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-border px-3 text-sm font-medium hover:border-foreground">
                          <FileUp className="size-4" /> Elegir archivo
                          <input
                            type="file"
                            accept=".vtt,.srt,.txt,text/vtt,text/plain"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void f.text().then(setTexto);
                            }}
                          />
                        </label>
                        <textarea
                          value={texto}
                          onChange={(e) => setTexto(e.target.value)}
                          rows={6}
                          placeholder={"00:00:12.000 --> 00:00:16.500\nLa idea principal del texto es…"}
                          className="mt-2 w-full resize-y rounded-md border border-border bg-card p-2 font-mono text-[12px] outline-none focus:border-foreground"
                        />
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button
                            onClick={() => void guardarSubs(c)}
                            disabled={guardandoSubs === c.id}
                            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-accent px-3 text-sm font-semibold text-accent-foreground disabled:opacity-60"
                          >
                            {guardandoSubs === c.id ? (
                              <Loader2 className="size-4 animate-spin" />
                            ) : (
                              <Check className="size-4" />
                            )}
                            Guardar subtítulos
                          </button>
                          <button
                            onClick={() => {
                              setImportando(null);
                              setTexto("");
                            }}
                            className="inline-flex h-9 items-center rounded-md px-3 text-sm text-muted-foreground hover:text-foreground"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </Shell>
  );
}
