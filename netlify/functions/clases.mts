// Netlify Function: clases de Repasos de cada cuenta y sus guías de estudio.
import type { Config, Context } from "@netlify/functions";
import { almacenBlobs } from "../shared/almacen-blobs.ts";
import { manejarClases } from "../shared/api-clases.ts";

export default async (req: Request, context: Context) => {
  const ruta = new URL(req.url).pathname.replace(/\/+$/, "");
  const accion = context.params.accion ?? ruta.replace(/^\/api\/clases\/?/, "");
  return manejarClases(req, { almacen: almacenBlobs(), accion: String(accion) });
};

export const config: Config = {
  path: ["/api/clases", "/api/clases/:accion"],
  method: ["GET", "POST", "PUT"],
};
