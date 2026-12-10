// Los modelos a veces escriben LaTeX sin los delimitadores $…$ ("800.000 \left(\frac{5}{100}\right)^n").
// Aquí se detectan esos comandos sueltos y se encierran en $…$ para que KaTeX los dibuje.

const LETRA = /[A-Za-zÁÉÍÓÚÜáéíóúüÑñ]/;
const OPERADOR = /[=+\-*/<>×÷·^_]/;

/** Posición donde termina la fórmula que empieza en `i` (índice del primer comando LaTeX). */
function finDeMath(t: string, i: number) {
  let llaves = 0;
  let parens = 0;
  let corchetes = 0;
  for (let j = i; j < t.length; j++) {
    const c = t[j];
    if (c === "\\") {
      const m = /^\\([a-zA-Z]+)/.exec(t.slice(j, j + 24));
      j += m ? m[0].length - 1 : 1; // un comando entero, o el carácter escapado
      continue;
    }
    if (c === "{") llaves++;
    else if (c === "(") parens++;
    else if (c === "[") corchetes++;
    else if (c === "}" || c === ")" || c === "]") {
      if (c === "}" && llaves === 0) return j;
      if (c === ")" && parens === 0) return j;
      if (c === "]" && corchetes === 0) return j;
      if (c === "}") llaves--;
      else if (c === ")") parens--;
      else corchetes--;
    }
    if (llaves || parens || corchetes) continue;
    if (/\s/.test(c)) continue;

    // ¿la fórmula sigue después de este carácter?
    const resto = t.slice(j + 1);
    const sig = resto[0];
    if (sig === undefined) return j + 1;
    if (!/\s/.test(sig)) {
      if (/([.,])(?=[0-9])/.test(sig + (resto[1] ?? ""))) continue; // decimal pegado
      if (/[0-9A-Za-z{}()\[\]^_+\-*/=<>|!·×÷%]/.test(sig)) continue;
      return j + 1;
    }
    // separada por espacio: solo sigue si viene un operador suelto, más LaTeX o un número tras un operador
    const palabra = (/^\s+(\S+)/.exec(resto)?.[1] ?? "").replace(/[).,;:!?»"']+$/, "");
    if (/^[=+\-*/<>×÷·^_]$/.test(palabra) || /^\\[a-zA-Z]+/.test(palabra)) continue;
    if (/^[=+\-*/<>×÷·]$/.test(c) && /^([0-9]+([.,][0-9]+)?|[A-Za-z])$/.test(palabra)) continue;
    // notación científica tras un operador ("= 10^{-2}")
    if (/^[=+\-*/<>×÷·]$/.test(c) && /^[0-9][0-9.,]*[\^_\{]/.test(palabra)) continue;
    return j + 1;
  }
  return t.length;
}

/** Posición donde empieza la fórmula: se come también el número u operador que la precede (800.000, 2x, =). */
function inicioDeMath(t: string, i: number) {
  let j = i;
  for (;;) {
    let k = j;
    while (k > 0 && (t[k - 1] === " " || t[k - 1] === "\t")) k--;
    if (k === 0 || t[k - 1] === "\n") break;
    const antes = t[k - 1];
    if (/[0-9.,]/.test(antes)) {
      let m = k;
      while (m > 0 && /[0-9.,]/.test(t[m - 1])) m--;
      // pegado a una palabra ("pregunta5") no es una cifra de la fórmula
      if (m > 0 && (LETRA.test(t[m - 1]) || /[0-9]/.test(t[m - 1]))) break;
      j = m;
      continue;
    }
    if (OPERADOR.test(antes) || antes === "(") {
      // una viñeta de lista ("- \\frac{…}") no es parte de la fórmula
      if ((antes === "-" || antes === "*") && (k === 1 || t[k - 2] === "\n" || /\n\s*$/.test(t.slice(0, k - 1)))) break;
      j = k - 1;
      continue;
    }
    if (LETRA.test(antes)) {
      let m = k;
      while (m > 0 && LETRA.test(t[m - 1])) m--;
      const suelta = t.slice(m, k).toLowerCase();
      // una variable suelta (x, n, m…) sí; una palabra ("costo") o un "y" de enlace no
      if (k - m === 1 && !["y", "o", "a", "e", "u"].includes(suelta)) {
        j = m;
        continue;
      }
    }
    break;
  }
  return j;
}

/** ¿El texto (sin los comandos LaTeX ni sus argumentos) es una fórmula y no una frase? */
function pareceFormula(t: string) {
  let limpio = "";
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === "\\" && /[a-zA-Z]/.test(t[i + 1] ?? "")) {
      const m = /^\\[a-zA-Z]+/.exec(t.slice(i))![0];
      i += m.length - 1;
      while (t[i + 1] === "{") {
        let nivel = 0;
        let j = i + 1;
        for (; j < t.length; j++) {
          if (t[j] === "{") nivel++;
          else if (t[j] === "}" && --nivel === 0) break;
        }
        i = j;
      }
      continue;
    }
    if (c === "{" || c === "}") continue;
    limpio += c;
  }
  // una palabra de tres letras o más fuera de \text{…} delata prosa, no una fórmula
  return !/[A-Za-zÁÉÍÓÚÜáéíóúüÑñ]{3,}/.test(limpio);
}

