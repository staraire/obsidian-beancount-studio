import { dirname, joinPath } from "../parser/beancountParser";
import type { AccountInfo, AccountKind, UndoEntry } from "../types";
import type { BeanFileAdapter } from "./beanWriter";
import { bi } from "../i18n";
import { withFileLock } from "./fileLock";

export interface NewAccountDraft {
  openDate: string;
  account: string;
  currency?: string;
  displayName?: string;
}

export interface OpeningBalanceDraft {
  date: string;
  account: string;
  amount: number;
  currency: string;
  equityAccount?: string;
  comment?: string;
}

function detectEol(content: string): "\r\n" | "\n" {
  return content.includes("\r\n") ? "\r\n" : "\n";
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function minusOneDay(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map((v) => parseInt(v, 10));
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function resolveAccountFilePath(
  mainFile: string,
  kind: AccountKind
): string {
  const baseDir = dirname(mainFile);
  const fileMap: Record<AccountKind, string> = {
    Assets: "accounts/assets.bean",
    Liabilities: "accounts/liabilities.bean",
    Equity: "accounts/equity.bean",
    Expenses: "accounts/expenses.bean",
    Income: "accounts/income.bean",
    Other: "accounts/accounts.bean",
  };
  return joinPath(baseDir, fileMap[kind]);
}

export function resolveAccountsEntryPath(mainFile: string): string {
  return joinPath(dirname(mainFile), "accounts/accounts.bean");
}

export async function addAccountDirective(
  adapter: BeanFileAdapter,
  targetFile: string,
  draft: NewAccountDraft
): Promise<UndoEntry> {
  const account = draft.account.trim();
  if (!/^(Assets|Liabilities|Equity|Income|Expenses)(:[A-Za-z0-9\-_]+)+$/.test(account)) {
    throw new Error(
      bi(
        `账户名格式无效: ${account}（需为英文层级，如 Expenses:Food）`,
        `Invalid account name: ${account} (use ASCII segments, e.g. Expenses:Food)`
      )
    );
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.openDate.trim())) {
    throw new Error(bi(`开户日期格式必须为 YYYY-MM-DD`, `Open date must be YYYY-MM-DD`));
  }

  return withFileLock(targetFile, async () => {
    const exists = adapter.exists ? await adapter.exists(targetFile) : true;
    const previousContent = exists ? await adapter.read(targetFile) : "";
    const eol = previousContent ? detectEol(previousContent) : "\r\n";

    const ccyPart = draft.currency?.trim()
      ? ` ${draft.currency.trim().toUpperCase()}`
      : "";
    const commentPart = draft.displayName?.trim()
      ? ` ; ${draft.displayName.trim()}`
      : "";
    const line = `${draft.openDate.trim()} open ${account}${ccyPart}${commentPart}`;

    const trimmed = previousContent.replace(/(\r?\n)*$/, "");
    const nextContent = trimmed ? `${trimmed}${eol}${line}${eol}` : `${line}${eol}`;

    await adapter.write(targetFile, nextContent);
    return { filePath: targetFile, previousContent };
  });
}

export async function updateAccountDisplayName(
  adapter: BeanFileAdapter,
  accountInfo: AccountInfo,
  newDisplayName: string
): Promise<UndoEntry> {
  return withFileLock(accountInfo.filePath, async () => {
    const previousContent = await adapter.read(accountInfo.filePath);
    const eol = detectEol(previousContent);
    const lines = previousContent.split(/\r?\n/);
    const idx = accountInfo.lineNumber - 1;

    if (idx < 0 || idx >= lines.length) {
      throw new Error(
        bi(
          `行号越界 (${accountInfo.filePath}:${accountInfo.lineNumber})`,
          `Line out of range (${accountInfo.filePath}:${accountInfo.lineNumber})`
        )
      );
    }

    const openLine = lines[idx];
    const openRe = new RegExp(
      `^\\d{4}-\\d{2}-\\d{2}\\s+open\\s+${escapeRegExp(accountInfo.name)}(?=\\s|$)`
    );
    if (!openRe.test(openLine.trim())) {
      throw new Error(
        bi(
          `第 ${accountInfo.lineNumber} 行与预期账户 ${accountInfo.name} 不匹配，请先刷新`,
          `Line ${accountInfo.lineNumber} no longer matches account ${accountInfo.name}. Please refresh.`
        )
      );
    }

    const cleanLabel = newDisplayName.trim();

    // Check if there is an indented name: "..." metadata line right under open
    let nameMetaIdx = -1;
    for (let j = idx + 1; j < lines.length; j++) {
      const sub = lines[j];
      if (!sub.trim()) break;
      if (!/^[ \t]+/.test(sub)) break;
      if (/^[ \t]+name:\s+/.test(sub)) {
        nameMetaIdx = j;
        break;
      }
    }

    if (nameMetaIdx !== -1) {
      if (cleanLabel) {
        const indent = (lines[nameMetaIdx].match(/^[ \t]+/) || ["  "])[0];
        const escaped = cleanLabel.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
        lines[nameMetaIdx] = `${indent}name: "${escaped}"`;
      } else {
        lines.splice(nameMetaIdx, 1);
      }
    } else {
      // Update or append inline `; comment` on the open line
      const commentIdx = openLine.indexOf(";");
      const codePart =
        commentIdx !== -1 ? openLine.slice(0, commentIdx).trimEnd() : openLine.trimEnd();
      lines[idx] = cleanLabel ? `${codePart} ; ${cleanLabel}` : codePart;
    }

    await adapter.write(accountInfo.filePath, lines.join(eol));
    return { filePath: accountInfo.filePath, previousContent };
  });
}

export async function closeAccountDirective(
  adapter: BeanFileAdapter,
  accountInfo: AccountInfo,
  closeDate: string
): Promise<UndoEntry> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(closeDate.trim())) {
    throw new Error(bi("关户日期格式必须为 YYYY-MM-DD", "Close date must be YYYY-MM-DD"));
  }
  return withFileLock(accountInfo.filePath, async () => {
    const previousContent = await adapter.read(accountInfo.filePath);
    const eol = detectEol(previousContent);
    const lines = previousContent.split(/\r?\n/);

    const alreadyCloseRe = new RegExp(
      `^\\d{4}-\\d{2}-\\d{2}\\s+close\\s+${escapeRegExp(accountInfo.name)}(?=\\s|$)`
    );
    if (lines.some((l) => alreadyCloseRe.test(l.trim()))) {
      throw new Error(
        bi(
          `账户 ${accountInfo.name} 已经存在 close 指令`,
          `Account ${accountInfo.name} already has a close directive`
        )
      );
    }

    const idx = accountInfo.lineNumber - 1;
    let insertAt = lines.length;
    if (idx >= 0 && idx < lines.length) {
      insertAt = idx + 1;
      while (insertAt < lines.length) {
        const sub = lines[insertAt];
        if (sub.trim() && /^[ \t]+/.test(sub)) {
          insertAt++;
        } else {
          break;
        }
      }
    }

    const closeLine = `${closeDate.trim()} close ${accountInfo.name}`;
    lines.splice(insertAt, 0, closeLine);

    await adapter.write(accountInfo.filePath, lines.join(eol));
    return { filePath: accountInfo.filePath, previousContent };
  });
}

