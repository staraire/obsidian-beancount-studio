import type {
  AccountInfo,
  BalanceCheckResult,
  LedgerData,
  ReviewItem,
  Transaction,
} from "../types";
import { bi, fallbackCurrency } from "../i18n";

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

export interface PeriodComparison {
  prevLabel: string;
  prevNetWorth: number;
  netWorthDelta: number;
  netWorthPct: number | null;
  prevIncome: number;
  incomeDelta: number;
  incomePct: number | null;
  prevExpense: number;
  expenseDelta: number;
  expensePct: number | null;
  prevSavings: number;
  savingsDelta: number;
  savingsPct: number | null;
}

export interface SpendingPace {
  daysInPeriod: number;
  elapsedDays: number;
  dailyAvgExpense: number;
  avgTxExpense: number;
  expenseTxCount: number;
  maxTxExpense: number;
  maxTxLabel: string;
  projectedExpense: number | null;
}

export interface TagBreakdownItem {
  tag: string;
  amount: number;
  count: number;
  share: number;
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
  lastCheckDate?: string;
  lastCheckOk?: boolean;
  lastCheckPadded?: boolean;
}

export interface BalanceGroupSummary {
  groupKey: string;
  kind: "Assets" | "Liabilities";
  total: number;
  accounts: BalanceAccountItem[];
}

export interface NetWorthPoint {
  month: string; // "YYYY-MM"
  assets: number;
  liabilities: number; // positive magnitude for charting
  netWorth: number;
}

export interface AccountTreeNode {
  account: string;
  label: string;
  amount: number;
  directAmount: number;
  share: number;
  count: number;
  depth: number;
  prevAmount?: number;
  delta?: number;
  deltaPct?: number | null;
  children: AccountTreeNode[];
}

export interface AccountDetailTxItem {
  tx: Transaction;
  amount: number;
  currency: string;
  counterAccount: string;
  counterLabel: string;
}

export interface AccountDetailSnapshot {
  account: string;
  displayName: string;
  kind: AccountInfo["kind"];
  openDate?: string;
  closeDate?: string;
  currentBalance: number;
  totalInflow: number;
  totalOutflow: number;
  txCount: number;
  monthlyBalances: Array<{ month: string; balance: number }>;
  recentTransactions: AccountDetailTxItem[];
  lastBalanceCheck?: BalanceCheckResult;
}

