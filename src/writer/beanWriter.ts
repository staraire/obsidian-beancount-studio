import { dirname, joinPath, normalizePath } from "../parser/beancountParser";
import type {
  BalanceAssertionDraft,
  NewTransactionDraft,
  NoteDirectiveDraft,
  PostingAccountUpdate,
  Transaction,
  TransactionDraft,
  UndoEntry,
} from "../types";
import { bi } from "../i18n";
import { withFileLock } from "./fileLock";

const VALID_ACCOUNT_RE = /^(Assets|Liabilities|Equity|Income|Expenses)(:[A-Za-z0-9\-_]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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
  mkdir?: (dirPath: string) => Promise<void>;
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
      throw new Error(
        bi(
          "不能直接修改系统自动生成的均摊或平账交易",
          "Cannot directly edit synthetic amortized or pad transactions"
        )
      );
    }
    const posting = u.tx.postings[u.postingIndex];
    if (!posting || posting.lineNumber <= 0) {
      throw new Error(
        bi(
          `找不到对应的分录行号: ${u.tx.payee || u.tx.narration}`,
          `Posting line number not found for: ${u.tx.payee || u.tx.narration}`
        )
      );
    }
    if (posting.account === u.newAccount) continue;
    const list = byFile.get(u.tx.filePath) ?? [];
    list.push(u);
    byFile.set(u.tx.filePath, list);
  }

  const undoEntries: UndoEntry[] = [];

  for (const [filePath, fileUpdates] of byFile.entries()) {
    const entry = await withFileLock(filePath, async () => {
      const previousContent = await adapter.read(filePath);
      const eol = detectEol(previousContent);
      const lines = previousContent.split(/\r?\n/);

      for (const u of fileUpdates) {
        const posting = u.tx.postings[u.postingIndex];
        const lineIdx = posting.lineNumber - 1;
        if (lineIdx < 0 || lineIdx >= lines.length) {
          throw new Error(
            bi(
              `行号越界 (${filePath}:${posting.lineNumber})`,
              `Line out of range (${filePath}:${posting.lineNumber})`
            )
          );
        }

        // Guard: if transaction has orderId, verify it exists inside the expected block
        const orderId = u.tx.meta.orderId;
        if (orderId) {
          const blockStart = Math.max(0, u.tx.startLine - 1);
          const blockEnd = Math.min(lines.length, u.tx.endLine + 1);
          const blockText = lines.slice(blockStart, blockEnd).join("\n");
          if (!blockText.includes(orderId)) {
            throw new Error(
              bi(
                `文件 ${filePath} 在第 ${u.tx.startLine} 行附近已发生变化（未找到 orderId ${orderId}），请先刷新看板`,
                `File ${filePath} changed near line ${u.tx.startLine} (orderId ${orderId} not found). Please refresh.`
              )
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
            bi(
              `第 ${posting.lineNumber} 行与预期账户 ${posting.account} 不匹配，请先刷新看板`,
              `Line ${posting.lineNumber} no longer matches account ${posting.account}. Please refresh.`
            )
          );
        }
        lines[lineIdx] = newLine;
      }

      const nextContent = lines.join(eol);
      await adapter.write(filePath, nextContent);
      return { filePath, previousContent };
    });
    undoEntries.push(entry);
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
    await withFileLock(entry.filePath, async () => {
      await adapter.write(entry.filePath, entry.previousContent);
    });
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

async function ensureParentDir(
  adapter: BeanFileAdapter,
  filePath: string
): Promise<void> {
  if (!adapter.exists || !adapter.mkdir) return;
  const parent = dirname(normalizePath(filePath));
  if (!parent) return;
  const segments = parent.split("/");
  let current = "";
  for (const seg of segments) {
    current = current ? `${current}/${seg}` : seg;
    if (!(await adapter.exists(current))) {
      await adapter.mkdir(current);
    }
  }
}

async function insertBlockIntoFile(
  adapter: BeanFileAdapter,
  targetFilePath: string,
  block: string,
  insertBeforeMarker?: string,
  mode: "before-marker" | "after-marker" = "before-marker"
): Promise<UndoEntry> {
  return withFileLock(targetFilePath, async () => {
    const exists = adapter.exists ? await adapter.exists(targetFilePath) : true;
    const previousContent = exists ? await adapter.read(targetFilePath) : "";
    const eol = previousContent ? detectEol(previousContent) : "\r\n";
    const normalizedBlock = block.replace(/\r?\n/g, eol);

    let nextContent: string;
    const marker = insertBeforeMarker?.trim() || "";
    const markerIdx = marker ? previousContent.indexOf(marker) : -1;

    if (mode === "after-marker") {
      if (!previousContent.trim()) {
        nextContent = marker
          ? `${marker}${eol}${normalizedBlock}${eol}`
          : `${normalizedBlock}${eol}`;
      } else if (markerIdx !== -1) {
        const trimmedEnd = previousContent.replace(/(\r?\n)*$/, "");
        nextContent = `${trimmedEnd}${eol}${eol}${normalizedBlock}${eol}`;
      } else {
        const trimmedEnd = previousContent.replace(/(\r?\n)*$/, "");
        nextContent = marker
          ? `${trimmedEnd}${eol}${eol}${marker}${eol}${normalizedBlock}${eol}`
          : `${trimmedEnd}${eol}${eol}${normalizedBlock}${eol}`;
      }
    } else if (markerIdx !== -1) {
      const before = previousContent.slice(0, markerIdx).replace(/(\r?\n)*$/, "");
      const after = previousContent.slice(markerIdx);
      nextContent = `${before}${eol}${eol}${normalizedBlock}${eol}${eol}${after}`;
    } else if (!previousContent.trim()) {
      nextContent = marker
        ? `${normalizedBlock}${eol}${eol}${marker}${eol}`
        : `${normalizedBlock}${eol}`;
    } else {
      const trimmedEnd = previousContent.replace(/(\r?\n)*$/, "");
      nextContent = `${trimmedEnd}${eol}${eol}${normalizedBlock}${eol}`;
    }

    await ensureParentDir(adapter, targetFilePath);
    await adapter.write(targetFilePath, nextContent);
    return { filePath: targetFilePath, previousContent };
  });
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
  return insertBlockIntoFile(adapter, targetFilePath, txBlock, insertBeforeMarker);
}

export interface TransactionValidationResult {
  valid: boolean;
  errors: string[];
  elidedCount: number;
  elidedIndex: number; // -1 if none or multiple
  perCurrencyResiduals: Record<string, number>;
}

function escapeBeanString(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function sanitizeToken(raw: string, prefix: "#" | "^"): string {
  const stripped = raw.trim().replace(new RegExp(`^[${prefix === "#" ? "#" : "\\^"}]+`), "");
  return stripped.replace(/\s+/g, "-");
}

export function validateTransactionDraft(
  draft: TransactionDraft
): TransactionValidationResult {
  const errors: string[] = [];
  if (!DATE_RE.test(draft.date.trim())) {
    errors.push(bi("日期格式必须为 YYYY-MM-DD", "Date must be YYYY-MM-DD"));
  }
  if (!draft.postings || draft.postings.length < 2) {
    errors.push(bi("至少需要 2 条分录", "At least 2 postings are required"));
  }

  let elidedCount = 0;
  let elidedIndex = -1;
  const perCurrencyResiduals: Record<string, number> = {};

  draft.postings.forEach((p, idx) => {
    const acc = p.account.trim();
    if (!acc || !VALID_ACCOUNT_RE.test(acc)) {
      errors.push(
        bi(
          `第 ${idx + 1} 条分录的账户格式无效`,
          `Posting #${idx + 1} has an invalid account format`
        )
      );
    }
    const amtRaw = p.amount.trim();
    if (!amtRaw) {
      elidedCount += 1;
      elidedIndex = idx;
      return;
    }
    const num = Number(amtRaw);
    if (!Number.isFinite(num)) {
      errors.push(
        bi(
          `第 ${idx + 1} 条分录的金额无效`,
          `Posting #${idx + 1} has an invalid amount`
        )
      );
      return;
    }
    const ccy = (p.currency || "").trim().toUpperCase();
    if (!ccy) {
      errors.push(
        bi(
          `第 ${idx + 1} 条分录缺少币种`,
          `Posting #${idx + 1} is missing a currency`
        )
      );
      return;
    }
    perCurrencyResiduals[ccy] = (perCurrencyResiduals[ccy] ?? 0) + num;
  });

  if (elidedCount > 1) {
    errors.push(
      bi(
        "最多只能留空 1 条分录用于自动平衡",
        "At most 1 posting amount can be omitted for auto-balancing"
      )
    );
  }

  if (elidedCount === 0) {
    for (const [ccy, sum] of Object.entries(perCurrencyResiduals)) {
      if (Math.abs(sum) >= 0.005) {
        errors.push(
        bi(
          `${ccy} 借贷不平衡（差额 ${sum > 0 ? "+" : ""}${sum.toFixed(2)}）`,
          `${ccy} postings do not balance (diff ${sum > 0 ? "+" : ""}${sum.toFixed(2)})`
        )
      );
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    elidedCount,
    elidedIndex: elidedCount === 1 ? elidedIndex : -1,
    perCurrencyResiduals,
  };
}

export function formatTransactionBlock(
  draft: TransactionDraft,
  eol: "\r\n" | "\n" = "\r\n",
  isNew = true
): string {
  const payee = draft.payee.trim();
  const narration = draft.narration.trim();
  let header = payee
    ? `${draft.date.trim()} ${draft.flag} "${escapeBeanString(payee)}" "${escapeBeanString(narration)}"`
    : `${draft.date.trim()} ${draft.flag} "${escapeBeanString(narration)}"`;

  const tags = draft.tags
    .map((t) => sanitizeToken(t, "#"))
    .filter(Boolean)
    .map((t) => `#${t}`);
  const links = draft.links
    .map((l) => sanitizeToken(l, "^"))
    .filter(Boolean)
    .map((l) => `^${l}`);
  if (tags.length > 0) header += ` ${tags.join(" ")}`;
  if (links.length > 0) header += ` ${links.join(" ")}`;

  const lines = [header];
  const metaEntries = Object.entries(draft.meta ?? {}).filter(
    ([k, v]) => k.trim() && v !== undefined && v !== null
  );
  let hasSource = false;
  for (const [k, v] of metaEntries) {
    if (k.trim() === "source") hasSource = true;
    lines.push(`\t${k.trim()}: "${escapeBeanString(String(v))}"`);
  }
  if (isNew && !hasSource) {
    lines.push(`\tsource: "BeancountStudio"`);
  }

  for (const p of draft.postings) {
    const acc = p.account.trim();
    const amtRaw = p.amount.trim();
    const ccy = (p.currency || "").trim().toUpperCase();
    const comment = p.comment?.trim();
    let line = `\t${acc}`;
    if (amtRaw !== "") {
      const num = Number(amtRaw);
      const formattedAmt = Number.isFinite(num) ? num.toFixed(2) : amtRaw;
      line += ` ${formattedAmt} ${ccy}`;
    }
    if (comment) {
      line += ` ; ${comment}`;
    }
    lines.push(line);
  }

  return lines.join(eol);
}

export async function appendMultiTransaction(
  adapter: BeanFileAdapter,
  targetFilePath: string,
  draft: TransactionDraft,
  insertBeforeMarker?: string
): Promise<UndoEntry> {
  const exists = adapter.exists ? await adapter.exists(targetFilePath) : true;
  const previousContent = exists ? await adapter.read(targetFilePath) : "";
  const eol = previousContent ? detectEol(previousContent) : "\r\n";
  const txBlock = formatTransactionBlock(draft, eol, true);
  return insertBlockIntoFile(adapter, targetFilePath, txBlock, insertBeforeMarker);
}

function assertTransactionBlockMatch(
  originalTx: Transaction,
  lines: string[]
): void {
  if (originalTx.isSynthetic) {
    throw new Error(
      bi(
        "不能直接修改或删除系统自动生成的均摊或平账交易",
        "Cannot edit or delete synthetic amortized or pad transactions"
      )
    );
  }
  const startIdx = originalTx.startLine - 1;
  const endIdx = originalTx.endLine - 1;
  if (startIdx < 0 || endIdx >= lines.length || startIdx > endIdx) {
    throw new Error(
      bi(
        `行号越界 (${originalTx.filePath}:${originalTx.startLine}-${originalTx.endLine})，请先刷新看板`,
        `Line out of range (${originalTx.filePath}:${originalTx.startLine}-${originalTx.endLine}). Please refresh.`
      )
    );
  }
  const headerLine = lines[startIdx].trimStart();
  if (!headerLine.startsWith(originalTx.date)) {
    throw new Error(
      bi(
        `文件 ${originalTx.filePath} 在第 ${originalTx.startLine} 行已发生变化（预期日期 ${originalTx.date}），请先刷新看板`,
        `File ${originalTx.filePath} changed at line ${originalTx.startLine} (expected date ${originalTx.date}). Please refresh.`
      )
    );
  }
  const orderId = originalTx.meta.orderId;
  if (orderId) {
    const blockText = lines.slice(startIdx, endIdx + 1).join("\n");
    if (!blockText.includes(orderId)) {
      throw new Error(
        bi(
          `文件 ${originalTx.filePath} 在第 ${originalTx.startLine} 行附近已发生变化（未找到 orderId ${orderId}），请先刷新看板`,
          `File ${originalTx.filePath} changed near line ${originalTx.startLine} (orderId ${orderId} not found). Please refresh.`
        )
      );
    }
  }
}

export async function replaceTransaction(
  adapter: BeanFileAdapter,
  originalTx: Transaction,
  draft: TransactionDraft
): Promise<UndoEntry> {
  return withFileLock(originalTx.filePath, async () => {
    const previousContent = await adapter.read(originalTx.filePath);
    const eol = detectEol(previousContent);
    const lines = previousContent.split(/\r?\n/);

    assertTransactionBlockMatch(originalTx, lines);

    const startIdx = originalTx.startLine - 1;
    const deleteCount = originalTx.endLine - originalTx.startLine + 1;
    const replacementLines = formatTransactionBlock(draft, eol, false).split(eol);
    lines.splice(startIdx, deleteCount, ...replacementLines);

    const nextContent = lines.join(eol);
    await adapter.write(originalTx.filePath, nextContent);
    return { filePath: originalTx.filePath, previousContent };
  });
}

export async function deleteTransaction(
  adapter: BeanFileAdapter,
  originalTx: Transaction
): Promise<UndoEntry> {
  return withFileLock(originalTx.filePath, async () => {
    const previousContent = await adapter.read(originalTx.filePath);
    const eol = detectEol(previousContent);
    const lines = previousContent.split(/\r?\n/);

    assertTransactionBlockMatch(originalTx, lines);

    const startIdx = originalTx.startLine - 1;
    let deleteCount = originalTx.endLine - originalTx.startLine + 1;
    // Remove one immediately following blank line to avoid accumulating blank gaps
    if (startIdx + deleteCount < lines.length && lines[startIdx + deleteCount].trim() === "") {
      deleteCount += 1;
    }
    lines.splice(startIdx, deleteCount);

    const nextContent = lines.join(eol);
    await adapter.write(originalTx.filePath, nextContent);
    return { filePath: originalTx.filePath, previousContent };
  });
}

function previousDateStr(dateStr: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return dateStr.trim();
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - 1));
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${mo}-${d}`;
}

export function formatBalanceAssertion(
  draft: BalanceAssertionDraft,
  eol: "\r\n" | "\n" = "\r\n"
): string {
  const lines: string[] = [];
  const padSrc = draft.padSourceAccount?.trim();
  if (padSrc) {
    // Beancount evaluates balance assertions at the start of the date, so pad must precede it
    const padDate = previousDateStr(draft.date);
    lines.push(`${padDate} pad ${draft.account.trim()} ${padSrc}`);
  }
  const comment = draft.comment?.trim();
  const suffix = comment ? ` ; ${comment}` : "";
  lines.push(
    `${draft.date.trim()} balance ${draft.account.trim()} ${draft.amount.toFixed(2)} ${draft.currency.trim().toUpperCase()}${suffix}`
  );
  return lines.join(`${eol}${eol}`);
}

export async function appendBalanceAssertion(
  adapter: BeanFileAdapter,
  targetFilePath: string,
  draft: BalanceAssertionDraft,
  insertBeforeMarker?: string
): Promise<UndoEntry> {
  const exists = adapter.exists ? await adapter.exists(targetFilePath) : true;
  const previousContent = exists ? await adapter.read(targetFilePath) : "";
  const eol = previousContent ? detectEol(previousContent) : "\r\n";
  const block = formatBalanceAssertion(draft, eol);
  return insertBlockIntoFile(
    adapter,
    targetFilePath,
    block,
    insertBeforeMarker,
    "after-marker"
  );
}

export function formatNoteDirective(
  draft: NoteDirectiveDraft,
  _eol: "\r\n" | "\n" = "\r\n"
): string {
  return `${draft.date.trim()} note ${draft.account.trim()} "${escapeBeanString(draft.comment.trim())}"`;
}

export async function appendNoteDirective(
  adapter: BeanFileAdapter,
  targetFilePath: string,
  draft: NoteDirectiveDraft,
  insertBeforeMarker?: string
): Promise<UndoEntry> {
  const exists = adapter.exists ? await adapter.exists(targetFilePath) : true;
  const previousContent = exists ? await adapter.read(targetFilePath) : "";
  const eol = previousContent ? detectEol(previousContent) : "\r\n";
  const block = formatNoteDirective(draft, eol);
  return insertBlockIntoFile(adapter, targetFilePath, block, insertBeforeMarker);
}

async function ensureIncludeLine(
  adapter: BeanFileAdapter,
  includeFilePath: string,
  includeTargetRel: string
): Promise<UndoEntry | null> {
  return withFileLock(includeFilePath, async () => {
    const exists = adapter.exists ? await adapter.exists(includeFilePath) : false;
    const previousContent = exists ? await adapter.read(includeFilePath) : "";
    const escaped = includeTargetRel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const alreadyRe = new RegExp(`^\\s*include\\s+"${escaped}"`, "m");
    if (alreadyRe.test(previousContent)) {
      return null;
    }

    const eol = previousContent ? detectEol(previousContent) : "\n";
    const incLine = `include "${includeTargetRel}"`;
    let nextContent: string;

    if (!previousContent.trim()) {
      nextContent = `${incLine}${eol}`;
    } else {
      const lines = previousContent.split(/\r?\n/);
      let lastIncIdx = -1;
      for (let i = 0; i < lines.length; i++) {
        if (/^\s*include\s+"/.test(lines[i])) {
          lastIncIdx = i;
        }
      }
      if (lastIncIdx >= 0) {
        lines.splice(lastIncIdx + 1, 0, incLine);
        nextContent = lines.join(eol);
      } else {
        const trimmedEnd = previousContent.replace(/(\r?\n)*$/, "");
        nextContent = `${trimmedEnd}${eol}${incLine}${eol}`;
      }
    }

    await ensureParentDir(adapter, includeFilePath);
    await adapter.write(includeFilePath, nextContent);
    return { filePath: includeFilePath, previousContent };
  });
}

export async function ensureIncludeChain(
  adapter: BeanFileAdapter,
  mainFile: string,
  targetFile: string
): Promise<UndoEntry[]> {
  const normMain = normalizePath(mainFile);
  const normTarget = normalizePath(targetFile);
  if (!normMain || !normTarget || normMain === normTarget) {
    return [];
  }

  const rootDir = dirname(normMain);
  const prefix = rootDir ? `${rootDir}/` : "";
  if (prefix && !normTarget.startsWith(prefix)) {
    return [];
  }
  const relFromRoot = prefix ? normTarget.slice(prefix.length) : normTarget;
  const undos: UndoEntry[] = [];

  const monthlyMatch = /^bills\/(\d{4})\/([^/]+\.(?:bean|beancount))$/i.exec(
    relFromRoot
  );
  if (
    monthlyMatch &&
    monthlyMatch[2].toLowerCase() !== `${monthlyMatch[1]}.bean` &&
    monthlyMatch[2].toLowerCase() !== `${monthlyMatch[1]}.beancount`
  ) {
    const year = monthlyMatch[1];
    const fileName = monthlyMatch[2];
    const yearRel = `bills/${year}/${year}.bean`;
    const yearFile = rootDir ? joinPath(rootDir, yearRel) : yearRel;
    const u1 = await ensureIncludeLine(adapter, yearFile, fileName);
    if (u1) undos.push(u1);
    const u2 = await ensureIncludeLine(adapter, normMain, yearRel);
    if (u2) undos.push(u2);
  } else {
    const u = await ensureIncludeLine(adapter, normMain, relFromRoot);
    if (u) undos.push(u);
  }

  return undos;
}

export async function importTransactionsBatch(
  adapter: BeanFileAdapter,
  mainFile: string,
  entryFilePattern: string | undefined,
  insertBeforeMarker: string | undefined,
  drafts: TransactionDraft[]
): Promise<{ undoEntries: UndoEntry[]; writtenFiles: string[]; count: number }> {
  if (drafts.length === 0) {
    return { undoEntries: [], writtenFiles: [], count: 0 };
  }

  const byFile = new Map<string, TransactionDraft[]>();
  for (const d of drafts) {
    const target = resolveEntryFilePath(mainFile, d.date, entryFilePattern);
    const list = byFile.get(target) ?? [];
    list.push(d);
    byFile.set(target, list);
  }

  const undoEntries: UndoEntry[] = [];
  const writtenFiles: string[] = [];

  const sortedEntries = Array.from(byFile.entries()).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  for (const [targetFile, fileDrafts] of sortedEntries) {
    const sorted = [...fileDrafts].sort((a, b) =>
      a.date < b.date ? -1 : a.date > b.date ? 1 : 0
    );
    const exists = adapter.exists ? await adapter.exists(targetFile) : true;
    const previousContent = exists ? await adapter.read(targetFile) : "";
    const eol = previousContent ? detectEol(previousContent) : "\r\n";
    const block = sorted
      .map((d) => formatTransactionBlock(d, eol, true))
      .join(`${eol}${eol}`);

    const undo = await insertBlockIntoFile(
      adapter,
      targetFile,
      block,
      insertBeforeMarker
    );
    undoEntries.push(undo);
    const incUndos = await ensureIncludeChain(adapter, mainFile, targetFile);
    undoEntries.push(...incUndos);
    writtenFiles.push(targetFile);
  }

  return { undoEntries, writtenFiles, count: drafts.length };
}

export async function appendBalanceAssertionsBatch(
  adapter: BeanFileAdapter,
  mainFile: string,
  entryFilePattern: string | undefined,
  insertBeforeMarker: string | undefined,
  drafts: BalanceAssertionDraft[]
): Promise<{ undoEntries: UndoEntry[]; writtenFiles: string[]; count: number }> {
  if (drafts.length === 0) {
    return { undoEntries: [], writtenFiles: [], count: 0 };
  }

  const byFile = new Map<string, BalanceAssertionDraft[]>();
  for (const d of drafts) {
    const target = resolveEntryFilePath(mainFile, d.date, entryFilePattern);
    const list = byFile.get(target) ?? [];
    list.push(d);
    byFile.set(target, list);
  }

  const undoEntries: UndoEntry[] = [];
  const writtenFiles: string[] = [];

  for (const [targetFile, fileDrafts] of Array.from(byFile.entries()).sort(
    ([a], [b]) => a.localeCompare(b)
  )) {
    const exists = adapter.exists ? await adapter.exists(targetFile) : true;
    const previousContent = exists ? await adapter.read(targetFile) : "";
    const eol = previousContent ? detectEol(previousContent) : "\r\n";
    const block = fileDrafts
      .map((d) => formatBalanceAssertion(d, eol))
      .join(`${eol}${eol}`);

    const undo = await insertBlockIntoFile(
      adapter,
      targetFile,
      block,
      insertBeforeMarker,
      "after-marker"
    );
    undoEntries.push(undo);
    const incUndos = await ensureIncludeChain(adapter, mainFile, targetFile);
    undoEntries.push(...incUndos);
    writtenFiles.push(targetFile);
  }

  return { undoEntries, writtenFiles, count: drafts.length };
}
