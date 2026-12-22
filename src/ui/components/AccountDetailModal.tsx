import React, { useMemo } from "react";
import { createRoot, type Root } from "react-dom/client";
import { App, Modal } from "obsidian";
import type { ChartConfiguration } from "chart.js/auto";
import type { LedgerData, Transaction } from "../../types";
import { computeAccountDetail } from "../../analytics/metrics";
import { ChartCanvas } from "./ChartCanvas";
import { formatMoney, formatShortMoney } from "../format";

interface AccountDetailModalOptions {
  ledger: LedgerData;
  account: string;
  accountAliases: Record<string, string>;
  onViewAllTransactions: (account: string) => void;
  onEditTransaction: (tx: Transaction) => void;
  onOpenSource: (tx: Transaction) => void;
  onOpenBalanceModal: () => void;
  onOpenQuickEntry: () => void;
}

export class AccountDetailModal extends Modal {
  private opts: AccountDetailModalOptions;
  private root: Root | null = null;

  constructor(app: App, opts: AccountDetailModalOptions) {
    super(app);
    this.opts = opts;
  }

  onOpen(): void {
    const { contentEl, modalEl } = this;
    modalEl.addClass("bcs-detail-modal");
    contentEl.empty();

    this.root = createRoot(contentEl);
    this.root.render(
      React.createElement(AccountDetailContent, {
        ...this.opts,
        onClose: () => this.close(),
      })
    );
  }

  onClose(): void {
    if (this.root) {
      this.root.unmount();
      this.root = null;
    }
    this.contentEl.empty();
  }
}

interface ContentProps extends AccountDetailModalOptions {
  onClose: () => void;
}

