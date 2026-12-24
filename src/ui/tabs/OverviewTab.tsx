import React, { useMemo } from "react";
import type { ChartConfiguration } from "chart.js/auto";
import type { AnalyticsSnapshot } from "../../analytics/metrics";
import type { Transaction } from "../../types";
import { ChartCanvas } from "../components/ChartCanvas";
import {
  CHART_PALETTE,
  formatMoney,
  formatPercent,
  formatShortMoney,
} from "../format";
import { bi } from "../../i18n";

interface OverviewTabProps {
  analytics: AnalyticsSnapshot;
  currency: string;
  failingAccountCount?: number;
  dueSchedulesCount?: number;
  onOpenSchedules?: () => void;
  onSelectCategory: (categoryAccount: string) => void;
  onSelectMerchant: (merchant: string) => void;
  onOpenSource: (tx: Transaction) => void;
  onGoReview: () => void;
}

function renderDeltaPill(
  delta: number,
  pct: number | null,
  prevLabel: string,
  currency: string,
  invertGood = false
) {
  const isZero = Math.abs(delta) < 0.005;
  const isPositive = delta > 0;
  const tone = isZero
    ? "flat"
    : invertGood
      ? isPositive
        ? "bad"
        : "good"
      : isPositive
        ? "good"
        : "bad";
  const sign = isPositive ? "+" : "";
  const pctText = pct !== null ? ` (${sign}${(pct * 100).toFixed(1)}%)` : "";
  return (
    <div className={`bcs-delta-pill ${tone}`}>
      {bi("较", "vs")} {prevLabel} {sign}
      {formatMoney(delta, currency)}
      {pctText}
    </div>
  );
}

