import type {
  AccountInfo,
  LedgerData,
  ReviewItem,
  Transaction,
} from "../types";

export type PeriodMode = "month" | "year" | "all";

export interface MetricsOptions {
  expenseGroupDepth?: number;
  balanceGroupDepth?: number;
  uncategorizedAccounts?: string[];
  reviewKeywords?: string[];
  accountAliases?: Record<string, string>;
}

export interface FilterState extends MetricsOptions {
  period: PeriodMode;
  selectedYear: number;
  selectedMonth: string; // "YYYY-MM"
  anomalyThreshold: number;
  anomalyMultiplier: number;
}

export interface MonthlyPoint {
  month: string; // "YYYY-MM"
  income: number;
  expense: number;
  net: number;
}

export interface CategoryBreakdownItem {
  account: string;
  label: string;
  amount: number;
  share: number;
  count: number;
}

export interface MerchantRankItem {
  merchant: string;
  amount: number;
  count: number;
  topCategory: string;
  topCategoryLabel: string;
}

export interface AnomalyItem {
  tx: Transaction;
  amount: number;
  category: string;
  categoryLabel: string;
  reason: string;
}

export interface BalanceAccountItem {
  account: string;
  displayName: string;
  kind: "Assets" | "Liabilities";
  groupKey: string;
  balance: number;
  inflow: number;
  outflow: number;
  closed: boolean;
  closeDate?: string;
}

export interface BalanceGroupSummary {
  groupKey: string;
  kind: "Assets" | "Liabilities";
  total: number;
  accounts: BalanceAccountItem[];
}

export interface AnalyticsSnapshot {
  periodLabel: string;
  periodEndDate: string;
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
  income: number;
  expense: number;
  savings: number;
  savingsRate: number;
  monthlyTrend: MonthlyPoint[];
  expenseCategories: CategoryBreakdownItem[];
  incomeCategories: CategoryBreakdownItem[];
  topMerchants: MerchantRankItem[];
  anomalies: AnomalyItem[];
  balanceAccounts: BalanceAccountItem[];
  assetGroups: BalanceGroupSummary[];
  liabilityGroups: BalanceGroupSummary[];
  reviewItems: ReviewItem[];
  filteredExpenseTxs: Transaction[];
}

const DEFAULT_UNCATEGORIZED = ["Expenses:Uncategorized", "Expenses:FIXME", "Expenses:Unknown"];
const DEFAULT_REVIEW_KEYWORDS = ["FIXME", "TODO"];

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function getAccountLabel(
  account: string,
  accounts: Map<string, AccountInfo>,
  aliases?: Record<string, string>
): string {
  const alias = aliases?.[account]?.trim();
  if (alias) return alias;
  const info = accounts.get(account);
  if (info?.displayName && info.displayName !== account) {
    return info.displayName;
  }
  const parts = account.split(":");
  return parts[parts.length - 1] || account;
}

export function getAccountPrefix(account: string, depth: number): string {
  if (depth <= 0) return account;
  const parts = account.split(":");
  if (parts.length <= depth) return account;
  return parts.slice(0, depth).join(":");
}

function isInPeriod(date: string, filter: FilterState): boolean {
  if (filter.period === "all") return true;
  if (filter.period === "year") {
    return date.startsWith(`${filter.selectedYear}-`);
  }
  return date.startsWith(filter.selectedMonth);
}

function getPeriodEndDate(filter: FilterState): string {
  if (filter.period === "all") return "9999-12-31";
  if (filter.period === "year") return `${filter.selectedYear}-12-31`;
  const [y, m] = filter.selectedMonth.split("-").map((v) => parseInt(v, 10));
  const lastDay = new Date(y, m, 0).getDate();
  return `${filter.selectedMonth}-${String(lastDay).padStart(2, "0")}`;
}

export function getPeriodLabel(filter: FilterState): string {
  if (filter.period === "all") return "全部时间";
  if (filter.period === "year") return `${filter.selectedYear} 年`;
  return filter.selectedMonth;
}

