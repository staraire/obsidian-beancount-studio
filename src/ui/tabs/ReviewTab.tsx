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
import { bi } from "../../i18n";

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

function getReasonLabel(reason: ReviewItem["reasons"][number]): string {
  switch (reason) {
    case "uncategorized":
      return bi("未分类", "Uncategorized");
    case "fixme":
      return bi("待处理关键词", "Keyword");
    case "flagged":
      return bi("待核对 (!)", "Flagged (!)");
    case "undefined-account":
      return bi("账户未定义", "Undefined");
  }
}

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
      const m = (item.tx.payee || item.tx.narration || bi("未知", "Unknown")).trim();
      const list = map.get(m) ?? [];
      list.push(item);
      map.set(m, list);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [reviewItems]);

  const activeTarget = batchTarget || expenseAccounts[0]?.name || "";

  const handleBatchByMerchant = async (items: ReviewItem[]) => {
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

  const handleUpdateSingle = async (item: ReviewItem, newAccount: string) => {
    if (!newAccount) return;
    setBusy(true);
    try {
      await onUpdateSingle(item.tx, item.postingIndex, newAccount);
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
          {bi("逐账户核账", "Reconcile Balances")}
        </button>
        <button
          type="button"
          className={`bcs-chip-btn ${subTab === "queue" ? "active" : ""}`}
          onClick={() => setSubTab("queue")}
        >
          {bi("待审核队列", "Review Queue")} ({reviewItems.length})
        </button>
        <button
          type="button"
          className={`bcs-chip-btn ${subTab === "history" ? "active" : ""}`}
          onClick={() => setSubTab("history")}
        >
          {bi("历史断言", "Assertion History")} ({ledger.balanceChecks.length})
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
            <h3>{bi("审核队列 & 快速记账", "Review Queue")}</h3>
            <span className="bcs-hint">
              {bi(
                "汇总未分类账户、待处理关键词、待核对 (!) 与未在账户文件中定义的账户",
                "Uncategorized accounts, review keywords, flagged (!) and undefined accounts"
              )}
            </span>
          </div>
          <div className="bcs-btn-group">
            {canUndo && (
              <button className="bcs-btn" onClick={() => void onUndo()} disabled={busy}>
                {bi("撤销上次修改", "Undo")}
              </button>
            )}
            <button className="bcs-btn bcs-btn-primary" onClick={onOpenQuickEntry}>
              {bi("+ 快速记一笔", "+ Add Entry")}
            </button>
          </div>
        </div>

        {reviewItems.length === 0 ? (
          <div className="bcs-empty-ok">
            {bi(
              "当前账本所有交易均已归类且账户定义完整，没有待审核项！",
              "All transactions are categorized and accounts are defined. Nothing to review!"
            )}
          </div>
        ) : (
          <>
            <div className="bcs-batch-bar">
              <span className="bcs-muted">{bi("批量归类目标：", "Batch target:")}</span>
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
                    if (found) void handleBatchByMerchant(found[1]);
                  }}
                >
                  {bi(`批量归类「${selectedMerchant}」`, `Apply to "${selectedMerchant}"`)}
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
              <table className="bcs-table bcs-mobile-card-table bcs-review-table">
                <thead>
                  <tr>
                    <th>{bi("日期", "Date")}</th>
                    <th>{bi("商户 / 说明", "Payee / Narration")}</th>
                    <th>{bi("原因", "Reason")}</th>
                    <th>{bi("当前账户", "Account")}</th>
                    <th className="num">{bi("金额", "Amount")}</th>
                    <th>{bi("改为分类", "Reassign")}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {reviewItems
                    .filter((item) => {
                      if (!selectedMerchant) return true;
                      const m = (item.tx.payee || item.tx.narration || bi("未知", "Unknown")).trim();
                      return m === selectedMerchant;
                    })
                    .map((item) => (
                      <tr key={item.id}>
                        <td className="bcs-mono bcs-rev-date">{item.tx.date}</td>
                        <td className="bcs-rev-main">
                          <div>{item.tx.payee || item.tx.narration}</div>
                          {item.tx.payee && item.tx.narration && (
                            <div className="bcs-tx-sub">{item.tx.narration}</div>
                          )}
                        </td>
                        <td className="bcs-rev-reasons">
                          {item.reasons.map((r) => (
                            <span key={r} className="bcs-badge bcs-badge-warn">
                              {getReasonLabel(r)}
                            </span>
                          ))}
                        </td>
                        <td className="bcs-acct-code bcs-rev-acct">{item.posting.account}</td>
                        <td className="num bcs-mono bcs-rev-amt">
                          {item.posting.amount !== null
                            ? formatMoney(
                                item.posting.amount,
                                item.posting.currency || ledger.operatingCurrency
                              )
                            : "-"}
                        </td>
                        <td className="bcs-rev-cat">
                          <select
                            className="bcs-select-inline"
                            disabled={busy}
                            defaultValue=""
                            onChange={(e) => void handleUpdateSingle(item, e.target.value)}
                          >
                            <option value="">{bi("选择分类…", "Select…")}</option>
                            {expenseAccounts.map((a) => (
                              <option key={a.name} value={a.name}>
                                {getAccountLabel(a.name, ledger.accounts, accountAliases)}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="bcs-row-actions bcs-rev-actions">
                          {!item.tx.isSynthetic && (
                            <button
                              className="bcs-btn-link"
                              onClick={() => onEditTransaction(item.tx)}
                            >
                              {bi("编辑", "Edit")}
                            </button>
                          )}
                          <button
                            className="bcs-btn-link"
                            onClick={() => onOpenSource(item.tx)}
                          >
                            {bi("打开", "Open")}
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
          <h3>{bi("对账平账检查 (Pad & Balance)", "Balance Assertions (Pad & Balance)")}</h3>
          <span className="bcs-muted">
            {bi(`共 ${ledger.balanceChecks.length} 条断言`, `${ledger.balanceChecks.length} assertions`)}
          </span>
        </div>
        <div className="bcs-table-wrap">
          <table className="bcs-table">
            <thead>
              <tr>
                <th>{bi("日期", "Date")}</th>
                <th>{bi("账户", "Account")}</th>
                <th className="num">{bi("断言余额", "Asserted")}</th>
                <th className="num bcs-mobile-hide">{bi("账面余额", "Actual")}</th>
                <th className="num bcs-mobile-hide">{bi("差额 / 平账", "Diff / Pad")}</th>
                <th>{bi("状态", "Status")}</th>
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
                    <td className="num bcs-mono bcs-mobile-hide">
                      {formatMoney(chk.actual, chk.currency)}
                    </td>
                    <td className="num bcs-mono bcs-mobile-hide">
                      {Math.abs(chk.diff) < 0.01
                        ? "0.00"
                        : formatMoney(chk.diff, chk.currency)}
                    </td>
                    <td>
                      {chk.padded ? (
                        <span className="bcs-badge">{bi("已 Pad 平账", "Padded")}</span>
                      ) : chk.ok ? (
                        <span className="bcs-badge bcs-badge-green">{bi("一致", "OK")}</span>
                      ) : (
                        <span className="bcs-badge bcs-badge-warn">{bi("有差异", "Mismatch")}</span>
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