/** Índice siguiente al «)» que cierra el «(» en `abre`, o -1 si no cierra en la misma línea. */
function cierreParentesis(t: string, abre: number) {
  let nivel = 0;
  for (let j = abre; j < t.length; j++) {
    const c = t[j];
    if (c === "\\" && /[a-zA-Z]/.test(t[j + 1] ?? "")) {
      j += /^\\[a-zA-Z]+/.exec(t.slice(j))![0].length - 1;
      continue;
    }
    if (c === "\n") return -1;
    if (c === "(") nivel++;
    else if (c === ")" && --nivel === 0) return j + 1;
  }
  return -1;
}

/** «( … )» de la misma línea que contiene a `i`, si su contenido es una fórmula y no una frase. */
function grupoParentesis(t: string, i: number) {
  let abre = -1;
  for (let j = t.lastIndexOf("\n", i) + 1; j < i; j++) {
    const c = t[j];
    if (c === "\\") {
      j++;
      continue;
    }
    if (c === "(") abre = j;
    else if (c === ")") abre = -1;
  }
  if (abre === -1) return null;
  const cierra = cierreParentesis(t, abre);
  if (cierra === -1 || cierra <= i) return null;
  if (!pareceFormula(t.slice(abre + 1, cierra - 1))) return null;
  return { abre, cierra };
}

/** Cierre de una fórmula ya delimitada, respetando \$ y $$…$$. */
function cierreDeMath(t: string, desde: number, delim: "$" | "$$", hasta = t.length) {
  for (let j = desde; j < Math.min(hasta, t.length); j++) {
    if (t[j] === "\\") {
      j++;
      continue;
    }
    if (t[j] === "$" && (delim === "$" || t[j + 1] === "$")) return j;
  }
  return -1;
}

/** Dentro de una fórmula, un «$» escapado (pesos) cerraría la fórmula antes de tiempo: se cambia por
 * un carácter equivalente. */
export function arreglarPesos(t: string) {
  const BS = String.fromCharCode(92); // la barra invertida
  if (!t.includes(BS + "$")) return t;
  let out = "";
  let delim = "";
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === BS) {
      if (t[i + 1] === "$") out += delim ? "{" + BS + "char36}" : BS + "$";
      else out += c + (t[i + 1] ?? "");
      i++;
      continue;
    }
    if (c === "$") {
      let d = t[i + 1] === "$" ? "$$" : "$";
      if (delim === "$") d = "$"; // dentro de $…$ solo cierra un $
      delim = delim ? "" : d;
      out += d;
      i += d.length - 1;
      continue;
    }
    out += c;
  }
  return out;
}

/** Deja un texto listo para Markdown: fórmulas bien delimitadas y sin LaTeX crudo. Sirve igual para
 * lo que se dibuja ahora y para las preguntas que ya estaban guardadas. */
export function arreglarTexto(t: string) {
  if (!t) return t;
  if (!t.includes("$") && !t.includes(String.fromCharCode(92))) return t;
  return arreglarPesos(envolverLatex(t));
}

/**
 * Fórmulas que Markdown no reconoce: una fórmula transcrita a veces viene partida por un salto
 * de línea ("$( x =" y en la línea siguiente "\frac{…}$"), así que KaTeX no la dibuja y el
 * estudiante ve el LaTeX crudo. Aquí se juntan esas líneas en una sola fórmula.
 */
/** «\$x^2\$»: dos pesos escapados que en realidad delimitan una fórmula. */
function desescaparDolares(t: string, BS: string, trae: (s: string) => boolean) {
  let salida = "";
  let dentro = false; // ¿estamos dentro de una fórmula $…$ ya delimitada?
  for (let i = 0; i < t.length; i++) {
    // Un «$» normal abre o cierra la fórmula. Un «\$» que ya está dentro de una fórmula
    // NO se toca aquí: cambiarlo por delimitadores partía la fórmula por la mitad
    // («$(1\$\,m = 100\$\,cm)$» quedaba como «$(1$\,m = 100$\,cm)$»).
    if (!dentro && t[i] === "$") {
      dentro = true;
      salida += "$";
      continue;
    }
    if (dentro && t[i] === BS && t[i + 1] === "$") {
      salida += BS + "$";
      i++;
      continue;
    }
    if (dentro && t[i] === "$") {
      dentro = false;
      salida += "$";
      continue;
    }
    if (!dentro && t[i] === BS && t[i + 1] === "$") {
      const fin = t.indexOf(BS + "$", i + 2);
      const dentro = fin === -1 ? "" : t.slice(i + 2, fin);
      if (fin !== -1 && trae(dentro) && dentro.trim() === dentro && !dentro.includes("\n")) {
        salida += "$" + dentro + "$";
        i = fin + 1;
        continue;
      }
    }
    salida += t[i];
  }
  return salida;
}

