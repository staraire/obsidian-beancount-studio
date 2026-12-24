import React, { useEffect, useMemo, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { App, Modal, Notice } from "obsidian";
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
  POSTER_STYLES,
  renderAnnualPosterHtml,
} from "../../exporter/posterTemplates";
import { formatMoney } from "../format";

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

const SECTION_ITEMS: Array<{ key: keyof ReportOptions; label: string; desc: string }> = [
  { key: "includeSummary", label: "财务摘要与核心 KPI", desc: "净资产、收支结余、储蓄率与自动摘要" },
  { key: "includeMonthlyTrend", label: "月度收支趋势", desc: "内联 SVG 柱状折线图与月度明细表" },
  { key: "includeIncomeExpense", label: "收支结构与标签", desc: "分类比例条、收入来源与 #tag 汇总" },
  { key: "includeBalanceSheet", label: "资产负债快照", desc: "净资产趋势图与各账户余额/对账状态" },
  { key: "includeTopMerchants", label: "Top 商户与大额支出", desc: "消费商户与单笔支出 Top 10" },
  { key: "includeHealthCheck", label: "账本健康与异常提醒", desc: "待核对项、异常大额与余额断言差异" },
];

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
  const ccy = ledger.operatingCurrency || "CNY";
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
      new Notice(`导出失败: ${(err as Error).message}`);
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
      new Notice(`导出 PDF 失败: ${(err as Error).message}`);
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
      new Notice(`导出海报 HTML 失败: ${(err as Error).message}`);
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
      new Notice(`导出高清 PNG 失败: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bcs-onboard">
      <div className="bcs-onboard-header">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <h2>导出报告与年度海报</h2>
          <div className="bcs-seg">
            <button
              type="button"
              className={`bcs-seg-btn ${tab === "report" ? "active" : ""}`}
              onClick={() => setTab("report")}
            >
              财务报告（A4 文档）
            </button>
            <button
              type="button"
              className={`bcs-seg-btn ${tab === "poster" ? "active" : ""}`}
              onClick={() => setTab("poster")}
            >
              年度消费海报（长图）
            </button>
          </div>
        </div>
        <div className="bcs-muted">
          {tab === "report" ? (
            <>
              纯本地生成单文件 HTML 或 PDF，自动归档至账本 <code>reports/{fileName}</code> / <code>reports/{pdfFileName}</code>
            </>
          ) : (
            <>
              实时预览 4 套不同叙事风格长图，支持隐私打码后一键导出至 <code>reports/{posterPngName}</code>
            </>
          )}
        </div>
      </div>

      {tab === "report" ? (
        <div className="bcs-onboard-body">
          <div className="bcs-card">
            <div className="bcs-card-header">
              <h3>统计周期</h3>
              <div className="bcs-seg">
                {(["month", "year", "all"] as PeriodMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={`bcs-seg-btn ${period === mode ? "active" : ""}`}
                    onClick={() => setPeriod(mode)}
                  >
                    {mode === "month" ? "按月" : mode === "year" ? "按年" : "全部"}
                  </button>
                ))}
              </div>
            </div>

            <div className="bcs-rule-row">
              <span className="bcs-muted">目标周期：{snapshot.periodLabel}</span>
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
                      {y} 年
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="bcs-export-preview-strip">
              <div>
                <div className="bcs-kpi-label">净资产</div>
                <div className="bcs-mono"><strong>{formatMoney(snapshot.netWorth, ccy)}</strong></div>
              </div>
              <div>
                <div className="bcs-kpi-label">期间收入</div>
                <div className="bcs-mono bcs-pos"><strong>{formatMoney(snapshot.income, ccy)}</strong></div>
              </div>
              <div>
                <div className="bcs-kpi-label">期间支出</div>
                <div className="bcs-mono bcs-neg"><strong>{formatMoney(snapshot.expense, ccy)}</strong></div>
              </div>
              <div>
                <div className="bcs-kpi-label">储蓄率</div>
                <div className="bcs-mono"><strong>{(snapshot.savingsRate * 100).toFixed(1)}%</strong></div>
              </div>
            </div>
          </div>

          <div className="bcs-card">
            <div className="bcs-card-header">
              <h3>报告模块</h3>
            </div>
            <div className="bcs-export-checks">
              {SECTION_ITEMS.map((item) => (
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
                  <strong>隐私脱敏模式</strong>（隐藏银行卡尾号与单笔交易说明，适合分享）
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
                  <strong>统计年份</strong>
                  <select
                    className="bcs-select"
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(Number(e.target.value))}
                  >
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y} 年
                      </option>
                    ))}
                  </select>
                </div>
                {posterMetrics && (
                  <div className="bcs-export-preview-strip" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
                    <div>
                      <div className="bcs-kpi-label">总支出</div>
                      <div className="bcs-mono bcs-neg"><strong>{formatMoney(posterMetrics.totalExpense, ccy)}</strong></div>
                    </div>
                    <div>
                      <div className="bcs-kpi-label">消费笔数</div>
                      <div className="bcs-mono"><strong>{posterMetrics.txCount} 笔</strong></div>
                    </div>
                    <div>
                      <div className="bcs-kpi-label">活跃天数</div>
                      <div className="bcs-mono"><strong>{posterMetrics.activeDays} 天</strong></div>
                    </div>
                    <div>
                      <div className="bcs-kpi-label">储蓄率</div>
                      <div className="bcs-mono bcs-pos"><strong>{(posterMetrics.savingsRate * 100).toFixed(1)}%</strong></div>
                    </div>
                  </div>
                )}
              </div>

              <div className="bcs-card">
                <div className="bcs-card-header">
                  <h3>选择风格（4 套独立叙事）</h3>
                </div>
                <div className="bcs-poster-style-grid">
                  {POSTER_STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      className={`bcs-poster-style-card ${posterStyle === st.id ? "active" : ""}`}
                      onClick={() => setPosterStyle(st.id)}
                    >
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
                      <strong>隐私打码模式</strong>（隐藏金额，保留比例与图形）
                    </span>
                  </label>
                </div>
              </div>
            </div>

            <div className="bcs-poster-preview-pane">
              <div className="bcs-poster-preview-head">
                <strong>实时预览 · {POSTER_STYLES.find((s) => s.id === posterStyle)?.name}</strong>
                <span className="bcs-muted">可在下方滚动查看完整海报</span>
              </div>
              {posterPreview && (
                <iframe
                  className="bcs-poster-preview-iframe"
                  title="海报实时预览"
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
          取消
        </button>
        {tab === "report" ? (
          <div className="bcs-btn-group">
            <button
              type="button"
              className="bcs-btn"
              disabled={busy}
              onClick={() => void handleSaveHtml()}
            >
              {busy ? "处理中…" : "导出 HTML"}
            </button>
            <button
              type="button"
              className="bcs-btn bcs-btn-primary"
              disabled={busy}
              onClick={() => void handleExportPdf()}
            >
              {busy ? "正在生成 PDF…" : "导出 PDF"}
            </button>
          </div>
        ) : (
          <div className="bcs-btn-group">
            <button
              type="button"
              className="bcs-btn"
              disabled={busy}
              onClick={() => void handleSavePosterHtml()}
            >
              {busy ? "处理中…" : "导出海报 HTML"}
            </button>
            <button
              type="button"
              className="bcs-btn bcs-btn-primary"
              disabled={busy}
              onClick={() => void handleExportPosterPng()}
            >
              {busy ? "正在生成 PNG…" : "导出高清 PNG"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
