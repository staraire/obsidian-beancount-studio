import type {
  AnalyticsSnapshot,
  MonthlyPoint,
  NetWorthPoint,
} from "../analytics/metrics";
import type { LedgerData } from "../types";
import { bi, isZh, fallbackCurrency } from "../i18n";

export interface ReportOptions {
  title?: string;
  includeSummary: boolean;
  includeIncomeExpense: boolean;
  includeMonthlyTrend: boolean;
  includeBalanceSheet: boolean;
  includeTopMerchants: boolean;
  includeHealthCheck: boolean;
  privacyMode: boolean;
}

export const DEFAULT_REPORT_OPTIONS: ReportOptions = {
  includeSummary: true,
  includeIncomeExpense: true,
  includeMonthlyTrend: true,
  includeBalanceSheet: true,
  includeTopMerchants: true,
  includeHealthCheck: true,
  privacyMode: false,
};

function escapeHtml(raw: string): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function currencySymbol(currency: string): string {
  const c = (currency || fallbackCurrency()).toUpperCase();
  if (c === "CNY" || c === "RMB") return "¥";
  if (c === "USD") return "$";
  if (c === "EUR") return "€";
  if (c === "GBP") return "£";
  if (c === "JPY") return "¥";
  if (c === "HKD") return "HK$";
  return `${c} `;
}