export function normalizarDelimitadores(texto: string) {
  const BS = String.fromCharCode(92); // la barra invertida
  if (!texto.includes("$")) return texto;
  const trae = (s: string) => s.includes(BS) || s.includes("^") || s.includes("_");
  texto = desescaparDolares(texto, BS, trae);
  let salida = "";
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (c !== "$" || texto[i - 1] === BS) {
      salida += c;
      continue;
    }
    const corte = texto.indexOf("\n\n", i);
    const limite = corte === -1 ? texto.length : corte;
    let cierre = -1;
    for (let j = i + 1; j < limite; j++) {
      if (texto[j] === BS) {
        j++;
        continue;
      }
      if (texto[j] === "$") {
        cierre = j;
        break;
      }
    }
    const dentro = cierre === -1 ? "" : texto.slice(i + 1, cierre);
    // Cierra en la misma línea: se copia entera y se sigue DESPUÉS del cierre. Antes el «$» de
    // cierre abría otra fórmula, buscaba su pareja en una línea posterior y se tragaba los saltos
    // de línea: las cuatro filas de una tabla quedaban en una sola línea.
    if (cierre !== -1 && !dentro.includes("\n")) {
      salida += texto.slice(i, cierre + 1);
      i = cierre;
      continue;
    }
    if (cierre === -1 || !trae(dentro)) {
      salida += c;
      continue;
    }
    const unido = dentro
      .split("\n")
      .map((x) => x.trim())
      .filter(Boolean)
      .join(" ");
    salida += "$" + unido + "$";
    i = cierre;
  }
  return salida;
}

/**
 * Encierra en $…$ los comandos LaTeX que vengan sueltos, sin tocar lo que ya está delimitado
 * ni el código en línea. Sirve para preguntas viejas o mal transcritas.
 */
export function envolverLatex(texto: string) {
  texto = normalizarDelimitadores(texto);
  // también interesan las potencias sueltas ("10^{-2}"), que no llevan ningún comando
  if (!texto || !(/\\[a-zA-Z]/.test(texto) || /[0-9]\s*\^\s*(?:-?[0-9]|\{)/.test(texto))) return texto;
  let salida = "";
  let i = 0;
  while (i < texto.length) {
    const c = texto[i];
    if (c === "`") {
      const fin = texto.indexOf("`", i + 1);
      const hasta = fin === -1 ? texto.length : fin + 1;
      salida += texto.slice(i, hasta);
      i = hasta;
      continue;
    }
    if (c === "\\" && texto[i + 1] === "$") {
      salida += "\\$";
      i += 2;
      continue;
    }
    if (c === "$") {
      const delim = texto[i + 1] === "$" ? "$$" : "$";
      // el $ de un precio ("$175.500") no abre una fórmula: solo cuenta si cierra en la misma línea
      const salto = texto.indexOf("\n", i);
      const fin = cierreDeMath(texto, i + delim.length, delim, salto === -1 ? texto.length : salto);
      if (fin === -1 && delim === "$") {
        salida += "\\$";
        i++;
        continue;
      }
      const hasta = fin === -1 ? texto.length : fin + delim.length;
      salida += texto.slice(i, hasta);
      i = hasta;
      continue;
    }
    if (c === "\\" && /[a-zA-Z]/.test(texto[i + 1] ?? "")) {
      let inicio = inicioDeMath(texto, i);
      let fin = finDeMath(texto, i);
      // Los pasos del modelo suelen venir entre paréntesis: «(100, \text{m} \div 100 = 1, \text{m})».
      // Se envuelve el grupo completo para no cortar la fórmula por dentro.
      const grupo = grupoParentesis(texto, i);
      if (grupo && grupo.cierra > fin) {
        inicio = grupo.abre;
        fin = grupo.cierra;
      }
      const previo = texto.slice(inicio, i);
      if (previo && salida.endsWith(previo)) salida = salida.slice(0, salida.length - previo.length);
      salida += `$${texto.slice(inicio, fin)}$`;
      i = fin;
      continue;
    }
    // potencias sueltas sin comando LaTeX ("10^{-2}", "x^3" ya sin \\times)
    const potencia = /^[0-9]+(?:[.,][0-9]+)?\s*\^\s*(?:\{[^{}]*\}|-?[0-9]+)/.exec(texto.slice(i));
    if (potencia && /[0-9]/.test(c) && (i === 0 || !/[0-9.,]/.test(texto[i - 1]))) {
      salida += `$${potencia[0]}$`;
      i += potencia[0].length;
      continue;
    }
    salida += c;
    i++;
  }
  return salida;
}