export const OverviewTab: React.FC<OverviewTabProps> = ({
  analytics,
  currency,
  failingAccountCount = 0,
  dueSchedulesCount = 0,
  onOpenSchedules,
  onSelectCategory,
  onSelectMerchant,
  onOpenSource,
  onGoReview,
}) => {
  const trendConfig = useMemo<ChartConfiguration<"bar" | "line">>(
    () => ({
      type: "bar",
      data: {
        labels: analytics.monthlyTrend.map((m) => m.month),
        datasets: [
          {
            type: "bar",
            label: bi("收入", "Income"),
            data: analytics.monthlyTrend.map((m) => m.income),
            backgroundColor: "rgba(16, 185, 129, 0.72)",
            borderRadius: 4,
          },
          {
            type: "bar",
            label: bi("支出", "Expense"),
            data: analytics.monthlyTrend.map((m) => m.expense),
            backgroundColor: "rgba(239, 68, 68, 0.72)",
            borderRadius: 4,
          },
          {
            type: "line",
            label: bi("结余", "Net"),
            data: analytics.monthlyTrend.map((m) => m.net),
            borderColor: "#3b82f6",
            backgroundColor: "#3b82f6",
            tension: 0.3,
            pointRadius: 3,
            fill: false,
          },
        ],
      },
      options: {
        plugins: {
          tooltip: {
            callbacks: {
              label: (ctx) =>
                `${ctx.dataset.label}: ${formatMoney(Number(ctx.raw ?? 0), currency)}`,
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
    [analytics.monthlyTrend, currency]
  );

  const catSlices = analytics.expenseCategories.slice(0, 10);
  const categoryConfig = useMemo<ChartConfiguration<"doughnut">>(
    () => ({
      type: "doughnut",
      data: {
        labels: catSlices.map((c) => c.label),
        datasets: [
          {
            data: catSlices.map((c) => c.amount),
            backgroundColor: catSlices.map(
              (_, i) => CHART_PALETTE[i % CHART_PALETTE.length]
            ),
            borderWidth: 1,
          },
        ],
      },
      options: {
        cutout: "58%",
        plugins: {
          legend: { position: "right" },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const item = catSlices[ctx.dataIndex];
                if (!item) return "";
                return `${item.label}: ${formatMoney(item.amount, currency)} (${formatPercent(item.share)})`;
              },
            },
          },
        },
        onClick: (_event, elements) => {
          if (elements.length > 0) {
            const idx = elements[0].index;
            const target = catSlices[idx];
            if (target) onSelectCategory(target.account);
          }
        },
      },
    }),
    [catSlices, currency, onSelectCategory]
  );

  return (
    <div className="bcs-tab-stack">
      {failingAccountCount > 0 && (
        <div
          className="bcs-overview-alert err"
          role="button"
          tabIndex={0}
          onClick={onGoReview}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") onGoReview();
          }}
        >
          {bi(
            `⚠ 有 ${failingAccountCount} 个账户的最新余额断言失败，点击前往核账处理 →`,
            `⚠ ${failingAccountCount} account(s) have a failing latest balance assertion — click to review →`
          )}
        </div>
      )}
      {dueSchedulesCount > 0 && onOpenSchedules && (
        <div
          className="bcs-overview-alert info"
          role="button"
          tabIndex={0}
          onClick={onOpenSchedules}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") onOpenSchedules();
          }}
        >
          {bi(
            `📅 有 ${dueSchedulesCount} 笔计划交易已到期，点击一键入账或跳过 →`,
            `📅 ${dueSchedulesCount} scheduled transaction(s) are due — click to post or skip →`
          )}
        </div>
      )}
      <div className="bcs-kpi-grid">
        <div className="bcs-kpi-card bcs-kpi-blue">
          <div className="bcs-kpi-label">{bi("净资产", "Net Worth")} ({analytics.periodEndDate})</div>
          <div className="bcs-kpi-value">{formatMoney(analytics.netWorth, currency)}</div>
          {analytics.comparison &&
            renderDeltaPill(
              analytics.comparison.netWorthDelta,
              analytics.comparison.netWorthPct,
              analytics.comparison.prevLabel,
              currency
            )}
        </div>
        <div className="bcs-kpi-card bcs-kpi-green">
          <div className="bcs-kpi-label">{bi("期间收入", "Income")} ({analytics.periodLabel})</div>
          <div className="bcs-kpi-value">{formatMoney(analytics.income, currency)}</div>
          {analytics.comparison &&
            renderDeltaPill(
              analytics.comparison.incomeDelta,
              analytics.comparison.incomePct,
              analytics.comparison.prevLabel,
              currency
            )}
        </div>
        <div className="bcs-kpi-card bcs-kpi-red">
          <div className="bcs-kpi-label">{bi("期间支出", "Expenses")} ({analytics.periodLabel})</div>
          <div className="bcs-kpi-value">{formatMoney(analytics.expense, currency)}</div>
          {analytics.comparison &&
            renderDeltaPill(
              analytics.comparison.expenseDelta,
              analytics.comparison.expensePct,
              analytics.comparison.prevLabel,
              currency,
              true
            )}
        </div>
        <div className="bcs-kpi-card bcs-kpi-purple">
          <div className="bcs-kpi-label">{bi("期间结余 · 储蓄率", "Savings · Rate")}</div>
          <div className="bcs-kpi-value">
            {formatMoney(analytics.savings, currency)}
          </div>
          <div className="bcs-kpi-sub">
            {bi("储蓄率", "Savings rate")} {formatPercent(analytics.savingsRate)}
          </div>
          {analytics.comparison &&
            renderDeltaPill(
              analytics.comparison.savingsDelta,
              analytics.comparison.savingsPct,
              analytics.comparison.prevLabel,
              currency
            )}
        </div>
      </div>

      <div className="bcs-pace-strip">
        <div className="bcs-pace-item">
          <span className="bcs-pace-label">{bi("日均支出", "Daily Avg")}</span>
          <strong className="bcs-mono">
            {formatMoney(analytics.pace.dailyAvgExpense, currency)}
          </strong>
          {analytics.pace.projectedExpense !== null && (
            <span className="bcs-pace-sub">
              {bi("预计月底", "Projected")} {formatMoney(analytics.pace.projectedExpense, currency)}
            </span>
          )}
        </div>
        <div className="bcs-pace-item">
          <span className="bcs-pace-label">{bi("笔均支出", "Per Transaction")}</span>
          <strong className="bcs-mono">
            {formatMoney(analytics.pace.avgTxExpense, currency)}
          </strong>
          <span className="bcs-pace-sub">
            {bi(`共 ${analytics.pace.expenseTxCount} 笔`, `${analytics.pace.expenseTxCount} txns`)}
          </span>
        </div>
        <div className="bcs-pace-item">
          <span className="bcs-pace-label">{bi("最大单笔", "Largest Expense")}</span>
          <strong className="bcs-mono">
            {formatMoney(analytics.pace.maxTxExpense, currency)}
          </strong>
          <span className="bcs-pace-sub bcs-ellipsis">
            {analytics.pace.maxTxLabel || "—"}
          </span>
        </div>
        <div
          className="bcs-pace-item bcs-pace-clickable"
          role="button"
          tabIndex={0}
          onClick={onGoReview}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") onGoReview();
          }}
        >
          <span className="bcs-pace-label">{bi("账本状态", "Ledger Health")}</span>
          {analytics.reviewItems.length > 0 ||
          analytics.failedBalanceCheckCount > 0 ? (
            <>
              <strong className="bcs-neg">
                {analytics.reviewItems.length > 0
                  ? bi(`待审核 ${analytics.reviewItems.length} 笔`, `${analytics.reviewItems.length} to review`)
                  : ""}
                {analytics.reviewItems.length > 0 &&
                analytics.failedBalanceCheckCount > 0
                  ? " · "
                  : ""}
                {analytics.failedBalanceCheckCount > 0
                  ? bi(`对账异常 ${analytics.failedBalanceCheckCount} 项`, `${analytics.failedBalanceCheckCount} balance diff`)
                  : ""}
              </strong>
              <span className="bcs-pace-sub">{bi("点击前往处理 →", "Go to Review →")}</span>
            </>
          ) : (
            <>
              <strong className="bcs-pos">{bi("✓ 账目齐整", "✓ All Clean")}</strong>
              <span className="bcs-pace-sub">{bi("无待审核与对账异常", "No review items or diffs")}</span>
            </>
          )}
        </div>
      </div>

      <div className="bcs-grid-2">
        <div className="bcs-card">
          <div className="bcs-card-header">
            <h3>{bi("月度收支趋势", "Monthly Cash Flow")}</h3>
          </div>
          <ChartCanvas config={trendConfig} height={260} />
        </div>

        <div className="bcs-card">
          <div className="bcs-card-header">
            <h3>{bi("支出分类占比", "Expense Breakdown")}</h3>
            <span className="bcs-hint">{bi("点击分类可下钻流水", "Click slice to drill down")}</span>
          </div>
          {catSlices.length === 0 ? (
            <div className="bcs-empty">{bi("当前筛选条件下暂无支出记录", "No expenses for this period")}</div>
          ) : (
            <ChartCanvas config={categoryConfig} height={260} />
          )}
        </div>
      </div>

      <div className="bcs-grid-2">
        <div className="bcs-card">
          <div className="bcs-card-header">
            <h3>{bi("分类支出明细", "Category Details")}</h3>
            <span className="bcs-hint">{bi("点击行查看明细", "Click row to filter")}</span>
          </div>
          <div className="bcs-table-wrap">
            <table className="bcs-table">
              <thead>
                <tr>
                  <th>{bi("分类", "Category")}</th>
                  <th className="num">{bi("笔数", "Count")}</th>
                  <th className="num">{bi("金额", "Amount")}</th>
                  <th className="num">{bi("占比", "Share")}</th>
                </tr>
              </thead>
              <tbody>
                {analytics.expenseCategories.map((c, idx) => (
                  <tr
                    key={c.account}
                    className="bcs-row-clickable"
                    onClick={() => onSelectCategory(c.account)}
                  >
                    <td>
                      <span
                        className="bcs-dot"
                        style={{
                          backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length],
                        }}
                      />
                      {c.label}
                    </td>
                    <td className="num">{c.count}</td>
                    <td className="num bcs-neg">{formatMoney(c.amount, currency)}</td>
                    <td className="num">{formatPercent(c.share)}</td>
                  </tr>
                ))}
                {analytics.expenseCategories.length === 0 && (
                  <tr>
                    <td colSpan={4} className="bcs-empty-cell">
                      {bi("暂无数据", "No data")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bcs-card">
          <div className="bcs-card-header">
            <h3>{bi("Top 商户排行", "Top Merchants")}</h3>
            <span className="bcs-hint">{bi("点击筛选该商户流水", "Click row to filter")}</span>
          </div>
          <div className="bcs-table-wrap">
            <table className="bcs-table">
              <thead>
                <tr>
                  <th>{bi("商户", "Merchant")}</th>
                  <th>{bi("主分类", "Category")}</th>
                  <th className="num">{bi("笔数", "Count")}</th>
                  <th className="num">{bi("金额", "Amount")}</th>
                </tr>
              </thead>
              <tbody>
                {analytics.topMerchants.slice(0, 10).map((m) => (
                  <tr
                    key={m.merchant}
                    className="bcs-row-clickable"
                    onClick={() => onSelectMerchant(m.merchant)}
                  >
                    <td className="bcs-ellipsis" title={m.merchant}>
                      {m.merchant}
                    </td>
                    <td>
                      <span className="bcs-badge">{m.topCategoryLabel}</span>
                    </td>
                    <td className="num">{m.count}</td>
                    <td className="num">{formatMoney(m.amount, currency)}</td>
                  </tr>
                ))}
                {analytics.topMerchants.length === 0 && (
                  <tr>
                    <td colSpan={4} className="bcs-empty-cell">
                      {bi("暂无数据", "No data")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {analytics.anomalies.length > 0 && (
        <div className="bcs-card">
          <div className="bcs-card-header">
            <h3>{bi("大额 / 异常消费提醒", "Large & Unusual Expenses")}</h3>
            <span className="bcs-badge bcs-badge-warn">
              {bi(`${analytics.anomalies.length} 笔`, `${analytics.anomalies.length} items`)}
            </span>
          </div>
          <div className="bcs-table-wrap">
            <table className="bcs-table">
              <thead>
                <tr>
                  <th>{bi("日期", "Date")}</th>
                  <th>{bi("商户 / 说明", "Merchant / Note")}</th>
                  <th>{bi("分类", "Category")}</th>
                  <th>{bi("提醒原因", "Reason")}</th>
                  <th className="num">{bi("金额", "Amount")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {analytics.anomalies.map((item) => (
                  <tr key={item.tx.id}>
                    <td className="bcs-mono">{item.tx.date}</td>
                    <td className="bcs-ellipsis">
                      {item.tx.payee || item.tx.narration}
                      {item.tx.payee && item.tx.narration && (
                        <span className="bcs-muted"> · {item.tx.narration}</span>
                      )}
                    </td>
                    <td>
                      <span className="bcs-badge">{item.categoryLabel}</span>
                    </td>
                    <td className="bcs-muted">{item.reason}</td>
                    <td className="num bcs-neg">{formatMoney(item.amount, currency)}</td>
                    <td>
                      {!item.tx.isSynthetic && (
                        <button
                          className="bcs-btn-link"
                          onClick={() => onOpenSource(item.tx)}
                        >
                          {bi("源文件", "Source")}
                        </button>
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
