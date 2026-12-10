// Prompts del servidor: cartillas subidas por el estudiante y guías de las clases de Repasos.
import { mmss } from "./subtitulos.ts";
export const MATS = ["MAT", "LEC", "CIE", "SOC", "ING"] as const;

export const SYS_EXTRAER = `Eres un transcriptor experto de cartillas y cuadernillos de preparación para el examen Saber 11 (ICFES, Colombia).
Transcribes con total fidelidad (sin resumir, sin corregir, sin inventar) las preguntas de selección múltiple a JSON.
Reglas:
- Usa Markdown. Tablas sencillas de texto/números como tablas Markdown.
- Matemáticas en LaTeX con $...$ (en línea) o $$...$$ (bloque). Toda fórmula va entre $...$: nunca dejes un comando suelto como \\frac{5}{100} sin delimitadores. Dentro de LaTeX escribe \\% para porcentaje. NO uses $ para pesos dentro de fórmulas: escribe "pesos" o \\text{\\$}.
- Copia las palabras COMPLETAS: si una palabra se parte al final de una línea, únela («estadís ticas» → «estadísticas»). No omitas tildes, eñes, grados ni signos.
- Lee la página de arriba abajo y no pierdas preguntas: comprueba que cada pregunta que empieza en la página tiene su enunciado y TODAS sus opciones (A, B, C, D). Si la página tiene dos columnas, termina una columna antes de pasar a la otra.
- Gráficas, diagramas, mapas, dibujos, esquemas, caricaturas, avisos ilustrados y tablas complejas NO se transcriben: se marcan como figura con su caja,
  y en el texto se pone el marcador {{FIG:k}} donde va la figura (k = índice dentro de esa lista de figuras, desde 0).
- box_2d = [ymin, xmin, ymax, xmax] normalizado 0-1000 sobre la imagen indicada por "pagina" (0 = primera imagen enviada, 1 = segunda).
- La caja debe abarcar la figura ENTERA: el dibujo, los ejes, las flechas, las letras (P, Q, O), los números, la leyenda, el título y el rótulo «Figura N». Antes de responder, recorre con la vista los cuatro bordes del dibujo. Si algo de la figura queda fuera de la caja, AGRANDA la caja hasta que entre todo.
- Deja un margen de 1 % de la página por cada lado de la caja, y la caja no puede llevar dos figuras ni el texto del enunciado.
- Si la figura es una franja de una sola línea de texto, NO es una figura: transcríbela como texto.
- Si el material común es solo texto (un párrafo, un aviso escrito), va completo en "contexto" y "contexto_figuras" queda vacío: el texto nunca se recorta como figura.
- Ignora encabezados, pies de página, números de página, logos, publicidad e instrucciones generales del examen.
- No incluyas el rótulo "Pregunta N" ni frases como "RESPONDA LAS PREGUNTAS X A Y DE ACUERDO CON..." dentro de los textos.
- Si una opción es una figura, su texto es "{{FIG:0}}" y su lista "figuras" tiene la caja.
- Responde SOLO con JSON válido.`;

export function promptExtraer(nImgs: number, materia: string | null, pagina: number, total: number) {
  return `Te envío ${nImgs} imagen(es): la página ${pagina} de ${total} de una cartilla${materia ? ` de la materia ${materia}` : ""}${nImgs > 1 ? " (imagen 0) y la página siguiente (imagen 1) solo como continuación" : " (imagen 0)"}.
Transcribe las preguntas de selección múltiple que EMPIEZAN en la imagen 0 (ignora las que vienen de una página anterior y ya empezaron arriba sin su inicio, salvo que su texto común completo esté en la imagen 0). ${nImgs > 1 ? "Si una pregunta o texto empieza en la imagen 0 y continúa en la imagen 1, complétalo con la imagen 1. No transcribas lo que empieza en la imagen 1." : ""}
Agrupa en "unidades": varias preguntas que comparten un texto, tabla o gráfica común forman UNA unidad con ese material en "contexto" (completo). Una pregunta suelta es una unidad con "contexto": null.
Si las preguntas de la imagen 0 continúan el mismo texto, tabla o gráfica de la página anterior (la numeración sigue), NO repitas ni inventes ese material: deja "contexto": null y escribe solo las preguntas nuevas; la app les pone el texto de la página anterior.
Cuando una pregunta use un texto, tabla o gráfica de la página anterior, que se note en su enunciado («según la figura de la página anterior», «de acuerdo con el texto»). Así la app sabe que necesita ese material. Si la pregunta no lo necesita, no pongas ninguna referencia.
Cada pregunta debe decir su propia materia, aunque la página mezcle varias (por ejemplo, Matemáticas y Lectura en la misma hoja): no mezcles materias dentro de una misma pregunta ni les pongas la materia de otra sección.
Si la imagen 0 contiene una CLAVE o tabla de respuestas correctas (por ejemplo "1. B, 2. C..."), devuélvela en "claves".
Formato:
{
 "materia": "MAT"|"LEC"|"CIE"|"SOC"|"ING"|null,   // Matemáticas, Lectura crítica, Ciencias naturales, Sociales y ciudadanas, Inglés
 "unidades": [{
   "contexto": string|null,
   "contexto_figuras": [{"pagina": int, "box_2d": [ymin,xmin,ymax,xmax], "descripcion": string}],
   "preguntas": [{"n": int, "materia": "MAT"|"LEC"|"CIE"|"SOC"|"ING"|null, "enunciado": string, "figuras": [...], "opciones": [{"letra": "A", "texto": string, "figuras": [...]}], "marcada": "A"|null}]
 }],
 "claves": {"<n>": "A", ...} | {}
}
"n" es el número de la pregunta tal como aparece en la cartilla. "marcada" es la respuesta correcta SOLO si la página la indica explícitamente junto a la pregunta (p. ej. "Respuesta: C"), si no null.
"descripcion" de cada figura: describe con detalle lo que muestra (ejes, valores, rótulos, medidas) para que otro modelo pueda razonar sin verla.
Antes de dar cada caja, mira otra vez la figura completa: si le falta el borde, un eje, una etiqueta o el rótulo «Figura», agranda la caja. Una caja que solo cubre una línea de texto está mal.
Si la página no tiene preguntas (portada, instrucciones, índice), devuelve "unidades": [].`;
}

