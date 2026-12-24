import type {
  BalanceCheckResult,
  LedgerConfig,
  LedgerData,
  RawLedger,
  Transaction,
} from "../types";
import { bi } from "../i18n";

const EPSILON = 0.005;

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function addMonths(dateStr: string, monthsToAdd: number): string {
  const [yStr, mStr, dStr] = dateStr.split("-");
  const y = parseInt(yStr, 10);
  const m = parseInt(mStr, 10) - 1;
  const d = parseInt(dStr, 10);
  const targetYear = y + Math.floor((m + monthsToAdd) / 12);
  const targetMonth = (m + monthsToAdd) % 12;
  const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
  const targetDay = Math.min(d, maxDay);
  const mm = String(targetMonth + 1).padStart(2, "0");
  const dd = String(targetDay).padStart(2, "0");
  return `${targetYear}-${mm}-${dd}`;
}

function autoBalanceTransaction(tx: Transaction, defaultCurrency: string): void {
  const elidedIndices: number[] = [];
  const totalsByCurrency = new Map<string, number>();

  tx.postings.forEach((p, idx) => {
    if (p.amount === null) {
      elidedIndices.push(idx);
    } else {
      const ccy = p.currency || defaultCurrency;
      totalsByCurrency.set(ccy, (totalsByCurrency.get(ccy) ?? 0) + p.amount);
    }
  });

  if (elidedIndices.length === 1) {
    const idx = elidedIndices[0];
    const posting = tx.postings[idx];
    const targetCcy =
      posting.currency ||
      (totalsByCurrency.size === 1
        ? Array.from(totalsByCurrency.keys())[0]
        : defaultCurrency);
    const sum = totalsByCurrency.get(targetCcy) ?? 0;
    posting.amount = round2(-sum);
    posting.currency = targetCcy;
  }
}

interface AmortizeSpec {
  count: number;
  startDate: string;
}

function parseAmortizeMeta(value: string, fallbackDate: string): AmortizeSpec | null {
  // Examples:
  // "1 Year @2025-11-25 /Monthly"
  // "12 Months @2025-11-25 /Monthly"
  const m = value.trim().match(/^(\d+)\s*(Year|Years|Month|Months)(?:\s*@(\d{4}-\d{2}-\d{2}))?(?:\s*\/(Monthly|Yearly))?$/i);
  if (!m) return null;
  const qty = parseInt(m[1], 10);
  const unit = m[2].toLowerCase();
  const startDate = m[3] || fallbackDate;
  const count = unit.startsWith("year") ? qty * 12 : qty;
  if (count <= 0) return null;
  return { count, startDate };
}

function expandAmortizations(
  transactions: Transaction[],
  defaultCurrency: string
): Transaction[] {
  const result: Transaction[] = [];
  let synthIdx = 0;

  for (const tx of transactions) {
    let hasAmortize = false;
    const syntheticEntries: Transaction[] = [];

    for (const p of tx.postings) {
      const amortStr = p.meta?.amortize;
      if (!amortStr || p.amount === null) continue;
      const spec = parseAmortizeMeta(amortStr, tx.date);
      if (!spec) continue;

      hasAmortize = true;
      const originalExpenseAccount = p.account;
      const subPath = originalExpenseAccount.replace(/^Expenses:/, "");
      const amortAccount = `Equity:Amortization:${subPath}`;
      const totalAmount = p.amount;
      const currency = p.currency || defaultCurrency;

      // Redirect original posting to Equity:Amortization:... so cashflow stays on Asset
      p.account = amortAccount;
      p.isSynthetic = false;

      // Distribute across N months, put rounding remainder on the last entry
      const basePerMonth = Math.floor((totalAmount / spec.count) * 100) / 100;
      let allocated = 0;

      for (let k = 0; k < spec.count; k++) {
        const amt =
          k === spec.count - 1
            ? round2(totalAmount - allocated)
            : basePerMonth;
        allocated = round2(allocated + amt);

        synthIdx += 1;
        syntheticEntries.push({
          id: `${tx.id}:amort:${k + 1}`,
          date: addMonths(spec.startDate, k),
          flag: "*",
          payee: tx.payee,
          narration: `${tx.narration} [${bi("均摊", "Amortize")} ${k + 1}/${spec.count}]`,
          tags: [...tx.tags],
          links: [...tx.links],
          meta: {
            ...tx.meta,
            amortizeSource: amortStr,
          },
          postings: [
            {
              account: originalExpenseAccount,
              amount: amt,
              currency,
              meta: {},
              lineNumber: 0,
              isSynthetic: true,
            },
            {
              account: amortAccount,
              amount: round2(-amt),
              currency,
              meta: {},
              lineNumber: 0,
              isSynthetic: true,
            },
          ],
          filePath: tx.filePath,
          startLine: tx.startLine,
          endLine: tx.endLine,
          isSynthetic: true,
          syntheticType: "amortize",
          sourceTxId: tx.id,
        });
      }
    }

    result.push(tx);
    if (hasAmortize) {
      result.push(...syntheticEntries);
    }
  }

  return result;
}