function fmtMoney(amount: number, currency: string): string {
  const sym = currencySymbol(currency);
  const abs = Math.abs(amount).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-${sym}${abs}` : `${sym}${abs}`;
}

function fmtCompact(amount: number, currency: string): string {
  const sym = currencySymbol(currency);
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 10000) {
    return `${sign}${sym}${(abs / 10000).toFixed(1)}w`;
  }
  if (abs >= 1000) {
    return `${sign}${sym}${(abs / 1000).toFixed(1)}k`;
  }
  return `${sign}${sym}${abs.toFixed(0)}`;
}

function fmtPct(pct: number | null | undefined): string {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return "—";
  const val = pct * 100;
  const sign = val > 0 ? "+" : "";
  return `${sign}${val.toFixed(1)}%`;
}

function maskPrivacyText(text: string, privacyMode: boolean): string {
  if (!privacyMode) return text;
  return text
    .replace(/([A-Za-z])(\d{4})\b/g, "$1****")
    .replace(/(\()\d{4}(\))/g, "$1****$2")
    .replace(/(^|\D)(\d{4})(?=\D|$)/g, "$1****");
}

export function buildReportFileName(
  periodLabel: string,
  ext: "html" | "pdf" = "html"
): string {
  const raw = (periodLabel || "report").trim();
  const safe = /全部|All Time/i.test(raw)
    ? "all"
    : raw
        .replace(/\s*年\s*/g, "")
        .replace(/[^A-Za-z0-9\-_]+/g, "-")
        .replace(/^-+|-+$/g, "") || "report";
  return `${safe}.${ext}`;
}

export function generateReportInsights(
  snapshot: AnalyticsSnapshot,
  currency: string
): string[] {
  const insights: string[] = [];

  if (snapshot.income > 0 || snapshot.expense > 0) {
    const rate = (snapshot.savingsRate * 100).toFixed(1);
    const status =
      snapshot.savings >= 0
        ? bi(`净结余 ${fmtMoney(snapshot.savings, currency)}`, `net savings of ${fmtMoney(snapshot.savings, currency)}`)
        : bi(`超支 ${fmtMoney(Math.abs(snapshot.savings), currency)}`, `a deficit of ${fmtMoney(Math.abs(snapshot.savings), currency)}`);
    insights.push(
      bi(
        `本期总收入 ${fmtMoney(snapshot.income, currency)}，总支出 ${fmtMoney(snapshot.expense, currency)}，${status}（储蓄率 ${rate}%）。`,
        `Total income was ${fmtMoney(snapshot.income, currency)} and expenses were ${fmtMoney(snapshot.expense, currency)}, resulting in ${status} (${rate}% savings rate).`
      )
    );
  }

  if (snapshot.expenseCategories.length > 0) {
    const top = snapshot.expenseCategories[0];
    insights.push(
      bi(
        `最大支出类目为「${top.label}」，共 ${fmtMoney(top.amount, currency)}，占总支出的 ${(top.share * 100).toFixed(1)}%（${top.count} 笔）。`,
        `Top expense category was "${top.label}" at ${fmtMoney(top.amount, currency)}, ${(top.share * 100).toFixed(1)}% of spending (${top.count} txns).`
      )
    );
  }

  if (snapshot.comparison) {
    const cmp = snapshot.comparison;
    const parts: string[] = [];
    if (cmp.expensePct !== null) {
      parts.push(
        bi(
          `支出较${cmp.prevLabel} ${cmp.expenseDelta >= 0 ? "增加" : "减少"} ${fmtMoney(Math.abs(cmp.expenseDelta), currency)}（${fmtPct(cmp.expensePct)}）`,
          `Expenses ${cmp.expenseDelta >= 0 ? "up" : "down"} ${fmtMoney(Math.abs(cmp.expenseDelta), currency)} vs ${cmp.prevLabel} (${fmtPct(cmp.expensePct)})`
        )
      );
    }
    if (cmp.incomePct !== null) {
      parts.push(bi(`收入 ${fmtPct(cmp.incomePct)}`, `Income ${fmtPct(cmp.incomePct)}`));
    }
    if (parts.length > 0) {
      insights.push(`${parts.join(bi("，", ", "))}${bi("。", ".")}`);
    }
  }

  if (snapshot.pace.expenseTxCount > 0) {
    insights.push(
      bi(
        `本期日均支出 ${fmtMoney(snapshot.pace.dailyAvgExpense, currency)}，笔均 ${fmtMoney(snapshot.pace.avgTxExpense, currency)}（共 ${snapshot.pace.expenseTxCount} 笔支出）。`,
        `Daily avg spending was ${fmtMoney(snapshot.pace.dailyAvgExpense, currency)}, averaging ${fmtMoney(snapshot.pace.avgTxExpense, currency)} across ${snapshot.pace.expenseTxCount} transactions.`
      )
    );
  }

  if (snapshot.failedBalanceCheckCount > 0 || snapshot.reviewItems.length > 0) {
    insights.push(
      bi(
        `账本健康提示：待核对项 ${snapshot.reviewItems.length} 笔，余额断言差异 ${snapshot.failedBalanceCheckCount} 处。`,
        `Health check: ${snapshot.reviewItems.length} items pending review and ${snapshot.failedBalanceCheckCount} balance assertion mismatch(es).`
      )
    );
  } else {
    insights.push(
      bi(
        "账本健康状态良好：无待核对项，所有余额断言均通过。",
        "Ledger health is good: no pending review items and all balance assertions pass."
      )
    );
  }

  return insights;
}

function renderMonthlyTrendSvg(points: MonthlyPoint[], currency: string): string {
  if (points.length === 0) return "";
  const w = 720;
  const h = 210;
  const padL = 56;
  const padR = 16;
  const padT = 22;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxVal = Math.max(
    1,
    ...points.map((p) => Math.max(p.income, p.expense, Math.abs(p.net)))
  );
  const yOf = (v: number) => padT + plotH - (Math.max(0, v) / maxVal) * plotH;
  const stepX = plotW / points.length;
  const barW = Math.max(4, Math.min(18, stepX * 0.32));

  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((ratio) => {
      const y = padT + plotH * (1 - ratio);
      const val = maxVal * ratio;
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}" stroke="#e5e7eb" stroke-dasharray="${ratio === 0 ? "0" : "3,3"}" />
        <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="#6b7280">${escapeHtml(fmtCompact(val, currency))}</text>`;
    })
    .join("");

  const bars = points
    .map((p, i) => {
      const cx = padL + stepX * i + stepX / 2;
      const incY = yOf(p.income);
      const expY = yOf(p.expense);
      const label = p.month.length >= 7 ? p.month.slice(2) : p.month;
      return `
        <rect x="${(cx - barW - 1).toFixed(1)}" y="${incY.toFixed(1)}" width="${barW.toFixed(1)}" height="${(padT + plotH - incY).toFixed(1)}" rx="2" fill="#10b981" opacity="0.85" />
        <rect x="${(cx + 1).toFixed(1)}" y="${expY.toFixed(1)}" width="${barW.toFixed(1)}" height="${(padT + plotH - expY).toFixed(1)}" rx="2" fill="#f43f5e" opacity="0.82" />
        <text x="${cx.toFixed(1)}" y="${h - 14}" text-anchor="middle" font-size="9.5" fill="#6b7280">${escapeHtml(label)}</text>`;
    })
    .join("");

  const netLinePts = points
    .map((p, i) => {
      const cx = padL + stepX * i + stepX / 2;
      const ny = yOf(Math.max(0, p.net));
      return `${cx.toFixed(1)},${ny.toFixed(1)}`;
    })
    .join(" ");

  return `
  <svg viewBox="0 0 ${w} ${h}" class="chart-svg" role="img" aria-label="${bi("月度收支趋势图", "Monthly cash flow chart")}">
    ${gridLines}
    ${bars}
    ${points.length > 1 ? `<polyline fill="none" stroke="#6366f1" stroke-width="2" points="${netLinePts}" />` : ""}
    <g transform="translate(${padL}, 12)">
      <rect x="0" y="-7" width="10" height="8" rx="2" fill="#10b981" />
      <text x="14" y="0" font-size="10.5" fill="#374151">${bi("收入", "Income")}</text>
      <rect x="52" y="-7" width="10" height="8" rx="2" fill="#f43f5e" />
      <text x="66" y="0" font-size="10.5" fill="#374151">${bi("支出", "Expense")}</text>
      <line x1="104" y1="-3" x2="118" y2="-3" stroke="#6366f1" stroke-width="2" />
      <text x="122" y="0" font-size="10.5" fill="#374151">${bi("净结余（≥0）", "Net")}</text>
    </g>
  </svg>`;
}

