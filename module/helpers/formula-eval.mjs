/**
 * Safe 3.5e formula evaluation for item Changes and the Formula Creator.
 * Supports numbers, + - * /, parentheses, floor/ceil/min/max, and @tokens.
 */

const TOKEN_ALIASES = {
  str: "str",
  dex: "dex",
  con: "con",
  int: "int",
  wis: "wis",
  cha: "cha",
  bab: "bab",
  cl: "cl",
  casterlevel: "cl",
  level: "level",
  hd: "hd",
  hp: "hp",
};

function n(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

export function formulaContextFromActor(actor) {
  const system = actor?.system ?? actor ?? {};
  const abilities = system.abilities ?? {};
  const hd = Math.max(
    0,
    Math.floor(n(system.details?.level?.value) || n(system.details?.racialHd) || 0),
  );
  return {
    str: Math.floor(n(abilities.str?.mod)),
    dex: Math.floor(n(abilities.dex?.mod)),
    con: Math.floor(n(abilities.con?.mod)),
    int: Math.floor(n(abilities.int?.mod)),
    wis: Math.floor(n(abilities.wis?.mod)),
    cha: Math.floor(n(abilities.cha?.mod)),
    bab: Math.floor(n(system.attributes?.bab?.total ?? system.attributes?.bab?.value)),
    cl: Math.floor(n(system.spellcasting?.casterLevel ?? system.details?.cl ?? hd)),
    level: Math.floor(n(system.details?.level?.value)),
    hd,
    hp: Math.floor(n(system.attributes?.hp?.max ?? system.attributes?.hp?.value) - n(actor?.flags?.["cts-dnd-35"]?.hpAdjustApplied)),
  };
}

function tokenize(source) {
  const text = String(source ?? "").trim();
  const tokens = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if ("+-*/(),".includes(ch)) {
      tokens.push({ type: ch });
      i += 1;
      continue;
    }
    if (ch === "@") {
      let j = i + 1;
      while (j < text.length && /[a-zA-Z]/.test(text[j])) j += 1;
      const name = text.slice(i + 1, j).toLowerCase();
      tokens.push({ type: "token", value: TOKEN_ALIASES[name] || name });
      i = j;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i + 1;
      while (j < text.length && /[0-9.]/.test(text[j])) j += 1;
      tokens.push({ type: "number", value: Number(text.slice(i, j)) });
      i = j;
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let j = i + 1;
      while (j < text.length && /[a-zA-Z]/.test(text[j])) j += 1;
      tokens.push({ type: "ident", value: text.slice(i, j).toLowerCase() });
      i = j;
      continue;
    }
    throw new Error(`Unexpected character "${ch}" in formula.`);
  }
  return tokens;
}

function parseExpression(tokens, ctx) {
  let index = 0;

  function peek() {
    return tokens[index] ?? null;
  }
  function take(type) {
    const tok = tokens[index];
    if (!tok || (type && tok.type !== type)) throw new Error("Invalid formula.");
    index += 1;
    return tok;
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new Error("Unexpected end of formula.");
    if (tok.type === "number") {
      take();
      return tok.value;
    }
    if (tok.type === "token") {
      take();
      return n(ctx[tok.value]);
    }
    if (tok.type === "+") {
      take();
      return parsePrimary();
    }
    if (tok.type === "-") {
      take();
      return -parsePrimary();
    }
    if (tok.type === "(") {
      take("(");
      const value = parseAdd();
      take(")");
      return value;
    }
    if (tok.type === "ident") {
      const name = take().value;
      take("(");
      const args = [];
      if (peek()?.type !== ")") {
        args.push(parseAdd());
        while (peek()?.type === ",") {
          take(",");
          args.push(parseAdd());
        }
      }
      take(")");
      if (name === "floor") return Math.floor(n(args[0]));
      if (name === "ceil") return Math.ceil(n(args[0]));
      if (name === "min") return Math.min(...args.map((v) => n(v)));
      if (name === "max") return Math.max(...args.map((v) => n(v)));
      throw new Error(`Unknown function "${name}".`);
    }
    throw new Error("Invalid formula.");
  }

  function parseMul() {
    let value = parsePrimary();
    while (peek()?.type === "*" || peek()?.type === "/") {
      const op = take().type;
      const rhs = parsePrimary();
      value = op === "*" ? value * rhs : (rhs === 0 ? 0 : value / rhs);
    }
    return value;
  }

  function parseAdd() {
    let value = parseMul();
    while (peek()?.type === "+" || peek()?.type === "-") {
      const op = take().type;
      const rhs = parseMul();
      value = op === "+" ? value + rhs : value - rhs;
    }
    return value;
  }

  const result = parseAdd();
  if (index !== tokens.length) throw new Error("Invalid formula.");
  return result;
}

export function evaluateFormula(formula, context = {}) {
  const raw = String(formula ?? "").trim();
  if (!raw) return { ok: true, value: 0, formula: raw };
  if (/^[+-]?\d+(\.\d+)?$/.test(raw)) {
    return { ok: true, value: Number(raw), formula: raw };
  }
  try {
    const value = parseExpression(tokenize(raw), context);
    if (!Number.isFinite(value)) return { ok: false, value: 0, formula: raw, error: "Formula did not produce a number." };
    return { ok: true, value, formula: raw };
  } catch (err) {
    return { ok: false, value: 0, formula: raw, error: err?.message || "Invalid formula." };
  }
}

export function evaluateFormulaNumber(formula, context = {}, fallback = 0) {
  const result = evaluateFormula(formula, context);
  return result.ok ? result.value : fallback;
}
