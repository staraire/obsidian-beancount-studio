import type { LedgerData, Transaction } from "../types";
import { getAccountLabel } from "../analytics/metrics";
import { bi, fallbackCurrency } from "../i18n";
import { formatMoney } from "../ui/format";

export type LiveBlockType = "summary" | "balances" | "expenses" | "recent";

export interface LiveBlockQuery {
  type: LiveBlockType;
  period?: string; // "YYYY", "YYYY-MM", or "all"
  account?: string; // prefix filter
  limit?: number;
  title?: string;
}

export interface LiveInlineResult {
  text: string;
  tone?: "good" | "bad" | "neutral";
  error?: string;
}

export interface LiveSummaryResult {
  type: "summary";
  title: string;
  periodLabel: string;
  currency: string;
  netWorth: number;
  assets: number;
  liabilities: number;
  income: number;
  expense: number;
  savings: number;
  savingsRate: number | null;
}

export interface LiveBalancesResult {
  type: "balances";
  title: string;
  currency: string;
  rows: Array<{ account: string; label: string; balance: number }>;
  total: number;
}

export interface LiveExpensesResult {
  type: "expenses";
  title: string;
  periodLabel: string;
  currency: string;
  rows: Array<{ account: string; label: string; amount: number; share: number }>;
  total: number;
}

export interface LiveRecentResult {
  type: "recent";
  title: string;
  currency: string;
  rows: Array<{
    date: string;
    payee: string;
    narration: string;
    amount: number;
    currency: string;
    category: string;
  }>;
}

export type LiveBlockResult =
  | LiveSummaryResult
  | LiveBalancesResult
  | LiveExpensesResult
  | LiveRecentResult;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function defaultPeriod(ledger: LedgerData): string {
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  if (ledger.transactions.some((tx) => !tx.isSynthetic && tx.date.startsWith(ym))) {
    return ym;
  }
  const latest = ledger.transactions.reduce(
    (max, tx) => (!tx.isSynthetic && tx.date > max ? tx.date : max),
    ""
  );
  return latest ? latest.slice(0, 7) : ym;
}

function matchesPeriod(date: string, period: string): boolean {
  if (!period || period === "all") return true;
  return date.startsWith(period);
}

function computeBalances(ledger: LedgerData, ccy: string): Map<string, number> {
  const map = new Map<string, number>();
  for (const tx of ledger.transactions) {
    for (const p of tx.postings) {
      if (p.amount === null) continue;
      if ((p.currency || ccy) !== ccy) continue;
      map.set(p.account, (map.get(p.account) ?? 0) + p.amount);
    }
  }
  return map;
}

function computeFlow(
  ledger: LedgerData,
  ccy: string,
  period: string
): { income: number; expense: number; expenseByCat: Map<string, number> } {
  let income = 0;
  let expense = 0;
  const expenseByCat = new Map<string, number>();

  for (const tx of ledger.transactions) {
    if (tx.isSynthetic) continue;
    if (!matchesPeriod(tx.date, period)) continue;
    for (const p of tx.postings) {
      if (p.amount === null) continue;
      if ((p.currency || ccy) !== ccy) continue;
      if (p.account.startsWith("Income:")) {
        income += -p.amount;
      } else if (p.account.startsWith("Expenses:")) {
        expense += p.amount;
        const parts = p.account.split(":");
        const key = parts.length >= 2 ? `${parts[0]}:${parts[1]}` : p.account;
        expenseByCat.set(key, (expenseByCat.get(key) ?? 0) + p.amount);
      }
    }
  }
  return { income: round2(income), expense: round2(expense), expenseByCat };
}

function sumAssetsAndLiabilities(balances: Map<string, number>): {
  assets: number;
  liabilities: number;
  netWorth: number;
} {
  let assets = 0;
  let liabilities = 0;
  for (const [acc, bal] of balances.entries()) {
    if (acc.startsWith("Assets:")) assets += bal;
    else if (acc.startsWith("Liabilities:")) liabilities += bal;
  }
  return {
    assets: round2(assets),
    liabilities: round2(Math.abs(liabilities)),
    netWorth: round2(assets + liabilities),
  };
}