export interface AnalyticsSnapshot {
  periodLabel: string;
  periodEndDate: string;
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
  debtRatio: number;
  income: number;
  expense: number;
  savings: number;
  savingsRate: number;
  comparison: PeriodComparison | null;
  pace: SpendingPace;
  tagBreakdown: TagBreakdownItem[];
  failedBalanceCheckCount: number;
  monthlyTrend: MonthlyPoint[];
  netWorthHistory: NetWorthPoint[];
  expenseCategories: CategoryBreakdownItem[];
  incomeCategories: CategoryBreakdownItem[];
  expenseTree: AccountTreeNode[];
  incomeTree: AccountTreeNode[];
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
  if (filter.period === "all") return bi("全部时间", "All Time");
  if (filter.period === "year") return bi(`${filter.selectedYear} 年`, `${filter.selectedYear}`);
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

function getPreviousPeriodInfo(filter: FilterState): {
  label: string;
  endDate: string;
  match: (date: string) => boolean;
} | null {
  if (filter.period === "all") return null;
  if (filter.period === "year") {
    const prevYear = filter.selectedYear - 1;
    const prefix = `${prevYear}-`;
    return {
      label: bi(`${prevYear} 年`, `${prevYear}`),
      endDate: `${prevYear}-12-31`,
      match: (d) => d.startsWith(prefix),
    };
  }
  const [y, m] = filter.selectedMonth.split("-").map((v) => parseInt(v, 10));
  const prevY = m === 1 ? y - 1 : y;
  const prevM = m === 1 ? 12 : m - 1;
  const prevMonthStr = `${prevY}-${String(prevM).padStart(2, "0")}`;
  const lastDay = new Date(prevY, prevM, 0).getDate();
  return {
    label: prevMonthStr,
    endDate: `${prevMonthStr}-${String(lastDay).padStart(2, "0")}`,
    match: (d) => d.startsWith(prevMonthStr),
  };
}

function calcDeltaPct(curr: number, prev: number): number | null {
  if (Math.abs(prev) < 0.005) return null;
  return (curr - prev) / Math.abs(prev);
}

export function computeAnalytics(
  ledger: LedgerData,
  filter: FilterState
): AnalyticsSnapshot {
  const periodEndDate = getPeriodEndDate(filter);
  const prevInfo = getPreviousPeriodInfo(filter);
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
  let prevAssets = 0;
  let prevLiabilities = 0;
  let prevIncome = 0;
  let prevExpense = 0;

  const expenseCatMap = new Map<string, { amount: number; count: number }>();
  const expenseLeafMap = new Map<string, { amount: number; count: number }>();
  const prevExpenseLeafMap = new Map<string, number>();
  const incomeCatMap = new Map<string, { amount: number; count: number }>();
  const prevIncomeLeafMap = new Map<string, number>();
  const tagMap = new Map<string, { amount: number; count: number }>();
  const nwDeltaMap = new Map<string, { assets: number; liabilities: number }>();
  const merchantMap = new Map<
    string,
    { amount: number; count: number; cats: Map<string, number> }
  >();
  const filteredExpenseTxs: Transaction[] = [];
  const expenseTxRecords: Array<{ tx: Transaction; amount: number; category: string }> = [];

  for (const tx of ledger.transactions) {
    const inPeriod = isInPeriod(tx.date, filter);
    const ym = tx.date.slice(0, 7);

    // Track monthly asset/liability deltas for net worth history (includes pad)
    let nwDelta = nwDeltaMap.get(ym);
    for (const p of tx.postings) {
      if (p.amount === null) continue;
      if (p.currency && p.currency !== ccy) continue;
      const isAsset = p.account.startsWith("Assets:");
      const isLiab = p.account.startsWith("Liabilities:");
      if (isAsset || isLiab) {
        if (!nwDelta) {
          nwDelta = { assets: 0, liabilities: 0 };
          nwDeltaMap.set(ym, nwDelta);
        }
        if (isAsset) nwDelta.assets += p.amount;
        else nwDelta.liabilities += p.amount;
      }
    }

    if (tx.date <= periodEndDate) {
      for (const p of tx.postings) {
        if (p.amount === null) continue;
        if (p.currency && p.currency !== ccy) continue;
        if (p.account.startsWith("Assets:") || p.account.startsWith("Liabilities:")) {
          balances.set(p.account, (balances.get(p.account) ?? 0) + p.amount);
        }
      }
    }

    if (prevInfo && tx.date <= prevInfo.endDate) {
      for (const p of tx.postings) {
        if (p.amount === null) continue;
        if (p.currency && p.currency !== ccy) continue;
        if (p.account.startsWith("Assets:")) prevAssets += p.amount;
        else if (p.account.startsWith("Liabilities:")) prevLiabilities += p.amount;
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

    const inPrevPeriod = prevInfo ? prevInfo.match(tx.date) : false;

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
        if (inPrevPeriod) {
          prevIncome += val;
          prevIncomeLeafMap.set(
            p.account,
            (prevIncomeLeafMap.get(p.account) ?? 0) + val
          );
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

          const leafEntry = expenseLeafMap.get(p.account) ?? { amount: 0, count: 0 };
          leafEntry.amount += val;
          leafEntry.count += 1;
          expenseLeafMap.set(p.account, leafEntry);
        }
        if (inPrevPeriod) {
          prevExpense += val;
          prevExpenseLeafMap.set(
            p.account,
            (prevExpenseLeafMap.get(p.account) ?? 0) + val
          );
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

      for (const tag of tx.tags) {
        const tEntry = tagMap.get(tag) ?? { amount: 0, count: 0 };
        tEntry.amount += txExpenseSum;
        tEntry.count += 1;
        tagMap.set(tag, tEntry);
      }

      const merchant = (tx.payee || tx.narration || bi("未知", "Unknown")).trim();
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

  // Cumulative net worth history across months
  const sortedNwDeltas = Array.from(nwDeltaMap.entries()).sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0
  );
  let cumAssets = 0;
  let cumLiabs = 0;
  const netWorthHistory: NetWorthPoint[] = sortedNwDeltas.map(([month, delta]) => {
    cumAssets += delta.assets;
    cumLiabs += delta.liabilities;
    return {
      month,
      assets: round2(cumAssets),
      liabilities: round2(Math.abs(cumLiabs)),
      netWorth: round2(cumAssets + cumLiabs),
    };
  });

  const expenseTree = buildAccountTree(
    expenseLeafMap,
    "Expenses",
    expense,
    ledger.accounts,
    aliases,
    prevInfo ? prevExpenseLeafMap : undefined
  );
  const incomeTree = buildAccountTree(
    incomeCatMap,
    "Income",
    income,
    ledger.accounts,
    aliases,
    prevInfo ? prevIncomeLeafMap : undefined
  );

  const tagBreakdown: TagBreakdownItem[] = Array.from(tagMap.entries())
    .map(([tag, data]) => ({
      tag,
      amount: round2(data.amount),
      count: data.count,
      share: expense > 0 ? data.amount / expense : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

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
        ? bi(
            `超过大额阈值 (${filter.anomalyThreshold})`,
            `Exceeds threshold (${filter.anomalyThreshold})`
          )
        : bi(
            `为该分类均值 (${avg.toFixed(0)}) 的 ${(rec.amount / avg).toFixed(1)} 倍`,
            `${(rec.amount / avg).toFixed(1)}× category avg (${avg.toFixed(0)})`
          );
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

  // Index latest balance check per account
  const latestCheckByAccount = new Map<string, BalanceCheckResult>();
  for (const chk of ledger.balanceChecks) {
    const prev = latestCheckByAccount.get(chk.account);
    if (!prev || chk.date >= prev.date) {
      latestCheckByAccount.set(chk.account, chk);
    }
  }
  let failedBalanceCheckCount = 0;
  for (const chk of latestCheckByAccount.values()) {
    if (!chk.ok) failedBalanceCheckCount += 1;
  }

  for (const account of allBalAccounts) {
    const info = ledger.accounts.get(account);
    const kind: "Assets" | "Liabilities" = account.startsWith("Liabilities:")
      ? "Liabilities"
      : "Assets";
    const bal = round2(balances.get(account) ?? 0);
    if (kind === "Assets") totalAssets += bal;
    else totalLiabilities += bal;
    const lastChk = latestCheckByAccount.get(account);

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
      lastCheckDate: lastChk?.date,
      lastCheckOk: lastChk?.ok,
      lastCheckPadded: lastChk?.padded,
    });
  }

  balanceAccounts.sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));
  const assetGroups = buildGroups(balanceAccounts, "Assets");
  const liabilityGroups = buildGroups(balanceAccounts, "Liabilities");

  const netWorth = round2(totalAssets + totalLiabilities);
  const debtRatio =
    totalAssets > 0 ? Math.abs(totalLiabilities) / totalAssets : 0;
  const savings = round2(income - expense);
  const savingsRate = income > 0 ? savings / income : 0;

  let comparison: PeriodComparison | null = null;
  if (prevInfo) {
    const prevNW = round2(prevAssets + prevLiabilities);
    const prevInc = round2(prevIncome);
    const prevExp = round2(prevExpense);
    const prevSav = round2(prevInc - prevExp);
    comparison = {
      prevLabel: prevInfo.label,
      prevNetWorth: prevNW,
      netWorthDelta: round2(netWorth - prevNW),
      netWorthPct: calcDeltaPct(netWorth, prevNW),
      prevIncome: prevInc,
      incomeDelta: round2(round2(income) - prevInc),
      incomePct: calcDeltaPct(income, prevInc),
      prevExpense: prevExp,
      expenseDelta: round2(round2(expense) - prevExp),
      expensePct: calcDeltaPct(expense, prevExp),
      prevSavings: prevSav,
      savingsDelta: round2(savings - prevSav),
      savingsPct: calcDeltaPct(savings, prevSav),
    };
  }

  // Compute spending pace
  const now = new Date();
  const curMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  let daysInPeriod = 30;
  let elapsedDays = 30;
  let projectedExpense: number | null = null;
  if (filter.period === "month") {
    const [y, m] = filter.selectedMonth.split("-").map((v) => parseInt(v, 10));
    daysInPeriod = new Date(y, m, 0).getDate();
    if (filter.selectedMonth === curMonthStr) {
      elapsedDays = Math.max(1, Math.min(daysInPeriod, now.getDate()));
      if (elapsedDays < daysInPeriod && expense > 0) {
        projectedExpense = round2((expense / elapsedDays) * daysInPeriod);
      }
    } else {
      elapsedDays = daysInPeriod;
    }
  } else if (filter.period === "year") {
    const isLeap =
      (filter.selectedYear % 4 === 0 && filter.selectedYear % 100 !== 0) ||
      filter.selectedYear % 400 === 0;
    daysInPeriod = isLeap ? 366 : 365;
    if (filter.selectedYear === now.getFullYear()) {
      const startOfYear = new Date(filter.selectedYear, 0, 1).getTime();
      elapsedDays = Math.max(
        1,
        Math.min(daysInPeriod, Math.floor((now.getTime() - startOfYear) / 86400000) + 1)
      );
    } else {
      elapsedDays = daysInPeriod;
    }
  } else {
    daysInPeriod = Math.max(1, monthlyTrend.length * 30);
    elapsedDays = daysInPeriod;
  }

  let maxTxExpense = 0;
  let maxTxLabel = "";
  for (const rec of expenseTxRecords) {
    if (rec.amount > maxTxExpense) {
      maxTxExpense = rec.amount;
      maxTxLabel = (rec.tx.payee || rec.tx.narration || bi("未知", "Unknown")).trim();
    }
  }

  const pace: SpendingPace = {
    daysInPeriod,
    elapsedDays,
    dailyAvgExpense: elapsedDays > 0 ? round2(expense / elapsedDays) : 0,
    avgTxExpense:
      expenseTxRecords.length > 0
        ? round2(expense / expenseTxRecords.length)
        : 0,
    expenseTxCount: expenseTxRecords.length,
    maxTxExpense: round2(maxTxExpense),
    maxTxLabel,
    projectedExpense,
  };

  return {
    periodLabel: getPeriodLabel(filter),
    periodEndDate,
    totalAssets: round2(totalAssets),
    totalLiabilities: round2(totalLiabilities),
    netWorth,
    debtRatio,
    income: round2(income),
    expense: round2(expense),
    savings,
    savingsRate,
    comparison,
    pace,
    tagBreakdown,
    failedBalanceCheckCount,
    monthlyTrend,
    netWorthHistory,
    expenseCategories,
    incomeCategories,
    expenseTree,
    incomeTree,
    topMerchants,
    anomalies: anomalies.slice(0, 12),
    balanceAccounts,
    assetGroups,
    liabilityGroups,
    reviewItems: computeReviewItems(ledger, filter),
    filteredExpenseTxs,
  };
}

function buildAccountTree(
  leafMap: Map<string, { amount: number; count: number }>,
  rootPrefix: "Income" | "Expenses",
  total: number,
  accounts: Map<string, AccountInfo>,
  aliases?: Record<string, string>,
  prevLeafMap?: Map<string, number>
): AccountTreeNode[] {
  const nodeMap = new Map<string, AccountTreeNode>();

  const ensureNode = (acct: string): AccountTreeNode => {
    let existing = nodeMap.get(acct);
    if (existing) return existing;
    const segments = acct.split(":");
    const depth = Math.max(0, segments.length - 2);
    existing = {
      account: acct,
      label: getAccountLabel(acct, accounts, aliases),
      amount: 0,
      directAmount: 0,
      share: 0,
      count: 0,
      depth,
      prevAmount: prevLeafMap ? 0 : undefined,
      children: [],
    };
    nodeMap.set(acct, existing);
    return existing;
  };

  for (const [acct, data] of leafMap.entries()) {
    if (!acct.startsWith(`${rootPrefix}:`)) continue;
    const leaf = ensureNode(acct);
    leaf.directAmount += data.amount;

    const parts = acct.split(":");
    for (let len = 2; len <= parts.length; len++) {
      const path = parts.slice(0, len).join(":");
      const node = ensureNode(path);
      node.amount += data.amount;
      node.count += data.count;
    }
  }

  if (prevLeafMap) {
    for (const [acct, prevVal] of prevLeafMap.entries()) {
      if (!acct.startsWith(`${rootPrefix}:`)) continue;
      const parts = acct.split(":");
      for (let len = 2; len <= parts.length; len++) {
        const path = parts.slice(0, len).join(":");
        const node = ensureNode(path);
        node.prevAmount = (node.prevAmount ?? 0) + prevVal;
      }
    }
  }

  const roots: AccountTreeNode[] = [];
  for (const node of nodeMap.values()) {
    node.amount = round2(node.amount);
    node.directAmount = round2(node.directAmount);
    node.share = total > 0 ? node.amount / total : 0;
    if (prevLeafMap) {
      const prev = round2(node.prevAmount ?? 0);
      node.prevAmount = prev;
      node.delta = round2(node.amount - prev);
      node.deltaPct = calcDeltaPct(node.amount, prev);
    }

    const parts = node.account.split(":");
    if (parts.length <= 2) {
      roots.push(node);
    } else {
      const parentPath = parts.slice(0, -1).join(":");
      const parent = nodeMap.get(parentPath);
      if (parent) {
        parent.children.push(node);
      } else {
        roots.push(node);
      }
    }
  }

  const sortTree = (nodes: AccountTreeNode[]) => {
    nodes.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
    for (const n of nodes) sortTree(n.children);
  };
  sortTree(roots);
  return roots;
}

export function computeAccountDetail(
  ledger: LedgerData,
  account: string,
  aliases?: Record<string, string>
): AccountDetailSnapshot {
  const ccy = ledger.operatingCurrency;
  const info = ledger.accounts.get(account);
  const displayName = getAccountLabel(account, ledger.accounts, aliases);

  const monthDelta = new Map<string, number>();
  let totalInflow = 0;
  let totalOutflow = 0;
  const txs: AccountDetailTxItem[] = [];

  for (const tx of ledger.transactions) {
    const posting = tx.postings.find((p) => p.account === account);
    if (!posting) continue;
    if (posting.currency && posting.currency !== ccy && tx.syntheticType !== "pad") {
      continue;
    }
    const amt = posting.amount ?? 0;
    const ym = tx.date.slice(0, 7);
    monthDelta.set(ym, (monthDelta.get(ym) ?? 0) + amt);

    if (tx.syntheticType !== "pad") {
      if (amt > 0) totalInflow += amt;
      else if (amt < 0) totalOutflow += Math.abs(amt);

      const counter = tx.postings.find((p) => p.account !== account);
      const counterAccount = counter?.account ?? "";
      txs.push({
        tx,
        amount: round2(amt),
        currency: posting.currency || ccy,
        counterAccount,
        counterLabel: counterAccount
          ? getAccountLabel(counterAccount, ledger.accounts, aliases)
          : "-",
      });
    }
  }

  const sortedMonths = Array.from(monthDelta.keys()).sort();
  let running = 0;
  const monthlyBalances = sortedMonths.map((month) => {
    running += monthDelta.get(month) ?? 0;
    return { month, balance: round2(running) };
  });

  txs.sort((a, b) => {
    if (a.tx.date !== b.tx.date) return a.tx.date < b.tx.date ? 1 : -1;
    return b.tx.startLine - a.tx.startLine;
  });

  const matchingChecks = ledger.balanceChecks
    .filter((c) => c.account === account)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  return {
    account,
    displayName,
    kind: info?.kind ?? (account.startsWith("Liabilities:") ? "Liabilities" : "Assets"),
    openDate: info?.openDate,
    closeDate: info?.closeDate,
    currentBalance: round2(running),
    totalInflow: round2(totalInflow),
    totalOutflow: round2(totalOutflow),
    txCount: txs.length,
    monthlyBalances,
    recentTransactions: txs.slice(0, 30),
    lastBalanceCheck: matchingChecks[matchingChecks.length - 1],
  };
}

export interface AccountReconcileRow {
  account: string;
  displayName: string;
  kind: "Assets" | "Liabilities";
  currency: string;
  bookBalance: number;
  lastCheckDate?: string;
  lastCheckOk?: boolean;
  daysSinceCheck: number | null;
  reconcileDays: number;
  isFailing: boolean;
  failingDiff?: number;
  isOverdue: boolean;
}

function diffDaysISO(fromDate: string, toDate: string): number | null {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fromDate.trim());
  const m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(toDate.trim());
  if (!m1 || !m2) return null;
  const t1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const t2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  return Math.round((t2 - t1) / 86400000);
}

export function computeReconciliationSnapshot(
  ledger: LedgerData,
  balanceDate: string,
  accountAliases?: Record<string, string>
): AccountReconcileRow[] {
  const ccy = ledger.operatingCurrency || fallbackCurrency();
  const balances = new Map<string, number>();

  for (const tx of ledger.transactions) {
    // Beancount evaluates balance assertions at the START of balanceDate (strictly <)
    if (tx.date >= balanceDate) continue;
    for (const p of tx.postings) {
      if (p.amount === null) continue;
      if ((p.currency || ccy) !== ccy) continue;
      if (!p.account.startsWith("Assets:") && !p.account.startsWith("Liabilities:")) {
        continue;
      }
      balances.set(p.account, (balances.get(p.account) ?? 0) + p.amount);
    }
  }

  const latestCheck = new Map<string, BalanceCheckResult>();
  for (const chk of ledger.balanceChecks) {
    const prev = latestCheck.get(chk.account);
    if (!prev || chk.date >= prev.date) {
      latestCheck.set(chk.account, chk);
    }
  }

  const rows: AccountReconcileRow[] = [];
  for (const info of ledger.accounts.values()) {
    if (info.kind !== "Assets" && info.kind !== "Liabilities") continue;
    if (info.closeDate && info.closeDate <= balanceDate) continue;
    const chk = latestCheck.get(info.name);
    const days = chk ? diffDaysISO(chk.date, balanceDate) : null;
    const rawInterval = Number.parseInt(info.meta?.reconcile ?? "", 10);
    const reconcileDays =
      Number.isFinite(rawInterval) && rawInterval > 0 ? rawInterval : 30;
    const isFailing = chk?.ok === false;
    const failingDiff = isFailing ? chk?.diff : undefined;
    rows.push({
      account: info.name,
      displayName: getAccountLabel(info.name, ledger.accounts, accountAliases),
      kind: info.kind,
      currency: ccy,
      bookBalance: round2(balances.get(info.name) ?? 0),
      lastCheckDate: chk?.date,
      lastCheckOk: chk?.ok,
      daysSinceCheck: days,
      reconcileDays,
      isFailing,
      failingDiff,
      isOverdue: isFailing || days === null || days > reconcileDays,
    });
  }

  rows.sort((a, b) => {
    if (a.isFailing !== b.isFailing) return a.isFailing ? -1 : 1;
    if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
    if (a.kind !== b.kind) return a.kind === "Assets" ? -1 : 1;
    return a.account.localeCompare(b.account);
  });
  return rows;
}
