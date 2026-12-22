import type {
  AccountInfo,
  AccountKind,
  BalanceDirective,
  PadDirective,
  ParseError,
  Posting,
  RawLedger,
  Transaction,
} from "../types";

export type FileReaderFn = (relativePath: string) => Promise<string | null>;

const ACCOUNT_RE = /^(Assets|Liabilities|Equity|Income|Expenses)(:[A-Za-z0-9\-_]+)*$/;
const OPTION_RE = /^option\s+"([^"]*)"\s+"([^"]*)"(?:\s*;.*)?$/;
const PLUGIN_RE = /^plugin\s+"([^"]*)"(?:\s+"([^"]*)")?(?:\s*;.*)?$/;
const INCLUDE_RE = /^include\s+"([^"]*)"(?:\s*;.*)?$/;
const OPEN_RE = /^(\d{4}-\d{2}-\d{2})\s+open\s+([A-Z][A-Za-z0-9:\-_]+)(?:\s+([A-Z0-9,\s]+?))?(?:\s*;(.*))?$/;
const CLOSE_RE = /^(\d{4}-\d{2}-\d{2})\s+close\s+([A-Z][A-Za-z0-9:\-_]+)(?:\s*;.*)?$/;
const PAD_RE = /^(\d{4}-\d{2}-\d{2})\s+pad\s+([A-Z][A-Za-z0-9:\-_]+)\s+([A-Z][A-Za-z0-9:\-_]+)(?:\s*;.*)?$/;
const BALANCE_RE = /^(\d{4}-\d{2}-\d{2})\s+balance\s+([A-Z][A-Za-z0-9:\-_]+)\s+([+\-]?\d+(?:\.\d+)?)\s+([A-Z][A-Z0-9.\-_]*)(?:\s*;.*)?$/;
const TX_HEADER_RE = /^(\d{4}-\d{2}-\d{2})\s+([*!]|txn)\s+(.*)$/;
const META_RE = /^([a-zA-Z][a-zA-Z0-9\-_]*):\s+(.*)$/;
const POSTING_RE = /^([A-Z][A-Za-z0-9:\-_]+)(?:\s+([+\-]?\d+(?:\.\d+)?)\s+([A-Z][A-Z0-9.\-_]*))?(?:\s+.*?)?$/;

export function normalizePath(p: string): string {
  const parts = p.replace(/\\/g, "/").split("/");
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.join("/");
}

export function dirname(p: string): string {
  const norm = normalizePath(p);
  const idx = norm.lastIndexOf("/");
  return idx === -1 ? "" : norm.slice(0, idx);
}

export function joinPath(baseDir: string, rel: string): string {
  if (!baseDir) return normalizePath(rel);
  return normalizePath(`${baseDir}/${rel}`);
}

export function getAccountKind(account: string): AccountKind {
  if (account.startsWith("Assets:")) return "Assets";
  if (account.startsWith("Liabilities:")) return "Liabilities";
  if (account.startsWith("Equity:")) return "Equity";
  if (account.startsWith("Income:")) return "Income";
  if (account.startsWith("Expenses:")) return "Expenses";
  return "Other";
}

function unquote(s: string): string {
  const trimmed = s.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed
      .slice(1, -1)
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, "\\");
  }
  return trimmed;
}

function parseQuotedStringsAndTokens(rest: string): {
  strings: string[];
  tags: string[];
  links: string[];
} {
  // Strip inline comment outside quotes
  let inQuotes = false;
  let escaped = false;
  let cut = rest.length;
  for (let i = 0; i < rest.length; i++) {
    const ch = rest[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\" && inQuotes) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (ch === ";" && !inQuotes) {
      cut = i;
      break;
    }
  }
  const clean = rest.slice(0, cut).trim();

  const strings: string[] = [];
  const tags: string[] = [];
  const links: string[] = [];

  let i = 0;
  while (i < clean.length) {
    while (i < clean.length && /\s/.test(clean[i])) i++;
    if (i >= clean.length) break;

    if (clean[i] === '"') {
      i++;
      let buf = "";
      while (i < clean.length) {
        if (clean[i] === "\\" && i + 1 < clean.length) {
          buf += clean[i + 1];
          i += 2;
          continue;
        }
        if (clean[i] === '"') {
          i++;
          break;
        }
        buf += clean[i];
        i++;
      }
      strings.push(buf);
    } else if (clean[i] === "#") {
      let start = i + 1;
      i++;
      while (i < clean.length && !/\s/.test(clean[i])) i++;
      if (i > start) tags.push(clean.slice(start, i));
    } else if (clean[i] === "^") {
      let start = i + 1;
      i++;
      while (i < clean.length && !/\s/.test(clean[i])) i++;
      if (i > start) links.push(clean.slice(start, i));
    } else {
      // skip unknown token
      while (i < clean.length && !/\s/.test(clean[i])) i++;
    }
  }

  return { strings, tags, links };
}