export function computeReviewItems(
  ledger: LedgerData,
  options?: MetricsOptions
): ReviewItem[] {
  const uncatList = (options?.uncategorizedAccounts ?? DEFAULT_UNCATEGORIZED)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const keywords = (options?.reviewKeywords ?? DEFAULT_REVIEW_KEYWORDS)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const items: ReviewItem[] = [];
  for (const tx of ledger.rawTransactions) {
    const haystack = `${tx.payee} ${tx.narration} ${Object.values(tx.meta).join(" ")}`.toLowerCase();
    const hasKeyword = keywords.some((kw) => haystack.includes(kw));
    const isFlagged = tx.flag === "!";

    tx.postings.forEach((p, idx) => {
      const reasons: ReviewItem["reasons"] = [];
      const acctLower = p.account.toLowerCase();
      const isUncat = uncatList.some(
        (u) => acctLower === u || acctLower.startsWith(`${u}:`)
      );
      if (isUncat) {
        reasons.push("uncategorized");
      }
      if (hasKeyword && (p.account.startsWith("Expenses:") || idx === 0)) {
        reasons.push("fixme");
      }
      if (isFlagged && (p.account.startsWith("Expenses:") || idx === 0)) {
        reasons.push("flagged");
      }
      if (
        !ledger.accounts.has(p.account) &&
        !p.account.startsWith("Equity:Amortization:")
      ) {
        reasons.push("undefined-account");
      }
      if (reasons.length > 0) {
        items.push({
          id: `${tx.id}:p${idx}`,
          tx,
          postingIndex: idx,
          posting: p,
          reasons,
        });
      }
    });
  }
  return items;
}

function buildGroups(
  items: BalanceAccountItem[],
  kind: "Assets" | "Liabilities"
): BalanceGroupSummary[] {
  const map = new Map<string, BalanceAccountItem[]>();
  for (const item of items) {
    if (item.kind !== kind) continue;
    const list = map.get(item.groupKey) ?? [];
    list.push(item);
    map.set(item.groupKey, list);
  }
  return Array.from(map.entries())
    .map(([groupKey, accounts]) => {
      accounts.sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));
      const total = round2(accounts.reduce((acc, a) => acc + a.balance, 0));
      return { groupKey, kind, total, accounts };
    })
    .sort((a, b) => Math.abs(b.total) - Math.abs(a.total));
}

