import React, { useMemo } from "react";
import { createRoot, type Root } from "react-dom/client";
import { App, Modal } from "obsidian";
import type { ChartConfiguration } from "chart.js/auto";
import type { LedgerData, Transaction } from "../../types";
import { computeAccountDetail } from "../../analytics/metrics";
import { ChartCanvas } from "./ChartCanvas";
import { formatMoney, formatShortMoney } from "../format";
import { bi, fallbackCurrency } from "../../i18n";
import { applyModalTheme, getActiveDashboardTheme, getDashboardTheme } from "../themes";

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
    applyModalTheme(modalEl);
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
  const currency = ledger.operatingCurrency || fallbackCurrency();
  const themePalette = useMemo(
    () => getDashboardTheme(getActiveDashboardTheme()).palette,
    []
  );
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
            label: bi("月末余额", "Month-End Balance"),
            data: detail.monthlyBalances.map((p) => p.balance),
            borderColor: themePalette.net,
            backgroundColor: themePalette.netFill,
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
                `${bi("余额", "Balance")}: ${formatMoney(Number(ctx.raw ?? 0), currency)}`,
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
                {bi(`已停用 ${detail.closeDate}`, `Closed ${detail.closeDate}`)}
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
              {bi("最近对账", "Last check")} {lastCheck.date} ·{" "}
              {lastCheck.padded
                ? bi("已 Pad", "Padded")
                : lastCheck.ok
                  ? bi("一致", "OK")
                  : bi("有差异", "Diff")}
            </span>
          ) : (
            <span className="bcs-badge bcs-badge-muted">{bi("暂无对账断言", "No balance checks")}</span>
          )}
        </div>
      </div>

      <div className="bcs-detail-kpis">
        <div className="bcs-kpi-card bcs-kpi-blue">
          <div className="bcs-kpi-label">{bi("当前余额", "Current Balance")}</div>
          <div className="bcs-kpi-value bcs-kpi-sm">
            {formatMoney(detail.currentBalance, currency)}
          </div>
        </div>
        <div className="bcs-kpi-card bcs-kpi-green">
          <div className="bcs-kpi-label">{bi("累计流入", "Total Inflow")}</div>
          <div className="bcs-kpi-value bcs-kpi-sm">
            {formatMoney(detail.totalInflow, currency)}
          </div>
        </div>
        <div className="bcs-kpi-card bcs-kpi-red">
          <div className="bcs-kpi-label">{bi("累计流出", "Total Outflow")}</div>
          <div className="bcs-kpi-value bcs-kpi-sm">
            {formatMoney(detail.totalOutflow, currency)}
          </div>
        </div>
        <div className="bcs-kpi-card bcs-kpi-purple">
          <div className="bcs-kpi-label">{bi("交易笔数", "Transactions")}</div>
          <div className="bcs-kpi-value bcs-kpi-sm">{detail.txCount}</div>
        </div>
      </div>

      <div className="bcs-card">
        <div className="bcs-card-header">
          <h3>{bi("余额历史走势", "Balance History")}</h3>
        </div>
        {detail.monthlyBalances.length === 0 ? (
          <div className="bcs-empty">{bi("暂无历史余额数据", "No historical balance data")}</div>
        ) : (
          <ChartCanvas config={chartConfig} height={200} />
        )}
      </div>

      <div className="bcs-card">
        <div className="bcs-card-header">
          <h3>{bi("近期流水", "Recent Transactions")}</h3>
          <span className="bcs-hint">
            {bi(
              `显示最近 ${Math.min(15, detail.recentTransactions.length)} / ${detail.txCount} 笔`,
              `Showing ${Math.min(15, detail.recentTransactions.length)} / ${detail.txCount}`
            )}
          </span>
        </div>
        {detail.recentTransactions.length === 0 ? (
          <div className="bcs-empty">{bi("暂无交易流水", "No transactions")}</div>
        ) : (
          <div className="bcs-table-wrap">
            <table className="bcs-table bcs-mobile-card-table bcs-detail-tx-table">
              <thead>
                <tr>
                  <th>{bi("日期", "Date")}</th>
                  <th>{bi("商户 / 说明", "Payee / Narration")}</th>
                  <th>{bi("对方科目", "Counter Account")}</th>
                  <th className="num">{bi("金额", "Amount")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {detail.recentTransactions.slice(0, 15).map((item) => (
                  <tr key={`${item.tx.id}-${item.amount}`}>
                    <td className="bcs-mono">{item.tx.date}</td>
                    <td className="bcs-ellipsis">
                      {item.tx.payee || item.tx.narration || bi("（无标题）", "(Untitled)")}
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
                            {bi("编辑", "Edit")}
                          </button>
                          <button
                            className="bcs-btn-link"
                            onClick={() => {
                              onClose();
                              onOpenSource(item.tx);
                            }}
                          >
                            {bi("打开", "Open")}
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
            {bi("查看全部流水", "View All Transactions")}
          </button>
          <button
            className="bcs-btn"
            onClick={() => {
              onClose();
              onOpenBalanceModal();
            }}
          >
            {bi("添加余额断言", "Add Balance Assertion")}
          </button>
          <button
            className="bcs-btn bcs-btn-primary"
            onClick={() => {
              onClose();
              onOpenQuickEntry();
            }}
          >
            {bi("+ 记一笔", "+ Add Entry")}
          </button>
        </div>
        <button className="bcs-btn" onClick={onClose}>
          {bi("关闭", "Close")}
        </button>
      </div>
    </div>
  );
};
