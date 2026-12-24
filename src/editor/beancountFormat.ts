import type { EditorView } from "@codemirror/view";

const TXN_HEADER_RE = /^\d{4}-\d{2}-\d{2}\s+(?:[*!]|txn)(?=\s|$)/;
const POSTING_LINE_RE =
  /^([ \t]+)((?:Assets|Liabilities|Equity|Income|Expenses)(?::[A-Za-z0-9_-]+)*)(?:\s+([+-]?\d+(?:\.\d+)?)\s+([A-Z][A-Z0-9._-]*)(?:\s+([^;]+?))?)?(?:\s*;(.*))?$/;
const META_LINE_RE = /^[ \t]+[a-zA-Z][a-zA-Z0-9_-]*:\s+/;
const TOP_DIRECTIVE_RE =
  /^(?:\d{4}-\d{2}-\d{2}\s+(?:[*!]|(?:txn|open|close|pad|balance|note|event|custom|price|commodity|query|document)\b)|(?:option|plugin|include|pushtag|poptag)\b)/;

interface RawBlock {
  lines: string[];
  isTxn: boolean;
}

function detectEol(text: string): "\r\n" | "\n" {
  return text.includes("\r\n") ? "\r\n" : "\n";
}

function detectIndent(text: string): string {
  return /^\t/m.test(text) ? "\t" : "  ";
}

function splitBlocks(lines: string[]): RawBlock[] {
  const blocks: RawBlock[] = [];
  let current: string[] = [];
  let currentIsTxn = false;

  const flush = () => {
    if (current.length > 0) {
      blocks.push({ lines: current, isTxn: currentIsTxn });
      current = [];
      currentIsTxn = false;
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flush();
      blocks.push({ lines: [""], isTxn: false });
      continue;
    }

    if (!/^[ \t]/.test(line) && TOP_DIRECTIVE_RE.test(trimmed)) {
      flush();
      current.push(line);
      currentIsTxn = TXN_HEADER_RE.test(trimmed);
      continue;
    }

    if (!/^[ \t]/.test(line) && trimmed.startsWith(";")) {
      flush();
      blocks.push({ lines: [line], isTxn: false });
      continue;
    }

    current.push(line);
  }

  flush();
  return blocks;
}

function formatTransactionLines(lines: string[], indent: string): string[] {
  if (lines.length === 0) return lines;
  const header = lines[0];
  const rest = lines.slice(1);

  const parsed = rest.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) {
      return { kind: "raw" as const, line: "" };
    }
    if (trimmed.startsWith(";")) {
      return { kind: "raw" as const, line: `${indent}${trimmed}` };
    }
    if (META_LINE_RE.test(line)) {
      const leadMatch = /^([ \t]+)/.exec(line);
      const lead = leadMatch ? leadMatch[1] : `${indent}${indent}`;
      // Preserve deeper indent for posting-level metadata
      const normalizedLead = lead.length > indent.length ? `${indent}${indent}` : indent;
      return { kind: "raw" as const, line: `${normalizedLead}${trimmed}` };
    }
    const pm = POSTING_LINE_RE.exec(line);
    if (pm) {
      const [, , account, amount, currency, tail, comment] = pm;
      return {
        kind: "posting" as const,
        account,
        amount: amount ?? null,
        currency: currency ?? null,
        tail: tail ? tail.replace(/\s+/g, " ").trim() : null,
        comment: comment !== undefined ? comment.trim() : null,
      };
    }
    return { kind: "raw" as const, line };
  });

  let maxAccountLen = 0;
  let maxAmountLen = 0;
  for (const p of parsed) {
    if (p.kind !== "posting") continue;
    if (p.account.length > maxAccountLen) maxAccountLen = p.account.length;
    if (p.amount && p.amount.length > maxAmountLen) maxAmountLen = p.amount.length;
  }

  const amountCol = Math.max(36, maxAccountLen + 2);

  const out: string[] = [header];
  for (const p of parsed) {
    if (p.kind === "raw") {
      out.push(p.line);
      continue;
    }
    let line = `${indent}${p.account}`;
    if (p.amount !== null && p.currency !== null) {
      const padSpaces = Math.max(2, amountCol - p.account.length);
      const amtPadded = p.amount.padStart(maxAmountLen, " ");
      line += `${" ".repeat(padSpaces)}${amtPadded} ${p.currency}`;
      if (p.tail) {
        line += ` ${p.tail}`;
      }
    }
    if (p.comment !== null) {
      line += p.comment ? ` ; ${p.comment}` : " ;";
    }
    out.push(line);
  }
  return out;
}

export function formatBeancountDocument(text: string): string {
  const eol = detectEol(text);
  const indent = detectIndent(text);
  const lines = text.split(/\r?\n/);
  const blocks = splitBlocks(lines);

  const outLines: string[] = [];
  for (const block of blocks) {
    if (block.isTxn) {
      outLines.push(...formatTransactionLines(block.lines, indent));
    } else {
      outLines.push(...block.lines);
    }
  }
  return outLines.join(eol);
}

export function formatBeancountCommand(view: EditorView): boolean {
  const current = view.state.doc.toString();
  const formatted = formatBeancountDocument(current);
  if (formatted === current) return true;

  const prevHead = view.state.selection.main.head;
  const prevLine = view.state.doc.lineAt(prevHead);
  const prevLineNum = prevLine.number;
  const prevCol = prevHead - prevLine.from;

  view.dispatch({
    changes: { from: 0, to: current.length, insert: formatted },
  });

  const nextDoc = view.state.doc;
  const targetLineNum = Math.min(prevLineNum, nextDoc.lines);
  const targetLine = nextDoc.line(targetLineNum);
  const targetPos = Math.min(targetLine.from + prevCol, targetLine.to);
  view.dispatch({
    selection: { anchor: targetPos },
  });
  return true;
}
