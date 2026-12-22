import React, { useMemo, useState } from "react";
import type { ChartConfiguration } from "chart.js/auto";
import type {
  AnalyticsSnapshot,
  BalanceAccountItem,
  BalanceGroupSummary,
} from "../../analytics/metrics";
import { ChartCanvas } from "../components/ChartCanvas";
import { CHART_PALETTE, formatMoney, formatPercent, formatShortMoney } from "../format";

interface AssetsTabProps {
  analytics: AnalyticsSnapshot;
  currency: string;
  onSelectAccount: (account: string) => void;
}

function renderReconcilePill(a: BalanceAccountItem): React.ReactNode {
  if (!a.lastCheckDate) {
    return <span className="bcs-reconcile-pill none">未对账</span>;
  }
  const shortDate = a.lastCheckDate.slice(5); // MM-DD
  if (a.lastCheckPadded) {
    return <span className="bcs-reconcile-pill pad">✓ Pad {shortDate}</span>;
  }
  if (a.lastCheckOk) {
    return <span className="bcs-reconcile-pill ok">✓ {shortDate}</span>;
  }
  return <span className="bcs-reconcile-pill err">⚠ 差异 {shortDate}</span>;
}

const GroupTable: React.FC<{
  title: string;
  groups: BalanceGroupSummary[];
  sectionTotal: number;
  currency: string;
  hideZero: boolean;
  hideClosed: boolean;
  onSelectAccount: (account: string) => void;
}> = ({
  title,
  groups,
  sectionTotal,
  currency,
  hideZero,
  hideClosed,
  onSelectAccount,
}) => {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());

  const visibleGroups = groups
    .map((g) => ({
      ...g,
      accounts: g.accounts
        .filter((a) => !hideZero || Math.abs(a.balance) >= 0.005)
        .filter((a) => !hideClosed || !a.closed),
    }))
    .filter((g) => g.accounts.length > 0);

  if (visibleGroups.length === 0) return null;

  const toggleGroup = (key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const denom = Math.abs(sectionTotal);

  return (
    <div className="bcs-card">
      <div className="bcs-card-header">
        <h3>{title}</h3>
        <span className="bcs-hint">点击分组行折叠，点击账户查看余额走势与详情</span>
      </div>
      <div className="bcs-table-wrap">
        <table className="bcs-table">
          <thead>
            <tr>
              <th>账户</th>
              <th>对账状态</th>
              <th className="num">期间流入</th>
              <th className="num">期间流出</th>
              <th className="num">期末余额</th>
            </tr>
          </thead>
          <tbody>
            {visibleGroups.map((g) => {
              const isCollapsed = collapsed.has(g.groupKey);
              const share = denom > 0 ? Math.abs(g.total) / denom : 0;
              return (
                <React.Fragment key={g.groupKey}>
                  <tr
                    className="bcs-group-header-row"
                    onClick={() => toggleGroup(g.groupKey)}
                  >
                    <td colSpan={4}>
                      <span className="bcs-group-caret">
                        {isCollapsed ? "▸" : "▾"}
                      </span>
                      <strong>{g.groupKey}</strong>
                      <span className="bcs-group-meta">
                        {g.accounts.length} 个账户 · 占比 {formatPercent(share)}
                      </span>
                    </td>
                    <td className="num bcs-mono">
                      <strong>{formatMoney(g.total, currency)}</strong>
                    </td>
                  </tr>
                  {!isCollapsed &&
                    g.accounts.map((a) => (
                      <tr
                        key={a.account}
                        className="bcs-row-clickable"
                        onClick={() => onSelectAccount(a.account)}
                      >
                        <td style={{ paddingLeft: 26 }}>
                          <div className="bcs-acct-name">
                            {a.displayName}
                            {a.closed && (
                              <span className="bcs-badge bcs-badge-muted">
                                已关闭 {a.closeDate}
                              </span>
                            )}
                          </div>
                          <div className="bcs-acct-code">{a.account}</div>
                        </td>
                        <td>{renderReconcilePill(a)}</td>
                        <td className="num bcs-pos">
                          {a.inflow > 0 ? formatMoney(a.inflow, currency) : "-"}
                        </td>
                        <td className="num bcs-neg">
                          {a.outflow > 0 ? formatMoney(a.outflow, currency) : "-"}
                        </td>
                        <td className="num bcs-mono">
                          <strong>{formatMoney(a.balance, currency)}</strong>
                        </td>
                      </tr>
                    ))}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const AssetsTab: React.FC<AssetsTabProps> = ({
  analytics,
  currency,
  onSelectAccount,
}) => {
  const [hideZero, setHideZero] = useState(false);
  const [hideClosed, setHideClosed] = useState(true);
  const positiveGroups = analytics.assetGroups.filter((g) => g.total > 0);

  const debtHealth =
    analytics.debtRatio < 0.3
      ? { label: "健康", cls: "good" }
      : analytics.debtRatio <= 0.5
        ? { label: "稳健", cls: "flat" }
        : { label: "偏高", cls: "bad" };

  const nwConfig = useMemo<ChartConfiguration<"line">>(
    () => ({
      type: "line",
      data: {
        labels: analytics.netWorthHistory.map((p) => p.month),
        datasets: [
          {
            label: "净资产",
            data: analytics.netWorthHistory.map((p) => p.netWorth),
            borderColor: "#3b82f6",
            backgroundColor: "rgba(59, 130, 246, 0.14)",
            fill: true,
            tension: 0.28,
            pointRadius: 3,
          },
          {
            label: "总资产",
            data: analytics.netWorthHistory.map((p) => p.assets),
            borderColor: "#10b981",
            backgroundColor: "transparent",
            fill: false,
            tension: 0.28,
            pointRadius: 2,
          },
          {
            label: "总负债",
            data: analytics.netWorthHistory.map((p) => p.liabilities),
            borderColor: "#ef4444",
            backgroundColor: "transparent",
            borderDash: [5, 4],
            fill: false,
            tension: 0.28,
            pointRadius: 2,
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
    [analytics.netWorthHistory, currency]
  );

  const allocConfig = useMemo<ChartConfiguration<"doughnut">>(
    () => ({
      type: "doughnut",
      data: {
        labels: positiveGroups.map((g) => g.groupKey),
        datasets: [
          {
            data: positiveGroups.map((g) => g.total),
            backgroundColor: positiveGroups.map(
              (_, i) => CHART_PALETTE[i % CHART_PALETTE.length]
            ),
          },
        ],
      },
      options: {
        cutout: "56%",
        plugins: {
          legend: { position: "right" },
          tooltip: {
            callbacks: {
              label: (ctx) =>
                `${ctx.label}: ${formatMoney(Number(ctx.raw ?? 0), currency)}`,
            },
          },
        },
      },
    }),
    [positiveGroups, currency]
  );

  return (
    <div className="bcs-tab-stack">
      <div className="bcs-kpi-grid">
        <div className="bcs-kpi-card bcs-kpi-blue">
          <div className="bcs-kpi-label">净资产 ({analytics.periodEndDate})</div>
          <div className="bcs-kpi-value">
            {formatMoney(analytics.netWorth, currency)}
          </div>
          {analytics.comparison && (
            <div
              className={`bcs-delta-pill ${
                Math.abs(analytics.comparison.netWorthDelta) < 0.005
                  ? "flat"
                  : analytics.comparison.netWorthDelta > 0
                    ? "good"
                    : "bad"
              }`}
            >
              较 {analytics.comparison.prevLabel}{" "}
              {analytics.comparison.netWorthDelta > 0 ? "+" : ""}
              {formatMoney(analytics.comparison.netWorthDelta, currency)}
            </div>
          )}
        </div>
        <div className="bcs-kpi-card bcs-kpi-green">
          <div className="bcs-kpi-label">总资产 (Assets)</div>
          <div className="bcs-kpi-value">
            {formatMoney(analytics.totalAssets, currency)}
          </div>
        </div>
        <div className="bcs-kpi-card bcs-kpi-red">
          <div className="bcs-kpi-label">总负债 (Liabilities)</div>
          <div className="bcs-kpi-value">
            {formatMoney(analytics.totalLiabilities, currency)}
          </div>
        </div>
        <div className="bcs-kpi-card bcs-kpi-purple">
          <div className="bcs-kpi-label">资产负债率</div>
          <div className="bcs-kpi-value">
            {formatPercent(analytics.debtRatio)}
          </div>
          <div className={`bcs-delta-pill ${debtHealth.cls}`}>
            负债水平：{debtHealth.label}
          </div>
        </div>
      </div>

      <div className="bcs-card">
        <div className="bcs-card-header">
          <h3>净资产历史走势</h3>
          <span className="bcs-hint">累计总资产、总负债与净资产按月变化</span>
        </div>
        {analytics.netWorthHistory.length === 0 ? (
          <div className="bcs-empty">暂无历史资产数据</div>
        ) : (
          <ChartCanvas config={nwConfig} height={240} />
        )}
      </div>

      <div className="bcs-grid-2">
        <div className="bcs-card">
          <div className="bcs-card-header">
            <h3>资产层级汇总</h3>
          </div>
          <div className="bcs-asset-summary-list">
            {analytics.assetGroups.map((g, idx) => (
              <div key={g.groupKey} className="bcs-summary-row">
                <span>
                  <span
                    className="bcs-dot"
                    style={{
                      backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length],
                    }}
                  />
                  {g.groupKey}
                </span>
                <span className="bcs-mono">
                  {formatMoney(g.total, currency)}
                </span>
              </div>
            ))}
            {analytics.assetGroups.length === 0 && (
              <div className="bcs-empty">暂无资产账户</div>
            )}
          </div>
        </div>

        <div className="bcs-card">
          <div className="bcs-card-header">
            <h3>资产分布占比</h3>
          </div>
          {positiveGroups.length === 0 ? (
            <div className="bcs-empty">暂无正余额资产账户</div>
          ) : (
            <ChartCanvas config={allocConfig} height={240} />
          )}
        </div>
      </div>

      <div className="bcs-toggle-bar">
        <label className="bcs-toggle-item">
          <input
            type="checkbox"
            checked={hideZero}
            onChange={(e) => setHideZero(e.target.checked)}
          />
          <span>隐藏零余额账户</span>
        </label>
        <label className="bcs-toggle-item">
          <input
            type="checkbox"
            checked={hideClosed}
            onChange={(e) => setHideClosed(e.target.checked)}
          />
          <span>隐藏已关闭账户</span>
        </label>
      </div>

      <GroupTable
        title="资产账户明细 (Assets)"
        groups={analytics.assetGroups}
        sectionTotal={analytics.totalAssets}
        currency={currency}
        hideZero={hideZero}
        hideClosed={hideClosed}
        onSelectAccount={onSelectAccount}
      />

      <GroupTable
        title="负债账户明细 (Liabilities)"
        groups={analytics.liabilityGroups}
        sectionTotal={analytics.totalLiabilities}
        currency={currency}
        hideZero={hideZero}
        hideClosed={hideClosed}
        onSelectAccount={onSelectAccount}
      />
    </div>
  );
};
