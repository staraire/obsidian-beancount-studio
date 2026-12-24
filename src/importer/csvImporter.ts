import type {
  ImportAccountMapRule,
  ImportCategoryRule,
  Transaction,
  TransactionDraft,
} from "../types";
import { applyDegRules, type DegConfig } from "./degRules";
import { bi, fallbackCurrency } from "../i18n";

export type CsvPresetId = "wechat" | "alipay" | "custom";
export type ImportDirection = "expense" | "income" | "transfer" | "refund";

export interface CsvColumnMapping {
  dateCol: number;
  payeeCol: number;
  narrationCol: number;
  amountCol: number;
  directionCol: number; // -1 if absent
  methodCol: number; // -1 if absent
  orderIdCol: number; // -1 if absent
  categoryCol: number; // -1 if absent
  statusCol: number; // -1 if absent
}

export interface CsvDetectionResult {
  preset: CsvPresetId;
  headerRowIndex: number;
  headers: string[];
  dataRows: string[][];
  mapping: CsvColumnMapping;
}

export interface ImportPreviewOptions {
  currency: string;
  defaultPaymentAccount: string;
  defaultExpenseAccount: string;
  defaultIncomeAccount: string;
  categoryRules: ImportCategoryRule[];
  accountMaps: ImportAccountMapRule[];
  existingTransactions: Transaction[];
  degConfig?: DegConfig;
}

export interface ImportPreviewRow {
  rowIndex: number;
  date: string;
  payee: string;
  narration: string;
  rawAmount: number;
  direction: ImportDirection;
  method: string;
  orderId: string;
  rawCategory: string;
  rawStatus: string;
  paymentAccount: string;
  targetAccount: string;
  duplicateReason?: string;
  skipReason?: string;
  selected: boolean;
  needsCategory: boolean;
}

export function decodeCsvBytes(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let utf8 = new TextDecoder("utf-8").decode(bytes);
  if (utf8.charCodeAt(0) === 0xfeff) {
    utf8 = utf8.slice(1);
  }
  if (!utf8.includes("\uFFFD")) {
    return utf8;
  }
  for (const enc of ["gb18030", "gbk"]) {
    try {
      let decoded = new TextDecoder(enc).decode(bytes);
      if (decoded.charCodeAt(0) === 0xfeff) {
        decoded = decoded.slice(1);
      }
      return decoded;
    } catch {
      // Try next decoder
    }
  }
  return utf8;
}

export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  const len = text.length;

  while (i < len) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < len && text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === ",") {
      row.push(field.trim());
      field = "";
      i++;
      continue;
    }
    if (ch === "\r") {
      row.push(field.trim());
      field = "";
      rows.push(row);
      row = [];
      if (i + 1 < len && text[i + 1] === "\n") i += 2;
      else i++;
      continue;
    }
    if (ch === "\n") {
      row.push(field.trim());
      field = "";
      rows.push(row);
      row = [];
      i++;
      continue;
    }
    field += ch;
    i++;
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell !== ""));
}

function findCol(headers: string[], patterns: RegExp[]): number {
  for (const re of patterns) {
    const idx = headers.findIndex((h) => re.test(h.trim()));
    if (idx !== -1) return idx;
  }
  return -1;
}

