import type { AccountInfo } from "../types";
import { bi } from "../i18n";

export interface BeanDiagnostic {
  line: number; // 1-based
  fromCol: number; // 0-based
  toCol: number; // 0-based
  severity: "error" | "warning";
  message: string;
}

const VALID_ACCOUNT_RE = /^(Assets|Liabilities|Equity|Income|Expenses)(:[A-Za-z0-9\-_]+)*$/;
const OPTION_RE = /^option\s+"[^"]*"\s+"[^"]*"(?:\s*;.*)?$/;
const PLUGIN_RE = /^plugin\s+"[^"]*"(?:\s+"[^"]*")?(?:\s*;.*)?$/;
const INCLUDE_RE = /^include\s+"[^"]*"(?:\s*;.*)?$/;
const OPEN_RE = /^\d{4}-\d{2}-\d{2}\s+open\s+[A-Z][A-Za-z0-9:\-_]+(?:\s+[A-Z0-9,\s]+?)?(?:\s*;.*)?$/;
const CLOSE_RE = /^\d{4}-\d{2}-\d{2}\s+close\s+[A-Z][A-Za-z0-9:\-_]+(?:\s*;.*)?$/;
const PAD_RE = /^\d{4}-\d{2}-\d{2}\s+pad\s+[A-Z][A-Za-z0-9:\-_]+\s+[A-Z][A-Za-z0-9:\-_]+(?:\s*;.*)?$/;
const BALANCE_RE = /^\d{4}-\d{2}-\d{2}\s+balance\s+[A-Z][A-Za-z0-9:\-_]+\s+[+\-]?\d+(?:\.\d+)?\s+[A-Z][A-Z0-9.\-_]*(?:\s*;.*)?$/;
const OTHER_DIRECTIVE_RE = /^\d{4}-\d{2}-\d{2}\s+(?:custom|event|note|price|commodity|query|document)\b/;
const TAG_DIRECTIVE_RE = /^(?:pushtag|poptag)\s+#\S+(?:\s*;.*)?$/;
const TXN_HEADER_RE = /^(\d{4}-\d{2}-\d{2})\s+([*!]|txn)\s+(.*)$/;
const META_RE = /^[a-zA-Z][a-zA-Z0-9\-_]*:\s+/;
const POSTING_RE = /^([A-Z][A-Za-z0-9:\-_]+)(?:\s+([+\-]?\d+(?:\.\d+)?)\s+([A-Z][A-Z0-9.\-_]*))?(?:\s+.*?)?$/;

function stripInlineComment(line: string): string {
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
      return line.slice(0, i).trimEnd();
    }
  }
  return line.trimEnd();
}