function renderNetWorthSvg(points: NetWorthPoint[], currency: string): string {
  if (points.length < 2) return "";
  const w = 720;
  const h = 190;
  const padL = 62;
  const padR = 20;
  const padT = 18;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const vals = points.map((p) => p.netWorth);
  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  const span = Math.max(1, maxVal - minVal);
  const yPad = span * 0.12;
  const lo = minVal - yPad;
  const hi = maxVal + yPad;

  const xOf = (i: number) => padL + (i / (points.length - 1)) * plotW;
  const yOf = (v: number) => padT + plotH - ((v - lo) / (hi - lo)) * plotH;

  const linePts = points.map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.netWorth).toFixed(1)}`).join(" ");
  const areaPts = `${padL},${padT + plotH} ${linePts} ${padL + plotW},${padT + plotH}`;

  const gridLines = [0, 0.5, 1]
    .map((ratio) => {
      const y = padT + plotH * (1 - ratio);
      const val = lo + (hi - lo) * ratio;
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}" stroke="#e5e7eb" stroke-dasharray="3,3" />
        <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="#6b7280">${escapeHtml(fmtCompact(val, currency))}</text>`;
    })
    .join("");

  const labelIdx = new Set<number>([0, points.length - 1]);
  if (points.length > 4) {
    labelIdx.add(Math.floor((points.length - 1) / 2));
  }
  const xLabels = Array.from(labelIdx)
    .map(
      (idx) =>
        `<text x="${xOf(idx).toFixed(1)}" y="${h - 10}" text-anchor="${idx === 0 ? "start" : idx === points.length - 1 ? "end" : "middle"}" font-size="10" fill="#6b7280">${escapeHtml(points[idx].month)}</text>`
    )
    .join("");

  return `
  <svg viewBox="0 0 ${w} ${h}" class="chart-svg" role="img" aria-label="${bi("净资产趋势图", "Net worth trend chart")}">
    <defs>
      <linearGradient id="nwGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#6366f1" stop-opacity="0.22" />
        <stop offset="100%" stop-color="#6366f1" stop-opacity="0.02" />
      </linearGradient>
    </defs>
    ${gridLines}
    <polygon points="${areaPts}" fill="url(#nwGrad)" />
    <polyline fill="none" stroke="#6366f1" stroke-width="2.5" points="${linePts}" />
    <circle cx="${xOf(0).toFixed(1)}" cy="${yOf(points[0].netWorth).toFixed(1)}" r="3.5" fill="#6366f1" />
    <circle cx="${xOf(points.length - 1).toFixed(1)}" cy="${yOf(points[points.length - 1].netWorth).toFixed(1)}" r="3.5" fill="#6366f1" />
    ${xLabels}
  </svg>`;
}

