import React, { useMemo, useState } from "react";
import type { BalanceAssertionDraft, LedgerData } from "../../types";
import {
  computeReconciliationSnapshot,
  getAccountLabel,
} from "../../analytics/metrics";
import { formatMoney } from "../format";

interface ReconciliationWorkbenchProps {
  ledger: LedgerData;
  accountAliases: Record<string, string>;
  uncategorizedAccounts: string[];
  canUndo: boolean;
  onSaveBalanceBatch: (drafts: BalanceAssertionDraft[]) => Promise<void>;
  onUndo: () => Promise<void>;
  onInspectAccount: (account: string) => void;
}

function fmtISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getTomorrowISO(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return fmtISO(d);
}

function getThisMonthStartISO(): string {
  const d = new Date();
  return fmtISO(new Date(d.getFullYear(), d.getMonth(), 1));
}

function getNextMonthStartISO(): string {
  const d = new Date();
  return fmtISO(new Date(d.getFullYear(), d.getMonth() + 1, 1));
}

export const ReconciliationWorkbench: React.FC<ReconciliationWorkbenchProps> = ({
  ledger,
  accountAliases,
  uncategorizedAccounts,
  canUndo,
  onSaveBalanceBatch,
  onUndo,
  onInspectAccount,
}) => {
  const ccy = ledger.operatingCurrency || "CNY";
  const [balanceDate, setBalanceDate] = useState<string>(getTomorrowISO);
  const [actualInputs, setActualInputs] = useState<Record<string, string>>({});
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [hideZero, setHideZero] = useState(true);
  const [busy, setBusy] = useState(false);

  const padAccountOptions = useMemo(() => {
    const candidates = Array.from(ledger.accounts.values())
      .filter(
        (a) =>
          !a.closeDate &&
          (a.kind === "Expenses" || a.kind === "Equity")
      )
      .sort((a, b) => a.name.localeCompare(b.name));
    return candidates;
  }, [ledger.accounts]);

  const defaultPadAccount = useMemo(() => {
    const uncat = uncategorizedAccounts.find((u) =>
      padAccountOptions.some((a) => a.name === u)
    );
    if (uncat) return uncat;
    if (padAccountOptions.some((a) => a.name === "Equity:Opening-Balances")) {
      return "Equity:Opening-Balances";
    }
    return padAccountOptions[0]?.name || "Equity:Opening-Balances";
  }, [padAccountOptions, uncategorizedAccounts]);

  const [padAccount, setPadAccount] = useState<string>(defaultPadAccount);

  const allRows = useMemo(
    () => computeReconciliationSnapshot(ledger, balanceDate, accountAliases),
    [ledger, balanceDate, accountAliases]
  );

  const visibleRows = useMemo(() => {
    return allRows.filter((row) => {
      const hasInput = (actualInputs[row.account] ?? "").trim() !== "";
      if (hideZero && Math.abs(row.bookBalance) < 0.005 && !hasInput) {
        return false;
      }
      if (onlyOverdue && !row.isOverdue && !hasInput) {
        return false;
      }
      return true;
    });
  }, [allRows, hideZero, onlyOverdue, actualInputs]);

  const checkedRecentCount = useMemo(
    () => allRows.filter((r) => !r.isOverdue).length,
    [allRows]
  );

  const filledEntries = useMemo(() => {
    const entries: Array<{
      account: string;
      actual: number;
      diff: number;
      currency: string;
    }> = [];
    for (const row of allRows) {
      const raw = (actualInputs[row.account] ?? "").trim();
      if (!raw) continue;
      const num = Number(raw);
      if (!Number.isFinite(num)) continue;
      const diff = Math.round((num - row.bookBalance) * 100) / 100;
      entries.push({
        account: row.account,
        actual: num,
        diff,
        currency: row.currency,
      });
    }
    return entries;
  }, [allRows, actualInputs]);

  const saveSingle = async (
    account: string,
    currency: string,
    amount: number,
    usePad: boolean
  ) => {
    setBusy(true);
    try {
      const draft: BalanceAssertionDraft = {
        date: balanceDate,
        account,
        amount,
        currency,
        padSourceAccount: usePad ? padAccount : undefined,
        comment: usePad ? "核账平账" : "核账确认",
      };
      await onSaveBalanceBatch([draft]);
      setActualInputs((prev) => {
        const next = { ...prev };
        delete next[account];
        return next;
      });
    } finally {
      setBusy(false);
    }
  };

  const handleBatchSave = async () => {
    if (filledEntries.length === 0) return;
    setBusy(true);
    try {
      const drafts: BalanceAssertionDraft[] = filledEntries.map((e) => {
        const needPad = Math.abs(e.diff) >= 0.005;
        return {
          date: balanceDate,
          account: e.account,
          amount: e.actual,
          currency: e.currency,
          padSourceAccount: needPad ? padAccount : undefined,
          comment: needPad ? "批量核账平账" : "批量核账确认",
        };
      });
      await onSaveBalanceBatch(drafts);
      setActualInputs({});
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bcs-card">
      <div className="bcs-card-header">
        <div>
          <h3>逐账户余额核账工作台</h3>
          <span className="bcs-hint">
            Beancount 在日期当天<strong>期初</strong>校验 balance（核「今天结束」请用明日日期）。差额为 0 仅写 balance，避免 Fava 报 Unused Pad entry。
          </span>
        </div>
        <div className="bcs-btn-group">
          {canUndo && (
            <button className="bcs-btn" onClick={onUndo} disabled={busy}>
              撤销上次修改
            </button>
          )}
          <button
            className="bcs-btn bcs-btn-primary"
            disabled={busy || filledEntries.length === 0}
            onClick={() => void handleBatchSave()}
          >
            {busy ? "写入中…" : `批量写入已填 (${filledEntries.length})`}
          </button>
        </div>
      </div>

      <div className="bcs-reconcile-toolbar">
        <label className="bcs-inline-check">
          <span>断言日期</span>
          <input
            type="date"
            className="bcs-input bcs-input-sm"
            value={balanceDate}
            onChange={(e) => setBalanceDate(e.target.value)}
          />
        </label>
        <div className="bcs-btn-group">
          <button
            type="button"
            className="bcs-chip-btn"
            onClick={() => setBalanceDate(getTomorrowISO())}
          >
            含今日
          </button>
          <button
            type="button"
            className="bcs-chip-btn"
            onClick={() => setBalanceDate(getThisMonthStartISO())}
          >
            核上月末
          </button>
          <button
            type="button"
            className="bcs-chip-btn"
            onClick={() => setBalanceDate(getNextMonthStartISO())}
          >
            核本月末
          </button>
        </div>

        <label className="bcs-inline-check">
          <span>默认平账科目</span>
          <select
            className="bcs-select"
            value={padAccount}
            onChange={(e) => setPadAccount(e.target.value)}
          >
            {padAccountOptions.map((a) => (
              <option key={a.name} value={a.name}>
                {getAccountLabel(a.name, ledger.accounts, accountAliases)} ({a.name})
              </option>
            ))}
          </select>
        </label>

        <label className="bcs-inline-check">
          <input
            type="checkbox"
            checked={onlyOverdue}
            onChange={(e) => setOnlyOverdue(e.target.checked)}
          />
          仅看未核/逾期
        </label>
        <label className="bcs-inline-check">
          <input
            type="checkbox"
            checked={hideZero}
            onChange={(e) => setHideZero(e.target.checked)}
          />
          隐藏零余额
        </label>
        <span className="bcs-badge bcs-badge-muted">
          近30天已核 {checkedRecentCount} / {allRows.length}
        </span>
      </div>

      <div className="bcs-table-wrap">
        <table className="bcs-table">
          <thead>
            <tr>
              <th>账户</th>
              <th>上次核账</th>
              <th className="num">账面余额</th>
              <th style={{ width: 150 }}>实际余额（填入）</th>
              <th className="num">实时差额</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => {
              const rawInput = actualInputs[row.account] ?? "";
              const parsed = rawInput.trim() === "" ? NaN : Number(rawInput);
              const hasVal = Number.isFinite(parsed);
              const diff = hasVal
                ? Math.round((parsed - row.bookBalance) * 100) / 100
                : 0;
              const absDiff = Math.abs(diff);

              return (
                <tr key={row.account}>
                  <td>
                    <button
                      type="button"
                      className="bcs-btn-link"
                      onClick={() => onInspectAccount(row.account)}
                    >
                      {row.displayName}
                    </button>
                    <div className="bcs-tx-sub bcs-mono">{row.account}</div>
                  </td>
                  <td>
                    {row.lastCheckDate ? (
                      <span
                        className={`bcs-badge ${
                          row.isOverdue ? "bcs-badge-warn" : "bcs-badge-green"
                        }`}
                      >
                        {row.lastCheckDate.slice(5)}
                        {row.daysSinceCheck !== null && row.daysSinceCheck >= 0
                          ? ` (${row.daysSinceCheck}天前)`
                          : ""}
                      </span>
                    ) : (
                      <span className="bcs-badge bcs-badge-muted">未核账</span>
                    )}
                  </td>
                  <td className="num bcs-mono">
                    {formatMoney(row.bookBalance, ccy)}
                  </td>
                  <td>
                    <input
                      type="number"
                      step="0.01"
                      className="bcs-input bcs-reconcile-input"
                      placeholder={row.bookBalance.toFixed(2)}
                      value={rawInput}
                      onChange={(e) =>
                        setActualInputs((prev) => ({
                          ...prev,
                          [row.account]: e.target.value,
                        }))
                      }
                    />
                  </td>
                  <td className="num bcs-mono">
                    {!hasVal ? (
                      <span className="bcs-muted">—</span>
                    ) : absDiff < 0.005 ? (
                      <span className="bcs-diff-ok">✓ 一致</span>
                    ) : absDiff < 500 ? (
                      <span className="bcs-diff-warn">
                        {diff > 0 ? "+" : ""}
                        {formatMoney(diff, ccy)}
                      </span>
                    ) : (
                      <span className="bcs-diff-danger">
                        ⚠ {diff > 0 ? "+" : ""}
                        {formatMoney(diff, ccy)}
                      </span>
                    )}
                  </td>
                  <td className="bcs-row-actions">
                    {hasVal && absDiff < 0.005 && (
                      <button
                        type="button"
                        className="bcs-btn-link"
                        disabled={busy}
                        onClick={() =>
                          void saveSingle(row.account, row.currency, parsed, false)
                        }
                      >
                        ✓ 写 Balance
                      </button>
                    )}
                    {hasVal && absDiff >= 0.005 && (
                      <>
                        <button
                          type="button"
                          className="bcs-btn-link"
                          disabled={busy}
                          onClick={() =>
                            void saveSingle(row.account, row.currency, parsed, true)
                          }
                        >
                          ⚡ Pad 平账
                        </button>
                        {absDiff < 500 && (
                          <button
                            type="button"
                            className="bcs-btn-link"
                            disabled={busy}
                            onClick={() =>
                              void saveSingle(row.account, row.currency, parsed, false)
                            }
                          >
                            仅 Balance
                          </button>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      className="bcs-btn-link"
                      onClick={() => onInspectAccount(row.account)}
                    >
                      查流水
                    </button>
                  </td>
                </tr>
              );
            })}
            {visibleRows.length === 0 && (
              <tr>
                <td colSpan={6} className="bcs-empty-cell">
                  当前筛选条件下没有待核账账户
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
