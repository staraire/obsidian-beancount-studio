import React, { useMemo, useState } from "react";
import type { ChartConfiguration } from "chart.js/auto";
import type { AccountTreeNode, AnalyticsSnapshot } from "../../analytics/metrics";
import { ChartCanvas } from "../components/ChartCanvas";
import {
  sliceOrAggregateTrend,
  type TrendRangeMode,
} from "../components/chartHelpers";
import { formatMoney, formatPercent, formatShortMoney } from "../format";
import { getDashboardTheme, type DashboardThemePalette } from "../themes";
import { bi } from "../../i18n";

interface IncomeStatementTabProps {
  analytics: AnalyticsSnapshot;
  currency: string;
  themePalette?: DashboardThemePalette;
  onSelectCategory: (account: string) => void;
  onSelectTag: (tag: string) => void;
}

function collectExpandable(nodes: AccountTreeNode[], out: Set<string>): void {
  for (const n of nodes) {
    if (n.children.length > 0) {
      out.add(n.account);
      collectExpandable(n.children, out);
    }
  }
}

function renderTreeDelta(
  node: AccountTreeNode,
  kind: "income" | "expense"
): React.ReactNode {
  if (node.delta === undefined) return <span className="bcs-muted">—</span>;
  const isZero = Math.abs(node.delta) < 0.005;
  if (isZero) return <span className="bcs-muted">{bi("持平", "Flat")}</span>;
  const isPos = node.delta > 0;
  const good = kind === "income" ? isPos : !isPos;
  const sign = isPos ? "+" : "";
  const pct =
    node.deltaPct !== null && node.deltaPct !== undefined
      ? ` ${sign}${(node.deltaPct * 100).toFixed(0)}%`
      : "";
  return (
    <span className={`bcs-mono ${good ? "bcs-pos" : "bcs-neg"}`}>
      {sign}
      {node.delta.toFixed(0)}
      {pct}
    </span>
  );
}