const AccountDetailContent: React.FC<ContentProps> = ({
  ledger,
  account,
  accountAliases,
  onViewAllTransactions,
  onEditTransaction,
  onOpenSource,
  onOpenBalanceModal,
  onOpenQuickEntry,
  onClose,
}) => {
  const currency = ledger.operatingCurrency || "CNY";
  const detail = useMemo(
    () => computeAccountDetail(ledger, account, accountAliases),
    [ledger, account, accountAliases]
  );

  const chartConfig = useMemo<ChartConfiguration<"line">>(
    () => ({
      type: "line",
      data: {
        labels: detail.monthlyBalances.map((p) => p.month),
        datasets: [
          {
            label: "月末余额",
            data: detail.monthlyBalances.map((p) => p.balance),
            borderColor: "#3b82f6",
            backgroundColor: "rgba(59, 130, 246, 0.14)",
            fill: true,
            tension: 0.28,
            pointRadius: 3,
          },
        ],
      },
      options: {
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) =>
                `余额: ${formatMoney(Number(ctx.raw ?? 0), currency)}`,
            },
          },
        },
        scales: {
          y: {
            ticks: {
              callback: (v) => formatShortMoney(Number(v), currency),
            },
          },
        },
      },
    }),
    [detail.monthlyBalances, currency]
  );

  const lastCheck = detail.lastBalanceCheck;

  return (
    <div className="bcs-detail-inner">
      <div className="bcs-detail-header">
        <div>
          <h3>
            {detail.displayName}
            {detail.closeDate && (
              <span className="bcs-badge bcs-badge-muted" style={{ marginLeft: 8 }}>
                已停用 {detail.closeDate}
              </span>
            )}
          </h3>
          <div className="bcs-acct-code">{detail.account}</div>
        </div>
        <div>
          {lastCheck ? (
            <span
              className={`bcs-badge ${
                lastCheck.ok ? "bcs-badge-green" : "bcs-badge-warn"
              }`}
            >
              最近对账 {lastCheck.date} ·{" "}
              {lastCheck.padded ? "已 Pad" : lastCheck.ok ? "一致" : "有差异"}
            </span>
          ) : (
            <span className="bcs-badge bcs-badge-muted">暂无对账断言</span>
          )}
        </div>
      </div>

      <div className="bcs-detail-kpis">
        <div className="bcs-kpi-card bcs-kpi-blue">
          <div className="bcs-kpi-label">当前余额</div>
          <div className="bcs-kpi-value bcs-kpi-sm">
            {formatMoney(detail.currentBalance, currency)}
          </div>
        </div>
        <div className="bcs-kpi-card bcs-kpi-green">
          <div className="bcs-kpi-label">累计流入</div>
          <div className="bcs-kpi-value bcs-kpi-sm">
            {formatMoney(detail.totalInflow, currency)}
          </div>
        </div>
        <div className="bcs-kpi-card bcs-kpi-red">
          <div className="bcs-kpi-label">累计流出</div>
          <div className="bcs-kpi-value bcs-kpi-sm">
            {formatMoney(detail.totalOutflow, currency)}
          </div>
        </div>
        <div className="bcs-kpi-card bcs-kpi-purple">
          <div className="bcs-kpi-label">交易笔数</div>
          <div className="bcs-kpi-value bcs-kpi-sm">{detail.txCount}</div>
        </div>
      </div>

      <div className="bcs-card">
        <div className="bcs-card-header">
          <h3>余额历史走势</h3>
        </div>
        {detail.monthlyBalances.length === 0 ? (
          <div className="bcs-empty">暂无历史余额数据</div>
        ) : (
          <ChartCanvas config={chartConfig} height={200} />
        )}
      </div>

      <div className="bcs-card">
        <div className="bcs-card-header">
          <h3>近期流水</h3>
          <span className="bcs-hint">
            显示最近 {Math.min(15, detail.recentTransactions.length)} /{" "}
            {detail.txCount} 笔
          </span>
        </div>
        {detail.recentTransactions.length === 0 ? (
          <div className="bcs-empty">暂无交易流水</div>
        ) : (
          <div className="bcs-table-wrap">
            <table className="bcs-table">
              <thead>
                <tr>
                  <th>日期</th>
                  <th>商户 / 说明</th>
                  <th>对方科目</th>
                  <th className="num">金额</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {detail.recentTransactions.slice(0, 15).map((item) => (
                  <tr key={`${item.tx.id}-${item.amount}`}>
                    <td className="bcs-mono">{item.tx.date}</td>
                    <td className="bcs-ellipsis">
                      {item.tx.payee || item.tx.narration || "（无标题）"}
                    </td>
                    <td className="bcs-muted">{item.counterLabel}</td>
                    <td
                      className={`num bcs-mono ${
                        item.amount >= 0 ? "bcs-pos" : "bcs-neg"
                      }`}
                    >
                      {item.amount > 0 ? "+" : ""}
                      {formatMoney(item.amount, item.currency)}
                    </td>
                    <td className="bcs-row-actions">
                      {!item.tx.isSynthetic && (
                        <>
                          <button
                            className="bcs-btn-link"
                            onClick={() => {
                              onClose();
                              onEditTransaction(item.tx);
                            }}
                          >
                            编辑
                          </button>
                          <button
                            className="bcs-btn-link"
                            onClick={() => {
                              onClose();
                              onOpenSource(item.tx);
                            }}
                          >
                            打开
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="bcs-modal-footer bcs-modal-footer-split">
        <div className="bcs-btn-group">
          <button
            className="bcs-btn"
            onClick={() => {
              onClose();
              onViewAllTransactions(detail.account);
            }}
          >
            查看全部流水
          </button>
          <button
            className="bcs-btn"
            onClick={() => {
              onClose();
              onOpenBalanceModal();
            }}
          >
            添加余额断言
          </button>
          <button
            className="bcs-btn bcs-btn-primary"
            onClick={() => {
              onClose();
              onOpenQuickEntry();
            }}
          >
            + 记一笔
          </button>
        </div>
        <button className="bcs-btn" onClick={onClose}>
          关闭
        </button>
      </div>
    </div>
  );
};
