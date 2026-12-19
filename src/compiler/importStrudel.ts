/** One track recovered from pasted strudel.cc code; `code` is a single Strudel pattern expression. */
export interface ImportedTrack {
  name: string;
  code: string;
  muted: boolean;
}

export interface StrudelImport {
  tracks: ImportedTrack[];
  /** Cycles per minute from `setcpm()` / `setcps()`, if the code sets a tempo. */
  cpm?: number;
  /** Sample pack URLs from `samples('...')`. */
  samples: string[];
  /** Top-level statements that could not become tracks (shown to the user). */
  skipped: string[];
}

const CONTINUES_AFTER = /[.,(\[{+\-*/%=&|?:<>!]$/;

/** Decode a `https://strudel.cc/#<base64>` share link; other input is returned as is. */
export function decodeStrudelLink(input: string): string {
  const m = input.trim().match(/^https?:\/\/(?:www\.)?strudel\.cc\/[^#\s]*#(\S+)$/);
  if (!m) return input;
  try {
    const bin = atob(decodeURIComponent(m[1]));
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch {
    return input;
  }
}

/**
 * Remove comments and split into top-level statements. A newline ends a statement unless
 * the next line starts with `.` (method chain) or the line ends mid-expression.
 */
export function splitStatements(code: string): string[] {
  const out: string[] = [];
  let cur = '';
  let depth = 0;
  const flush = () => {
    const s = cur.trim();
    if (s) out.push(s);
    cur = '';
  };
  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1;
      while (j < code.length && code[j] !== ch) j += code[j] === '\\' ? 2 : 1;
      cur += code.slice(i, j + 1);
      i = j;
    } else if (ch === '/' && code[i + 1] === '/') {
      while (i + 1 < code.length && code[i + 1] !== '\n') i += 1;
    } else if (ch === '/' && code[i + 1] === '*') {
      const end = code.indexOf('*/', i + 2);
      i = end < 0 ? code.length : end + 1;
      cur += ' ';
    } else if ('([{'.includes(ch)) {
      depth += 1;
      cur += ch;
    } else if (')]}'.includes(ch)) {
      depth = Math.max(0, depth - 1);
      cur += ch;
    } else if (depth === 0 && ch === ';') {
      flush();
    } else if (depth === 0 && ch === '\n') {
      const rest = code.slice(i + 1).replace(/^(\s|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*/, '');
      if (rest.startsWith('.') || CONTINUES_AFTER.test(cur.trimEnd())) cur += ch;
      else flush();
    } else {
      cur += ch;
    }
  }
  flush();
  return out;
}

/** Split `a, b, c` at depth-0 commas (strings and brackets respected). */
function splitArgs(code: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1;
      while (j < code.length && code[j] !== ch) j += code[j] === '\\' ? 2 : 1;
      i = j;
    } else if ('([{'.includes(ch)) depth += 1;
    else if (')]}'.includes(ch)) depth -= 1;
    else if (ch === ',' && depth === 0) {
      args.push(code.slice(start, i));
      start = i + 1;
    }
  }
  args.push(code.slice(start));
  return args.map((a) => a.trim()).filter(Boolean);
}

/** Index of the bracket closing the one at `open`, or -1. */
function matchingClose(code: string, open: number): number {
  let depth = 0;
  for (let i = open; i < code.length; i += 1) {
    const ch = code[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1;
      while (j < code.length && code[j] !== ch) j += code[j] === '\\' ? 2 : 1;
      i = j;
    } else if ('([{'.includes(ch)) depth += 1;
    else if (')]}'.includes(ch)) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * `stack(a, b).fast(2)` -> [`a.fast(2)`, `b.fast(2)`]; anything else -> [expr].
 * shortcut: the trailing chain is copied onto each layer, which equals the stack for per-event
 * methods (fx, fast, slow, gain...) but not for whole-stack ones like `.struct()` on the sum.
 */
function expandStack(expr: string): string[] {
  const m = expr.match(/^stack\s*\(/);
  if (!m) return [expr];
  const close = matchingClose(expr, m[0].length - 1);
  if (close < 0) return [expr];
  const tail = expr.slice(close + 1).trim();
  if (tail && !tail.startsWith('.')) return [expr];
  const layers = splitArgs(expr.slice(m[0].length, close));
  if (layers.length < 2) return [expr];
  return layers.map((l) => (tail ? `(${l})${tail}` : l));
}

function guessName(code: string): string | undefined {
  const sound = code.match(/\b(?:s|sound)\s*\(\s*["'`]\s*[<[{]*\s*([A-Za-z][\w-]*)/);
  if (sound) return sound[1];
  if (/\b(?:note|n|chord)\s*\(/.test(code)) return 'melody';
  return undefined;
}

function evalNumber(expr: string): number | undefined {
  const s = expr.replace(/\s+/g, '');
  if (!/^\d+(\.\d+)?([*/]\d+(\.\d+)?)*$/.test(s)) return undefined;
  const parts = s.split(/([*/])/);
  let v = Number(parts[0]);
  for (let i = 1; i < parts.length; i += 2) v = parts[i] === '*' ? v * Number(parts[i + 1]) : v / Number(parts[i + 1]);
  return Number.isFinite(v) && v > 0 ? v : undefined;
}

/** Wrap `expr` with the `const`/`let`/`function` declarations it uses (transitively), in source order. */
function withDeclarations(expr: string, decls: { name: string; code: string }[]): string {
  const used = new Set<string>();
  let scan = expr;
  let grew = true;
  while (grew) {
    grew = false;
    for (const d of decls) {
      if (!used.has(d.name) && new RegExp(`(^|[^\\w$.])${d.name.replace(/\$/g, '\\$')}(?![\\w$])`).test(scan)) {
        used.add(d.name);
        scan += `\n${d.code}`;
        grew = true;
      }
    }
  }
  if (used.size === 0) return expr;
  const body = decls.filter((d) => used.has(d.name)).map((d) => `${d.code};`).join('\n');
  return `(() => {\n${body}\nreturn ${expr};\n})()`;
}

/** Turn code pasted from strudel.cc (or a strudel.cc share link) into one track per pattern. */
export function parseStrudelCode(input: string): StrudelImport {
  const result: StrudelImport = { tracks: [], samples: [], skipped: [] };
  const decls: { name: string; code: string }[] = [];
  const labelled: { label: string; muted: boolean; expr: string }[] = [];
  const bare: string[] = [];

  for (const stmt of splitStatements(decodeStrudelLink(input))) {
    const tempo = stmt.match(/^set(cps|cpm)\s*\(([^)]*)\)$/i);
    const samples = stmt.match(/^samples\s*\(\s*(["'`])([^"'`]+)\1\s*\)$/);
    const decl = stmt.match(/^(?:(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=|function\s+([A-Za-z_$][\w$]*)\s*\()/);
    const label = stmt.match(/^(_?)([A-Za-z_$][\w$]*)\s*:(?!:)\s*([\s\S]+)$/);
    if (tempo) {
      const v = evalNumber(tempo[2]);
      if (v === undefined) result.skipped.push(stmt);
      else result.cpm = tempo[1].toLowerCase() === 'cps' ? v * 60 : v;
    } else if (samples) {
      result.samples.push(samples[2].trim());
    } else if (decl) {
      decls.push({ name: decl[1] ?? decl[2], code: stmt });
    } else if (label) {
      labelled.push({ label: label[2], muted: label[1] === '_', expr: label[3].trim() });
    } else {
      bare.push(stmt);
    }
  }

  // Without `$:` labels strudel.cc plays only the last expression; earlier bare calls are setup.
  const sources = labelled.length > 0 ? labelled : bare.slice(-1).map((expr) => ({ label: '$', muted: false, expr }));
  result.skipped.push(...(labelled.length > 0 ? bare : bare.slice(0, -1)));

  const usedNames = new Map<string, number>();
  for (const src of sources) {
    for (const layer of expandStack(src.expr)) {
      const base = (src.label !== '$' && src.label) || guessName(layer) || 'track';
      const n = (usedNames.get(base) ?? 0) + 1;
      usedNames.set(base, n);
      result.tracks.push({
        name: n > 1 ? `${base} ${n}` : base,
        code: withDeclarations(layer, decls),
        muted: src.muted,
      });
    }
  }
  return result;
}