const TreeCard: React.FC<{
  title: string;
  nodes: AccountTreeNode[];
  total: number;
  kind: "income" | "expense";
  hasComparison: boolean;
  currency: string;
  onSelectCategory: (account: string) => void;
}> = ({
  title,
  nodes,
  total,
  kind,
  hasComparison,
  currency,
  onSelectCategory,
}) => {
  const allExpandable = useMemo(() => {
    const s = new Set<string>();
    collectExpandable(nodes, s);
    return s;
  }, [nodes]);

  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());

  const toggleNode = (acct: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(acct)) next.delete(acct);
      else next.add(acct);
      return next;
    });
  };

  const rows: AccountTreeNode[] = [];
  const walk = (list: AccountTreeNode[]) => {
    for (const n of list) {
      rows.push(n);
      if (n.children.length > 0 && !collapsed.has(n.account)) {
        walk(n.children);
      }
    }
  };
  walk(nodes);

  return (
    <div className="bcs-card">
      <div className="bcs-card-header">
        <div>
          <h3>{title}</h3>
          <span className="bcs-hint">
            {bi(
              `合计 ${formatMoney(total, currency)} · 点击科目下钻流水`,
              `Total ${formatMoney(total, currency)} · Click to drill down`
            )}
          </span>
        </div>
        {allExpandable.size > 0 && (
          <div className="bcs-btn-group">
            <button
              className="bcs-btn-link"
              onClick={() => setCollapsed(new Set())}
            >
              {bi("全部展开", "Expand All")}
            </button>
            <button
              className="bcs-btn-link"
              onClick={() => setCollapsed(new Set(allExpandable))}
            >
              {bi("全部折叠", "Collapse All")}
            </button>
          </div>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="bcs-empty">{bi("当前筛选期间暂无记录", "No entries in this period")}</div>
      ) : (
        <div className="bcs-table-wrap">
          <table className="bcs-table">
            <thead>
              <tr>
                <th>{bi("科目", "Account")}</th>
                <th className="num">{bi("本期", "Current")}</th>
                {hasComparison && <th className="num bcs-mobile-hide">{bi("上期", "Previous")}</th>}
                {hasComparison && <th className="num">{bi("环比", "Delta")}</th>}
                <th className="bcs-mobile-hide" style={{ width: 96 }}>{bi("占比", "Share")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((node) => {
                const hasChildren = node.children.length > 0;
                const isCollapsed = collapsed.has(node.account);
                const pct = Math.max(0, Math.min(100, node.share * 100));
                return (
                  <tr
                    key={node.account}
                    className={`bcs-tree-table-row bcs-row-clickable ${
                      hasChildren ? "is-parent" : ""
                    }`}
                    onClick={() => onSelectCategory(node.account)}
                  >
                    <td>
                      <div
                        className="bcs-tree-cell"
                        style={{ paddingLeft: node.depth * 16 }}
                      >
                        {hasChildren ? (
                          <button
                            type="button"
                            className="bcs-tree-toggle"
                            aria-label={isCollapsed ? bi("展开", "Expand") : bi("折叠", "Collapse")}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleNode(node.account);
                            }}
                          >
                            {isCollapsed ? "▸" : "▾"}
                          </button>
                        ) : (
                          <span className="bcs-tree-spacer" />
                        )}
                        <div>
                          <div className="bcs-acct-name">
                            {node.label}{" "}
                            <span className="bcs-muted" style={{ fontSize: 11, fontWeight: 400 }}>
                              ({node.count})
                            </span>
                          </div>
                          <div className="bcs-acct-code">{node.account}</div>
                        </div>
                      </div>
                    </td>
                    <td
                      className={`num bcs-mono ${
                        kind === "income" ? "bcs-pos" : "bcs-neg"
                      }`}
                    >
                      {formatMoney(node.amount, currency)}
                    </td>
                    {hasComparison && (
                      <td className="num bcs-mono bcs-muted bcs-mobile-hide">
                        {formatMoney(node.prevAmount ?? 0, currency)}
                      </td>
                    )}
                    {hasComparison && (
                      <td className="num" style={{ fontSize: 11.5 }}>
                        {renderTreeDelta(node, kind)}
                      </td>
                    )}
                    <td className="bcs-mobile-hide">
                      <div className="bcs-share-cell">
                        <div className="bcs-share-track">
                          <div
                            className={`bcs-share-fill ${kind}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="bcs-share-text">
                          {formatPercent(node.share)}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const IncomeStatementTab: React.FC<IncomeStatementTabProps> = ({
  analytics,
  currency,
  themePalette,
  onSelectCategory,
  onSelectTag,
}) => {
  const palette = themePalette ?? getDashboardTheme("obsidian").palette;
  const [viewMode, setViewMode] = useState<"tree" | "tag">("tree");
  const [trendRange, setTrendRange] = useState<TrendRangeMode>("12m");
  const hasComparison = Boolean(analytics.comparison);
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

  // Horizontal income flow bar segments
  const flowSegments = useMemo(() => {
    const base = Math.max(analytics.income, analytics.expense);
    if (base <= 0) return [];
    const topCats = analytics.expenseCategories.slice(0, 5);
    const topSum = topCats.reduce((acc, c) => acc + c.amount, 0);
    const otherExp = Math.max(0, analytics.expense - topSum);
    const segs: Array<{ label: string; amount: number; color: string }> =
      topCats.map((c, idx) => ({
        label: c.label,
        amount: c.amount,
        color: palette.series[idx % palette.series.length],
      }));
    if (otherExp > 0.01) {
      segs.push({ label: bi("其他支出", "Other"), amount: otherExp, color: palette.other });
    }
    if (analytics.savings > 0.01) {
      segs.push({ label: bi("净结余", "Savings"), amount: analytics.savings, color: palette.income });
    }
    return segs.map((s) => ({ ...s, share: s.amount / base }));
  }, [analytics.income, analytics.expense, analytics.expenseCategories, analytics.savings, palette]);

  const netChartConfig = useMemo<ChartConfiguration<"bar">>(
    () => ({
      type: "bar",
      data: {
        labels: trendSeries.labels,
        datasets: [
          {
            label: trendSeries.isYearly
              ? bi("年度净结余", "Yearly Net")
              : bi("月度净结余", "Monthly Net"),
            data: trendSeries.net,
            backgroundColor: trendSeries.net.map((val) =>
              val >= 0 ? palette.incomeFill : palette.expenseFill
            ),
            borderRadius: isDenseTrend ? 2 : 4,
          },
        ],
      },
      options: {
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) =>
                `${bi("净结余", "Net")}: ${formatMoney(Number(ctx.raw ?? 0), currency)}`,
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

  return (
    <div className="bcs-tab-stack">
      <div className="bcs-kpi-grid bcs-kpi-grid-3">
        <div className="bcs-kpi-card bcs-kpi-green">
          <div className="bcs-kpi-label">{bi("期间收入", "Income")} ({analytics.periodLabel})</div>
          <div className="bcs-kpi-value">
            {formatMoney(analytics.income, currency)}
          </div>
        </div>
        <div className="bcs-kpi-card bcs-kpi-red">
          <div className="bcs-kpi-label">{bi("期间支出", "Expenses")} ({analytics.periodLabel})</div>
          <div className="bcs-kpi-value">
            {formatMoney(analytics.expense, currency)}
          </div>
        </div>
        <div className="bcs-kpi-card bcs-kpi-purple">
          <div className="bcs-kpi-label">{bi("期间净结余", "Net Savings")}</div>
          <div className="bcs-kpi-value">
            {formatMoney(analytics.savings, currency)}
          </div>
          <div className="bcs-kpi-sub">
            {bi("储蓄率", "Savings rate")} {formatPercent(analytics.savingsRate)}
          </div>
        </div>
      </div>

      {flowSegments.length > 0 && (
        <div className="bcs-card">
          <div className="bcs-card-header">
            <h3>{bi("收入去向拆解", "Income Allocation")}</h3>
            <span className="bcs-hint">
              {analytics.income >= analytics.expense
                ? bi("各项支出与净结余占期间收入的比例", "Expenses & savings as % of income")
                : bi("支出超过收入，按总支出比例拆解", "Expenses exceed income; shown as % of expenses")}
            </span>
          </div>
          <div className="bcs-flow-bar">
            {flowSegments.map((s) => (
              <div
                key={s.label}
                className="bcs-flow-seg"
                style={{
                  width: `${Math.max(0.5, s.share * 100)}%`,
                  backgroundColor: s.color,
                }}
                title={`${s.label}: ${formatMoney(s.amount, currency)} (${formatPercent(s.share)})`}
              />
            ))}
          </div>
          <div className="bcs-flow-legend">
            {flowSegments.map((s) => (
              <span key={s.label} className="bcs-flow-legend-item">
                <span className="bcs-dot" style={{ backgroundColor: s.color }} />
                <span>{s.label}</span>
                <strong className="bcs-mono">{formatPercent(s.share)}</strong>
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="bcs-view-switch-row">
        <div className="bcs-seg">
          <button
            className={`bcs-seg-btn ${viewMode === "tree" ? "active" : ""}`}
            onClick={() => setViewMode("tree")}
          >
            {bi("按科目树", "By Account")}{hasComparison ? bi("（含环比）", " (YoY/MoM)") : ""}
          </button>
          <button
            className={`bcs-seg-btn ${viewMode === "tag" ? "active" : ""}`}
            onClick={() => setViewMode("tag")}
          >
            {bi("按标签 (#tag)", "By Tag (#tag)")}
          </button>
        </div>
        {hasComparison && analytics.comparison && viewMode === "tree" && (
          <span className="bcs-muted">{bi("对比上期：", "vs ")}{analytics.comparison.prevLabel}</span>
        )}
      </div>

      {viewMode === "tree" ? (
        <div className="bcs-grid-2">
          <TreeCard
            title={bi("收入科目 (Income)", "Income Accounts")}
            nodes={analytics.incomeTree}
            total={analytics.income}
            kind="income"
            hasComparison={hasComparison}
            currency={currency}
            onSelectCategory={onSelectCategory}
          />
          <TreeCard
            title={bi("支出科目 (Expenses)", "Expense Accounts")}
            nodes={analytics.expenseTree}
            total={analytics.expense}
            kind="expense"
            hasComparison={hasComparison}
            currency={currency}
            onSelectCategory={onSelectCategory}
          />
        </div>
      ) : (
        <div className="bcs-card">
          <div className="bcs-card-header">
            <h3>{bi("标签支出统计 (#tag)", "Expenses by Tag (#tag)")}</h3>
            <span className="bcs-hint">{bi("点击标签行跳转筛选对应流水", "Click row to filter transactions")}</span>
          </div>
          {analytics.tagBreakdown.length === 0 ? (
            <div className="bcs-empty">
              {bi("当前期间内的支出交易尚未包含 #标签", "No #tags found in expenses for this period")}
            </div>
          ) : (
            <div className="bcs-table-wrap">
              <table className="bcs-table">
                <thead>
                  <tr>
                    <th>{bi("标签", "Tag")}</th>
                    <th className="num">{bi("笔数", "Count")}</th>
                    <th className="num">{bi("金额", "Amount")}</th>
                    <th style={{ width: 160 }}>{bi("占总支出比", "Share")}</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.tagBreakdown.map((item) => {
                    const pct = Math.max(0, Math.min(100, item.share * 100));
                    return (
                      <tr
                        key={item.tag}
                        className="bcs-row-clickable"
                        onClick={() => onSelectTag(item.tag)}
                      >
                        <td>
                          <span className="bcs-chip">#{item.tag}</span>
                        </td>
                        <td className="num">{item.count}</td>
                        <td className="num bcs-mono bcs-neg">
                          {formatMoney(item.amount, currency)}
                        </td>
                        <td>
                          <div className="bcs-share-cell">
                            <div className="bcs-share-track">
                              <div
                                className={`bcs-share-fill expense`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="bcs-share-text">
                              {formatPercent(item.share)}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="bcs-card">
        <div className="bcs-card-header">
          <h3>
            {trendSeries.isYearly
              ? bi("年度净结余走势", "Yearly Net Savings")
              : bi("月度净结余走势", "Monthly Net Savings")}
          </h3>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span className="bcs-hint">{bi("绿色为结余，红色为超支", "Green = surplus, Red = deficit")}</span>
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
        </div>
        {analytics.monthlyTrend.length === 0 ? (
          <div className="bcs-empty">{bi("暂无月度收支数据", "No monthly data")}</div>
        ) : (
          <ChartCanvas config={netChartConfig} height={240} />
        )}
      </div>
    </div>
  );
};
