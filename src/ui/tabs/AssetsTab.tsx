import React, { useMemo, useState } from "react";
import type { ChartConfiguration } from "chart.js/auto";
import type {
  AnalyticsSnapshot,
  BalanceAccountItem,
  BalanceGroupSummary,
} from "../../analytics/metrics";
import { ChartCanvas } from "../components/ChartCanvas";
import { createDoughnutOverlayPlugin } from "../components/chartHelpers";
import { formatMoney, formatPercent, formatShortMoney } from "../format";
import { getDashboardTheme, type DashboardThemePalette } from "../themes";
import { bi } from "../../i18n";

interface AssetsTabProps {
  analytics: AnalyticsSnapshot;
  currency: string;
  themePalette?: DashboardThemePalette;
  onSelectAccount: (account: string) => void;
}

function renderReconcilePill(a: BalanceAccountItem): React.ReactNode {
  if (!a.lastCheckDate) {
    return <span className="bcs-reconcile-pill none">{bi("未对账", "Unchecked")}</span>;
  }
  const shortDate = a.lastCheckDate.slice(5); // MM-DD
  if (a.lastCheckPadded) {
    return <span className="bcs-reconcile-pill pad">✓ Pad {shortDate}</span>;
  }
  if (a.lastCheckOk) {
    return <span className="bcs-reconcile-pill ok">✓ {shortDate}</span>;
  }
  return <span className="bcs-reconcile-pill err">{bi(`⚠ 差异 ${shortDate}`, `⚠ Diff ${shortDate}`)}</span>;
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
        <span className="bcs-hint">
          {bi(
            "点击分组行折叠，点击账户查看余额走势与详情",
            "Click group to collapse; click account for history"
          )}
        </span>
      </div>
      <div className="bcs-table-wrap">
        <table className="bcs-table bcs-assets-group-table">
          <thead>
            <tr>
              <th>{bi("账户", "Account")}</th>
              <th>{bi("对账状态", "Reconciled")}</th>
              <th className="num bcs-mobile-hide">{bi("期间流入", "Inflow")}</th>
              <th className="num bcs-mobile-hide">{bi("期间流出", "Outflow")}</th>
              <th className="num">{bi("期末余额", "Balance")}</th>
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
                    <td colSpan={4} className="bcs-group-header-label">
                      <span className="bcs-group-caret">
                        {isCollapsed ? "▸" : "▾"}
                      </span>
                      <strong>{g.groupKey}</strong>
                      <span className="bcs-group-meta">
                        {bi(
                          `${g.accounts.length} 个账户 · 占比 ${formatPercent(share)}`,
                          `${g.accounts.length} accts · ${formatPercent(share)}`
                        )}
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
                        <td className="bcs-asset-acct">
                          <div className="bcs-acct-name">
                            {a.displayName}
                            {a.closed && (
                              <span className="bcs-badge bcs-badge-muted">
                                {bi(`已关闭 ${a.closeDate}`, `Closed ${a.closeDate}`)}
                              </span>
                            )}
                          </div>
                          <div className="bcs-acct-code">{a.account}</div>
                        </td>
                        <td className="bcs-asset-status">{renderReconcilePill(a)}</td>
                        <td className="num bcs-pos bcs-mobile-hide">
                          {a.inflow > 0 ? formatMoney(a.inflow, currency) : "-"}
                        </td>
                        <td className="num bcs-neg bcs-mobile-hide">
                          {a.outflow > 0 ? formatMoney(a.outflow, currency) : "-"}
                        </td>
                        <td className="num bcs-mono bcs-asset-bal">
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
  themePalette,
  onSelectAccount,
}) => {
  const palette = themePalette ?? getDashboardTheme("obsidian").palette;
  const [hideZero, setHideZero] = useState(false);
  const [hideClosed, setHideClosed] = useState(true);
  const positiveGroups = analytics.assetGroups.filter((g) => g.total > 0);

  const debtHealth =
    analytics.debtRatio < 0.3
      ? { label: bi("健康", "Healthy"), cls: "good" }
      : analytics.debtRatio <= 0.5
        ? { label: bi("稳健", "Moderate"), cls: "flat" }
        : { label: bi("偏高", "High"), cls: "bad" };

  const nwConfig = useMemo<ChartConfiguration<"line">>(
    () => ({
      type: "line",
      data: {
        labels: analytics.netWorthHistory.map((p) => p.month),
        datasets: [
          {
            label: bi("净资产", "Net Worth"),
            data: analytics.netWorthHistory.map((p) => p.netWorth),
            borderColor: palette.net,
            backgroundColor: palette.netFill,
            fill: true,
            tension: 0.28,
            pointRadius: 3,
          },
          {
            label: bi("总资产", "Assets"),
            data: analytics.netWorthHistory.map((p) => p.assets),
            borderColor: palette.income,
            backgroundColor: "transparent",
            fill: false,
            tension: 0.28,
            pointRadius: 2,
          },
          {
            label: bi("总负债", "Liabilities"),
            data: analytics.netWorthHistory.map((p) => p.liabilities),
            borderColor: palette.expense,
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
    [analytics.netWorthHistory, currency, palette]
  );

  const positiveTotal = useMemo(
    () => positiveGroups.reduce((sum, g) => sum + g.total, 0),
    [positiveGroups]
  );

  const allocOverlayPlugin = useMemo(
    () =>
      createDoughnutOverlayPlugin({
        centerTitle: bi("总资产", "Assets"),
        centerValue: formatShortMoney(positiveTotal, currency),
        minSliceShare: 0.06,
      }),
    [positiveTotal, currency]
  );

  const allocConfig = useMemo<ChartConfiguration<"doughnut">>(
    () => ({
      type: "doughnut",
      data: {
        labels: positiveGroups.map(
          (g) =>
            `${g.groupKey}  ${formatPercent(positiveTotal > 0 ? g.total / positiveTotal : 0)}`
        ),
        datasets: [
          {
            data: positiveGroups.map((g) => g.total),
            backgroundColor: positiveGroups.map(
              (_, i) => palette.series[i % palette.series.length]
            ),
          },
        ],
      },
      plugins: [allocOverlayPlugin],
      options: {
        cutout: "60%",
        plugins: {
          legend: {
            position: "right",
            labels: {
              padding: positiveGroups.length > 7 ? 8 : 12,
            },
          },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const item = positiveGroups[ctx.dataIndex];
                if (!item) return "";
                const share = positiveTotal > 0 ? item.total / positiveTotal : 0;
                return `${item.groupKey}: ${formatMoney(item.total, currency)} (${formatPercent(share)})`;
              },
            },
          },
        },
      },
    }),
    [positiveGroups, positiveTotal, allocOverlayPlugin, currency, palette]
  );

  return (
    <div className="bcs-tab-stack">
      <div className="bcs-kpi-grid">
        <div className="bcs-kpi-card bcs-kpi-blue">
          <div className="bcs-kpi-label">{bi("净资产", "Net Worth")} ({analytics.periodEndDate})</div>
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
              {bi("较", "vs")} {analytics.comparison.prevLabel}{" "}
              {analytics.comparison.netWorthDelta > 0 ? "+" : ""}
              {formatMoney(analytics.comparison.netWorthDelta, currency)}
            </div>
          )}
        </div>
        <div className="bcs-kpi-card bcs-kpi-green">
          <div className="bcs-kpi-label">{bi("总资产 (Assets)", "Total Assets")}</div>
          <div className="bcs-kpi-value">
            {formatMoney(analytics.totalAssets, currency)}
          </div>
        </div>
        <div className="bcs-kpi-card bcs-kpi-red">
          <div className="bcs-kpi-label">{bi("总负债 (Liabilities)", "Total Liabilities")}</div>
          <div className="bcs-kpi-value">
            {formatMoney(analytics.totalLiabilities, currency)}
          </div>
        </div>
        <div className="bcs-kpi-card bcs-kpi-purple">
          <div className="bcs-kpi-label">{bi("资产负债率", "Debt Ratio")}</div>
          <div className="bcs-kpi-value">
            {formatPercent(analytics.debtRatio)}
          </div>
          <div className={`bcs-delta-pill ${debtHealth.cls}`}>
            {bi("负债水平：", "Status: ")}{debtHealth.label}
          </div>
        </div>
      </div>

      <div className="bcs-card">
        <div className="bcs-card-header">
          <h3>{bi("净资产历史走势", "Net Worth History")}</h3>
          <span className="bcs-hint">
            {bi(
              "累计总资产、总负债与净资产按月变化",
              "Monthly cumulative assets, liabilities, and net worth"
            )}
          </span>
        </div>
        {analytics.netWorthHistory.length === 0 ? (
          <div className="bcs-empty">{bi("暂无历史资产数据", "No historical asset data")}</div>
        ) : (
          <ChartCanvas config={nwConfig} height={240} />
        )}
      </div>

      <div className="bcs-grid-2">
        <div className="bcs-card">
          <div className="bcs-card-header">
            <h3>{bi("资产层级汇总", "Assets by Group")}</h3>
          </div>
          <div className="bcs-asset-summary-list">
            {analytics.assetGroups.map((g, idx) => (
              <div key={g.groupKey} className="bcs-summary-row">
                <span>
                  <span
                    className="bcs-dot"
                    style={{
                      backgroundColor: palette.series[idx % palette.series.length],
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
              <div className="bcs-empty">{bi("暂无资产账户", "No asset accounts")}</div>
            )}
          </div>
        </div>

        <div className="bcs-card">
          <div className="bcs-card-header">
            <h3>{bi("资产分布占比", "Asset Allocation")}</h3>
          </div>
          {positiveGroups.length === 0 ? (
            <div className="bcs-empty">{bi("暂无正余额资产账户", "No positive asset balances")}</div>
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
          <span>{bi("隐藏零余额账户", "Hide zero balances")}</span>
        </label>
        <label className="bcs-toggle-item">
          <input
            type="checkbox"
            checked={hideClosed}
            onChange={(e) => setHideClosed(e.target.checked)}
          />
          <span>{bi("隐藏已关闭账户", "Hide closed accounts")}</span>
        </label>
      </div>

      <GroupTable
        title={bi("资产账户明细 (Assets)", "Asset Accounts")}
        groups={analytics.assetGroups}
        sectionTotal={analytics.totalAssets}
        currency={currency}
        hideZero={hideZero}
        hideClosed={hideClosed}
        onSelectAccount={onSelectAccount}
      />

      <GroupTable
        title={bi("负债账户明细 (Liabilities)", "Liability Accounts")}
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