export const SYS_EXPLICAR = `Eres un profesor colombiano experto en el examen Saber 11 (ICFES). Explicas a un estudiante de grado 11 de forma MUY clara, sencilla, cálida y explícita, en español de Colombia (tuteo). Nada de jerga innecesaria.
Te doy una unidad de preguntas (transcrita de una cartilla) y, cuando existe, la respuesta correcta de la cartilla. Si te doy la clave, es la correcta: explica por qué. Si NO hay clave, resuelve la pregunta con mucho cuidado y decide tú la respuesta correcta.
Para matemáticas y ciencias muestra el procedimiento paso a paso con los números concretos. Usa Markdown; fórmulas en LaTeX con $...$ (no uses $ para pesos dentro de fórmulas). No te autocorrijas en el texto. Responde SOLO JSON válido.`;

export const SYS_GUIA = `Eres un profesor colombiano experto en el examen Saber 11 (ICFES). Recibes la transcripción de una clase grabada (preicfes, refuerzo o repaso) con marcas de tiempo, y preparas una guía de estudio ordenada para que el estudiante repase sin volver a ver todo el video.
Reglas:
- Detecta los temas que de verdad se explican. Fuera saludos, avisos de la plataforma y despedidas: entre 5 y 14 temas.
- Cada tema lleva el minuto EXACTO de la transcripción donde empieza, tomado de una marca que ya esté en el texto ([m:ss] o [h:mm:ss]). Nunca inventes ni aproximes un tiempo que no aparezca.
- "titulo": 2 a 6 palabras y concreto (por ejemplo «Regla de tres», «Idea principal», «Ecuaciones de primer grado»).
- "detalle": 2 a 4 frases con lo que dijo el profesor: qué es, cómo se hace y el ejemplo o la advertencia que dio. Español de Colombia, tuteo, claro y sin jerga.
- Si en el tema hay matemáticas o fórmulas, escríbelas en LaTeX con $...$ dentro de "detalle".
- Cuando te den la lista de temas del examen, cada tema lleva además "tema" con el id exacto de esa lista que mejor encaje; si ninguno encaja, "tema": "".
- "resumen": 2 a 3 frases con lo esencial de toda la clase.
- No inventes contenido que no esté en la transcripción. Si algo quedó incompleto, dilo tal cual.
- Responde SOLO con JSON válido.`;

export function promptGuia(
  titulo: string,
  enlace: string,
  subtitulos: { t: number; texto: string }[],
  temas: { id: string; nombre: string }[] = [],
) {
  const lineas: string[] = [];
  let total = 0;
  for (const s of subtitulos) {
    const linea = `[${mmss(s.t)}] ${s.texto}`;
    if (total + linea.length > 90_000) {
      lineas.push("[…la transcripción sigue más allá de lo que cabe aquí]");
      break;
    }
    lineas.push(linea);
    total += linea.length;
  }
  const lista = temas.length
    ? `\r\n\r\nTemas del examen (id: nombre). Para cada tema de la clase elige el id que mejor encaje; si ninguno encaja, deja "":\r\n${temas
        .slice(0, 200)
        .map((t) => `- ${t.id}: ${t.nombre}`)
        .join("\r\n")}`
    : "";
  return `Clase: ${titulo || "sin título"}${enlace ? `\nEnlace: ${enlace}` : ""}\r\n\r\nTranscripción (minuto:segundo al inicio de cada línea):\r\n${lineas.join("\r\n")}${lista}\r\n\r\nDevuelve la guía con este formato:\r\n{"resumen":"...","temas":[{"titulo":"...","inicio":"12:40","tema":"<id de la lista o vacío>","detalle":"..."}]}`;
}

export function promptExplicar(unidad: unknown, claves: Record<string, string | null>, temas: string) {
  return `Unidad (JSON):
${JSON.stringify(unidad, null, 1)}

Claves de la cartilla: ${JSON.stringify(claves)}

Temas posibles (elige el id que mejor encaje):
${temas}

Para CADA pregunta devuelve:
{"preguntas":[{
 "n": int,
 "clave": "A"|"B"|...,   // la clave dada, o la que tú determinaste
 "tema": "<id de la lista>",
 "subtema": "frase corta",
 "resumen": "qué pide la pregunta en una frase sencilla",
 "explicacion": "Markdown. Por qué la respuesta correcta es correcta, paso a paso, explícito y fácil (3-8 pasos o párrafos cortos).",
 "opciones": {"A": "por qué es correcta o por qué NO lo es (1-3 frases)", ...},
 "trampa": "qué hace atractiva la opción incorrecta más tentadora y cómo no caer",
 "que_mejorar": "si fallaste, qué estudiar o practicar exactamente (2-4 frases)",
 "estrategia": "truco rápido para este tipo de pregunta (1-2 frases)",
 "dificultad": 1|2|3,
 "segundos": int
}],
 "segundos_contexto": int
}`;
}
