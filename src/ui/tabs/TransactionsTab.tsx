import React, { useMemo, useState } from "react";
import type { LedgerData, Transaction } from "../../types";
import { getAccountLabel, type FilterState } from "../../analytics/metrics";
import { formatMoney } from "../format";
import { bi } from "../../i18n";

interface TransactionsTabProps {
  ledger: LedgerData;
  filter: FilterState;
  accountAliases: Record<string, string>;
  initialSearch: string;
  initialCategory: string;
  initialAccount: string;
  onUpdateCategory: (tx: Transaction, postingIndex: number, newAccount: string) => Promise<void>;
  onEditTransaction: (tx: Transaction) => void;
  onOpenSource: (tx: Transaction) => void;
}

export const TransactionsTab: React.FC<TransactionsTabProps> = ({
  ledger,
  filter,
  accountAliases,
  initialSearch,
  initialCategory,
  initialAccount,
  onUpdateCategory,
  onEditTransaction,
  onOpenSource,
}) => {
  const [search, setSearch] = useState(initialSearch);
  const [categoryFilter, setCategoryFilter] = useState(initialCategory);
  const [accountFilter, setAccountFilter] = useState(initialAccount);
  const [minAmount, setMinAmount] = useState("");
  const [sortDesc, setSortDesc] = useState(true);
  const [sortBy, setSortBy] = useState<"date" | "amount">("date");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState(80);

  React.useEffect(() => {
    setCategoryFilter(initialCategory);
  }, [initialCategory]);

  React.useEffect(() => {
    setAccountFilter(initialAccount);
  }, [initialAccount]);

  React.useEffect(() => {
    setSearch(initialSearch);
  }, [initialSearch]);

  const expenseAccounts = useMemo(
    () =>
      Array.from(ledger.accounts.values())
        .filter((a) => a.kind === "Expenses")
        .sort((a, b) => a.name.localeCompare(b.name)),
    [ledger.accounts]
  );

  const balanceAccounts = useMemo(
    () =>
      Array.from(ledger.accounts.values())
        .filter((a) => a.kind === "Assets" || a.kind === "Liabilities")
        .sort((a, b) => a.name.localeCompare(b.name)),
    [ledger.accounts]
  );

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minVal = parseFloat(minAmount);
    const hasMin = !Number.isNaN(minVal) && minVal > 0;

    const list = ledger.transactions.filter((tx) => {
      if (tx.syntheticType === "pad") return false;
      if (filter.period === "year" && !tx.date.startsWith(`${filter.selectedYear}-`)) {
        return false;
      }
      if (filter.period === "month" && !tx.date.startsWith(filter.selectedMonth)) {
        return false;
      }
      if (
        categoryFilter &&
        !tx.postings.some(
          (p) =>
            p.account === categoryFilter ||
            p.account.startsWith(`${categoryFilter}:`)
        )
      ) {
        return false;
      }
      if (accountFilter && !tx.postings.some((p) => p.account === accountFilter)) {
        return false;
      }
      if (q) {
        const hay = `${tx.payee} ${tx.narration} ${tx.tags.join(" ")} ${tx.meta.orderId ?? ""} ${tx.meta.method ?? ""} ${tx.postings.map((p) => p.account).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const primaryAmt = getPrimaryAmount(tx);
      if (hasMin && Math.abs(primaryAmt) < minVal) return false;
      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === "date") {
        cmp = a.date < b.date ? -1 : a.date > b.date ? 1 : a.startLine - b.startLine;
      } else {
        cmp = Math.abs(getPrimaryAmount(a)) - Math.abs(getPrimaryAmount(b));
      }
      return sortDesc ? -cmp : cmp;
    });

    return list;
  }, [
    ledger.transactions,
    filter,
    search,
    categoryFilter,
    accountFilter,
    minAmount,
    sortBy,
    sortDesc,
  ]);

  const displayed = rows.slice(0, pageSize);

  const handleUpdateCategory = async (tx: Transaction, postingIndex: number, newAccount: string) => {
    setSavingId(tx.id);
    try {
      await onUpdateCategory(tx, postingIndex, newAccount);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="bcs-tab-stack">
      <div className="bcs-card">
        <div className="bcs-filter-bar">
          <input
            className="bcs-input"
            type="text"
            placeholder={bi(
              "搜索商户、备注、标签、账户、orderId...",
              "Search payee, narration, #tag, account, orderId..."
            )}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="bcs-select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="">{bi("全部分类", "All Categories")}</option>
            {expenseAccounts.map((a) => (
              <option key={a.name} value={a.name}>
                {getAccountLabel(a.name, ledger.accounts, accountAliases)} ({a.name.replace("Expenses:", "")})
              </option>
            ))}
          </select>
          <select
            className="bcs-select"
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
          >
            <option value="">{bi("全部账户", "All Accounts")}</option>
            {balanceAccounts.map((a) => (
              <option key={a.name} value={a.name}>
                {getAccountLabel(a.name, ledger.accounts, accountAliases)}
              </option>
            ))}
          </select>
          <input
            className="bcs-input bcs-input-sm"
            type="number"
            placeholder={bi("最小金额", "Min amt")}
            value={minAmount}
            onChange={(e) => setMinAmount(e.target.value)}
          />
          <button
            className="bcs-btn"
            onClick={() => {
              setSearch("");
              setCategoryFilter("");
              setAccountFilter("");
              setMinAmount("");
            }}
          >
            {bi("重置", "Reset")}
          </button>
        </div>

        <div className="bcs-meta-row">
          <span className="bcs-muted">
            {bi(`共匹配 ${rows.length} 笔交易`, `${rows.length} matching transaction(s)`)}
          </span>
          <div className="bcs-sort-group">
            <button
              className={`bcs-btn-link ${sortBy === "date" ? "active" : ""}`}
              onClick={() => {
                if (sortBy === "date") setSortDesc(!sortDesc);
                else {
                  setSortBy("date");
                  setSortDesc(true);
                }
              }}
            >
              {bi("按日期", "Date")} {sortBy === "date" ? (sortDesc ? "↓" : "↑") : ""}
            </button>
            <button
              className={`bcs-btn-link ${sortBy === "amount" ? "active" : ""}`}
              onClick={() => {
                if (sortBy === "amount") setSortDesc(!sortDesc);
                else {
                  setSortBy("amount");
                  setSortDesc(true);
                }
              }}
            >
              {bi("按金额", "Amount")} {sortBy === "amount" ? (sortDesc ? "↓" : "↑") : ""}
            </button>
          </div>
        </div>

        <div className="bcs-table-wrap">
          <table className="bcs-table bcs-mobile-card-table bcs-tx-table">
            <thead>
              <tr>
                <th>{bi("日期", "Date")}</th>
                <th>{bi("商户 / 说明", "Payee / Narration")}</th>
                <th>{bi("分类（可直接修改写回）", "Category (inline edit)")}</th>
                <th>{bi("资产/负债账户", "Account")}</th>
                <th className="num">{bi("金额", "Amount")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {displayed.map((tx) => {
                const expIdx = tx.postings.findIndex((p) =>
                  p.account.startsWith("Expenses:")
                );
                const incIdx = tx.postings.findIndex((p) =>
                  p.account.startsWith("Income:")
                );
                const assetPosting = tx.postings.find(
                  (p) =>
                    p.account.startsWith("Assets:") ||
                    p.account.startsWith("Liabilities:")
                );
                const displayAmt = getPrimaryAmount(tx);
                const isExpense = expIdx !== -1;
                const isIncome = incIdx !== -1;
                const ccy = tx.postings[0]?.currency || ledger.operatingCurrency;

                return (
                  <tr key={tx.id}>
                    <td className="bcs-mono bcs-tx-col-date">
                      {tx.date}
                      {tx.isSynthetic && (
                        <span className="bcs-badge bcs-badge-muted">{bi("均摊", "Amortized")}</span>
                      )}
                    </td>
                    <td className="bcs-tx-col-main">
                      <div className="bcs-tx-title">
                        {tx.payee || tx.narration || bi("（无标题）", "(Untitled)")}
                        {tx.postings.length > 2 && (
                          <span className="bcs-badge">
                            {bi(`拆单 (${tx.postings.length})`, `Split (${tx.postings.length})`)}
                          </span>
                        )}
                        {tx.tags.length > 0 && (
                          <span className="bcs-tags-inline">
                            {tx.tags.map((tag) => (
                              <span key={tag} className="bcs-chip">
                                #{tag}
                              </span>
                            ))}
                          </span>
                        )}
                      </div>
                      {tx.payee && tx.narration && (
                        <div className="bcs-tx-sub">{tx.narration}</div>
                      )}
                    </td>
                    <td className="bcs-tx-col-cat">
                      {isExpense && !tx.isSynthetic ? (
                        <select
                          className="bcs-select-inline"
                          disabled={savingId === tx.id}
                          value={tx.postings[expIdx].account}
                          onChange={(e) => void handleUpdateCategory(tx, expIdx, e.target.value)}
                        >
                          {expenseAccounts.map((a) => (
                            <option key={a.name} value={a.name}>
                              {getAccountLabel(a.name, ledger.accounts, accountAliases)}
                            </option>
                          ))}
                        </select>
                      ) : isExpense ? (
                        <span className="bcs-badge">
                          {getAccountLabel(
                            tx.postings[expIdx].account,
                            ledger.accounts,
                            accountAliases
                          )}
                        </span>
                      ) : isIncome ? (
                        <span className="bcs-badge bcs-badge-green">
                          {getAccountLabel(
                            tx.postings[incIdx].account,
                            ledger.accounts,
                            accountAliases
                          )}
                        </span>
                      ) : (
                        <span className="bcs-badge bcs-badge-muted">{bi("调拨转账", "Transfer")}</span>
                      )}
                    </td>
                    <td className="bcs-muted bcs-tx-col-acct">
                      {assetPosting
                        ? getAccountLabel(
                            assetPosting.account,
                            ledger.accounts,
                            accountAliases
                          )
                        : "-"}
                    </td>
                    <td
                      className={`num bcs-mono bcs-tx-col-amt ${
                        isIncome ? "bcs-pos" : isExpense ? "bcs-neg" : ""
                      }`}
                    >
                      {formatMoney(displayAmt, ccy)}
                    </td>
                    <td className="bcs-row-actions bcs-tx-col-actions">
                      {!tx.isSynthetic && (
                        <>
                          <button
                            className="bcs-btn-link"
                            onClick={() => onEditTransaction(tx)}
                          >
                            {bi("编辑", "Edit")}
                          </button>
                          <button
                            className="bcs-btn-link"
                            onClick={() => onOpenSource(tx)}
                          >
                            {bi("打开", "Open")}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
              {displayed.length === 0 && (
                <tr>
                  <td colSpan={6} className="bcs-empty-cell">
                    {bi("没有匹配的交易记录", "No matching transactions")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {rows.length > pageSize && (
          <div className="bcs-load-more">
            <button
              className="bcs-btn"
              onClick={() => setPageSize((s) => s + 100)}
            >
              {bi(
                `加载更多（还有 ${rows.length - pageSize} 笔）`,
                `Load more (${rows.length - pageSize} remaining)`
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

function getPrimaryAmount(tx: Transaction): number {
  const exp = tx.postings.find((p) => p.account.startsWith("Expenses:"));
  if (exp && exp.amount !== null) return exp.amount;
  const inc = tx.postings.find((p) => p.account.startsWith("Income:"));
  if (inc && inc.amount !== null) return -inc.amount;
  const firstPos = tx.postings.find((p) => p.amount !== null && p.amount > 0);
  return firstPos?.amount ?? 0;
}
