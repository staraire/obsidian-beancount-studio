import React, { useMemo, useState } from "react";
import type { ChartConfiguration } from "chart.js/auto";
import type { AnalyticsSnapshot } from "../../analytics/metrics";
import type { Transaction } from "../../types";
import { ChartCanvas } from "../components/ChartCanvas";
import {
  createDoughnutOverlayPlugin,
  sliceOrAggregateTrend,
  type TrendRangeMode,
} from "../components/chartHelpers";
import {
  formatMoney,
  formatPercent,
  formatShortMoney,
} from "../format";
import { getDashboardTheme, type DashboardThemePalette } from "../themes";
import { bi } from "../../i18n";

type BreakdownMode = "expense" | "income" | "tag";

interface OverviewTabProps {
  analytics: AnalyticsSnapshot;
  currency: string;
  themePalette?: DashboardThemePalette;
  failingAccountCount?: number;
  dueSchedulesCount?: number;
  onOpenSchedules?: () => void;
  onSelectCategory: (categoryAccount: string) => void;
  onSelectTag?: (tag: string) => void;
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
  themePalette,
  failingAccountCount = 0,
  dueSchedulesCount = 0,
  onOpenSchedules,
  onSelectCategory,
  onSelectTag,
  onSelectMerchant,
  onOpenSource,
  onGoReview,
}) => {
  const [trendRange, setTrendRange] = useState<TrendRangeMode>("12m");
  const [breakdownMode, setBreakdownMode] = useState<BreakdownMode>("expense");
  const palette = themePalette ?? getDashboardTheme("obsidian").palette;
  const showRangePicker = analytics.monthlyTrend.length > 12;
  const anchorMonth = analytics.periodEndDate.slice(0, 7);

  const trendSeries = useMemo(
    () =>
      sliceOrAggregateTrend(
        analytics.monthlyTrend,
        showRangePicker ? trendRange : "all",
        anchorMonth
      ),
    [analytics.monthlyTrend, showRangePicker, trendRange, anchorMonth]
  );

  const isDenseTrend = trendSeries.labels.length > 12;

  const trendConfig = useMemo<ChartConfiguration<"bar" | "line">>(
    () => ({
      type: "bar",
      data: {
        labels: trendSeries.labels,
        datasets: [
          {
            type: "bar",
            label: bi("收入", "Income"),
            data: trendSeries.income,
            backgroundColor: palette.incomeFill,
            borderRadius: isDenseTrend ? 2 : 4,
          },
          {
            type: "bar",
            label: bi("支出", "Expense"),
            data: trendSeries.expense,
            backgroundColor: palette.expenseFill,
            borderRadius: isDenseTrend ? 2 : 4,
          },
          {
            type: "line",
            label: bi("结余", "Net"),
            data: trendSeries.net,
            borderColor: palette.net,
            backgroundColor: palette.net,
            tension: 0.3,
            pointRadius: isDenseTrend ? 0 : 3,
            pointHoverRadius: 5,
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
          x: {
            ticks: {
              autoSkip: true,
              maxTicksLimit: 12,
              maxRotation: 45,
            },
          },
          y: {
            ticks: {
              callback: (v) => formatShortMoney(Number(v), currency),
            },
          },
        },
      },
    }),
    [trendSeries, isDenseTrend, currency, palette]
  );

  const hasTags = analytics.tagBreakdown.length > 0;
  const activeBreakdownMode: BreakdownMode =
    breakdownMode === "tag" && !hasTags ? "expense" : breakdownMode;

  const breakdownMeta = useMemo(() => {
    if (activeBreakdownMode === "income") {
      return {
        title: bi("收入来源占比", "Income Breakdown"),
        centerTitle: bi("总收入", "Income"),
        centerValue: formatShortMoney(analytics.income, currency),
        emptyText: bi("当前筛选条件下暂无收入记录", "No income for this period"),
        slices: analytics.incomeCategories.slice(0, 10).map((c) => ({
          key: c.account,
          label: c.label,
          amount: c.amount,
          share: c.share,
        })),
      };
    }
    if (activeBreakdownMode === "tag") {
      const tagTotal = analytics.tagBreakdown.reduce(
        (sum, t) => sum + t.amount,
        0
      );
      return {
        title: bi("标签支出占比", "Tag Breakdown"),
        centerTitle: bi("标签合计", "Tagged"),
        centerValue: formatShortMoney(tagTotal, currency),
        emptyText: bi(
          "当前筛选条件下暂无标签记录",
          "No tagged expenses for this period"
        ),
        slices: analytics.tagBreakdown.slice(0, 10).map((t) => ({
          key: t.tag,
          label: `#${t.tag}`,
          amount: t.amount,
          share: tagTotal > 0 ? t.amount / tagTotal : 0,
        })),
      };
    }
    return {
      title: bi("支出分类占比", "Expense Breakdown"),
      centerTitle: bi("总支出", "Total"),
      centerValue: formatShortMoney(analytics.expense, currency),
      emptyText: bi("当前筛选条件下暂无支出记录", "No expenses for this period"),
      slices: analytics.expenseCategories.slice(0, 10).map((c) => ({
        key: c.account,
        label: c.label,
        amount: c.amount,
        share: c.share,
      })),
    };
  }, [activeBreakdownMode, analytics, currency]);

  const categoryOverlayPlugin = useMemo(
    () =>
      createDoughnutOverlayPlugin({
        centerTitle: breakdownMeta.centerTitle,
        centerValue: breakdownMeta.centerValue,
        minSliceShare: 0.06,
      }),
    [breakdownMeta.centerTitle, breakdownMeta.centerValue]
  );

  const categoryConfig = useMemo<ChartConfiguration<"doughnut">>(
    () => ({
      type: "doughnut",
      data: {
        labels: breakdownMeta.slices.map(
          (c) => `${c.label}  ${formatPercent(c.share)}`
        ),
        datasets: [
          {
            data: breakdownMeta.slices.map((c) => c.amount),
            backgroundColor: breakdownMeta.slices.map(
              (_, i) => palette.series[i % palette.series.length]
            ),
            borderWidth: 1,
          },
        ],
      },
      plugins: [categoryOverlayPlugin],
      options: {
        cutout: "60%",
        plugins: {
          legend: {
            position: "right",
            labels: {
              padding: breakdownMeta.slices.length > 7 ? 8 : 12,
            },
          },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const item = breakdownMeta.slices[ctx.dataIndex];
                if (!item) return "";
                return `${item.label}: ${formatMoney(item.amount, currency)} (${formatPercent(item.share)})`;
              },
            },
          },
        },
        onClick: (_event, elements) => {
          if (elements.length > 0) {
            const idx = elements[0].index;
            const target = breakdownMeta.slices[idx];
            if (!target) return;
            if (activeBreakdownMode === "tag") {
              (onSelectTag ?? onSelectMerchant)(target.key);
            } else {
              onSelectCategory(target.key);
            }
          }
        },
      },
    }),
    [
      breakdownMeta.slices,
      categoryOverlayPlugin,
      currency,
      activeBreakdownMode,
      onSelectCategory,
      onSelectTag,
      onSelectMerchant,
      palette,
    ]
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
            <h3>
              {trendSeries.isYearly
                ? bi("年度收支趋势", "Yearly Cash Flow")
                : bi("月度收支趋势", "Monthly Cash Flow")}
            </h3>
            {showRangePicker && (
              <div className="bcs-seg bcs-seg-sm">
                {(
                  [
                    { id: "12m", label: bi("近 12 月", "12M") },
                    { id: "24m", label: bi("近 24 月", "24M") },
                    { id: "yearly", label: bi("按年", "Yearly") },
                    { id: "all", label: bi("全部", "All") },
                  ] as Array<{ id: TrendRangeMode; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`bcs-seg-btn${trendRange === opt.id ? " active" : ""}`}
                    onClick={() => setTrendRange(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <ChartCanvas config={trendConfig} height={260} />
        </div>

        <div className="bcs-card">
          <div className="bcs-card-header">
            <h3>{breakdownMeta.title}</h3>
            <div className="bcs-seg bcs-seg-sm">
              {(
                [
                  { id: "expense", label: bi("支出", "Expense") },
                  { id: "income", label: bi("收入", "Income") },
                  ...(hasTags
                    ? [{ id: "tag", label: bi("标签", "Tags") }]
                    : []),
                ] as Array<{ id: BreakdownMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`bcs-seg-btn${activeBreakdownMode === opt.id ? " active" : ""}`}
                  onClick={() => setBreakdownMode(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          {breakdownMeta.slices.length === 0 ? (
            <div className="bcs-empty">{breakdownMeta.emptyText}</div>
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
                          backgroundColor: palette.series[idx % palette.series.length],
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
            <table className="bcs-table bcs-mobile-card-table bcs-anomaly-table">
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
                    <td className="bcs-mono bcs-anom-date">{item.tx.date}</td>
                    <td className="bcs-ellipsis bcs-anom-main">
                      {item.tx.payee || item.tx.narration}
                      {item.tx.payee && item.tx.narration && (
                        <span className="bcs-muted"> · {item.tx.narration}</span>
                      )}
                    </td>
                    <td className="bcs-anom-cat">
                      <span className="bcs-badge">{item.categoryLabel}</span>
                    </td>
                    <td className="bcs-muted bcs-anom-reason">{item.reason}</td>
                    <td className="num bcs-neg bcs-anom-amt">{formatMoney(item.amount, currency)}</td>
                    <td className="bcs-anom-actions">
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
