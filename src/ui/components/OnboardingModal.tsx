import React, { useMemo, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { App, Modal, TFile, TFolder } from "obsidian";
import {
  normalizeMainFilePath,
  type ScaffoldPeriod,
} from "../../scaffold/ledgerTemplate";
import { FolderPathInput } from "./FolderPathInput";
import { bi, fallbackCurrency } from "../../i18n";
import { applyModalTheme } from "../themes";

export type OnboardingMode = "demo" | "empty" | "existing";
export type OnboardingContext = "welcome" | "add";

export interface OnboardingSubmitParams {
  mode: OnboardingMode;
  ledgerName: string;
  folderPath: string;
  existingMainFile: string;
  period: ScaffoldPeriod;
  currency: string;
  entryFilePattern: string;
}

export interface OnboardingResult {
  ok: boolean;
  mainFile?: string;
  createdFiles?: string[];
  accountCount?: number;
  txCount?: number;
  error?: string;
}

interface OnboardingModalOptions {
  context?: OnboardingContext;
  defaultCurrency: string;
  vaultBeanFiles: string[];
  onSubmit: (params: OnboardingSubmitParams) => Promise<OnboardingResult>;
  onCompleted?: () => void;
  onEnterDashboard?: () => void;
  onCloseModal?: () => void;
}

export class OnboardingModal extends Modal {
  private opts: OnboardingModalOptions;
  private root: Root | null = null;

  constructor(app: App, opts: OnboardingModalOptions) {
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
    modalEl.addClass("bcs-onboard-modal");
    applyModalTheme(modalEl);
    contentEl.empty();

    this.root = createRoot(contentEl);
    this.root.render(
      React.createElement(OnboardingWizard, {
        ...this.opts,
        app: this.app,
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
    this.opts.onCloseModal?.();
  }
}

interface WizardProps extends OnboardingModalOptions {
  app: App;
  onClose: () => void;
}

const CURRENCY_PRESETS = ["CNY", "USD", "HKD", "EUR", "JPY", "GBP", "SGD", "TWD"];
const INVALID_CHARS_RE = /[:*?"<>|]/;

function suggestAvailableFolder(app: App, base: string): string {
  const existing = app.vault.getAbstractFileByPath(base);
  if (!existing || (existing instanceof TFolder && existing.children.length === 0)) {
    return base;
  }
  for (let i = 2; i <= 20; i++) {
    const candidate = `${base}${i}`;
    const found = app.vault.getAbstractFileByPath(candidate);
    if (!found || (found instanceof TFolder && found.children.length === 0)) {
      return candidate;
    }
  }
  return `${base}-${Date.now().toString().slice(-4)}`;
}

const OnboardingWizard: React.FC<WizardProps> = ({
  app,
  context = "welcome",
  defaultCurrency,
  vaultBeanFiles,
  onSubmit,
  onCompleted,
  onEnterDashboard,
  onClose,
}) => {
  const currentYear = String(new Date().getFullYear());
  const currentMonth = String(new Date().getMonth() + 1).padStart(2, "0");

  const [step, setStep] = useState<1 | 2>(1);
  const [mode, setMode] = useState<OnboardingMode>(
    context === "add" ? "empty" : "demo"
  );
  const [folderPath, setFolderPath] = useState(() =>
    suggestAvailableFolder(app, context === "add" ? "Finances/Ledger" : "Finances/Demo")
  );
  const [ledgerName, setLedgerName] = useState(
    context === "add" ? bi("新账本", "New Ledger") : bi("示例账本 (Demo)", "Demo Ledger")
  );
  const [period, setPeriod] = useState<ScaffoldPeriod>("monthly");
  const [currency, setCurrency] = useState(defaultCurrency || fallbackCurrency());
  const [existingMainFile, setExistingMainFile] = useState(
    vaultBeanFiles[0] || ""
  );
  const [existingEntryPattern, setExistingEntryPattern] = useState(
    "bills/{YYYY}/{YYYY}{MM}.bean"
  );
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<OnboardingResult | null>(null);

  const handleSelectMode = (next: OnboardingMode) => {
    setMode(next);
    setSubmitError(null);
    if (next === "demo") {
      setFolderPath(suggestAvailableFolder(app, "Finances/Demo"));
      setLedgerName(bi("示例账本 (Demo)", "Demo Ledger"));
    } else if (next === "empty") {
      setFolderPath(suggestAvailableFolder(app, "Finances/Ledger"));
      setLedgerName(context === "add" ? bi("新账本", "New Ledger") : bi("我的账本", "My Ledger"));
    } else {
      setLedgerName(bi("已有账本", "Existing Ledger"));
    }
  };

  const normalizedFolder = useMemo(() => {
    return folderPath.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  }, [folderPath]);

  const pathValidationError = useMemo(() => {
    if (mode === "existing") {
      const trimmed = existingMainFile.trim();
      if (!trimmed) {
        return bi("请选择或输入已有的 .bean / .beancount 文件路径", "Please select or enter an existing .bean / .beancount path");
      }
      const norm = normalizeMainFilePath(trimmed);
      const found = app.vault.getAbstractFileByPath(norm);
      if (!found || !(found instanceof TFile)) {
        return bi(`未在 Vault 中找到文件：${norm}`, `File not found in vault: ${norm}`);
      }
      return "";
    }

    if (!normalizedFolder || normalizedFolder === ".") {
      return bi("请输入账本文件夹路径（例如 Finances/Ledger），不要留空或指向根目录", "Enter a folder path (e.g. Finances/Ledger); avoid vault root");
    }
    if (INVALID_CHARS_RE.test(normalizedFolder)) {
      return bi('路径包含非法字符（: * ? " < > |）', 'Path contains invalid characters (: * ? " < > |)');
    }
    if (normalizedFolder.split("/").some((seg) => seg === ".." || !seg.trim())) {
      return bi("路径不能包含 .. 或空白目录段", "Path cannot contain .. or empty segments");
    }
    const existing = app.vault.getAbstractFileByPath(normalizedFolder);
    if (existing instanceof TFile) {
      return bi("该路径已存在同名文件，请换一个目录名", "A file already exists at that path; pick another folder name");
    }
    if (existing instanceof TFolder && existing.children.length > 0) {
      return bi(
        `目录 "${normalizedFolder}" 已存在且非空，请换一个目录名（如需连接请选择「连接已有账本」）`,
        `Folder "${normalizedFolder}" already exists and is not empty (use Connect Existing Ledger instead)`
      );
    }
    return "";
  }, [app, mode, normalizedFolder, existingMainFile]);

  const isPathValid = !pathValidationError;
  const previewFolder = normalizedFolder || "Finances";

  const layoutBadge =
    period === "monthly"
      ? "MONTHLY LAYOUT"
      : period === "yearly"
        ? "YEARLY LAYOUT"
        : "SINGLE FILE";

  const handleConfirm = async () => {
    if (busy || !isPathValid) return;
    setSubmitError(null);

    setBusy(true);
    try {
      const res = await onSubmit({
        mode,
        ledgerName:
          ledgerName.trim() ||
          (mode === "demo" ? bi("示例账本 (Demo)", "Demo Ledger") : bi("我的账本", "My Ledger")),
        folderPath: normalizedFolder,
        existingMainFile: existingMainFile.trim(),
        period,
        currency: (currency.trim() || fallbackCurrency()).toUpperCase(),
        entryFilePattern: existingEntryPattern.trim(),
      });
      if (!res.ok) {
        setSubmitError(res.error || bi("初始化失败，请检查路径后重试", "Setup failed; please check the path and try again"));
        return;
      }
      setResult(res);
      onCompleted?.();
      setStep(2);
    } catch (err) {
      setSubmitError((err as Error).message || String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleEnterDashboard = () => {
    onEnterDashboard?.();
    onClose();
  };

  const handleCardKeyDown = (
    e: React.KeyboardEvent<HTMLDivElement>,
    next: OnboardingMode
  ) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleSelectMode(next);
    }
  };

  return (
    <div className="bcs-onboard-inner">
      <div className="bcs-onboard-header">
        <h2>{context === "add" ? bi("添加账本", "Add Ledger") : bi("欢迎使用 Beancount Studio", "Welcome to Beancount Studio")}</h2>
        <p className="bcs-onboard-sub">
          {step === 1
            ? bi(
                "纯 TypeScript 本地解析 · 零 Python 依赖 · 桌面与移动端通用",
                "Pure TypeScript local parser · Zero Python required · Desktop & Mobile"
              )
            : bi(
                "账本已添加并切换为当前视图，可以立即开始使用。",
                "Your ledger has been added and activated."
              )}
        </p>
      </div>

      {step === 1 && (
        <div className="bcs-onboard-body">
          <div className="bcs-mode-grid">
            <div
              role="button"
              tabIndex={0}
              className={`bcs-mode-card ${mode === "demo" ? "selected" : ""}`}
              onClick={() => handleSelectMode("demo")}
              onKeyDown={(e) => handleCardKeyDown(e, "demo")}
            >
              <div className="bcs-mode-card-top">
                <span className="bcs-mode-icon">📊</span>
                <span className="bcs-mode-title">{bi("体验示例账本", "Try Demo Ledger")}</span>
                <span className="bcs-mode-pill">{bi("推荐", "Recommended")}</span>
              </div>
              <div className="bcs-mode-desc">
                {bi("生成全年 12 个月虚拟流水与对账数据，立即体验全部看板。", "Generate 12 months of sample transactions to explore every view.")}
              </div>
            </div>

            <div
              role="button"
              tabIndex={0}
              className={`bcs-mode-card ${mode === "empty" ? "selected" : ""}`}
              onClick={() => handleSelectMode("empty")}
              onKeyDown={(e) => handleCardKeyDown(e, "empty")}
            >
              <div className="bcs-mode-card-top">
                <span className="bcs-mode-icon">✨</span>
                <span className="bcs-mode-title">{bi("创建空白账本", "Create Blank Ledger")}</span>
              </div>
              <div className="bcs-mode-desc">
                {bi("生成五类账户与标准目录结构，从 ¥0.00 开始记录真实账目。", "Scaffold standard 5-type accounts and start fresh from 0.00.")}
              </div>
            </div>

            <div
              role="button"
              tabIndex={0}
              className={`bcs-mode-card ${mode === "existing" ? "selected" : ""}`}
              onClick={() => handleSelectMode("existing")}
              onKeyDown={(e) => handleCardKeyDown(e, "existing")}
            >
              <div className="bcs-mode-card-top">
                <span className="bcs-mode-icon">📂</span>
                <span className="bcs-mode-title">{bi("连接已有账本", "Connect Existing")}</span>
                {vaultBeanFiles.length > 0 && (
                  <span className="bcs-mode-pill bcs-mode-pill-muted">
                    {bi(`${vaultBeanFiles.length} 个账本`, `${vaultBeanFiles.length} found`)}
                  </span>
                )}
              </div>
              <div className="bcs-mode-desc">
                {bi("直接连接 Vault 中已有的 main.bean 账本入口，不改动原文件。", "Attach an existing main.bean file without modifying it.")}
              </div>
            </div>
          </div>

          {(mode === "demo" || mode === "empty") && (
            <>
              <div className="bcs-config-card">
                <div className="bcs-config-row">
                  <div>
                    <div className="bcs-config-label">{bi("账本显示名称", "Display name")}</div>
                    <div className="bcs-config-desc">
                      {bi("显示在看板左上角账本切换菜单中", "Shown in the ledger switcher menu")}
                    </div>
                  </div>
                  <input
                    className="bcs-input"
                    type="text"
                    value={ledgerName}
                    onChange={(e) => setLedgerName(e.target.value)}
                    placeholder={bi("例如：个人主账本", "e.g. Personal Ledger")}
                  />
                </div>

                <div className="bcs-config-row">
                  <div>
                    <div className="bcs-config-label">{bi("账本文件夹路径", "Ledger folder path")}</div>
                    <div className="bcs-config-desc">
                      {bi("相对于 Vault 根目录，所有财务文件存放在此目录内", "Relative to vault root; all ledger files live here")}
                    </div>
                  </div>
                  <div className="bcs-config-control">
                    <FolderPathInput
                      app={app}
                      value={folderPath}
                      onChange={(next) => {
                        setFolderPath(next);
                        setSubmitError(null);
                      }}
                      defaultSubfolder={mode === "demo" ? "Demo" : "Ledger"}
                      placeholder={bi("输入或选择目录，如 Finances/Ledger", "Enter or select folder, e.g. Finances/Ledger")}
                      invalid={!isPathValid}
                    />
                    {pathValidationError && (
                      <div className="bcs-validation-error">
                        {pathValidationError}
                      </div>
                    )}
                  </div>
                </div>

                <div className="bcs-config-row">
                  <div>
                    <div className="bcs-config-label">{bi("记账文件拆分周期", "File organization")}</div>
                    <div className="bcs-config-desc">
                      {bi("决定交易文件在目录内的组织方式", "How transaction files are split inside the ledger folder")}
                    </div>
                  </div>
                  <select
                    className="bcs-select"
                    value={period}
                    onChange={(e) =>
                      setPeriod(e.target.value as ScaffoldPeriod)
                    }
                  >
                    <option value="monthly">
                      {bi(`按月拆分 (bills/${currentYear}/${currentYear}${currentMonth}.bean)`, `Monthly (bills/${currentYear}/${currentYear}${currentMonth}.bean)`)}
                    </option>
                    <option value="yearly">
                      {bi(`按年拆分 (bills/${currentYear}.bean)`, `Yearly (bills/${currentYear}.bean)`)}
                    </option>
                    <option value="single">{bi("单文件 (main.bean)", "Single file (main.bean)")}</option>
                  </select>
                </div>

                <div className="bcs-config-row">
                  <div>
                    <div className="bcs-config-label">{bi("主币种 (Operating Currency)", "Operating currency")}</div>
                    <div className="bcs-config-desc">
                      {bi("用于汇总净资产与收支报表，后续可在设置中修改", "Used to aggregate net worth and reports")}
                    </div>
                  </div>
                  <select
                    className="bcs-select"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                  >
                    {CURRENCY_PRESETS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="bcs-tip-bar">
                  {mode === "demo"
                    ? bi(
                        `💡 示例账本将生成 ${currentYear} 年全年 12 个月虚拟数据，使用 ${currency}，可随时在设置中切换或删除。`,
                        `💡 Demo ledger generates 12 months of sample data for ${currentYear} in ${currency}. You can remove it anytime in Settings.`
                      )
                    : bi("💡 只会在新目录或空目录创建文件，不会覆盖已有文件。", "💡 Files are only created in a new or empty folder; nothing is overwritten.")}
                </div>
              </div>

              <div className="bcs-tree-card">
                <div className="bcs-tree-header">
                  <strong>{bi("目录结构预览", "Folder preview")}</strong>
                  <span className="bcs-tree-badge">{layoutBadge}</span>
                </div>
                <div className="bcs-tree-list">
                  <div className="bcs-tree-item bcs-tree-folder">
                    📁 {previewFolder}/
                  </div>
                  <div className="bcs-tree-item bcs-tree-l1">
                    📄 main.bean{" "}
                    <span className="bcs-tree-note">
                      {period === "single"
                        ? bi("入口 + 交易数据", "entry + transactions")
                        : bi("主入口 include 文件", "entry include file")}
                    </span>
                  </div>
                  <div className="bcs-tree-item bcs-tree-l1">📁 accounts/</div>
                  <div className="bcs-tree-item bcs-tree-l2">
                    📄 accounts.bean{" "}
                    <span className="bcs-tree-note">
                      {bi("账户汇总与期初余额", "includes & opening balances")}
                    </span>
                  </div>
                  <div className="bcs-tree-item bcs-tree-l2">
                    📄 assets / liabilities / equity / expenses / income.bean
                  </div>
                  {period !== "single" && (
                    <>
                      <div className="bcs-tree-item bcs-tree-l1">📁 bills/</div>
                      {period === "monthly" ? (
                        <>
                          <div className="bcs-tree-item bcs-tree-l2">
                            📁 {currentYear}/
                          </div>
                          <div className="bcs-tree-item bcs-tree-l3">
                            📄 {currentYear}.bean{" "}
                            <span className="bcs-tree-note">{bi("年度汇总 include", "yearly include index")}</span>
                          </div>
                          <div className="bcs-tree-item bcs-tree-l3">
                            📊 {currentYear}
                            {currentMonth}.bean{" "}
                            <span className="bcs-tree-note">
                              {mode === "demo"
                                ? bi("全年 12 个月度账单文件", "12 monthly sample files")
                                : bi("月度交易文件", "monthly transactions")}
                            </span>
                          </div>
                        </>
                      ) : (
                        <div className="bcs-tree-item bcs-tree-l2">
                          📊 {currentYear}.bean{" "}
                          <span className="bcs-tree-note">{bi("年度交易文件", "yearly transactions")}</span>
                        </div>
                      )}
                    </>
                  )}
                  <div className="bcs-tree-item bcs-tree-l1">📁 imports/</div>
                  <div className="bcs-tree-item bcs-tree-l2">
                    📁 rules/{" "}
                    <span className="bcs-tree-note">
                      {bi("alipay.yaml · wechat.yaml", "custom.yaml")}
                    </span>
                  </div>
                  <div className="bcs-tree-item bcs-tree-l2">
                    📁 csv/{" "}
                    <span className="bcs-tree-note">
                      {bi("原始账单 CSV", "raw CSV statements")}
                    </span>
                  </div>
                </div>
              </div>
            </>
          )}

          {mode === "existing" && (
            <>
              <div className="bcs-config-card">
                <div className="bcs-config-row">
                  <div>
                    <div className="bcs-config-label">{bi("账本显示名称", "Display name")}</div>
                    <div className="bcs-config-desc">
                      {bi("显示在看板左上角账本切换菜单中", "Shown in the ledger switcher menu")}
                    </div>
                  </div>
                  <input
                    className="bcs-input"
                    type="text"
                    value={ledgerName}
                    onChange={(e) => setLedgerName(e.target.value)}
                    placeholder={bi("例如：我的主账本", "e.g. Main Ledger")}
                  />
                </div>

                <div className="bcs-config-row">
                  <div>
                    <div className="bcs-config-label">{bi("主入口文件路径", "Main entry file")}</div>
                    <div className="bcs-config-desc">
                      {bi("输入或点击下方列表选择 main.bean 文件", "Enter or select a main.bean file below")}
                    </div>
                  </div>
                  <div className="bcs-config-control">
                    <input
                      className={`bcs-input ${
                        !isPathValid ? "is-invalid" : ""
                      }`}
                      type="text"
                      list="bcs-vault-bean-files"
                      value={existingMainFile}
                      onChange={(e) => {
                        setExistingMainFile(e.target.value);
                        setSubmitError(null);
                      }}
                      placeholder={bi("例如 Finances/main.bean", "e.g. Finances/main.bean")}
                    />
                    <datalist id="bcs-vault-bean-files">
                      {vaultBeanFiles.slice(0, 60).map((f) => (
                        <option key={f} value={f} />
                      ))}
                    </datalist>
                    {pathValidationError && (
                      <div className="bcs-validation-error">
                        {pathValidationError}
                      </div>
                    )}
                  </div>
                </div>

                <div className="bcs-config-row">
                  <div>
                    <div className="bcs-config-label">{bi("快速记账写入模板（可选）", "Quick entry pattern (optional)")}</div>
                    <div className="bcs-config-desc">
                      {bi("支持 {YYYY}、{MM}、{DD}；留空则直接追加到主文件", "Supports {YYYY}, {MM}, {DD}; leave empty to append to main file")}
                    </div>
                  </div>
                  <input
                    className="bcs-input"
                    type="text"
                    value={existingEntryPattern}
                    onChange={(e) => setExistingEntryPattern(e.target.value)}
                    placeholder="bills/{YYYY}/{YYYY}{MM}.bean"
                  />
                </div>
              </div>

              {vaultBeanFiles.length > 0 && (
                <div className="bcs-tree-card">
                  <div className="bcs-tree-header">
                    <strong>{bi("Vault 中发现的 main.bean", "Detected main.bean files")}</strong>
                    <span className="bcs-muted">{bi(`${vaultBeanFiles.length} 个`, `${vaultBeanFiles.length} files`)}</span>
                  </div>
                  <div className="bcs-vault-file-list">
                    {vaultBeanFiles.slice(0, 30).map((f) => (
                      <button
                        key={f}
                        type="button"
                        className={`bcs-vault-file-item ${
                          existingMainFile === f ? "selected" : ""
                        }`}
                        onClick={() => {
                          setExistingMainFile(f);
                          setSubmitError(null);
                        }}
                      >
                        <span className="bcs-mono">{f}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {submitError && (
            <div className="bcs-alert bcs-alert-error">{submitError}</div>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="bcs-onboard-body">
          <div className="bcs-ready-box">
            <div className="bcs-ready-icon">🎉</div>
            <h3>{bi("账本已准备就绪！", "Ledger is ready!")}</h3>
            <p className="bcs-muted">
              {bi(
                "已添加到账本列表并切换为当前账本，可使用看板左上角下拉框随时切换或继续添加。",
                "Added to your ledger list and activated. Switch or add ledgers anytime from the top bar."
              )}
            </p>
            <div className="bcs-ready-stats">
              <div className="bcs-ready-stat bcs-ready-stat-wide">
                <span className="bcs-muted">{bi("主入口文件", "Main file")}</span>
                <strong className="bcs-mono">{result?.mainFile || "-"}</strong>
              </div>
              <div className="bcs-ready-stat">
                <span className="bcs-muted">{bi("已加载账户", "Accounts")}</span>
                <strong>{bi(`${result?.accountCount ?? 0} 个`, String(result?.accountCount ?? 0))}</strong>
              </div>
              <div className="bcs-ready-stat">
                <span className="bcs-muted">{bi("已加载交易", "Transactions")}</span>
                <strong>{bi(`${result?.txCount ?? 0} 笔`, String(result?.txCount ?? 0))}</strong>
              </div>
              {result?.createdFiles && result.createdFiles.length > 0 && (
                <div className="bcs-ready-stat">
                  <span className="bcs-muted">{bi("已创建文件", "Files created")}</span>
                  <strong>{bi(`${result.createdFiles.length} 个`, String(result.createdFiles.length))}</strong>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="bcs-modal-footer bcs-modal-footer-split">
        <div />
        <div className="bcs-btn-group">
          {step === 1 && (
            <>
              <button
                type="button"
                className="bcs-btn"
                disabled={busy}
                onClick={onClose}
              >
                {bi("取消", "Cancel")}
              </button>
              <button
                type="button"
                className="bcs-btn bcs-btn-primary"
                disabled={busy || !isPathValid}
                onClick={() => void handleConfirm()}
              >
                {busy
                  ? bi("处理中…", "Working…")
                  : mode === "existing"
                    ? bi("🚀 连接账本", "🚀 Connect Ledger")
                    : bi("🚀 开始创建", "🚀 Create Ledger")}
              </button>
            </>
          )}
          {step === 2 && (
            <button
              type="button"
              className="bcs-btn bcs-btn-primary"
              onClick={handleEnterDashboard}
            >
              {bi("进入看板", "Open Dashboard")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