export function evaluateInlineQuery(
  rawExpr: string,
  ledger: LedgerData,
  _aliases?: Record<string, string>
): LiveInlineResult {
  const expr = rawExpr.trim();
  const ccy = ledger.operatingCurrency || fallbackCurrency();
  if (!expr) {
    return { text: "bcs:?", error: bi("查询表达式为空", "Empty query expression") };
  }

  const tokens = expr.split(/\s+/);
  const cmd = tokens[0].toLowerCase();
  const arg = tokens[1]?.trim() || "";

  if (cmd === "net-worth" || cmd === "networth") {
    const balances = computeBalances(ledger, ccy);
    const { netWorth } = sumAssetsAndLiabilities(balances);
    return {
      text: formatMoney(netWorth, ccy),
      tone: netWorth >= 0 ? "good" : "bad",
    };
  }

  if (cmd === "assets") {
    const balances = computeBalances(ledger, ccy);
    const { assets } = sumAssetsAndLiabilities(balances);
    return { text: formatMoney(assets, ccy), tone: "good" };
  }

  if (cmd === "liabilities") {
    const balances = computeBalances(ledger, ccy);
    const { liabilities } = sumAssetsAndLiabilities(balances);
    return { text: formatMoney(liabilities, ccy), tone: liabilities > 0 ? "bad" : "neutral" };
  }

  if (cmd === "balance") {
    if (!arg) {
      return { text: "balance ?", error: bi("缺少账户前缀", "Missing account prefix") };
    }
    const balances = computeBalances(ledger, ccy);
    const prefixLower = arg.toLowerCase();
    let total = 0;
    for (const [acc, bal] of balances.entries()) {
      const accLower = acc.toLowerCase();
      if (accLower === prefixLower || accLower.startsWith(`${prefixLower}:`)) {
        total += bal;
      }
    }
    const rounded = round2(total);
    return {
      text: formatMoney(rounded, ccy),
      tone: rounded >= 0 ? "neutral" : "bad",
    };
  }

  if (cmd === "expense" || cmd === "expenses") {
    const period = arg || defaultPeriod(ledger);
    const { expense } = computeFlow(ledger, ccy, period);
    return { text: formatMoney(expense, ccy), tone: "bad" };
  }

  if (cmd === "income") {
    const period = arg || defaultPeriod(ledger);
    const { income } = computeFlow(ledger, ccy, period);
    return { text: formatMoney(income, ccy), tone: "good" };
  }

  if (cmd === "savings") {
    const period = arg || defaultPeriod(ledger);
    const { income, expense } = computeFlow(ledger, ccy, period);
    const savings = round2(income - expense);
    return {
      text: formatMoney(savings, ccy),
      tone: savings >= 0 ? "good" : "bad",
    };
  }

  if (cmd === "savings-rate" || cmd === "savingsrate") {
    const period = arg || defaultPeriod(ledger);
    const { income, expense } = computeFlow(ledger, ccy, period);
    if (income <= 0) {
      return { text: "—", tone: "neutral" };
    }
    const rate = ((income - expense) / income) * 100;
    return {
      text: `${rate.toFixed(1)}%`,
      tone: rate >= 0 ? "good" : "bad",
    };
  }

  return {
    text: `bcs:${expr}`,
    error: bi(`不支持的查询: ${cmd}`, `Unknown query: ${cmd}`),
  };
}

export function parseBlockQuery(source: string): LiveBlockQuery {
  const query: LiveBlockQuery = { type: "summary" };
  const lines = source.split(/\r?\n/);

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith(";")) continue;
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const val = line.slice(colonIdx + 1).trim();
    if (!val) continue;

    if (key === "type") {
      const t = val.toLowerCase();
      if (t === "summary" || t === "balances" || t === "expenses" || t === "recent") {
        query.type = t;
      }
    } else if (key === "period") {
      query.period = val;
    } else if (key === "account") {
      query.account = val;
    } else if (key === "limit") {
      const n = Number.parseInt(val, 10);
      if (Number.isFinite(n) && n > 0) query.limit = Math.min(n, 100);
    } else if (key === "title") {
      query.title = val;
    }
  }

  return query;
}