export function generateHtmlReport(
  ledger: LedgerData,
  snapshot: AnalyticsSnapshot,
  partialOptions?: Partial<ReportOptions>
): string {
  const opts: ReportOptions = { ...DEFAULT_REPORT_OPTIONS, ...partialOptions };
  const ccy = ledger.operatingCurrency || fallbackCurrency();
  const ledgerTitle = opts.title || ledger.config.name || "Beancount Ledger";
  const nowStr = new Date().toLocaleString(isZh() ? "zh-CN" : "en-US", { hour12: false });
  const insights = generateReportInsights(snapshot, ccy);

  const cmp = snapshot.comparison;
  const kpiCards = [
    {
      label: bi(`净资产（${snapshot.periodEndDate}）`, `Net Worth (${snapshot.periodEndDate})`),
      value: fmtMoney(snapshot.netWorth, ccy),
      sub: cmp
        ? bi(`较${cmp.prevLabel} ${fmtPct(cmp.netWorthPct)}`, `vs ${cmp.prevLabel} ${fmtPct(cmp.netWorthPct)}`)
        : bi(`资产负债率 ${(snapshot.debtRatio * 100).toFixed(1)}%`, `Debt ratio ${(snapshot.debtRatio * 100).toFixed(1)}%`),
      accent: "#6366f1",
    },
    {
      label: bi("期间收入", "Income"),
      value: fmtMoney(snapshot.income, ccy),
      sub: cmp
        ? bi(`较${cmp.prevLabel} ${fmtPct(cmp.incomePct)}`, `vs ${cmp.prevLabel} ${fmtPct(cmp.incomePct)}`)
        : bi(`${snapshot.incomeCategories.length} 个来源`, `${snapshot.incomeCategories.length} sources`),
      accent: "#10b981",
    },
    {
      label: bi("期间支出", "Expenses"),
      value: fmtMoney(snapshot.expense, ccy),
      sub: cmp
        ? bi(`较${cmp.prevLabel} ${fmtPct(cmp.expensePct)}`, `vs ${cmp.prevLabel} ${fmtPct(cmp.expensePct)}`)
        : bi(`日均 ${fmtMoney(snapshot.pace.dailyAvgExpense, ccy)}`, `${fmtMoney(snapshot.pace.dailyAvgExpense, ccy)}/day`),
      accent: "#f43f5e",
    },
    {
      label: bi("净结余 / 储蓄率", "Net Savings / Rate"),
      value: fmtMoney(snapshot.savings, ccy),
      sub: bi(`储蓄率 ${(snapshot.savingsRate * 100).toFixed(1)}%`, `Savings rate ${(snapshot.savingsRate * 100).toFixed(1)}%`),
      accent: "#0ea5e9",
    },
  ];

  const summaryHtml = opts.includeSummary
    ? `
    <section class="section">
      <h2>${bi("财务摘要与核心指标", "Executive Summary & KPIs")}</h2>
      <div class="kpi-grid">
        ${kpiCards
          .map(
            (k) => `
          <div class="kpi-card" style="border-top-color:${k.accent}">
            <div class="kpi-label">${escapeHtml(k.label)}</div>
            <div class="kpi-value">${escapeHtml(k.value)}</div>
            <div class="kpi-sub">${escapeHtml(k.sub)}</div>
          </div>`
          )
          .join("")}
      </div>
      <ul class="insight-list">
        ${insights.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}
      </ul>
    </section>`
    : "";

  const trendHtml =
    opts.includeMonthlyTrend && snapshot.monthlyTrend.length > 0
      ? `
    <section class="section">
      <h2>${bi("月度收支趋势", "Monthly Cash Flow")}</h2>
      ${renderMonthlyTrendSvg(snapshot.monthlyTrend, ccy)}
      <table>
        <thead>
          <tr>
            <th>${bi("月份", "Month")}</th>
            <th class="num">${bi("收入", "Income")}</th>
            <th class="num">${bi("支出", "Expenses")}</th>
            <th class="num">${bi("净结余", "Net")}</th>
            <th class="num">${bi("储蓄率", "Savings Rate")}</th>
          </tr>
        </thead>
        <tbody>
          ${snapshot.monthlyTrend
            .map((p) => {
              const sr = p.income > 0 ? ((p.net / p.income) * 100).toFixed(1) + "%" : "—";
              return `<tr>
                <td class="mono">${escapeHtml(p.month)}</td>
                <td class="num mono pos">${escapeHtml(fmtMoney(p.income, ccy))}</td>
                <td class="num mono neg">${escapeHtml(fmtMoney(p.expense, ccy))}</td>
                <td class="num mono ${p.net >= 0 ? "pos" : "neg"}">${escapeHtml(fmtMoney(p.net, ccy))}</td>
                <td class="num mono">${sr}</td>
              </tr>`;
            })
            .join("")}
        </tbody>
      </table>
    </section>`
      : "";

  const incomeExpenseHtml = opts.includeIncomeExpense
    ? `
    <section class="section">
      <h2>${bi("收支结构明细", "Income & Expense Breakdown")}</h2>
      <div class="grid-2">
        <div>
          <h3>${bi(`支出分类（共 ${escapeHtml(fmtMoney(snapshot.expense, ccy))}）`, `Expenses (${escapeHtml(fmtMoney(snapshot.expense, ccy))})`)}</h3>
          <table>
            <thead>
              <tr><th>${bi("分类", "Category")}</th><th class="num">${bi("金额", "Amount")}</th><th class="num">${bi("占比", "Share")}</th><th class="num">${bi("笔数", "Count")}</th></tr>
            </thead>
            <tbody>
              ${snapshot.expenseCategories
                .map(
                  (c) => `<tr>
                    <td>
                      <div>${escapeHtml(maskPrivacyText(c.label, opts.privacyMode))}</div>
                      <div class="bar-track"><div class="bar-fill bar-exp" style="width:${Math.min(100, c.share * 100).toFixed(1)}%"></div></div>
                    </td>
                    <td class="num mono">${escapeHtml(fmtMoney(c.amount, ccy))}</td>
                    <td class="num mono">${(c.share * 100).toFixed(1)}%</td>
                    <td class="num mono">${c.count}</td>
                  </tr>`
                )
                .join("") || `<tr><td colspan="4" class="muted">${bi("暂无支出记录", "No expenses")}</td></tr>`}
            </tbody>
          </table>
        </div>
        <div>
          <h3>${bi(`收入来源（共 ${escapeHtml(fmtMoney(snapshot.income, ccy))}）`, `Income (${escapeHtml(fmtMoney(snapshot.income, ccy))})`)}</h3>
          <table>
            <thead>
              <tr><th>${bi("来源", "Source")}</th><th class="num">${bi("金额", "Amount")}</th><th class="num">${bi("占比", "Share")}</th><th class="num">${bi("笔数", "Count")}</th></tr>
            </thead>
            <tbody>
              ${snapshot.incomeCategories
                .map(
                  (c) => `<tr>
                    <td>
                      <div>${escapeHtml(maskPrivacyText(c.label, opts.privacyMode))}</div>
                      <div class="bar-track"><div class="bar-fill bar-inc" style="width:${Math.min(100, c.share * 100).toFixed(1)}%"></div></div>
                    </td>
                    <td class="num mono">${escapeHtml(fmtMoney(c.amount, ccy))}</td>
                    <td class="num mono">${(c.share * 100).toFixed(1)}%</td>
                    <td class="num mono">${c.count}</td>
                  </tr>`
                )
                .join("") || `<tr><td colspan="4" class="muted">${bi("暂无收入记录", "No income")}</td></tr>`}
            </tbody>
          </table>
          ${
            snapshot.tagBreakdown.length > 0
              ? `<h3>${bi("标签汇总 (#tag)", "Tags (#tag)")}</h3>
              <table>
                <thead><tr><th>${bi("标签", "Tag")}</th><th class="num">${bi("金额", "Amount")}</th><th class="num">${bi("占比", "Share")}</th></tr></thead>
                <tbody>
                  ${snapshot.tagBreakdown
                    .slice(0, 10)
                    .map(
                      (t) => `<tr>
                        <td class="mono">#${escapeHtml(t.tag)}</td>
                        <td class="num mono">${escapeHtml(fmtMoney(t.amount, ccy))}</td>
                        <td class="num mono">${(t.share * 100).toFixed(1)}%</td>
                      </tr>`
                    )
                    .join("")}
                </tbody>
              </table>`
              : ""
          }
        </div>
      </div>
    </section>`
    : "";

  const balanceSheetHtml = opts.includeBalanceSheet
    ? `
    <section class="section">
      <h2>${bi(`资产负债快照（截至 ${escapeHtml(snapshot.periodEndDate)}）`, `Balance Sheet (as of ${escapeHtml(snapshot.periodEndDate)})`)}</h2>
      <div class="bs-summary">
        <span>${bi("总资产", "Total Assets")} <strong>${escapeHtml(fmtMoney(snapshot.totalAssets, ccy))}</strong></span>
        <span>${bi("总负债", "Total Liabilities")} <strong>${escapeHtml(fmtMoney(snapshot.totalLiabilities, ccy))}</strong></span>
        <span>${bi("净资产", "Net Worth")} <strong>${escapeHtml(fmtMoney(snapshot.netWorth, ccy))}</strong></span>
        <span>${bi("资产负债率", "Debt Ratio")} <strong>${(snapshot.debtRatio * 100).toFixed(1)}%</strong></span>
      </div>
      ${renderNetWorthSvg(snapshot.netWorthHistory, ccy)}
      <table>
        <thead>
          <tr><th>${bi("账户", "Account")}</th><th>${bi("类别", "Type")}</th><th class="num">${bi("余额", "Balance")}</th><th>${bi("对账状态", "Reconciled")}</th></tr>
        </thead>
        <tbody>
          ${snapshot.balanceAccounts
            .filter((a) => !a.closed || Math.abs(a.balance) >= 0.01)
            .map((a) => {
              const display = maskPrivacyText(a.displayName, opts.privacyMode);
              const code = maskPrivacyText(a.account, opts.privacyMode);
              const checkBadge = !a.lastCheckDate
                ? `<span class="badge badge-muted">${bi("未对账", "Unchecked")}</span>`
                : a.lastCheckOk
                  ? `<span class="badge badge-ok">✓ ${escapeHtml(a.lastCheckDate.slice(5))}</span>`
                  : `<span class="badge badge-warn">${bi("⚠ 差异", "⚠ Diff")}</span>`;
              return `<tr>
                <td>
                  <div>${escapeHtml(display)}</div>
                  <div class="sub mono">${escapeHtml(code)}</div>
                </td>
                <td>${a.kind === "Assets" ? bi("资产", "Asset") : bi("负债", "Liability")}</td>
                <td class="num mono">${escapeHtml(fmtMoney(a.balance, ccy))}</td>
                <td>${checkBadge}</td>
              </tr>`;
            })
            .join("")}
        </tbody>
      </table>
    </section>`
    : "";

  const topExpenseTxs = [...snapshot.filteredExpenseTxs]
    .map((tx) => {
      const expPost = tx.postings.find((p) => p.account.startsWith("Expenses:"));
      const amt = expPost && expPost.amount !== null ? Math.abs(expPost.amount) : 0;
      return { tx, amt, cat: expPost?.account || "" };
    })
    .filter((x) => x.amt > 0)
    .sort((a, b) => b.amt - a.amt)
    .slice(0, 10);

  const merchantsHtml = opts.includeTopMerchants
    ? `
    <section class="section">
      <h2>${bi("Top 商户与大额支出", "Top Merchants & Largest Expenses")}</h2>
      <div class="grid-2">
        <div>
          <h3>${bi("消费商户 Top 10", "Top 10 Merchants")}</h3>
          <table>
            <thead><tr><th>${bi("商户", "Merchant")}</th><th>${bi("主要分类", "Category")}</th><th class="num">${bi("笔数", "Count")}</th><th class="num">${bi("金额", "Amount")}</th></tr></thead>
            <tbody>
              ${snapshot.topMerchants
                .slice(0, 10)
                .map(
                  (m) => `<tr>
                    <td>${escapeHtml(maskPrivacyText(m.merchant, opts.privacyMode))}</td>
                    <td>${escapeHtml(m.topCategoryLabel)}</td>
                    <td class="num mono">${m.count}</td>
                    <td class="num mono">${escapeHtml(fmtMoney(m.amount, ccy))}</td>
                  </tr>`
                )
                .join("") || `<tr><td colspan="4" class="muted">${bi("暂无记录", "No records")}</td></tr>`}
            </tbody>
          </table>
        </div>
        <div>
          <h3>${bi("单笔大额支出 Top 10", "Top 10 Single Expenses")}</h3>
          <table>
            <thead><tr><th>${bi("日期", "Date")}</th><th>${bi("商户 / 说明", "Payee / Note")}</th><th class="num">${bi("金额", "Amount")}</th></tr></thead>
            <tbody>
              ${topExpenseTxs
                .map(
                  ({ tx, amt }) => `<tr>
                    <td class="mono">${escapeHtml(tx.date)}</td>
                    <td>
                      <div>${escapeHtml(maskPrivacyText(tx.payee || bi("（无商户）", "(No payee)"), opts.privacyMode))}</div>
                      ${opts.privacyMode ? "" : `<div class="sub">${escapeHtml(tx.narration)}</div>`}
                    </td>
                    <td class="num mono neg">${escapeHtml(fmtMoney(amt, ccy))}</td>
                  </tr>`
                )
                .join("") || `<tr><td colspan="3" class="muted">${bi("暂无记录", "No records")}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    </section>`
    : "";

  const healthHtml = opts.includeHealthCheck
    ? `
    <section class="section">
      <h2>${bi("账本健康与待核对提醒", "Ledger Health & Alerts")}</h2>
      <div class="health-grid">
        <div class="health-box">
          <div class="health-num">${snapshot.reviewItems.length}</div>
          <div class="health-lbl">${bi("待审核 / 未分类笔数", "Pending / Uncategorized")}</div>
        </div>
        <div class="health-box">
          <div class="health-num">${snapshot.anomalies.length}</div>
          <div class="health-lbl">${bi("异常大额提醒", "Unusual Large Expenses")}</div>
        </div>
        <div class="health-box">
          <div class="health-num">${snapshot.failedBalanceCheckCount}</div>
          <div class="health-lbl">${bi("余额断言差异", "Balance Assertion Diffs")}</div>
        </div>
      </div>
      ${
        snapshot.anomalies.length > 0
          ? `<table>
              <thead><tr><th>${bi("日期", "Date")}</th><th>${bi("商户 / 分类", "Payee / Category")}</th><th>${bi("原因", "Reason")}</th><th class="num">${bi("金额", "Amount")}</th></tr></thead>
              <tbody>
                ${snapshot.anomalies
                  .slice(0, 10)
                  .map(
                    (a) => `<tr>
                      <td class="mono">${escapeHtml(a.tx.date)}</td>
                      <td>${escapeHtml(maskPrivacyText(a.tx.payee || a.categoryLabel, opts.privacyMode))} · ${escapeHtml(a.categoryLabel)}</td>
                      <td>${escapeHtml(a.reason)}</td>
                      <td class="num mono neg">${escapeHtml(fmtMoney(a.amount, ccy))}</td>
                    </tr>`
                  )
                  .join("")}
              </tbody>
            </table>`
          : `<p class="muted">${bi("本期无异常大额支出。", "No unusual large expenses in this period.")}</p>`
      }
    </section>`
    : "";

  return `<!DOCTYPE html>
<html lang="${isZh() ? "zh-CN" : "en"}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(ledgerTitle)} · ${escapeHtml(snapshot.periodLabel)} ${bi("财务报告", "Financial Report")}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px 16px 48px;
      background: #f5f6f8;
      color: #1f2937;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      font-size: 13px;
      line-height: 1.5;
    }
    .toolbar {
      max-width: 900px;
      margin: 0 auto 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #ffffff;
      padding: 10px 16px;
      border-radius: 10px;
      border: 1px solid #e5e7eb;
    }
    .btn-print {
      border: none;
      background: #6366f1;
      color: #fff;
      padding: 7px 14px;
      border-radius: 6px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-print:hover { background: #4f46e5; }
    .page {
      max-width: 900px;
      margin: 0 auto;
      background: #ffffff;
      border-radius: 12px;
      border: 1px solid #e5e7eb;
      padding: 32px 36px;
      box-shadow: 0 4px 18px rgba(0, 0, 0, 0.04);
    }
    .report-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 2px solid #111827;
      padding-bottom: 14px;
      margin-bottom: 22px;
    }
    .report-header h1 {
      margin: 0;
      font-size: 22px;
      font-weight: 700;
      color: #111827;
    }
    .report-meta {
      text-align: right;
      font-size: 12px;
      color: #6b7280;
    }
    .privacy-pill {
      display: inline-block;
      margin-left: 8px;
      padding: 2px 8px;
      font-size: 11px;
      font-weight: 600;
      color: #92400e;
      background: #fef3c7;
      border-radius: 999px;
      vertical-align: middle;
    }
    .section {
      margin-bottom: 26px;
      break-inside: avoid;
    }
    h2 {
      margin: 0 0 12px;
      font-size: 15px;
      font-weight: 700;
      color: #111827;
      padding-left: 10px;
      border-left: 3px solid #6366f1;
    }
    h3 {
      margin: 10px 0 8px;
      font-size: 13px;
      font-weight: 600;
      color: #374151;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 14px;
    }
    .kpi-card {
      padding: 12px 14px;
      border-radius: 8px;
      background: #f9fafb;
      border: 1px solid #e5e7eb;
      border-top: 3px solid #6366f1;
    }
    .kpi-label { font-size: 11.5px; color: #6b7280; margin-bottom: 4px; }
    .kpi-value { font-size: 17px; font-weight: 700; font-variant-numeric: tabular-nums; color: #111827; }
    .kpi-sub { font-size: 11px; color: #6b7280; margin-top: 3px; }
    .insight-list {
      margin: 0;
      padding: 10px 14px 10px 30px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      font-size: 12.5px;
      color: #334155;
    }
    .insight-list li { margin: 3px 0; }
    .chart-svg {
      width: 100%;
      height: auto;
      display: block;
      margin-bottom: 12px;
      border: 1px solid #f1f5f9;
      border-radius: 8px;
      background: #ffffff;
    }
    .grid-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 18px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
    }
    th, td {
      padding: 6px 8px;
      border-bottom: 1px solid #e5e7eb;
      text-align: left;
      vertical-align: top;
    }
    th {
      background: #f9fafb;
      color: #4b5563;
      font-weight: 600;
    }
    .num { text-align: right; white-space: nowrap; }
    .mono { font-variant-numeric: tabular-nums; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .pos { color: #059669; }
    .neg { color: #e11d48; }
    .muted { color: #6b7280; }
    .sub { font-size: 11px; color: #6b7280; }
    .bar-track {
      height: 4px;
      background: #f1f5f9;
      border-radius: 999px;
      margin-top: 3px;
      overflow: hidden;
    }
    .bar-fill { height: 100%; border-radius: 999px; }
    .bar-exp { background: #f43f5e; }
    .bar-inc { background: #10b981; }
    .bs-summary {
      display: flex;
      flex-wrap: wrap;
      gap: 18px;
      margin-bottom: 10px;
      padding: 8px 12px;
      background: #f9fafb;
      border-radius: 8px;
      font-size: 12.5px;
    }
    .badge {
      display: inline-block;
      padding: 1px 6px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 600;
      white-space: nowrap;
    }
    .badge-ok { background: #dcfce7; color: #166534; }
    .badge-warn { background: #fef3c7; color: #92400e; }
    .badge-muted { background: #f3f4f6; color: #6b7280; }
    .health-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      margin-bottom: 12px;
    }
    .health-box {
      padding: 10px 12px;
      border: 1px solid #e5e7eb;
      border-radius: 8px;
      text-align: center;
      background: #f9fafb;
    }
    .health-num { font-size: 20px; font-weight: 700; color: #111827; font-variant-numeric: tabular-nums; }
    .health-lbl { font-size: 11.5px; color: #6b7280; }
    .report-footer {
      margin-top: 24px;
      padding-top: 10px;
      border-top: 1px solid #e5e7eb;
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      color: #9ca3af;
    }
    @page { size: A4; margin: 14mm; }
    @media print {
      body { background: #fff; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .no-print { display: none !important; }
      .page { border: none; box-shadow: none; border-radius: 0; padding: 0; max-width: none; }
      .section { break-inside: avoid; }
    }
    @media (max-width: 720px) {
      .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .grid-2 { grid-template-columns: 1fr; }
      .page { padding: 20px 16px; }
    }
  </style>
</head>
<body>
  <div class="toolbar no-print">
    <div><strong>${escapeHtml(ledgerTitle)}</strong> · ${escapeHtml(snapshot.periodLabel)} ${bi("财务报告", "Financial Report")}</div>
    <button type="button" class="btn-print" onclick="window.print()">${bi("🖨️ 打印 / 另存为 PDF", "🖨️ Print / Save as PDF")}</button>
  </div>
  <main class="page">
    <header class="report-header">
      <div>
        <h1>${escapeHtml(ledgerTitle)} ${bi("财务报告", "Financial Report")}${opts.privacyMode ? `<span class="privacy-pill">${bi("隐私脱敏", "Privacy Mode")}</span>` : ""}</h1>
        <div class="muted">${bi("统计期间：", "Period: ")}${escapeHtml(snapshot.periodLabel)} (${bi("截至", "as of")} ${escapeHtml(snapshot.periodEndDate)})</div>
      </div>
      <div class="report-meta">
        <div>${bi("主币种：", "Currency: ")}${escapeHtml(ccy)}</div>
        <div>${bi("生成时间：", "Generated: ")}${escapeHtml(nowStr)}</div>
      </div>
    </header>
    ${summaryHtml}
    ${trendHtml}
    ${incomeExpenseHtml}
    ${balanceSheetHtml}
    ${merchantsHtml}
    ${healthHtml}
    <footer class="report-footer">
      <span>${bi("由 Beancount Studio 生成（纯本地离线计算）", "Generated by Beancount Studio (100% local & offline)")}</span>
      <span>${escapeHtml(snapshot.periodLabel)}</span>
    </footer>
  </main>
</body>
</html>`;
}
