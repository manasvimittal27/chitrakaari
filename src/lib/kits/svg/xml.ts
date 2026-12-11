/**
 * A deliberately small XML reader for artisan SVGs. It handles elements, attributes, comments,
 * the XML declaration and a DOCTYPE, and refuses everything else (CDATA, processing
 * instructions, entities other than the five predefined ones and numeric references).
 * We never render uploaded SVG markup: it is parsed into geometry and re-serialised by our own
 * writer, so this reader only needs to be strict, not complete.
 *
 * Pure TS, relative imports with explicit `.ts`, so `scripts/build-kits.mts` can run it in Node.
 */

export interface XmlElement {
  name: string;
  attrs: Record<string, string>;
  children: XmlElement[];
  /** 1-based line of the opening tag, for error messages. */
  line: number;
}

export class SvgError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SvgError";
  }
}

const NAME = /[A-Za-z_:][-A-Za-z0-9_:.]*/y;
const SPACE = /\s*/y;

function decodeEntities(s: string, line: number): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-z]+);/g, (_m, e: string) => {
    if (e === "amp") return "&";
    if (e === "lt") return "<";
    if (e === "gt") return ">";
    if (e === "quot") return '"';
    if (e === "apos") return "'";
    if (e.startsWith("#x")) return String.fromCodePoint(parseInt(e.slice(2), 16));
    if (e.startsWith("#")) return String.fromCodePoint(parseInt(e.slice(1), 10));
    throw new SvgError(`line ${line}: unknown entity &${e};`);
  });
}

export function parseXml(src: string): XmlElement {
  let i = 0;
  let line = 1;
  const stack: XmlElement[] = [];
  let root: XmlElement | null = null;

  const advance = (to: number) => {
    for (let k = i; k < to; k++) if (src.charCodeAt(k) === 10) line++;
    i = to;
  };
  const skipSpace = () => {
    SPACE.lastIndex = i;
    SPACE.exec(src);
    advance(SPACE.lastIndex);
  };
  const readName = (): string => {
    NAME.lastIndex = i;
    const m = NAME.exec(src);
    if (!m) throw new SvgError(`line ${line}: expected a name`);
    advance(NAME.lastIndex);
    return m[0];
  };

  if (src.charCodeAt(0) === 0xfeff) i = 1;
  while (i < src.length) {
    const lt = src.indexOf("<", i);
    if (lt < 0) {
      if (src.slice(i).trim()) throw new SvgError(`line ${line}: text after the root element`);
      break;
    }
    advance(lt);
    if (src.startsWith("<!--", i)) {
      const end = src.indexOf("-->", i + 4);
      if (end < 0) throw new SvgError(`line ${line}: unclosed comment`);
      advance(end + 3);
      continue;
    }
    if (src.startsWith("<?xml", i)) {
      const end = src.indexOf("?>", i);
      if (end < 0) throw new SvgError(`line ${line}: unclosed XML declaration`);
      advance(end + 2);
      continue;
    }
    if (src.startsWith("<?", i))
      throw new SvgError(`line ${line}: processing instructions are not allowed`);
    if (src.startsWith("<![CDATA[", i)) throw new SvgError(`line ${line}: CDATA is not allowed`);
    if (src.startsWith("<!DOCTYPE", i)) {
      const end = src.indexOf(">", i);
      if (end < 0 || src.slice(i, end).includes("[")) {
        throw new SvgError(`line ${line}: DOCTYPE with an internal subset is not allowed`);
      }
      advance(end + 1);
      continue;
    }
    if (src.startsWith("</", i)) {
      advance(i + 2);
      const name = readName();
      skipSpace();
      if (src[i] !== ">") throw new SvgError(`line ${line}: malformed closing tag`);
      advance(i + 1);
      const open = stack.pop();
      if (!open || open.name !== name)
        throw new SvgError(`line ${line}: </${name}> does not match`);
      continue;
    }
    // opening tag
    advance(i + 1);
    const el: XmlElement = { name: readName(), attrs: {}, children: [], line };
    let selfClosing = false;
    for (;;) {
      skipSpace();
      if (src.startsWith("/>", i)) {
        selfClosing = true;
        advance(i + 2);
        break;
      }
      if (src[i] === ">") {
        advance(i + 1);
        break;
      }
      if (i >= src.length) throw new SvgError(`line ${el.line}: unclosed <${el.name}>`);
      const key = readName();
      skipSpace();
      if (src[i] !== "=") throw new SvgError(`line ${line}: attribute ${key} needs a value`);
      advance(i + 1);
      skipSpace();
      const q = src[i];
      if (q !== '"' && q !== "'")
        throw new SvgError(`line ${line}: attribute ${key} must be quoted`);
      const end = src.indexOf(q, i + 1);
      if (end < 0) throw new SvgError(`line ${line}: unclosed attribute ${key}`);
      const raw = src.slice(i + 1, end);
      if (raw.includes("<")) throw new SvgError(`line ${line}: "<" inside attribute ${key}`);
      if (Object.hasOwn(el.attrs, key))
        throw new SvgError(`line ${line}: duplicate attribute ${key}`);
      el.attrs[key] = decodeEntities(raw, line);
      advance(end + 1);
    }
    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(el);
    else if (root) throw new SvgError(`line ${el.line}: more than one root element`);
    else root = el;
    if (!selfClosing) stack.push(el);
    // text content is skipped (titles and descriptions are ignored)
    const next = src.indexOf("<", i);
    if (next > i && stack.length === 0 && src.slice(i, next).trim()) {
      throw new SvgError(`line ${line}: text outside the root element`);
    }
  }
  if (stack.length) throw new SvgError(`unclosed <${stack[stack.length - 1]!.name}>`);
  if (!root) throw new SvgError("empty document");
  return root;
}