export function detectCsvPresetAndHeader(rows: string[][]): CsvDetectionResult {
  const scanLimit = Math.min(rows.length, 40);
  let headerRowIndex = 0;
  let preset: CsvPresetId = "custom";

  for (let i = 0; i < scanLimit; i++) {
    const joined = rows[i].join(" ");
    if (
      joined.includes("交易时间") &&
      joined.includes("交易对方") &&
      (joined.includes("金额(元)") || joined.includes("交易单号"))
    ) {
      headerRowIndex = i;
      preset = "wechat";
      break;
    }
    if (
      joined.includes("交易时间") &&
      joined.includes("商品说明") &&
      (joined.includes("收/付款方式") || joined.includes("交易分类"))
    ) {
      headerRowIndex = i;
      preset = "alipay";
      break;
    }
  }

  if (preset === "custom") {
    for (let i = 0; i < scanLimit; i++) {
      const cells = rows[i];
      if (cells.length < 3) continue;
      const hasDate = cells.some((c) => /date|日期|时间/i.test(c));
      const hasAmt = cells.some((c) => /amount|金额|支出|收入/i.test(c));
      if (hasDate && hasAmt) {
        headerRowIndex = i;
        break;
      }
    }
  }

  const headers = rows[headerRowIndex] ?? [];
  const dataRows = rows.slice(headerRowIndex + 1).filter((r) => r.length >= 2);

  let mapping: CsvColumnMapping;
  if (preset === "wechat") {
    mapping = {
      dateCol: findCol(headers, [/交易时间/]),
      payeeCol: findCol(headers, [/交易对方/]),
      narrationCol: findCol(headers, [/商品/]),
      amountCol: findCol(headers, [/金额\(元\)/, /金额/]),
      directionCol: findCol(headers, [/收\/支/]),
      methodCol: findCol(headers, [/支付方式/]),
      orderIdCol: findCol(headers, [/交易单号/]),
      categoryCol: findCol(headers, [/交易类型/]),
      statusCol: findCol(headers, [/当前状态/]),
    };
  } else if (preset === "alipay") {
    mapping = {
      dateCol: findCol(headers, [/交易时间/]),
      payeeCol: findCol(headers, [/交易对方/]),
      narrationCol: findCol(headers, [/商品说明/, /商品名称/]),
      amountCol: findCol(headers, [/金额/]),
      directionCol: findCol(headers, [/收\/支/]),
      methodCol: findCol(headers, [/收\/付款方式/, /支付方式/]),
      orderIdCol: findCol(headers, [/交易订单号/, /交易号/]),
      categoryCol: findCol(headers, [/交易分类/, /类型/]),
      statusCol: findCol(headers, [/交易状态/]),
    };
  } else {
    mapping = {
      dateCol: findCol(headers, [/交易时间/, /日期/, /时间/, /^date$/i]),
      payeeCol: findCol(headers, [/交易对方/, /商户/, /对方/, /payee/i, /merchant/i]),
      narrationCol: findCol(headers, [/商品/, /说明/, /摘要/, /备注/, /desc/i, /narration/i, /memo/i]),
      amountCol: findCol(headers, [/金额/, /amount/i]),
      directionCol: findCol(headers, [/收\/支/, /方向/, /类型/, /direction/i]),
      methodCol: findCol(headers, [/支付方式/, /付款方式/, /账户/, /method/i, /account/i]),
      orderIdCol: findCol(headers, [/单号/, /流水号/, /order/i, /id$/i]),
      categoryCol: findCol(headers, [/分类/, /category/i]),
      statusCol: findCol(headers, [/状态/, /status/i]),
    };
  }

  return { preset, headerRowIndex, headers, dataRows, mapping };
}

function normalizeDate(raw: string): string {
  const s = raw.trim();
  const m = /(\d{4})[/年.-](\d{1,2})[/月.-](\d{1,2})/.exec(s);
  if (!m) return "";
  return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
}