export function computeAnalytics(
  ledger: LedgerData,
  filter: FilterState
): AnalyticsSnapshot {
  const periodEndDate = getPeriodEndDate(filter);
  const ccy = ledger.operatingCurrency;
  const expenseDepth = filter.expenseGroupDepth ?? 2;
  const balanceDepth = filter.balanceGroupDepth ?? 2;
  const aliases = filter.accountAliases;

  const balances = new Map<string, number>();
  const inflows = new Map<string, number>();
  const outflows = new Map<string, number>();
  const monthlyMap = new Map<string, MonthlyPoint>();

  let income = 0;
  let expense = 0;

  const expenseCatMap = new Map<string, { amount: number; count: number }>();
  const incomeCatMap = new Map<string, { amount: number; count: number }>();
  const merchantMap = new Map<
    string,
    { amount: number; count: number; cats: Map<string, number> }
  >();
  const filteredExpenseTxs: Transaction[] = [];
  const expenseTxRecords: Array<{ tx: Transaction; amount: number; category: string }> = [];

  for (const tx of ledger.transactions) {
    const inPeriod = isInPeriod(tx.date, filter);
    const ym = tx.date.slice(0, 7);

    if (tx.date <= periodEndDate) {
      for (const p of tx.postings) {
        if (p.amount === null) continue;
        if (p.currency && p.currency !== ccy) continue;
        if (p.account.startsWith("Assets:") || p.account.startsWith("Liabilities:")) {
          balances.set(p.account, (balances.get(p.account) ?? 0) + p.amount);
        }
      }
    }

    if (inPeriod && tx.syntheticType !== "pad") {
      for (const p of tx.postings) {
        if (p.amount === null) continue;
        if (p.currency && p.currency !== ccy) continue;
        if (p.account.startsWith("Assets:") || p.account.startsWith("Liabilities:")) {
          if (p.amount > 0) {
            inflows.set(p.account, (inflows.get(p.account) ?? 0) + p.amount);
          } else if (p.amount < 0) {
            outflows.set(p.account, (outflows.get(p.account) ?? 0) + Math.abs(p.amount));
          }
        }
      }
    }

    if (tx.syntheticType === "pad") continue;

    let mPoint = monthlyMap.get(ym);
    if (!mPoint) {
      mPoint = { month: ym, income: 0, expense: 0, net: 0 };
      monthlyMap.set(ym, mPoint);
    }

    let txHasExpense = false;
    let txExpenseSum = 0;
    let txPrimaryCategory = "";
    let txPrimaryCatAmt = -Infinity;

    for (const p of tx.postings) {
      if (p.amount === null) continue;
      if (p.currency && p.currency !== ccy) continue;

      if (p.account.startsWith("Income:")) {
        const val = -p.amount;
        mPoint.income += val;
        if (inPeriod) {
          income += val;
          const entry = incomeCatMap.get(p.account) ?? { amount: 0, count: 0 };
          entry.amount += val;
          entry.count += 1;
          incomeCatMap.set(p.account, entry);
        }
      } else if (p.account.startsWith("Expenses:")) {
        const val = p.amount;
        mPoint.expense += val;
        if (inPeriod) {
          expense += val;
          const groupedAcct = getAccountPrefix(p.account, expenseDepth);
          txHasExpense = true;
          txExpenseSum += val;
          if (val > txPrimaryCatAmt) {
            txPrimaryCatAmt = val;
            txPrimaryCategory = groupedAcct;
          }
          const catEntry = expenseCatMap.get(groupedAcct) ?? { amount: 0, count: 0 };
          catEntry.amount += val;
          catEntry.count += 1;
          expenseCatMap.set(groupedAcct, catEntry);
        }
      }
    }

    if (inPeriod && txHasExpense && txExpenseSum > 0) {
      filteredExpenseTxs.push(tx);
      expenseTxRecords.push({
        tx,
        amount: txExpenseSum,
        category: txPrimaryCategory,
      });

      const merchant = (tx.payee || tx.narration || "未知").trim();
      let mEntry = merchantMap.get(merchant);
      if (!mEntry) {
        mEntry = { amount: 0, count: 0, cats: new Map() };
        merchantMap.set(merchant, mEntry);
      }
      mEntry.amount += txExpenseSum;
      mEntry.count += 1;
      mEntry.cats.set(
        txPrimaryCategory,
        (mEntry.cats.get(txPrimaryCategory) ?? 0) + txExpenseSum
      );
    }
  }

  const monthlyTrend = Array.from(monthlyMap.values())
    .sort((a, b) => (a.month < b.month ? -1 : 1))
    .map((pt) => ({
      ...pt,
      income: round2(pt.income),
      expense: round2(pt.expense),
      net: round2(pt.income - pt.expense),
    }));

  const expenseCategories: CategoryBreakdownItem[] = Array.from(
    expenseCatMap.entries()
  )
    .map(([account, data]) => ({
      account,
      label: getAccountLabel(account, ledger.accounts, aliases),
      amount: round2(data.amount),
      share: expense > 0 ? data.amount / expense : 0,
      count: data.count,
    }))
    .sort((a, b) => b.amount - a.amount);

  const incomeCategories: CategoryBreakdownItem[] = Array.from(
    incomeCatMap.entries()
  )
    .map(([account, data]) => ({
      account,
      label: getAccountLabel(account, ledger.accounts, aliases),
      amount: round2(data.amount),
      share: income > 0 ? data.amount / income : 0,
      count: data.count,
    }))
    .sort((a, b) => b.amount - a.amount);

  const topMerchants: MerchantRankItem[] = Array.from(merchantMap.entries())
    .map(([merchant, data]) => {
      let topCat = "";
      let topAmt = -1;
      for (const [c, a] of data.cats.entries()) {
        if (a > topAmt) {
          topAmt = a;
          topCat = c;
        }
      }
      return {
        merchant,
        amount: round2(data.amount),
        count: data.count,
        topCategory: topCat,
        topCategoryLabel: getAccountLabel(topCat, ledger.accounts, aliases),
      };
    })
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 15);

  const catAvg = new Map<string, number>();
  for (const cat of expenseCategories) {
    if (cat.count > 0) {
      catAvg.set(cat.account, cat.amount / cat.count);
    }
  }
  const anomalies: AnomalyItem[] = [];
  for (const rec of expenseTxRecords) {
    const avg = catAvg.get(rec.category) ?? 0;
    const hitThreshold = rec.amount >= filter.anomalyThreshold;
    const hitMultiplier =
      avg > 0 && rec.amount >= Math.max(200, avg * filter.anomalyMultiplier);
    if (hitThreshold || hitMultiplier) {
      const reason = hitThreshold
        ? `超过大额阈值 (${filter.anomalyThreshold})`
        : `为该分类均值 (${avg.toFixed(0)}) 的 ${(rec.amount / avg).toFixed(1)} 倍`;
      anomalies.push({
        tx: rec.tx,
        amount: round2(rec.amount),
        category: rec.category,
        categoryLabel: getAccountLabel(rec.category, ledger.accounts, aliases),
        reason,
      });
    }
  }
  anomalies.sort((a, b) => b.amount - a.amount);

  const allBalAccounts = new Set<string>();
  for (const [name, info] of ledger.accounts.entries()) {
    if (info.kind === "Assets" || info.kind === "Liabilities") {
      allBalAccounts.add(name);
    }
  }
  for (const name of balances.keys()) {
    if (name.startsWith("Assets:") || name.startsWith("Liabilities:")) {
      allBalAccounts.add(name);
    }
  }

  let totalAssets = 0;
  let totalLiabilities = 0;
  const balanceAccounts: BalanceAccountItem[] = [];

  for (const account of allBalAccounts) {
    const info = ledger.accounts.get(account);
    const kind: "Assets" | "Liabilities" = account.startsWith("Liabilities:")
      ? "Liabilities"
      : "Assets";
    const bal = round2(balances.get(account) ?? 0);
    if (kind === "Assets") totalAssets += bal;
    else totalLiabilities += bal;

    balanceAccounts.push({
      account,
      displayName: getAccountLabel(account, ledger.accounts, aliases),
      kind,
      groupKey: getAccountPrefix(account, balanceDepth),
      balance: bal,
      inflow: round2(inflows.get(account) ?? 0),
      outflow: round2(outflows.get(account) ?? 0),
      closed: Boolean(info?.closeDate && info.closeDate <= periodEndDate),
      closeDate: info?.closeDate,
    });
  }

  balanceAccounts.sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));
  const assetGroups = buildGroups(balanceAccounts, "Assets");
  const liabilityGroups = buildGroups(balanceAccounts, "Liabilities");

  const savings = round2(income - expense);
  const savingsRate = income > 0 ? savings / income : 0;

  return {
    periodLabel: getPeriodLabel(filter),
    periodEndDate,
    totalAssets: round2(totalAssets),
    totalLiabilities: round2(totalLiabilities),
    netWorth: round2(totalAssets + totalLiabilities),
    income: round2(income),
    expense: round2(expense),
    savings,
    savingsRate,
    monthlyTrend,
    expenseCategories,
    incomeCategories,
    topMerchants,
    anomalies: anomalies.slice(0, 12),
    balanceAccounts,
    assetGroups,
    liabilityGroups,
    reviewItems: computeReviewItems(ledger, filter),
    filteredExpenseTxs,
  };
}
