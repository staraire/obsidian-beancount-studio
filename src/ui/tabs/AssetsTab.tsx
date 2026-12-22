import React, { useMemo } from "react";
import type { ChartConfiguration } from "chart.js/auto";
import type { AnalyticsSnapshot, BalanceGroupSummary } from "../../analytics/metrics";
import { ChartCanvas } from "../components/ChartCanvas";
import { CHART_PALETTE, formatMoney } from "../format";

interface AssetsTabProps {
  analytics: AnalyticsSnapshot;
  currency: string;
  onSelectAccount: (account: string) => void;
}

const GroupTable: React.FC<{
  title: string;
  groups: BalanceGroupSummary[];
  currency: string;
  onSelectAccount: (account: string) => void;
}> = ({ title, groups, currency, onSelectAccount }) => {
  if (groups.length === 0) return null;
  return (
    <div className="bcs-card">
      <div className="bcs-card-header">
        <h3>{title}</h3>
        <span className="bcs-hint">点击账户查看相关流水</span>
      </div>
      <div className="bcs-table-wrap">
        <table className="bcs-table">
          <thead>
            <tr>
              <th>账户层级</th>
              <th>账户</th>
              <th className="num">期间流入</th>
              <th className="num">期间流出</th>
              <th className="num">期末余额</th>
            </tr>
          </thead>
          <tbody>
            {groups.flatMap((g) =>
              g.accounts.map((a) => (
                <tr
                  key={a.account}
                  className="bcs-row-clickable"
                  onClick={() => onSelectAccount(a.account)}
                >
                  <td>
                    <span className="bcs-badge">{g.groupKey}</span>
                  </td>
                  <td>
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
              ))
            )}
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
  const positiveGroups = analytics.assetGroups.filter((g) => g.total > 0);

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
      <div className="bcs-kpi-grid bcs-kpi-grid-3">
        <div className="bcs-kpi-card bcs-kpi-blue">
          <div className="bcs-kpi-label">净资产 ({analytics.periodEndDate})</div>
          <div className="bcs-kpi-value">
            {formatMoney(analytics.netWorth, currency)}
          </div>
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

      <GroupTable
        title="资产账户明细 (Assets)"
        groups={analytics.assetGroups}
        currency={currency}
        onSelectAccount={onSelectAccount}
      />

      <GroupTable
        title="负债账户明细 (Liabilities)"
        groups={analytics.liabilityGroups}
        currency={currency}
        onSelectAccount={onSelectAccount}
      />
    </div>
  );
};
