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

interface OverviewTabProps {
  analytics: AnalyticsSnapshot;
  currency: string;
  onSelectCategory: (categoryAccount: string) => void;
  onSelectMerchant: (merchant: string) => void;
  onOpenSource: (tx: Transaction) => void;
}

export const OverviewTab: React.FC<OverviewTabProps> = ({
  analytics,
  currency,
  onSelectCategory,
  onSelectMerchant,
  onOpenSource,
}) => {
  const trendConfig = useMemo<ChartConfiguration<"bar" | "line">>(
    () => ({
      type: "bar",
      data: {
        labels: analytics.monthlyTrend.map((m) => m.month),
        datasets: [
          {
            type: "bar",
            label: "收入",
            data: analytics.monthlyTrend.map((m) => m.income),
            backgroundColor: "rgba(16, 185, 129, 0.72)",
            borderRadius: 4,
          },
          {
            type: "bar",
            label: "支出",
            data: analytics.monthlyTrend.map((m) => m.expense),
            backgroundColor: "rgba(239, 68, 68, 0.72)",
            borderRadius: 4,
          },
          {
            type: "line",
            label: "结余",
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
      <div className="bcs-kpi-grid">
        <div className="bcs-kpi-card bcs-kpi-blue">
          <div className="bcs-kpi-label">净资产 ({analytics.periodEndDate})</div>
          <div className="bcs-kpi-value">{formatMoney(analytics.netWorth, currency)}</div>
        </div>
        <div className="bcs-kpi-card bcs-kpi-green">
          <div className="bcs-kpi-label">期间收入 ({analytics.periodLabel})</div>
          <div className="bcs-kpi-value">{formatMoney(analytics.income, currency)}</div>
        </div>
        <div className="bcs-kpi-card bcs-kpi-red">
          <div className="bcs-kpi-label">期间支出 ({analytics.periodLabel})</div>
          <div className="bcs-kpi-value">{formatMoney(analytics.expense, currency)}</div>
        </div>
        <div className="bcs-kpi-card bcs-kpi-purple">
          <div className="bcs-kpi-label">期间结余 · 储蓄率</div>
          <div className="bcs-kpi-value">
            {formatMoney(analytics.savings, currency)}
          </div>
          <div className="bcs-kpi-sub">
            储蓄率 {formatPercent(analytics.savingsRate)}
          </div>
        </div>
      </div>

      <div className="bcs-grid-2">
        <div className="bcs-card">
          <div className="bcs-card-header">
            <h3>月度收支趋势</h3>
          </div>
          <ChartCanvas config={trendConfig} height={260} />
        </div>

        <div className="bcs-card">
          <div className="bcs-card-header">
            <h3>支出分类占比</h3>
            <span className="bcs-hint">点击分类可下钻流水</span>
          </div>
          {catSlices.length === 0 ? (
            <div className="bcs-empty">当前筛选条件下暂无支出记录</div>
          ) : (
            <ChartCanvas config={categoryConfig} height={260} />
          )}
        </div>
      </div>

      <div className="bcs-grid-2">
        <div className="bcs-card">
          <div className="bcs-card-header">
            <h3>分类支出明细</h3>
            <span className="bcs-hint">点击行查看明细</span>
          </div>
          <div className="bcs-table-wrap">
            <table className="bcs-table">
              <thead>
                <tr>
                  <th>分类</th>
                  <th className="num">笔数</th>
                  <th className="num">金额</th>
                  <th className="num">占比</th>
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
                      暂无数据
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bcs-card">
          <div className="bcs-card-header">
            <h3>Top 商户排行</h3>
            <span className="bcs-hint">点击筛选该商户流水</span>
          </div>
          <div className="bcs-table-wrap">
            <table className="bcs-table">
              <thead>
                <tr>
                  <th>商户</th>
                  <th>主分类</th>
                  <th className="num">笔数</th>
                  <th className="num">金额</th>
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
                      暂无数据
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
            <h3>大额 / 异常消费提醒</h3>
            <span className="bcs-badge bcs-badge-warn">
              {analytics.anomalies.length} 笔
            </span>
          </div>
          <div className="bcs-table-wrap">
            <table className="bcs-table">
              <thead>
                <tr>
                  <th>日期</th>
                  <th>商户 / 说明</th>
                  <th>分类</th>
                  <th>提醒原因</th>
                  <th className="num">金额</th>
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
                          源文件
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
