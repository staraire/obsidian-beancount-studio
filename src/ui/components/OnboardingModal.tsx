import React, { useMemo, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { App, Modal, TFile, TFolder } from "obsidian";
import {
  normalizeMainFilePath,
  type ScaffoldPeriod,
} from "../../scaffold/ledgerTemplate";
import { FolderPathInput } from "./FolderPathInput";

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
    context === "add" ? "新账本" : "示例账本 (Demo)"
  );
  const [period, setPeriod] = useState<ScaffoldPeriod>("monthly");
  const [currency, setCurrency] = useState(defaultCurrency || "CNY");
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
      setLedgerName("示例账本 (Demo)");
    } else if (next === "empty") {
      setFolderPath(suggestAvailableFolder(app, "Finances/Ledger"));
      setLedgerName(context === "add" ? "新账本" : "我的账本");
    } else {
      setLedgerName("已有账本");
    }
  };

  const normalizedFolder = useMemo(() => {
    return folderPath.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  }, [folderPath]);

  const pathValidationError = useMemo(() => {
    if (mode === "existing") {
      const trimmed = existingMainFile.trim();
      if (!trimmed) {
        return "请选择或输入已有的 .bean / .beancount 文件路径";
      }
      const norm = normalizeMainFilePath(trimmed);
      const found = app.vault.getAbstractFileByPath(norm);
      if (!found || !(found instanceof TFile)) {
        return `未在 Vault 中找到文件：${norm}`;
      }
      return "";
    }

    if (!normalizedFolder || normalizedFolder === ".") {
      return "请输入账本文件夹路径（例如 Finances/Ledger），不要留空或指向根目录";
    }
    if (INVALID_CHARS_RE.test(normalizedFolder)) {
      return '路径包含非法字符（: * ? " < > |）';
    }
    if (normalizedFolder.split("/").some((seg) => seg === ".." || !seg.trim())) {
      return "路径不能包含 .. 或空白目录段";
    }
    const existing = app.vault.getAbstractFileByPath(normalizedFolder);
    if (existing instanceof TFile) {
      return "该路径已存在同名文件，请换一个目录名";
    }
    if (existing instanceof TFolder && existing.children.length > 0) {
      return `目录 "${normalizedFolder}" 已存在且非空，请换一个目录名（如需连接请选择「连接已有账本」）`;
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
          (mode === "demo" ? "示例账本 (Demo)" : "我的账本"),
        folderPath: normalizedFolder,
        existingMainFile: existingMainFile.trim(),
        period,
        currency: (currency.trim() || "CNY").toUpperCase(),
        entryFilePattern: existingEntryPattern.trim(),
      });
      if (!res.ok) {
        setSubmitError(res.error || "初始化失败，请检查路径后重试");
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
        <h2>{context === "add" ? "添加账本" : "欢迎使用 Beancount Studio"}</h2>
        <p className="bcs-onboard-sub">
          {step === 1
            ? "纯 TypeScript 本地解析 · 零 Python 依赖 · 桌面与移动端通用"
            : "账本已添加并切换为当前视图，可以立即开始使用。"}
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
                <span className="bcs-mode-title">体验示例账本</span>
                <span className="bcs-mode-pill">推荐</span>
              </div>
              <div className="bcs-mode-desc">
                生成全年 12 个月虚拟流水与对账数据，立即体验全部看板。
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
                <span className="bcs-mode-title">创建空白账本</span>
              </div>
              <div className="bcs-mode-desc">
                生成五类账户与标准目录结构，从 ¥0.00 开始记录真实账目。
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
                <span className="bcs-mode-title">连接已有账本</span>
                {vaultBeanFiles.length > 0 && (
                  <span className="bcs-mode-pill bcs-mode-pill-muted">
                    {vaultBeanFiles.length} 个账本
                  </span>
                )}
              </div>
              <div className="bcs-mode-desc">
                直接连接 Vault 中已有的 main.bean 账本入口，不改动原文件。
              </div>
            </div>
          </div>

          {(mode === "demo" || mode === "empty") && (
            <>
              <div className="bcs-config-card">
                <div className="bcs-config-row">
                  <div>
                    <div className="bcs-config-label">账本显示名称</div>
                    <div className="bcs-config-desc">
                      显示在看板左上角账本切换菜单中
                    </div>
                  </div>
                  <input
                    className="bcs-input"
                    type="text"
                    value={ledgerName}
                    onChange={(e) => setLedgerName(e.target.value)}
                    placeholder="例如：个人主账本"
                  />
                </div>

                <div className="bcs-config-row">
                  <div>
                    <div className="bcs-config-label">账本文件夹路径</div>
                    <div className="bcs-config-desc">
                      相对于 Vault 根目录，所有财务文件存放在此目录内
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
                      placeholder="输入或选择目录，如 Finances/Ledger"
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
                    <div className="bcs-config-label">记账文件拆分周期</div>
                    <div className="bcs-config-desc">
                      决定交易文件在目录内的组织方式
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
                      按月拆分 (bills/{currentYear}/{currentYear}
                      {currentMonth}.bean)
                    </option>
                    <option value="yearly">
                      按年拆分 (bills/{currentYear}.bean)
                    </option>
                    <option value="single">单文件 (main.bean)</option>
                  </select>
                </div>

                <div className="bcs-config-row">
                  <div>
                    <div className="bcs-config-label">主币种 (Operating Currency)</div>
                    <div className="bcs-config-desc">
                      用于汇总净资产与收支报表，后续可在设置中修改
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
                    ? `💡 示例账本将生成 ${currentYear} 年全年 12 个月虚拟数据，使用 ${currency}，可随时在设置中切换或删除。`
                    : "💡 只会在新目录或空目录创建文件，不会覆盖已有文件。"}
                </div>
              </div>

              <div className="bcs-tree-card">
                <div className="bcs-tree-header">
                  <strong>目录结构预览</strong>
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
                        ? "入口 + 交易数据"
                        : "主入口 include 文件"}
                    </span>
                  </div>
                  <div className="bcs-tree-item bcs-tree-l1">📁 accounts/</div>
                  <div className="bcs-tree-item bcs-tree-l2">
                    📄 accounts.bean{" "}
                    <span className="bcs-tree-note">账户汇总与期初余额</span>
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
                            <span className="bcs-tree-note">年度汇总 include</span>
                          </div>
                          <div className="bcs-tree-item bcs-tree-l3">
                            📊 {currentYear}
                            {currentMonth}.bean{" "}
                            <span className="bcs-tree-note">
                              {mode === "demo"
                                ? "全年 12 个月度账单文件"
                                : "月度交易文件"}
                            </span>
                          </div>
                        </>
                      ) : (
                        <div className="bcs-tree-item bcs-tree-l2">
                          📊 {currentYear}.bean{" "}
                          <span className="bcs-tree-note">年度交易文件</span>
                        </div>
                      )}
                    </>
                  )}
                  <div className="bcs-tree-item bcs-tree-l1">📁 imports/</div>
                  <div className="bcs-tree-item bcs-tree-l2">
                    📁 rules/{" "}
                    <span className="bcs-tree-note">
                      alipay.yaml · wechat.yaml
                    </span>
                  </div>
                  <div className="bcs-tree-item bcs-tree-l2">
                    📁 csv/{" "}
                    <span className="bcs-tree-note">原始账单 CSV</span>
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
                    <div className="bcs-config-label">账本显示名称</div>
                    <div className="bcs-config-desc">
                      显示在看板左上角账本切换菜单中
                    </div>
                  </div>
                  <input
                    className="bcs-input"
                    type="text"
                    value={ledgerName}
                    onChange={(e) => setLedgerName(e.target.value)}
                    placeholder="例如：我的主账本"
                  />
                </div>

                <div className="bcs-config-row">
                  <div>
                    <div className="bcs-config-label">主入口文件路径</div>
                    <div className="bcs-config-desc">
                      输入或点击下方列表选择 main.bean 文件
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
                      placeholder="例如 Finances/main.bean"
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
                    <div className="bcs-config-label">快速记账写入模板（可选）</div>
                    <div className="bcs-config-desc">
                      支持 {"{YYYY}"}、{"{MM}"}、{"{DD}"}；留空则直接追加到主文件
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
                    <strong>Vault 中发现的 main.bean</strong>
                    <span className="bcs-muted">{vaultBeanFiles.length} 个</span>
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
            <h3>账本已准备就绪！</h3>
            <p className="bcs-muted">
              已添加到账本列表并切换为当前账本，可使用看板左上角下拉框随时切换或继续添加。
            </p>
            <div className="bcs-ready-stats">
              <div className="bcs-ready-stat bcs-ready-stat-wide">
                <span className="bcs-muted">主入口文件</span>
                <strong className="bcs-mono">{result?.mainFile || "-"}</strong>
              </div>
              <div className="bcs-ready-stat">
                <span className="bcs-muted">已加载账户</span>
                <strong>{result?.accountCount ?? 0} 个</strong>
              </div>
              <div className="bcs-ready-stat">
                <span className="bcs-muted">已加载交易</span>
                <strong>{result?.txCount ?? 0} 笔</strong>
              </div>
              {result?.createdFiles && result.createdFiles.length > 0 && (
                <div className="bcs-ready-stat">
                  <span className="bcs-muted">已创建文件</span>
                  <strong>{result.createdFiles.length} 个</strong>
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
                取消
              </button>
              <button
                type="button"
                className="bcs-btn bcs-btn-primary"
                disabled={busy || !isPathValid}
                onClick={() => void handleConfirm()}
              >
                {busy
                  ? "处理中…"
                  : mode === "existing"
                    ? "🚀 连接账本"
                    : "🚀 开始创建"}
              </button>
            </>
          )}
          {step === 2 && (
            <button
              type="button"
              className="bcs-btn bcs-btn-primary"
              onClick={handleEnterDashboard}
            >
              进入看板
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
