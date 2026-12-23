import React, { useMemo, useState } from "react";
import type {
  BalanceAssertionDraft,
  LedgerData,
  PostingAccountUpdate,
  ReviewItem,
  Transaction,
} from "../../types";
import { getAccountLabel } from "../../analytics/metrics";
import { formatMoney } from "../format";
import { ReconciliationWorkbench } from "../components/ReconciliationWorkbench";

interface ReviewTabProps {
  ledger: LedgerData;
  reviewItems: ReviewItem[];
  accountAliases: Record<string, string>;
  uncategorizedAccounts: string[];
  canUndo: boolean;
  onUpdateSingle: (tx: Transaction, postingIndex: number, newAccount: string) => Promise<void>;
  onBatchUpdate: (updates: PostingAccountUpdate[]) => Promise<void>;
  onSaveBalanceBatch: (drafts: BalanceAssertionDraft[]) => Promise<void>;
  onInspectAccount: (account: string) => void;
  onUndo: () => Promise<void>;
  onOpenQuickEntry: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onOpenSource: (tx: Transaction) => void;
}

const REASON_LABELS: Record<ReviewItem["reasons"][number], string> = {
  uncategorized: "未分类",
  fixme: "待处理关键词",
  flagged: "待核对 (!)",
  "undefined-account": "账户未定义",
};

