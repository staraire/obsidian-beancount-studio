import React, { useMemo, useState } from "react";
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
  onClose: () => void;
}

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
  onSaveHtml,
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
  const [busy, setBusy] = useState(false);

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

  const fileName = useMemo(
    () => buildReportFileName(snapshot.periodLabel, "html"),
    [snapshot.periodLabel]
  );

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

  const handlePrintPdf = () => {
    const html = generateHtmlReport(ledger, snapshot, options);
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";

    const cleanup = () => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    };

    iframe.onload = () => {
      try {
        const win = iframe.contentWindow;
        if (!win) {
          cleanup();
          new Notice("无法打开打印窗口，请改用「保存 HTML 并打开」后打印为 PDF");
          return;
        }
        win.addEventListener("afterprint", cleanup, { once: true });
        win.focus();
        win.print();
        window.setTimeout(cleanup, 60000);
      } catch (err) {
        cleanup();
        new Notice(`打印失败: ${(err as Error).message}`);
      }
    };

    iframe.srcdoc = html;
    document.body.appendChild(iframe);
  };

  return (
    <div className="bcs-onboard">
      <div className="bcs-onboard-header">
        <h2>导出财务报告（HTML / PDF）</h2>
        <div className="bcs-muted">
          纯本地生成单文件 HTML（含 SVG 图表与 A4 打印样式），归档至账本 <code>reports/{fileName}</code>
        </div>
      </div>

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
              <div className="bcs-mono"><strong>{snapshot.savingsRate.toFixed(1)}%</strong></div>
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

      <div className="bcs-onboard-footer">
        <button type="button" className="bcs-btn" onClick={onClose}>
          取消
        </button>
        <div className="bcs-btn-group">
          <button
            type="button"
            className="bcs-btn"
            disabled={busy}
            onClick={() => void handleSaveHtml()}
          >
            {busy ? "正在保存…" : "保存 HTML 并打开"}
          </button>
          <button
            type="button"
            className="bcs-btn bcs-btn-primary"
            disabled={busy}
            onClick={handlePrintPdf}
          >
            直接打印 / 导出 PDF
          </button>
        </div>
      </div>
    </div>
  );
};