export async function reopenAccountDirective(
  adapter: BeanFileAdapter,
  accountInfo: AccountInfo
): Promise<UndoEntry> {
  return withFileLock(accountInfo.filePath, async () => {
    const previousContent = await adapter.read(accountInfo.filePath);
    const eol = detectEol(previousContent);
    const lines = previousContent.split(/\r?\n/);

    const closeRe = new RegExp(
      `^\\d{4}-\\d{2}-\\d{2}\\s+close\\s+${escapeRegExp(accountInfo.name)}(?=\\s|$)`
    );
    const nextLines = lines.filter((l) => !closeRe.test(l.trim()));
    if (nextLines.length === lines.length) {
      throw new Error(
        bi(
          `未在 ${accountInfo.filePath} 中找到 ${accountInfo.name} 的 close 指令`,
          `No close directive found for ${accountInfo.name} in ${accountInfo.filePath}`
        )
      );
    }

    await adapter.write(accountInfo.filePath, nextLines.join(eol));
    return { filePath: accountInfo.filePath, previousContent };
  });
}

export async function addOpeningBalance(
  adapter: BeanFileAdapter,
  accountsEntryFile: string,
  draft: OpeningBalanceDraft
): Promise<UndoEntry> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date.trim())) {
    throw new Error(bi("日期格式必须为 YYYY-MM-DD", "Date must be YYYY-MM-DD"));
  }
  return withFileLock(accountsEntryFile, async () => {
    const exists = adapter.exists ? await adapter.exists(accountsEntryFile) : true;
    const previousContent = exists ? await adapter.read(accountsEntryFile) : "";
    const eol = previousContent ? detectEol(previousContent) : "\r\n";

    const padDate = minusOneDay(draft.date.trim());
    const equityAccount = draft.equityAccount?.trim() || "Equity:Opening-Balances";
    const sign = draft.amount >= 0 ? "+" : "";
    const formattedAmt = `${sign}${draft.amount.toFixed(2)}`;
    const commentPart = draft.comment?.trim() ? ` ; ${draft.comment.trim()}` : "";

    const block = [
      `${padDate} pad ${draft.account} ${equityAccount}`,
      `${draft.date.trim()} balance ${draft.account} ${formattedAmt} ${draft.currency.trim().toUpperCase()}${commentPart}`,
    ].join(`${eol}${eol}`);

    const trimmed = previousContent.replace(/(\r?\n)*$/, "");
    const nextContent = trimmed ? `${trimmed}${eol}${eol}${block}${eol}` : `${block}${eol}`;

    await adapter.write(accountsEntryFile, nextContent);
    return { filePath: accountsEntryFile, previousContent };
  });
}