export function lintBeancountDocument(
  text: string,
  knownAccounts?: Map<string, AccountInfo>
): BeanDiagnostic[] {
  const diagnostics: BeanDiagnostic[] = [];
  const lines = text.split(/\r?\n/);
  const hasKnown = Boolean(knownAccounts && knownAccounts.size > 0);

  let i = 0;
  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    const lineNum = i + 1;

    if (!trimmed || trimmed.startsWith(";")) {
      i++;
      continue;
    }

    if (
      OPTION_RE.test(trimmed) ||
      PLUGIN_RE.test(trimmed) ||
      INCLUDE_RE.test(trimmed) ||
      CLOSE_RE.test(trimmed) ||
      PAD_RE.test(trimmed) ||
      BALANCE_RE.test(trimmed) ||
      OTHER_DIRECTIVE_RE.test(trimmed) ||
      TAG_DIRECTIVE_RE.test(trimmed)
    ) {
      i++;
      continue;
    }

    if (OPEN_RE.test(trimmed)) {
      let j = i + 1;
      while (j < lines.length) {
        const sub = lines[j];
        if (!sub.trim() || !/^[ \t]+/.test(sub)) break;
        j++;
      }
      i = j;
      continue;
    }

    const txMatch = TXN_HEADER_RE.exec(trimmed);
    if (txMatch) {
      const txDate = txMatch[1];
      let postingCount = 0;
      let elidedCount = 0;
      const sumsByCurrency = new Map<string, number>();

      let j = i + 1;
      while (j < lines.length) {
        const subRaw = lines[j];
        const subTrim = subRaw.trim();
        if (!subTrim || !/^[ \t]+/.test(subRaw)) break;

        if (subTrim.startsWith(";")) {
          j++;
          continue;
        }

        const code = stripInlineComment(subTrim).trim();
        if (META_RE.test(code)) {
          j++;
          continue;
        }

        const pm = POSTING_RE.exec(code);
        if (pm) {
          const account = pm[1];
          const numStr = pm[2];
          const ccy = pm[3];
          const colStart = subRaw.indexOf(account);

          if (!VALID_ACCOUNT_RE.test(account)) {
            diagnostics.push({
              line: j + 1,
              fromCol: Math.max(0, colStart),
              toCol: Math.max(0, colStart) + account.length,
              severity: "error",
              message: bi(`账户格式无效: ${account}`, `Invalid account format: ${account}`),
            });
          } else if (hasKnown && knownAccounts) {
            const info = knownAccounts.get(account);
            if (!info) {
              diagnostics.push({
                line: j + 1,
                fromCol: Math.max(0, colStart),
                toCol: Math.max(0, colStart) + account.length,
                severity: "warning",
                message: bi(`账户未定义: ${account}`, `Undefined account: ${account}`),
              });
            } else if (info.closeDate && txDate > info.closeDate) {
              diagnostics.push({
                line: j + 1,
                fromCol: Math.max(0, colStart),
                toCol: Math.max(0, colStart) + account.length,
                severity: "warning",
                message: bi(
          `账户 ${account} 已于 ${info.closeDate} 停用`,
          `Account ${account} was closed on ${info.closeDate}`
        ),
              });
            }
          }

          postingCount += 1;
          if (numStr === undefined) {
            elidedCount += 1;
          } else if (ccy) {
            const amt = parseFloat(numStr);
            if (Number.isFinite(amt)) {
              sumsByCurrency.set(ccy, (sumsByCurrency.get(ccy) ?? 0) + amt);
            }
          }
          j++;
          continue;
        }

        diagnostics.push({
          line: j + 1,
          fromCol: 0,
          toCol: subRaw.length,
          severity: "error",
          message: bi(`无法识别的分录行: ${subTrim}`, `Unrecognized posting line: ${subTrim}`),
        });
        j++;
      }

      if (postingCount < 2) {
        diagnostics.push({
          line: lineNum,
          fromCol: 0,
          toCol: rawLine.length,
          severity: "warning",
          message: bi("交易至少需要 2 条分录", "Transaction requires at least 2 postings"),
        });
      } else if (elidedCount > 1) {
        diagnostics.push({
          line: lineNum,
          fromCol: 0,
          toCol: rawLine.length,
          severity: "error",
          message: bi(
            "最多只能留空 1 条分录用于自动平衡",
            "At most 1 posting amount can be omitted for auto-balancing"
          ),
        });
      } else if (elidedCount === 0) {
        const unbalanced: string[] = [];
        for (const [ccy, sum] of sumsByCurrency.entries()) {
          if (Math.abs(sum) >= 0.005) {
            unbalanced.push(`${ccy} ${sum > 0 ? "+" : ""}${sum.toFixed(2)}`);
          }
        }
        if (unbalanced.length > 0) {
          diagnostics.push({
            line: lineNum,
            fromCol: 0,
            toCol: rawLine.length,
            severity: "error",
            message: bi(
              `借贷不平衡（差额 ${unbalanced.join(", ")}）`,
              `Transaction does not balance (diff ${unbalanced.join(", ")})`
            ),
          });
        }
      }

      i = j;
      continue;
    }

    diagnostics.push({
      line: lineNum,
      fromCol: 0,
      toCol: rawLine.length,
      severity: "error",
      message: bi(`无法识别的指令: ${trimmed}`, `Unrecognized directive: ${trimmed}`),
    });
    i++;
  }

  return diagnostics;
}