function splitInlineComment(line: string): { code: string; comment?: string } {
  let inQuotes = false;
  let escaped = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\" && inQuotes) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (ch === ";" && !inQuotes) {
      return {
        code: line.slice(0, i).trimEnd(),
        comment: line.slice(i + 1).trim(),
      };
    }
  }
  return { code: line.trimEnd() };
}

function getIndentWidth(line: string): number {
  let width = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === " ") width += 1;
    else if (line[i] === "\t") width += 4;
    else break;
  }
  return width;
}

export function deriveShortAccountName(account: string): string {
  const parts = account.split(":");
  return parts[parts.length - 1] || account;
}

export async function parseBeancountFile(
  mainFilePath: string,
  readFile: FileReaderFn
): Promise<RawLedger> {
  const raw: RawLedger = {
    options: {},
    plugins: [],
    accounts: new Map<string, AccountInfo>(),
    transactions: [],
    pads: [],
    balances: [],
    includedFiles: [],
    errors: [],
  };

  const visited = new Set<string>();
  const closeDates = new Map<string, string>();
  let txCounter = 0;

  async function processFile(filePath: string): Promise<void> {
    const norm = normalizePath(filePath);
    if (visited.has(norm)) return;
    visited.add(norm);

    const content = await readFile(norm);
    if (content === null) {
      raw.errors.push({
        filePath: norm,
        lineNumber: 0,
        message: `File not found: ${norm}`,
      });
      return;
    }

    raw.includedFiles.push(norm);
    const lines = content.split(/\r?\n/);
    const baseDir = dirname(norm);

    let i = 0;
    while (i < lines.length) {
      const lineNum = i + 1;
      const rawLine = lines[i];
      const trimmed = rawLine.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      if (trimmed.startsWith(";")) {
        i++;
        continue;
      }

      // Include directive
      const incMatch = INCLUDE_RE.exec(trimmed);
      if (incMatch) {
        const target = joinPath(baseDir, incMatch[1]);
        await processFile(target);
        i++;
        continue;
      }

      // Option directive
      const optMatch = OPTION_RE.exec(trimmed);
      if (optMatch) {
        const [, key, value] = optMatch;
        if (!raw.options[key]) raw.options[key] = [];
        raw.options[key].push(value);
        i++;
        continue;
      }

      // Plugin directive
      const plugMatch = PLUGIN_RE.exec(trimmed);
      if (plugMatch) {
        raw.plugins.push(plugMatch[1]);
        i++;
        continue;
      }

      // Open directive
      const openMatch = OPEN_RE.exec(trimmed);
      if (openMatch) {
        const [, openDate, accountName, ccyPart, inlineComment] = openMatch;
        const currencies = ccyPart
          ? ccyPart
              .split(/[,\s]+/)
              .map((c) => c.trim())
              .filter(Boolean)
          : [];
        const meta: Record<string, string> = {};
        let j = i + 1;
        while (j < lines.length) {
          const subRaw = lines[j];
          const subTrim = subRaw.trim();
          if (!subTrim) break;
          if (/^[ \t]+/.test(subRaw)) {
            if (subTrim.startsWith(";")) {
              j++;
              continue;
            }
            const { code } = splitInlineComment(subTrim);
            const m = META_RE.exec(code.trim());
            if (m) {
              meta[m[1]] = unquote(m[2]);
            }
            j++;
          } else {
            break;
          }
        }
        const displayName =
          meta.name ||
          (inlineComment ? inlineComment.trim() : "") ||
          deriveShortAccountName(accountName);
        raw.accounts.set(accountName, {
          name: accountName,
          kind: getAccountKind(accountName),
          openDate,
          currencies,
          displayName,
          meta,
          filePath: norm,
          lineNumber: lineNum,
        });
        i = j;
        continue;
      }

      // Close directive
      const closeMatch = CLOSE_RE.exec(trimmed);
      if (closeMatch) {
        const [, closeDate, accountName] = closeMatch;
        closeDates.set(accountName, closeDate);
        const acc = raw.accounts.get(accountName);
        if (acc) acc.closeDate = closeDate;
        i++;
        continue;
      }

      // Pad directive
      const padMatch = PAD_RE.exec(trimmed);
      if (padMatch) {
        const [, date, account, sourceAccount] = padMatch;
        raw.pads.push({
          date,
          account,
          sourceAccount,
          filePath: norm,
          lineNumber: lineNum,
        });
        i++;
        continue;
      }

      // Balance directive
      const balMatch = BALANCE_RE.exec(trimmed);
      if (balMatch) {
        const [, date, account, numStr, currency] = balMatch;
        raw.balances.push({
          date,
          account,
          amount: parseFloat(numStr),
          currency,
          filePath: norm,
          lineNumber: lineNum,
        });
        i++;
        continue;
      }

      // Transaction directive
      const txMatch = TX_HEADER_RE.exec(trimmed);
      if (txMatch) {
        const [, date, rawFlag, rest] = txMatch;
        const flag = rawFlag === "txn" ? "*" : rawFlag;
        const { strings, tags, links } = parseQuotedStringsAndTokens(rest);
        let payee = "";
        let narration = "";
        if (strings.length === 1) {
          narration = strings[0];
        } else if (strings.length >= 2) {
          payee = strings[0];
          narration = strings[1];
        }

        const meta: Record<string, string> = {};
        const postings: Posting[] = [];
        let lastPosting: Posting | null = null;
        let lastPostingIndent = -1;
        let endLine = lineNum;

        let j = i + 1;
        while (j < lines.length) {
          const subRaw = lines[j];
          const subTrim = subRaw.trim();
          if (!subTrim) {
            break;
          }
          if (!/^[ \t]+/.test(subRaw)) {
            break;
          }
          endLine = j + 1;
          if (subTrim.startsWith(";")) {
            j++;
            continue;
          }

          const indent = getIndentWidth(subRaw);
          const { code, comment } = splitInlineComment(subTrim);
          const codeTrim = code.trim();

          const metaMatch = META_RE.exec(codeTrim);
          if (metaMatch) {
            const key = metaMatch[1];
            const val = unquote(metaMatch[2]);
            // If indented deeper than the last posting, treat as posting metadata
            if (lastPosting && indent > lastPostingIndent) {
              lastPosting.meta[key] = val;
            } else {
              meta[key] = val;
            }
            j++;
            continue;
          }

          // Check if it's a posting
          const postMatch = POSTING_RE.exec(codeTrim);
          if (postMatch && ACCOUNT_RE.test(postMatch[1])) {
            const account = postMatch[1];
            const numStr = postMatch[2];
            const currency = postMatch[3] || null;
            const amount = numStr !== undefined ? parseFloat(numStr) : null;
            const posting: Posting = {
              account,
              amount,
              currency,
              comment,
              meta: {},
              lineNumber: j + 1,
            };
            postings.push(posting);
            lastPosting = posting;
            lastPostingIndent = indent;
            j++;
            continue;
          }

          // Unrecognized indented line inside transaction
          raw.errors.push({
            filePath: norm,
            lineNumber: j + 1,
            message: `Unrecognized line in transaction: ${subTrim}`,
          });
          j++;
        }

        txCounter += 1;
        const tx: Transaction = {
          id: `${norm}:${lineNum}:${txCounter}`,
          date,
          flag,
          payee,
          narration,
          tags,
          links,
          meta,
          postings,
          filePath: norm,
          startLine: lineNum,
          endLine,
        };
        raw.transactions.push(tx);
        i = j;
        continue;
      }

      // Skip known non-critical directives silently (custom, event, note, price, commodity, query, document)
      if (/^\d{4}-\d{2}-\d{2}\s+(custom|event|note|price|commodity|query|document)\b/.test(trimmed)) {
        i++;
        continue;
      }

      // Unknown line
      raw.errors.push({
        filePath: norm,
        lineNumber: lineNum,
        message: `Unrecognized directive: ${trimmed}`,
      });
      i++;
    }
  }

  await processFile(mainFilePath);

  // Backfill any close dates encountered before open
  for (const [acct, closeDate] of closeDates.entries()) {
    const info = raw.accounts.get(acct);
    if (info && !info.closeDate) info.closeDate = closeDate;
  }

  return raw;
}