export const ReviewTab: React.FC<ReviewTabProps> = ({
  ledger,
  reviewItems,
  accountAliases,
  uncategorizedAccounts,
  canUndo,
  onUpdateSingle,
  onBatchUpdate,
  onSaveBalanceBatch,
  onInspectAccount,
  onUndo,
  onOpenQuickEntry,
  onEditTransaction,
  onOpenSource,
}) => {
  const [subTab, setSubTab] = useState<"reconcile" | "queue" | "history">(
    reviewItems.length > 0 ? "queue" : "reconcile"
  );
  const [selectedMerchant, setSelectedMerchant] = useState<string>("");
  const [batchTarget, setBatchTarget] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const expenseAccounts = useMemo(() => {
    const uncatSet = new Set(uncategorizedAccounts.map((s) => s.toLowerCase()));
    return Array.from(ledger.accounts.values())
      .filter(
        (a) => a.kind === "Expenses" && !uncatSet.has(a.name.toLowerCase())
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [ledger.accounts, uncategorizedAccounts]);

  const merchantGroups = useMemo(() => {
    const map = new Map<string, ReviewItem[]>();
    for (const item of reviewItems) {
      const m = (item.tx.payee || item.tx.narration || "未知").trim();
      const list = map.get(m) ?? [];
      list.push(item);
      map.set(m, list);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [reviewItems]);

  const activeTarget = batchTarget || expenseAccounts[0]?.name || "";

  const handleBatchByMerchant = async (merchant: string, items: ReviewItem[]) => {
    if (!activeTarget) return;
    setBusy(true);
    try {
      await onBatchUpdate(
        items.map((item) => ({
          tx: item.tx,
          postingIndex: item.postingIndex,
          newAccount: activeTarget,
        }))
      );
      setSelectedMerchant("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bcs-tab-stack">
      <div className="bcs-subtabs">
        <button
          type="button"
          className={`bcs-chip-btn ${subTab === "reconcile" ? "active" : ""}`}
          onClick={() => setSubTab("reconcile")}
        >
          逐账户核账
        </button>
        <button
          type="button"
          className={`bcs-chip-btn ${subTab === "queue" ? "active" : ""}`}
          onClick={() => setSubTab("queue")}
        >
          待审核队列 ({reviewItems.length})
        </button>
        <button
          type="button"
          className={`bcs-chip-btn ${subTab === "history" ? "active" : ""}`}
          onClick={() => setSubTab("history")}
        >
          历史断言 ({ledger.balanceChecks.length})
        </button>
      </div>

      {subTab === "reconcile" && (
        <ReconciliationWorkbench
          ledger={ledger}
          accountAliases={accountAliases}
          uncategorizedAccounts={uncategorizedAccounts}
          canUndo={canUndo}
          onSaveBalanceBatch={onSaveBalanceBatch}
          onUndo={onUndo}
          onInspectAccount={onInspectAccount}
        />
      )}

      {subTab === "queue" && (
      <div className="bcs-card">
        <div className="bcs-card-header">
          <div>
            <h3>审核队列 & 快速记账</h3>
            <span className="bcs-hint">
              汇总未分类账户、待处理关键词、待核对 (!) 与未在账户文件中定义的账户
            </span>
          </div>
          <div className="bcs-btn-group">
            {canUndo && (
              <button className="bcs-btn" onClick={onUndo} disabled={busy}>
                撤销上次修改
              </button>
            )}
            <button className="bcs-btn bcs-btn-primary" onClick={onOpenQuickEntry}>
              + 快速记一笔
            </button>
          </div>
        </div>

        {reviewItems.length === 0 ? (
          <div className="bcs-empty-ok">
            当前账本所有交易均已归类且账户定义完整，没有待审核项！
          </div>
        ) : (
          <>
            <div className="bcs-batch-bar">
              <span className="bcs-muted">批量归类目标：</span>
              <select
                className="bcs-select"
                value={activeTarget}
                onChange={(e) => setBatchTarget(e.target.value)}
              >
                {expenseAccounts.map((a) => (
                  <option key={a.name} value={a.name}>
                    {getAccountLabel(a.name, ledger.accounts, accountAliases)} ({a.name})
                  </option>
                ))}
              </select>
              {selectedMerchant && (
                <button
                  className="bcs-btn bcs-btn-primary"
                  disabled={busy}
                  onClick={() => {
                    const found = merchantGroups.find(([m]) => m === selectedMerchant);
                    if (found) handleBatchByMerchant(found[0], found[1]);
                  }}
                >
                  批量归类「{selectedMerchant}」
                </button>
              )}
            </div>

            {merchantGroups.length > 0 && (
              <div className="bcs-chip-row">
                {merchantGroups.slice(0, 12).map(([merchant, items]) => (
                  <button
                    key={merchant}
                    className={`bcs-chip-btn ${
                      selectedMerchant === merchant ? "active" : ""
                    }`}
                    onClick={() =>
                      setSelectedMerchant(selectedMerchant === merchant ? "" : merchant)
                    }
                  >
                    {merchant} ({items.length})
                  </button>
                ))}
              </div>
            )}

            <div className="bcs-table-wrap">
              <table className="bcs-table">
                <thead>
                  <tr>
                    <th>日期</th>
                    <th>商户 / 说明</th>
                    <th>原因</th>
                    <th>当前账户</th>
                    <th className="num">金额</th>
                    <th>改为分类</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {reviewItems
                    .filter((item) => {
                      if (!selectedMerchant) return true;
                      const m = (item.tx.payee || item.tx.narration || "未知").trim();
                      return m === selectedMerchant;
                    })
                    .map((item) => (
                      <tr key={item.id}>
                        <td className="bcs-mono">{item.tx.date}</td>
                        <td>
                          <div>{item.tx.payee || item.tx.narration}</div>
                          {item.tx.payee && item.tx.narration && (
                            <div className="bcs-tx-sub">{item.tx.narration}</div>
                          )}
                        </td>
                        <td>
                          {item.reasons.map((r) => (
                            <span key={r} className="bcs-badge bcs-badge-warn">
                              {REASON_LABELS[r]}
                            </span>
                          ))}
                        </td>
                        <td className="bcs-acct-code">{item.posting.account}</td>
                        <td className="num bcs-mono">
                          {item.posting.amount !== null
                            ? formatMoney(
                                item.posting.amount,
                                item.posting.currency || ledger.operatingCurrency
                              )
                            : "-"}
                        </td>
                        <td>
                          <select
                            className="bcs-select-inline"
                            disabled={busy}
                            defaultValue=""
                            onChange={async (e) => {
                              const newAcc = e.target.value;
                              if (!newAcc) return;
                              setBusy(true);
                              try {
                                await onUpdateSingle(item.tx, item.postingIndex, newAcc);
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            <option value="">选择分类…</option>
                            {expenseAccounts.map((a) => (
                              <option key={a.name} value={a.name}>
                                {getAccountLabel(a.name, ledger.accounts, accountAliases)}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="bcs-row-actions">
                          {!item.tx.isSynthetic && (
                            <button
                              className="bcs-btn-link"
                              onClick={() => onEditTransaction(item.tx)}
                            >
                              编辑
                            </button>
                          )}
                          <button
                            className="bcs-btn-link"
                            onClick={() => onOpenSource(item.tx)}
                          >
                            打开
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      )}

      {subTab === "history" && (
      <div className="bcs-card">
        <div className="bcs-card-header">
          <h3>对账平账检查 (Pad &amp; Balance)</h3>
          <span className="bcs-muted">共 {ledger.balanceChecks.length} 条断言</span>
        </div>
        <div className="bcs-table-wrap">
          <table className="bcs-table">
            <thead>
              <tr>
                <th>日期</th>
                <th>账户</th>
                <th className="num">断言余额</th>
                <th className="num">账面余额</th>
                <th className="num">差额 / 平账</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {ledger.balanceChecks
                .slice()
                .reverse()
                .slice(0, 20)
                .map((chk, idx) => (
                  <tr key={`${chk.account}-${chk.date}-${idx}`}>
                    <td className="bcs-mono">{chk.date}</td>
                    <td>{getAccountLabel(chk.account, ledger.accounts, accountAliases)}</td>
                    <td className="num bcs-mono">
                      {formatMoney(chk.asserted, chk.currency)}
                    </td>
                    <td className="num bcs-mono">
                      {formatMoney(chk.actual, chk.currency)}
                    </td>
                    <td className="num bcs-mono">
                      {Math.abs(chk.diff) < 0.01
                        ? "0.00"
                        : formatMoney(chk.diff, chk.currency)}
                    </td>
                    <td>
                      {chk.padded ? (
                        <span className="bcs-badge">已 Pad 平账</span>
                      ) : chk.ok ? (
                        <span className="bcs-badge bcs-badge-green">一致</span>
                      ) : (
                        <span className="bcs-badge bcs-badge-warn">有差异</span>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
      )}
    </div>
  );
};