function extractTimeHHMM(raw: string): string {
  const m = /(\d{1,2}):(\d{2})/.exec(raw.trim());
  if (!m) return "";
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

function parseAmount(raw: string): number {
  const cleaned = raw.replace(/[¥￥$,\s]/g, "");
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : NaN;
}

function inferDirection(
  rawDirection: string,
  signedAmount: number
): ImportDirection {
  const d = rawDirection.trim();
  if (/支出|debit|expense|out/i.test(d)) return "expense";
  if (/收入|credit|income|in/i.test(d)) return "income";
  if (/不计收支|转账|互转|中性|transfer/i.test(d)) return "transfer";
  if (signedAmount < 0) return "expense";
  if (signedAmount > 0) return "income";
  return "expense";
}

function isClosedStatus(rawStatus: string): string | undefined {
  const s = rawStatus.trim();
  if (!s) return undefined;
  if (/交易关闭|已关闭|失败|已撤销/.test(s)) return s;
  return undefined;
}

function cleanText(raw: string): string {
  const s = raw.trim();
  return s === "/" || s === "-" ? "" : s;
}

export function buildImportPreview(
  dataRows: string[][],
  mapping: CsvColumnMapping,
  options: ImportPreviewOptions
): ImportPreviewRow[] {
  const existingOrderIds = new Set<string>();
  const existingOrderExpense = new Map<string, string>();
  const existingFuzzy: Array<{ date: string; amount: number; hay: string }> = [];

  for (const tx of options.existingTransactions) {
    if (tx.isSynthetic) continue;
    const exp = tx.postings.find((p) => p.account.startsWith("Expenses:"));
    const inc = tx.postings.find((p) => p.account.startsWith("Income:"));
    if (tx.meta.orderId) {
      const oid = tx.meta.orderId.trim();
      existingOrderIds.add(oid);
      if (exp) {
        existingOrderExpense.set(oid, exp.account);
      }
    }
    const primary = exp || inc || tx.postings[0];
    if (primary && primary.amount !== null) {
      existingFuzzy.push({
        date: tx.date,
        amount: Math.abs(primary.amount),
        hay: `${tx.payee} ${tx.narration}`.toLowerCase(),
      });
    }
  }

  const getCell = (row: string[], col: number) =>
    col >= 0 && col < row.length ? row[col] : "";

  interface PendingPreview {
    row: ImportPreviewRow;
    isRefund: boolean;
    origOrderId: string;
    closedReason?: string;
    degIgnore: boolean;
    degTargetAccount?: string;
    matchedRule: boolean;
  }

  const pending: PendingPreview[] = [];
  const csvOrders = new Map<string, { closed: boolean; targetAccount: string }>();

  dataRows.forEach((row, idx) => {
    const rawDateStr = getCell(row, mapping.dateCol);
    const date = normalizeDate(rawDateStr);
    const rawTime = extractTimeHHMM(rawDateStr);
    const amtRaw = parseAmount(getCell(row, mapping.amountCol));
    if (!date || Number.isNaN(amtRaw) || Math.abs(amtRaw) < 0.005) {
      return;
    }

    const payee = cleanText(getCell(row, mapping.payeeCol));
    const narration = cleanText(getCell(row, mapping.narrationCol));
    const rawDir = getCell(row, mapping.directionCol);
    const direction = inferDirection(rawDir, amtRaw);
    const absAmt = Math.abs(amtRaw);
    const method = cleanText(getCell(row, mapping.methodCol));
    const orderId = cleanText(getCell(row, mapping.orderIdCol));
    const rawCategory = cleanText(getCell(row, mapping.categoryCol));
    const rawStatus = cleanText(getCell(row, mapping.statusCol));

    const closedReason = isClosedStatus(rawStatus);
    const isRefund =
      rawCategory === "退款" || /^退款[-：:\s]/.test(narration);
    const origOrderId =
      isRefund && orderId.includes("_") ? orderId.split("_")[0] : "";

    // 1. Apply double-entry-generator YAML rules first (if loaded for this ledger)
    const degRes = options.degConfig
      ? applyDegRules(
          {
            rawType: rawDir,
            rawCategory,
            peer: payee,
            item: narration,
            method,
            amount: absAmt,
            time: rawTime,
          },
          options.degConfig.rules
        )
      : null;

    // Match payment account: DEG YAML -> plugin accountMaps -> default
    let paymentAccount =
      degRes?.methodAccount || options.defaultPaymentAccount;
    if (!degRes?.methodAccount && method) {
      const mLower = method.toLowerCase();
      const matchedMap = options.accountMaps.find(
        (r) =>
          r.methodKeyword.trim() &&
          mLower.includes(r.methodKeyword.trim().toLowerCase())
      );
      if (matchedMap) paymentAccount = matchedMap.account;
    }

    // Match category account: DEG YAML -> plugin categoryRules -> default
    let targetAccount =
      degRes?.targetAccount ||
      (direction === "income"
        ? options.defaultIncomeAccount
        : direction === "transfer"
          ? options.defaultPaymentAccount
          : options.defaultExpenseAccount);
    let matchedRule = Boolean(degRes?.targetAccount);

    if (!matchedRule) {
      const ruleHay = `${payee} ${narration} ${rawCategory}`.toLowerCase();
      for (const rule of options.categoryRules) {
        const kw = rule.keyword.trim().toLowerCase();
        if (!kw) continue;
        if (
          rule.direction &&
          rule.direction !== "any" &&
          rule.direction !== direction
        ) {
          continue;
        }
        if (ruleHay.includes(kw)) {
          targetAccount = rule.account;
          matchedRule = true;
          break;
        }
      }
    }

    // Deduplication
    let duplicateReason: string | undefined;
    if (orderId && existingOrderIds.has(orderId)) {
      duplicateReason = bi("单号已存在", "Order ID exists");
    } else if (payee) {
      const pLower = payee.toLowerCase();
      const fuzzyHit = existingFuzzy.find(
        (ex) =>
          ex.date === date &&
          Math.abs(ex.amount - absAmt) < 0.01 &&
          (ex.hay.includes(pLower) || pLower.includes(ex.hay.trim()))
      );
      if (fuzzyHit) {
        duplicateReason = bi("日期/金额/商户相似", "Similar date/amount/payee");
      }
    }

    const hasExplicitDegPair =
      Boolean(degRes?.targetAccount) &&
      Boolean(degRes?.methodAccount) &&
      degRes?.targetAccount !== degRes?.methodAccount;

    const skipReason = closedReason
      ? bi(`状态: ${closedReason}`, `Status: ${closedReason}`)
      : degRes?.ignore
        ? bi("规则忽略 (ignore)", "Ignored by rule")
        : direction === "transfer" && !hasExplicitDegPair
          ? bi("不计收支/转账", "Neutral / transfer")
          : undefined;

    if (!isRefund && orderId) {
      csvOrders.set(orderId, {
        closed: Boolean(closedReason),
        targetAccount,
      });
    }

    pending.push({
      row: {
        rowIndex: idx,
        date,
        payee,
        narration,
        rawAmount: absAmt,
        direction,
        method,
        orderId,
        rawCategory,
        rawStatus,
        paymentAccount,
        targetAccount,
        duplicateReason,
        skipReason,
        selected: !duplicateReason && !skipReason,
        needsCategory: direction === "expense" && !matchedRule,
      },
      isRefund,
      origOrderId,
      closedReason,
      degIgnore: Boolean(degRes?.ignore),
      degTargetAccount: degRes?.targetAccount,
      matchedRule,
    });
  });

  // Pass 2: Smart refund pairing & auto-reversal
  return pending.map((item) => {
    const { row, isRefund, origOrderId, closedReason, degIgnore, degTargetAccount } = item;
    if (!isRefund || degIgnore || closedReason) {
      return row;
    }
    const origInCsv = origOrderId ? csvOrders.get(origOrderId) : undefined;
    if (origInCsv?.closed) {
      return {
        ...row,
        skipReason: bi("原单已关闭", "Original order closed"),
        selected: false,
      };
    }

    const origCsvExp =
      origInCsv && origInCsv.targetAccount.startsWith("Expenses:")
        ? origInCsv.targetAccount
        : undefined;
    const origLedgerExp = origOrderId
      ? existingOrderExpense.get(origOrderId)
      : undefined;

    const resolvedTarget =
      origCsvExp ||
      origLedgerExp ||
      degTargetAccount ||
      options.defaultExpenseAccount;
    const usedDefault =
      !origCsvExp && !origLedgerExp && !degTargetAccount;

    return {
      ...row,
      direction: "refund",
      targetAccount: resolvedTarget,
      skipReason: undefined,
      selected: !row.duplicateReason,
      needsCategory: usedDefault,
    };
  });
}

export function importRowToTransactionDraft(
  row: ImportPreviewRow,
  currency: string
): TransactionDraft {
  const amt = Math.abs(row.rawAmount).toFixed(2);
  const ccy = (currency || fallbackCurrency()).toUpperCase();
  const meta: Record<string, string> = {
    source: "BeancountStudio:CSV",
  };
  if (row.orderId) meta.orderId = row.orderId;
  if (row.method) meta.method = row.method;

  const isInflow = row.direction === "income" || row.direction === "refund";
  const postings = isInflow
    ? [
        { account: row.paymentAccount, amount: amt, currency: ccy },
        { account: row.targetAccount, amount: `-${amt}`, currency: ccy },
      ]
    : [
        { account: row.targetAccount, amount: amt, currency: ccy },
        { account: row.paymentAccount, amount: `-${amt}`, currency: ccy },
      ];

  return {
    date: row.date,
    flag: row.needsCategory ? "!" : "*",
    payee: row.payee,
    narration: row.narration || row.rawCategory || bi("CSV 导入", "CSV import"),
    tags: [],
    links: [],
    meta,
    postings,
  };
}
