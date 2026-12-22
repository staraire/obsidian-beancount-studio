import type { Extension } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import {
  HighlightStyle,
  StreamLanguage,
  syntaxHighlighting,
} from "@codemirror/language";
import { tags } from "@lezer/highlight";

const KEYWORDS =
  /^(?:open|close|pad|balance|note|option|include|plugin|commodity|price|event|custom|query|document|pushtag|poptag|txn)\b/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}\b/;
const ACCOUNT_RE = /^(?:Assets|Liabilities|Equity|Income|Expenses)(?::[A-Za-z0-9\-_]+)*/;
const TAG_RE = /^#[A-Za-z0-9\-_./]+/;
const LINK_RE = /^\^[A-Za-z0-9\-_./]+/;
const NUMBER_RE = /^[+\-]?\d+(?:\.\d+)?/;
const CURRENCY_RE = /^[A-Z][A-Z0-9.\-_]{1,10}\b/;
const META_KEY_RE = /^[a-zA-Z][a-zA-Z0-9\-_]*:/;

const beancountStream = StreamLanguage.define({
  token(stream) {
    if (stream.eatSpace()) return null;

    // Comment
    if (stream.match(/^;.*/)) {
      return "comment";
    }

    // String
    if (stream.peek() === '"') {
      stream.next();
      while (!stream.eol()) {
        const ch = stream.next();
        if (ch === "\\") {
          stream.next();
        } else if (ch === '"') {
          break;
        }
      }
      return "string";
    }

    // Date
    if (stream.match(DATE_RE)) {
      return "atom";
    }

    // Tag & Link
    if (stream.match(TAG_RE)) {
      return "labelName";
    }
    if (stream.match(LINK_RE)) {
      return "url";
    }

    // Account
    if (stream.match(ACCOUNT_RE)) {
      return "className";
    }

    // Metadata key
    if (stream.match(META_KEY_RE)) {
      return "propertyName";
    }

    // Directive keywords
    if (stream.match(KEYWORDS)) {
      return "keyword";
    }

    // Transaction flag
    if (stream.sol() === false && stream.match(/^[*!](?=\s|$)/)) {
      return "operator";
    }

    // Number
    if (stream.match(NUMBER_RE)) {
      return "number";
    }

    // Currency code
    if (stream.match(CURRENCY_RE)) {
      return "typeName";
    }

    stream.next();
    return null;
  },
});

const beancountHighlightStyle = HighlightStyle.define([
  { tag: tags.comment, color: "var(--text-muted)", fontStyle: "italic" },
  { tag: tags.atom, color: "var(--color-blue, #3b82f6)", fontWeight: "600" },
  { tag: tags.keyword, color: "var(--color-purple, #8b5cf6)", fontWeight: "600" },
  { tag: tags.operator, color: "var(--color-orange, #f59e0b)", fontWeight: "700" },
  { tag: tags.className, color: "var(--color-cyan, #0891b2)" },
  { tag: tags.string, color: "var(--color-green, #10b981)" },
  { tag: tags.number, color: "var(--color-orange, #ea580c)" },
  { tag: tags.typeName, color: "var(--text-accent)" },
  { tag: tags.labelName, color: "var(--color-purple, #7c3aed)" },
  { tag: tags.url, color: "var(--color-blue, #2563eb)", textDecoration: "underline" },
  { tag: tags.propertyName, color: "var(--text-muted)", fontWeight: "600" },
]);

export function beancountLanguageSupport(): Extension {
  return [beancountStream, syntaxHighlighting(beancountHighlightStyle)];
}

const TXN_HEADER_START_RE = /^\d{4}-\d{2}-\d{2}\s+(?:[*!]|txn)(?=\s|$)/;

export function beancountEnterIndent(view: EditorView): boolean {
  const sel = view.state.selection.main;
  if (!sel.empty) return false;

  const line = view.state.doc.lineAt(sel.head);
  const textBefore = line.text.slice(0, sel.head - line.from);
  const trimmedLine = line.text.trim();

  // If on an empty indented line, clear indent instead of adding another tab
  if (/^[ \t]+$/.test(line.text)) {
    view.dispatch({
      changes: { from: line.from, to: line.to, insert: "\n" },
      selection: { anchor: line.from + 1 },
    });
    return true;
  }

  // If pressing Enter on a transaction header, indent next line
  if (TXN_HEADER_START_RE.test(trimmedLine) && textBefore.trim().length > 0) {
    const insert = "\n\t";
    view.dispatch({
      changes: { from: sel.head, to: sel.head, insert },
      selection: { anchor: sel.head + insert.length },
    });
    return true;
  }

  // If pressing Enter inside an indented posting/meta line, preserve indent
  const leadMatch = /^([ \t]+)/.exec(line.text);
  if (leadMatch && trimmedLine.length > 0) {
    const insert = `\n${leadMatch[1]}`;
    view.dispatch({
      changes: { from: sel.head, to: sel.head, insert },
      selection: { anchor: sel.head + insert.length },
    });
    return true;
  }

  return false;
}