function getTxPrimaryAmount(tx: Transaction, ccy: string): { amount: number; category: string } {
  const exp = tx.postings.find((p) => p.account.startsWith("Expenses:") && p.amount !== null);
  if (exp) {
    return { amount: round2(exp.amount ?? 0), category: exp.account };
  }
  const inc = tx.postings.find((p) => p.account.startsWith("Income:") && p.amount !== null);
  if (inc) {
    return { amount: round2(-(inc.amount ?? 0)), category: inc.account };
  }
  const first = tx.postings.find((p) => p.amount !== null && (p.currency || ccy) === ccy) ?? tx.postings[0];
  return {
    amount: round2(Math.abs(first?.amount ?? 0)),
    category: first?.account ?? "",
  };
}

export function evaluateBlockQuery(
  query: LiveBlockQuery,
  ledger: LedgerData,
  aliases?: Record<string, string>
): LiveBlockResult {
  const ccy = ledger.operatingCurrency || fallbackCurrency();
  const period = query.period || defaultPeriod(ledger);
  const periodLabel = period === "all" ? bi("全部时间", "All time") : period;

  if (query.type === "balances") {
    const balances = computeBalances(ledger, ccy);
    const prefixLower = (query.account || "").toLowerCase();
    const rows: Array<{ account: string; label: string; balance: number }> = [];
    for (const [acc, bal] of balances.entries()) {
      const rounded = round2(bal);
      if (Math.abs(rounded) < 0.005) continue;
      if (prefixLower) {
        const accLower = acc.toLowerCase();
        if (accLower !== prefixLower && !accLower.startsWith(`${prefixLower}:`)) {
          continue;
        }
      } else if (!acc.startsWith("Assets:") && !acc.startsWith("Liabilities:")) {
        continue;
      }
      rows.push({
        account: acc,
        label: getAccountLabel(acc, ledger.accounts, aliases),
        balance: rounded,
      });
    }
    rows.sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));
    const limited = query.limit ? rows.slice(0, query.limit) : rows;
    const total = round2(limited.reduce((sum, r) => sum + r.balance, 0));
    return {
      type: "balances",
      title: query.title || bi("账户余额", "Account Balances"),
      currency: ccy,
      rows: limited,
      total,
    };
  }

  if (query.type === "expenses") {
    const { expense, expenseByCat } = computeFlow(ledger, ccy, period);
    const rows = Array.from(expenseByCat.entries())
      .filter(([, amt]) => amt > 0.005)
      .map(([account, amount]) => ({
        account,
        label: getAccountLabel(account, ledger.accounts, aliases),
        amount: round2(amount),
        share: expense > 0 ? amount / expense : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
    const limited = query.limit ? rows.slice(0, query.limit) : rows.slice(0, 10);
    return {
      type: "expenses",
      title: query.title || bi("分类支出", "Top Expenses"),
      periodLabel,
      currency: ccy,
      rows: limited,
      total: expense,
    };
  }

  if (query.type === "recent") {
    const prefixLower = (query.account || "").toLowerCase();
    const filtered = ledger.transactions
      .filter((tx) => !tx.isSynthetic)
      .filter((tx) => {
        if (!prefixLower) return true;
        return tx.postings.some((p) => {
          const al = p.account.toLowerCase();
          return al === prefixLower || al.startsWith(`${prefixLower}:`);
        });
      })
      .sort((a, b) => b.date.localeCompare(a.date));
    const limited = filtered.slice(0, query.limit ?? 10).map((tx) => {
      const info = getTxPrimaryAmount(tx, ccy);
      return {
        date: tx.date,
        payee: tx.payee,
        narration: tx.narration,
        amount: info.amount,
        currency: ccy,
        category: getAccountLabel(info.category, ledger.accounts, aliases),
      };
    });
    return {
      type: "recent",
      title: query.title || bi("近期流水", "Recent Transactions"),
      currency: ccy,
      rows: limited,
    };
  }

  // Default: summary
  const balances = computeBalances(ledger, ccy);
  const { assets, liabilities, netWorth } = sumAssetsAndLiabilities(balances);
  const { income, expense } = computeFlow(ledger, ccy, period);
  const savings = round2(income - expense);
  return {
    type: "summary",
    title: query.title || bi("财务概览", "Financial Summary"),
    periodLabel,
    currency: ccy,
    netWorth,
    assets,
    liabilities,
    income,
    expense,
    savings,
    savingsRate: income > 0 ? (savings / income) * 100 : null,
  };
}
