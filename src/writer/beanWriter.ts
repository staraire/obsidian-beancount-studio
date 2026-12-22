import { dirname, joinPath } from "../parser/beancountParser";
import type {
  NewTransactionDraft,
  PostingAccountUpdate,
  UndoEntry,
} from "../types";

export function resolveEntryFilePath(
  mainFile: string,
  date: string,
  pattern?: string
): string {
  const trimmed = pattern?.trim();
  if (!trimmed) return mainFile;
  const [yyyy, mm, dd] = date.split("-");
  const rel = trimmed
    .replace(/\{YYYY\}/g, yyyy || "")
    .replace(/\{MM\}/g, mm || "")
    .replace(/\{DD\}/g, dd || "");
  return joinPath(dirname(mainFile), rel);
}

export interface BeanFileAdapter {
  read: (filePath: string) => Promise<string>;
  write: (filePath: string, content: string) => Promise<void>;
  exists?: (filePath: string) => Promise<boolean>;
}

function detectEol(content: string): "\r\n" | "\n" {
  return content.includes("\r\n") ? "\r\n" : "\n";
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function replaceAccountTokenOnLine(
  line: string,
  oldAccount: string,
  newAccount: string
): string | null {
  const re = new RegExp(`^([ \\t]+)${escapeRegExp(oldAccount)}(?=\\s|$)`);
  if (!re.test(line)) {
    return null;
  }
  return line.replace(re, `$1${newAccount}`);
}

export async function updatePostingAccount(
  adapter: BeanFileAdapter,
  update: PostingAccountUpdate
): Promise<UndoEntry> {
  const entries = await batchUpdatePostings(adapter, [update]);
  return entries[0];
}

export async function batchUpdatePostings(
  adapter: BeanFileAdapter,
  updates: PostingAccountUpdate[]
): Promise<UndoEntry[]> {
  if (updates.length === 0) return [];

  const byFile = new Map<string, PostingAccountUpdate[]>();
  for (const u of updates) {
    if (u.tx.isSynthetic) {
      throw new Error("不能直接修改系统自动生成的均摊或平账交易");
    }
    const posting = u.tx.postings[u.postingIndex];
    if (!posting || posting.lineNumber <= 0) {
      throw new Error(`找不到对应的分录行号: ${u.tx.payee || u.tx.narration}`);
    }
    if (posting.account === u.newAccount) continue;
    const list = byFile.get(u.tx.filePath) ?? [];
    list.push(u);
    byFile.set(u.tx.filePath, list);
  }

  const undoEntries: UndoEntry[] = [];

  for (const [filePath, fileUpdates] of byFile.entries()) {
    const previousContent = await adapter.read(filePath);
    const eol = detectEol(previousContent);
    const lines = previousContent.split(/\r?\n/);

    for (const u of fileUpdates) {
      const posting = u.tx.postings[u.postingIndex];
      const lineIdx = posting.lineNumber - 1;
      if (lineIdx < 0 || lineIdx >= lines.length) {
        throw new Error(`行号越界 (${filePath}:${posting.lineNumber})`);
      }

      // Guard: if transaction has orderId, verify it exists inside the expected block
      const orderId = u.tx.meta.orderId;
      if (orderId) {
        const blockStart = Math.max(0, u.tx.startLine - 1);
        const blockEnd = Math.min(lines.length, u.tx.endLine + 1);
        const blockText = lines.slice(blockStart, blockEnd).join("\n");
        if (!blockText.includes(orderId)) {
          throw new Error(
            `文件 ${filePath} 在第 ${u.tx.startLine} 行附近已发生变化（未找到 orderId ${orderId}），请先刷新看板`
          );
        }
      }

      const oldLine = lines[lineIdx];
      const newLine = replaceAccountTokenOnLine(
        oldLine,
        posting.account,
        u.newAccount
      );
      if (newLine === null) {
        throw new Error(
          `第 ${posting.lineNumber} 行与预期账户 ${posting.account} 不匹配，请先刷新看板`
        );
      }
      lines[lineIdx] = newLine;
    }

    const nextContent = lines.join(eol);
    await adapter.write(filePath, nextContent);
    undoEntries.push({ filePath, previousContent });
  }

  return undoEntries;
}

export async function restoreUndoEntries(
  adapter: BeanFileAdapter,
  undoEntries: UndoEntry[]
): Promise<void> {
  // Restore in reverse order in case same file appears multiple times
  for (let i = undoEntries.length - 1; i >= 0; i--) {
    const entry = undoEntries[i];
    await adapter.write(entry.filePath, entry.previousContent);
  }
}

export function formatNewTransaction(
  draft: NewTransactionDraft,
  eol: "\r\n" | "\n" = "\r\n"
): string {
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const header = draft.payee.trim()
    ? `${draft.date} ${draft.flag} "${esc(draft.payee.trim())}" "${esc(draft.narration.trim())}"`
    : `${draft.date} ${draft.flag} "${esc(draft.narration.trim())}"`;
  const amt = Math.abs(draft.amount).toFixed(2);
  const lines = [header];
  if (draft.categoryNote?.trim()) {
    lines.push(`\tcategory: "${esc(draft.categoryNote.trim())}"`);
  }
  lines.push(`\tsource: "BeancountStudio"`);
  lines.push(`\t${draft.toAccount} ${amt} ${draft.currency}`);
  lines.push(`\t${draft.fromAccount} -${amt} ${draft.currency}`);
  return lines.join(eol);
}

export async function appendTransaction(
  adapter: BeanFileAdapter,
  targetFilePath: string,
  draft: NewTransactionDraft,
  insertBeforeMarker?: string
): Promise<UndoEntry> {
  const exists = adapter.exists ? await adapter.exists(targetFilePath) : true;
  const previousContent = exists ? await adapter.read(targetFilePath) : "";
  const eol = previousContent ? detectEol(previousContent) : "\r\n";
  const txBlock = formatNewTransaction(draft, eol);

  let nextContent: string;
  const marker = insertBeforeMarker?.trim() || "";
  const markerIdx = marker ? previousContent.indexOf(marker) : -1;

  if (markerIdx !== -1) {
    const before = previousContent.slice(0, markerIdx).replace(/(\r?\n)*$/, "");
    const after = previousContent.slice(markerIdx);
    nextContent = `${before}${eol}${eol}${txBlock}${eol}${eol}${after}`;
  } else if (!previousContent.trim()) {
    nextContent = `${txBlock}${eol}`;
  } else {
    const trimmedEnd = previousContent.replace(/(\r?\n)*$/, "");
    nextContent = `${trimmedEnd}${eol}${eol}${txBlock}${eol}`;
  }

  await adapter.write(targetFilePath, nextContent);
  return { filePath: targetFilePath, previousContent };
}
