import React, { useEffect, useMemo, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { App, Modal, Notice, Platform } from "obsidian";
import type { LedgerData } from "../../types";
import {
  computeAnalytics,
  type FilterState,
  type PeriodMode,
} from "../../analytics/metrics";
import {
  buildReportFileName,
  DEFAULT_REPORT_OPTIONS,
  generateHtmlReport,
  type ReportOptions,
} from "../../exporter/reportGenerator";
import {
  computePosterMetrics,
  type PosterStyleId,
} from "../../exporter/posterAnalytics";
import {
  getPosterStyles,
  renderAnnualPosterHtml,
} from "../../exporter/posterTemplates";
import { JOURNAL_ASSETS } from "../../exporter/posterJournalAssets";
import { formatMoney } from "../format";
import { bi, fallbackCurrency } from "../../i18n";
import { applyModalTheme } from "../themes";

export interface ExportReportModalOptions {
  ledger: LedgerData;
  baseFilter: Omit<FilterState, "period" | "selectedYear" | "selectedMonth">;
  initialPeriod: {
    period: PeriodMode;
    selectedYear: number;
    selectedMonth: string;
  };
  onSaveHtml: (html: string, fileName: string) => Promise<string>;
  onExportPdf: (html: string, pdfFileName: string) => Promise<string>;
  onExportPosterPng: (
    html: string,
    pngFileName: string,
    width: number,
    estimatedHeight: number
  ) => Promise<string>;
}

export class ExportReportModal extends Modal {
  private opts: ExportReportModalOptions;
  private root: Root | null = null;

  constructor(app: App, opts: ExportReportModalOptions) {
    super(app);
    this.opts = opts;
  }

  private blockBackdropClick = (e: Event): void => {
    if ((e.target as HTMLElement | null)?.classList?.contains("modal-bg")) {
      e.stopPropagation();
      e.stopImmediatePropagation();
      e.preventDefault();
    }
  };

  onOpen(): void {
    const { contentEl, modalEl } = this;
    this.containerEl.addEventListener("click", this.blockBackdropClick, true);
    this.containerEl.addEventListener("mousedown", this.blockBackdropClick, true);
    modalEl.addClass("bcs-export-modal");
    applyModalTheme(modalEl);
    contentEl.empty();

    this.root = createRoot(contentEl);
    this.root.render(
      React.createElement(ExportReportContent, {
        ...this.opts,
        modalEl,
        onClose: () => this.close(),
      })
    );
  }

  onClose(): void {
    this.containerEl.removeEventListener("click", this.blockBackdropClick, true);
    this.containerEl.removeEventListener("mousedown", this.blockBackdropClick, true);
    if (this.root) {
      this.root.unmount();
      this.root = null;
    }
    this.contentEl.empty();
  }
}

interface ContentProps extends ExportReportModalOptions {
  modalEl: HTMLElement;
  onClose: () => void;
}

type ExportTab = "report" | "poster";

function getSectionItems(): Array<{ key: keyof ReportOptions; label: string; desc: string }> {
  return [
    {
      key: "includeSummary",
      label: bi("财务摘要与核心 KPI", "Executive Summary & KPIs"),
      desc: bi("净资产、收支结余、储蓄率与自动摘要", "Net worth, income, expenses, savings rate & highlights"),
    },
    {
      key: "includeMonthlyTrend",
      label: bi("月度收支趋势", "Monthly Cash Flow"),
      desc: bi("内联 SVG 柱状折线图与月度明细表", "Inline SVG chart & monthly breakdown table"),
    },
    {
      key: "includeIncomeExpense",
      label: bi("收支结构与标签", "Income, Expenses & Tags"),
      desc: bi("分类比例条、收入来源与 #tag 汇总", "Category share bars, income sources & #tag totals"),
    },
    {
      key: "includeBalanceSheet",
      label: bi("资产负债快照", "Balance Sheet Snapshot"),
      desc: bi("净资产趋势图与各账户余额/对账状态", "Net worth trend chart & account balances"),
    },
    {
      key: "includeTopMerchants",
      label: bi("Top 商户与大额支出", "Top Merchants & Expenses"),
      desc: bi("消费商户与单笔支出 Top 10", "Top 10 merchants & largest single expenses"),
    },
    {
      key: "includeHealthCheck",
      label: bi("账本健康与异常提醒", "Ledger Health & Alerts"),
      desc: bi("待核对项、异常大额与余额断言差异", "Review items, anomalies & balance assertion diffs"),
    },
  ];
}

const ExportReportContent: React.FC<ContentProps> = ({
  ledger,
  baseFilter,
  initialPeriod,
  modalEl,
  onSaveHtml,
  onExportPdf,
  onExportPosterPng,
  onClose,
}) => {
  const ccy = ledger.operatingCurrency || fallbackCurrency();
  const monthOptions = useMemo(() => {
    if (ledger.availableMonths.length > 0) return ledger.availableMonths;
    return [initialPeriod.selectedMonth];
  }, [ledger.availableMonths, initialPeriod.selectedMonth]);
  const yearOptions = useMemo(() => {
    if (ledger.availableYears.length > 0) return ledger.availableYears;
    return [initialPeriod.selectedYear];
  }, [ledger.availableYears, initialPeriod.selectedYear]);

  const [tab, setTab] = useState<ExportTab>("report");
  const [period, setPeriod] = useState<PeriodMode>(initialPeriod.period);
  const [selectedYear, setSelectedYear] = useState<number>(
    yearOptions.includes(initialPeriod.selectedYear)
      ? initialPeriod.selectedYear
      : yearOptions[0]
  );
  const [selectedMonth, setSelectedMonth] = useState<string>(
    monthOptions.includes(initialPeriod.selectedMonth)
      ? initialPeriod.selectedMonth
      : monthOptions[0]
  );
  const [options, setOptions] = useState<ReportOptions>(DEFAULT_REPORT_OPTIONS);
  const [posterStyle, setPosterStyle] = useState<PosterStyleId>("editorial");
  const [posterPrivacy, setPosterPrivacy] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (tab === "poster") {
      modalEl.addClass("is-poster");
    } else {
      modalEl.removeClass("is-poster");
    }
  }, [tab, modalEl]);

  const snapshot = useMemo(
    () =>
      computeAnalytics(ledger, {
        ...baseFilter,
        period,
        selectedYear,
        selectedMonth,
      }),
    [ledger, baseFilter, period, selectedYear, selectedMonth]
  );

  const posterMetrics = useMemo(
    () =>
      tab === "poster"
        ? computePosterMetrics(ledger, selectedYear, baseFilter.accountAliases)
        : null,
    [tab, ledger, selectedYear, baseFilter.accountAliases]
  );

  const posterPreview = useMemo(() => {
    if (!posterMetrics) return null;
    return renderAnnualPosterHtml(posterStyle, posterMetrics, {
      privacyMode: posterPrivacy,
      exportMode: false,
    });
  }, [posterMetrics, posterStyle, posterPrivacy]);

  const fileName = useMemo(
    () => buildReportFileName(snapshot.periodLabel, "html"),
    [snapshot.periodLabel]
  );
  const pdfFileName = useMemo(
    () => buildReportFileName(snapshot.periodLabel, "pdf"),
    [snapshot.periodLabel]
  );
  const posterHtmlName = `${selectedYear}-poster-${posterStyle}.html`;
  const posterPngName = `${selectedYear}-poster-${posterStyle}.png`;

  const toggle = (key: keyof ReportOptions) => {
    setOptions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSaveHtml = async () => {
    setBusy(true);
    try {
      const html = generateHtmlReport(ledger, snapshot, options);
      await onSaveHtml(html, fileName);
      onClose();
    } catch (err) {
      new Notice(bi(`导出失败: ${(err as Error).message}`, `Export failed: ${(err as Error).message}`));
    } finally {
      setBusy(false);
    }
  };

  const handleExportPdf = async () => {
    setBusy(true);
    try {
      const html = generateHtmlReport(ledger, snapshot, options);
      await onExportPdf(html, pdfFileName);
      onClose();
    } catch (err) {
      new Notice(bi(`导出 PDF 失败: ${(err as Error).message}`, `PDF export failed: ${(err as Error).message}`));
    } finally {
      setBusy(false);
    }
  };

  const handleSavePosterHtml = async () => {
    if (!posterMetrics) return;
    setBusy(true);
    try {
      const rendered = renderAnnualPosterHtml(posterStyle, posterMetrics, {
        privacyMode: posterPrivacy,
        exportMode: false,
      });
      await onSaveHtml(rendered.html, posterHtmlName);
      onClose();
    } catch (err) {
      new Notice(bi(`导出海报 HTML 失败: ${(err as Error).message}`, `Poster HTML export failed: ${(err as Error).message}`));
    } finally {
      setBusy(false);
    }
  };

  const handleExportPosterPng = async () => {
    if (!posterMetrics) return;
    setBusy(true);
    try {
      const rendered = renderAnnualPosterHtml(posterStyle, posterMetrics, {
        privacyMode: posterPrivacy,
        exportMode: true,
      });
      await onExportPosterPng(
        rendered.html,
        posterPngName,
        rendered.width,
        rendered.estimatedHeight
      );
      onClose();
    } catch (err) {
      new Notice(bi(`导出高清 PNG 失败: ${(err as Error).message}`, `PNG export failed: ${(err as Error).message}`));
    } finally {
      setBusy(false);
    }
  };

  const posterStyles = getPosterStyles();

  return (
    <div className="bcs-onboard">
      <div className="bcs-onboard-header">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <h2>{bi("导出报告与年度海报", "Export Report & Annual Poster")}</h2>
          <div className="bcs-seg">
            <button
              type="button"
              className={`bcs-seg-btn ${tab === "report" ? "active" : ""}`}
              onClick={() => setTab("report")}
            >
              {bi("财务报告（A4 文档）", "Financial Report (A4)")}
            </button>
            <button
              type="button"
              className={`bcs-seg-btn ${tab === "poster" ? "active" : ""}`}
              onClick={() => setTab("poster")}
            >
              {bi("年度消费海报（长图）", "Annual Poster")}
            </button>
          </div>
        </div>
        <div className="bcs-muted">
          {tab === "report" ? (
            Platform.isDesktopApp ? (
              <>
                {bi("纯本地生成单文件 HTML 或 PDF，自动归档至账本", "Generated locally and saved to")}{" "}
                <code>reports/{fileName}</code> / <code>reports/{pdfFileName}</code>
              </>
            ) : (
              <>
                {bi("纯本地生成单文件 HTML，自动归档至账本", "Generated locally and saved to")}{" "}
                <code>reports/{fileName}</code>
              </>
            )
          ) : (
            <>
              {bi("实时预览 4 套不同叙事风格长图，支持隐私打码后一键导出至", "Live-preview 4 distinct visual styles and export to")}{" "}
              <code>reports/{posterPngName}</code>
            </>
          )}
        </div>
      </div>

      {tab === "report" ? (
        <div className="bcs-onboard-body">
          <div className="bcs-card">
            <div className="bcs-card-header">
              <h3>{bi("统计周期", "Period")}</h3>
              <div className="bcs-seg">
                {(["month", "year", "all"] as PeriodMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={`bcs-seg-btn ${period === mode ? "active" : ""}`}
                    onClick={() => setPeriod(mode)}
                  >
                    {mode === "month" ? bi("按月", "Month") : mode === "year" ? bi("按年", "Year") : bi("全部", "All")}
                  </button>
                ))}
              </div>
            </div>

            <div className="bcs-rule-row">
              <span className="bcs-muted">{bi("目标周期：", "Selected: ")}{snapshot.periodLabel}</span>
              {period === "month" && (
                <select
                  className="bcs-select"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                >
                  {monthOptions.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              )}
              {period === "year" && (
                <select
                  className="bcs-select"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {bi(`${y} 年`, String(y))}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="bcs-export-preview-strip">
              <div>
                <div className="bcs-kpi-label">{bi("净资产", "Net Worth")}</div>
                <div className="bcs-mono"><strong>{formatMoney(snapshot.netWorth, ccy)}</strong></div>
              </div>
              <div>
                <div className="bcs-kpi-label">{bi("期间收入", "Income")}</div>
                <div className="bcs-mono bcs-pos"><strong>{formatMoney(snapshot.income, ccy)}</strong></div>
              </div>
              <div>
                <div className="bcs-kpi-label">{bi("期间支出", "Expenses")}</div>
                <div className="bcs-mono bcs-neg"><strong>{formatMoney(snapshot.expense, ccy)}</strong></div>
              </div>
              <div>
                <div className="bcs-kpi-label">{bi("储蓄率", "Savings Rate")}</div>
                <div className="bcs-mono"><strong>{(snapshot.savingsRate * 100).toFixed(1)}%</strong></div>
              </div>
            </div>
          </div>

          <div className="bcs-card">
            <div className="bcs-card-header">
              <h3>{bi("报告模块", "Sections")}</h3>
            </div>
            <div className="bcs-export-checks">
              {getSectionItems().map((item) => (
                <label key={item.key} className="bcs-export-check-item">
                  <input
                    type="checkbox"
                    checked={Boolean(options[item.key])}
                    onChange={() => toggle(item.key)}
                  />
                  <span>
                    <strong>{item.label}</strong>
                    <div className="bcs-muted" style={{ fontSize: 12 }}>
                      {item.desc}
                    </div>
                  </span>
                </label>
              ))}
            </div>
            <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--background-modifier-border)" }}>
              <label className="bcs-inline-check">
                <input
                  type="checkbox"
                  checked={options.privacyMode}
                  onChange={() => toggle("privacyMode")}
                />
                <span>
                  <strong>{bi("隐私脱敏模式", "Privacy Mode")}</strong>
                  {bi("（隐藏银行卡尾号与单笔交易说明，适合分享）", " (hide card digits & transaction notes for sharing)")}
                </span>
              </label>
            </div>
          </div>
        </div>
      ) : (
        <div className="bcs-onboard-body">
          <div className="bcs-poster-layout">
            <div className="bcs-poster-controls">
              <div className="bcs-card">
                <div className="bcs-rule-row">
                  <strong>{bi("统计年份", "Year")}</strong>
                  <select
                    className="bcs-select"
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(Number(e.target.value))}
                  >
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {bi(`${y} 年`, String(y))}
                      </option>
                    ))}
                  </select>
                </div>
                {posterMetrics && (
                  <div className="bcs-export-preview-strip" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
                    <div>
                      <div className="bcs-kpi-label">{bi("总支出", "Total Spent")}</div>
                      <div className="bcs-mono bcs-neg"><strong>{formatMoney(posterMetrics.totalExpense, ccy)}</strong></div>
                    </div>
                    <div>
                      <div className="bcs-kpi-label">{bi("消费笔数", "Transactions")}</div>
                      <div className="bcs-mono"><strong>{bi(`${posterMetrics.txCount} 笔`, `${posterMetrics.txCount}`)}</strong></div>
                    </div>
                    <div>
                      <div className="bcs-kpi-label">{bi("活跃天数", "Active Days")}</div>
                      <div className="bcs-mono"><strong>{bi(`${posterMetrics.activeDays} 天`, `${posterMetrics.activeDays}d`)}</strong></div>
                    </div>
                    <div>
                      <div className="bcs-kpi-label">{bi("储蓄率", "Savings Rate")}</div>
                      <div className="bcs-mono bcs-pos"><strong>{(posterMetrics.savingsRate * 100).toFixed(1)}%</strong></div>
                    </div>
                  </div>
                )}
              </div>

              <div className="bcs-card">
                <div className="bcs-card-header">
                  <h3>{bi("选择风格（4 套独立叙事）", "Style (4 Distinct Layouts)")}</h3>
                </div>
                <div className="bcs-poster-style-grid">
                  {posterStyles.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      className={`bcs-poster-style-card ${posterStyle === st.id ? "active" : ""}`}
                      onClick={() => setPosterStyle(st.id)}
                    >
                      {st.id === "bento" && (
                        <div className="bcs-poster-card-thumb" aria-hidden="true">
                          <img src={JOURNAL_ASSETS.cover.src} alt="" />
                        </div>
                      )}
                      <div className="bcs-poster-swatches">
                        {st.previewColors.map((col, idx) => (
                          <span
                            key={idx}
                            className="bcs-poster-swatch"
                            style={{ background: col }}
                          />
                        ))}
                      </div>
                      <strong style={{ fontSize: 13 }}>{st.name}</strong>
                      <span className="bcs-muted" style={{ fontSize: 11 }}>{st.subtitle}</span>
                      <span className="bcs-muted" style={{ fontSize: 11, lineHeight: 1.35 }}>
                        {st.description}
                      </span>
                    </button>
                  ))}
                </div>
                <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--background-modifier-border)" }}>
                  <label className="bcs-inline-check">
                    <input
                      type="checkbox"
                      checked={posterPrivacy}
                      onChange={(e) => setPosterPrivacy(e.target.checked)}
                    />
                    <span>
                      <strong>{bi("隐私打码模式", "Privacy Mask")}</strong>
                      {bi("（隐藏金额，保留比例与图形）", " (hide amounts, keep ratios & charts)")}
                    </span>
                  </label>
                </div>
              </div>
            </div>

            <div className="bcs-poster-preview-pane">
              <div className="bcs-poster-preview-head">
                <strong>
                  {bi("实时预览", "Preview")} · {posterStyles.find((s) => s.id === posterStyle)?.name}
                </strong>
                <span className="bcs-muted">{bi("可在下方滚动查看完整海报", "Scroll below to preview full poster")}</span>
              </div>
              {posterPreview && (
                <iframe
                  className="bcs-poster-preview-iframe"
                  title={bi("海报实时预览", "Poster Live Preview")}
                  srcDoc={posterPreview.html}
                  sandbox="allow-same-origin"
                />
              )}
            </div>
          </div>
        </div>
      )}

      <div className="bcs-onboard-footer">
        <button type="button" className="bcs-btn" onClick={onClose}>
          {bi("取消", "Cancel")}
        </button>
        {tab === "report" ? (
          <div className="bcs-btn-group">
            <button
              type="button"
              className={Platform.isDesktopApp ? "bcs-btn" : "bcs-btn bcs-btn-primary"}
              disabled={busy}
              onClick={() => void handleSaveHtml()}
            >
              {busy ? bi("处理中…", "Working…") : bi("导出 HTML", "Export HTML")}
            </button>
            {Platform.isDesktopApp && (
              <button
                type="button"
                className="bcs-btn bcs-btn-primary"
                disabled={busy}
                onClick={() => void handleExportPdf()}
              >
                {busy ? bi("正在生成 PDF…", "Rendering PDF…") : bi("导出 PDF", "Export PDF")}
              </button>
            )}
          </div>
        ) : (
          <div className="bcs-btn-group">
            <button
              type="button"
              className="bcs-btn"
              disabled={busy}
              onClick={() => void handleSavePosterHtml()}
            >
              {busy ? bi("处理中…", "Working…") : bi("导出海报 HTML", "Export HTML")}
            </button>
            <button
              type="button"
              className="bcs-btn bcs-btn-primary"
              disabled={busy}
              onClick={() => void handleExportPosterPng()}
            >
              {busy ? bi("正在生成 PNG…", "Rendering PNG…") : bi("导出高清 PNG", "Export PNG (2x)")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