export function buildLedgerData(
  raw: RawLedger,
  config: LedgerConfig,
  fallbackCurrency = "CNY"
): LedgerData {
  const operatingCurrency =
    raw.options.operating_currency?.[0] || fallbackCurrency || "CNY";

  // Deep-clone raw transactions so re-runs don't mutate originals
  const workingRaw: Transaction[] = raw.transactions.map((tx) => ({
    ...tx,
    tags: [...tx.tags],
    links: [...tx.links],
    meta: { ...tx.meta },
    postings: tx.postings.map((p) => ({
      ...p,
      meta: { ...p.meta },
    })),
  }));

  // 1. Auto-balance elided postings
  for (const tx of workingRaw) {
    autoBalanceTransaction(tx, operatingCurrency);
  }

  // 2. Expand amortizations
  const expanded = expandAmortizations(workingRaw, operatingCurrency);

  // 3. Process directives chronologically for pad + balance reconciliation
  type DirectiveEvent =
    | { date: string; order: number; type: "pad"; pad: RawLedger["pads"][number] }
    | { date: string; order: number; type: "balance"; bal: RawLedger["balances"][number] }
    | { date: string; order: number; type: "tx"; tx: Transaction };

  const events: DirectiveEvent[] = [];
  for (const bal of raw.balances) {
    // Beancount evaluates balance assertions at the START of the date
    events.push({ date: bal.date, order: 0, type: "balance", bal });
  }
  for (const pad of raw.pads) {
    events.push({ date: pad.date, order: 1, type: "pad", pad });
  }
  for (const tx of expanded) {
    events.push({ date: tx.date, order: 2, type: "tx", tx });
  }

  events.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return a.order - b.order;
  });

  const running = new Map<string, number>();
  const balKey = (acct: string, ccy: string) => `${acct}\0${ccy}`;
  const activePads = new Map<string, RawLedger["pads"][number]>();
  const padTransactions: Transaction[] = [];
  const balanceChecks: BalanceCheckResult[] = [];
  let padCounter = 0;

  for (const ev of events) {
    if (ev.type === "pad") {
      activePads.set(ev.pad.account, ev.pad);
      continue;
    }

    if (ev.type === "tx") {
      for (const p of ev.tx.postings) {
        if (p.amount === null) continue;
        const ccy = p.currency || operatingCurrency;
        const key = balKey(p.account, ccy);
        running.set(key, (running.get(key) ?? 0) + p.amount);
      }
      continue;
    }

    if (ev.type === "balance") {
      const { account, amount: asserted, currency, date, filePath, lineNumber } = ev.bal;
      const key = balKey(account, currency);
      const actual = running.get(key) ?? 0;
      const diff = round2(asserted - actual);

      const pad = activePads.get(account);
      if (Math.abs(diff) >= EPSILON && pad && pad.date <= date) {
        padCounter += 1;
        // Apply pad adjustment
        running.set(key, actual + diff);
        const srcKey = balKey(pad.sourceAccount, currency);
        running.set(srcKey, (running.get(srcKey) ?? 0) - diff);

        const padTx: Transaction = {
          id: `pad:${pad.filePath}:${pad.lineNumber}:${padCounter}`,
          date: pad.date,
          flag: "P",
          payee: bi("系统平账", "System Pad"),
          narration: `Pad ${account} ← ${pad.sourceAccount}`,
          tags: [],
          links: [],
          meta: { padTarget: account, balanceDate: date },
          postings: [
            {
              account,
              amount: diff,
              currency,
              meta: {},
              lineNumber: pad.lineNumber,
              isSynthetic: true,
            },
            {
              account: pad.sourceAccount,
              amount: round2(-diff),
              currency,
              meta: {},
              lineNumber: pad.lineNumber,
              isSynthetic: true,
            },
          ],
          filePath: pad.filePath,
          startLine: pad.lineNumber,
          endLine: pad.lineNumber,
          isSynthetic: true,
          syntheticType: "pad",
        };
        padTransactions.push(padTx);
        activePads.delete(account);

        balanceChecks.push({
          date,
          account,
          currency,
          asserted,
          actual,
          diff,
          ok: true,
          padded: true,
          filePath,
          lineNumber,
        });
      } else {
        if (pad) activePads.delete(account);
        balanceChecks.push({
          date,
          account,
          currency,
          asserted,
          actual,
          diff,
          ok: Math.abs(diff) < EPSILON,
          padded: false,
          filePath,
          lineNumber,
        });
      }
    }
  }

  const allTransactions = [...expanded, ...padTransactions].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.isSynthetic && !b.isSynthetic) return 1;
    if (!a.isSynthetic && b.isSynthetic) return -1;
    return a.startLine - b.startLine;
  });

  // Collect currencies, years, months, latestDate
  const currencySet = new Set<string>(
    raw.options.operating_currency || [operatingCurrency]
  );
  const yearSet = new Set<number>();
  const monthSet = new Set<string>();
  let latestDate = "";

  for (const tx of allTransactions) {
    if (tx.syntheticType === "pad") continue;
    if (tx.date > latestDate) latestDate = tx.date;
    const y = parseInt(tx.date.slice(0, 4), 10);
    if (!Number.isNaN(y)) yearSet.add(y);
    monthSet.add(tx.date.slice(0, 7));
    for (const p of tx.postings) {
      if (p.currency) currencySet.add(p.currency);
    }
  }

  const availableYears = Array.from(yearSet).sort((a, b) => b - a);
  const availableMonths = Array.from(monthSet).sort((a, b) => (a < b ? 1 : -1));

  return {
    config,
    operatingCurrency,
    currencies: Array.from(currencySet),
    options: raw.options,
    plugins: raw.plugins,
    accounts: raw.accounts,
    transactions: allTransactions,
    rawTransactions: workingRaw,
    pads: raw.pads,
    balances: raw.balances,
    balanceChecks,
    includedFiles: raw.includedFiles,
    errors: raw.errors,
    availableYears,
    availableMonths,
    latestDate,
    parsedAt: Date.now(),
  };
}
