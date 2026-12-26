import React, { useEffect, useMemo, useRef, useState } from "react";
import type {
  AccountInfo,
  BalanceAssertionDraft,
  DashboardThemeId,
  LedgerConfig,
  LedgerData,
  PostingAccountUpdate,
  Transaction,
} from "../types";
import type {
  NewAccountDraft,
  OpeningBalanceDraft,
} from "../writer/accountWriter";
import {
  computeAnalytics,
  computeReconciliationSnapshot,
  type PeriodMode,
} from "../analytics/metrics";
import { bi } from "../i18n";
import { DASHBOARD_THEMES, getDashboardTheme } from "./themes";
import { OverviewTab } from "./tabs/OverviewTab";
import { IncomeStatementTab } from "./tabs/IncomeStatementTab";
import { AssetsTab } from "./tabs/AssetsTab";
import { AccountsTab } from "./tabs/AccountsTab";
import { TransactionsTab } from "./tabs/TransactionsTab";
import { ReviewTab } from "./tabs/ReviewTab";

type TabId =
  | "overview"
  | "income"
  | "assets"
  | "accounts"
  | "transactions"
  | "review";

interface AppProps {
  dashboardTheme: DashboardThemeId;
  onChangeTheme: (theme: DashboardThemeId) => Promise<void>;
  ledgers: LedgerConfig[];
  activeLedgerId: string;
  ledger: LedgerData | null;
  loading: boolean;
  error: string | null;
  anomalyThreshold: number;
  anomalyMultiplier: number;
  expenseGroupDepth: number;
  balanceGroupDepth: number;
  uncategorizedAccounts: string[];
  reviewKeywords: string[];
  accountAliases: Record<string, string>;
  ledgerRuleFiles: string[];
  canUndo: boolean;
  onSwitchLedger: (ledgerId: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  onInitTemplate: () => Promise<boolean>;
  onOpenOnboarding: (context?: "welcome" | "add") => void;
  onOpenQuickEntry: () => void;
  onOpenImportCsv: () => void;
  onOpenExportReport: (periodState: {
    period: PeriodMode;
    selectedYear: number;
    selectedMonth: string;
  }) => void;
  onOpenAccountDetail: (
    account: string,
    onDrill: (account: string) => void
  ) => void;
  onEditTransaction: (tx: Transaction) => void;
  onUpdatePosting: (
    tx: Transaction,
    postingIndex: number,
    newAccount: string
  ) => Promise<void>;
  onBatchUpdate: (updates: PostingAccountUpdate[]) => Promise<void>;
  onSaveBalanceBatch: (drafts: BalanceAssertionDraft[]) => Promise<void>;
  onUndo: () => Promise<void>;
  onOpenSource: (tx: Transaction) => void;
  onAddAccount: (draft: NewAccountDraft, targetFile: string) => Promise<void>;
  onUpdateAccountName: (account: AccountInfo, newName: string) => Promise<void>;
  onCloseAccount: (account: AccountInfo, closeDate: string) => Promise<void>;
  onReopenAccount: (account: AccountInfo) => Promise<void>;
  onAddOpeningBalance: (draft: OpeningBalanceDraft) => Promise<void>;
  onReadBeanFile: (filePath: string) => Promise<string>;
  onSaveBeanFile: (filePath: string, content: string) => Promise<void>;
  onOpenBeanFile: (filePath: string, lineNumber?: number) => void;
  onReadRuleFile: (yamlPath: string) => Promise<string>;
  onSaveRuleFile: (yamlPath: string, content: string) => Promise<void>;
  onOpenRuleFile: (yamlPath: string) => void;
  onInitRuleFiles: () => Promise<string[]>;
  onCreateRuleFile: (
    fileName: string,
    content: string
  ) => Promise<{ path: string; files: string[] }>;
  isDesktop: boolean;
  favaRunning: boolean;
  onLaunchFava: () => Promise<void>;
  onStopFava: () => void;
  dueSchedulesCount: number;
  onOpenSchedules: () => void;
  onOpenSnippets: () => void;
}

export const App: React.FC<AppProps> = ({
  dashboardTheme,
  onChangeTheme,
  ledgers,
  activeLedgerId,
  ledger,
  loading,
  error,
  anomalyThreshold,
  anomalyMultiplier,
  expenseGroupDepth,
  balanceGroupDepth,
  uncategorizedAccounts,
  reviewKeywords,
  accountAliases,
  ledgerRuleFiles,
  canUndo,
  onSwitchLedger,
  onRefresh,
  onInitTemplate,
  onOpenOnboarding,
  onOpenQuickEntry,
  onOpenImportCsv,
  onOpenExportReport,
  onOpenAccountDetail,
  onEditTransaction,
  onUpdatePosting,
  onBatchUpdate,
  onSaveBalanceBatch,
  onUndo,
  onOpenSource,
  onAddAccount,
  onUpdateAccountName,
  onCloseAccount,
  onReopenAccount,
  onAddOpeningBalance,
  onReadBeanFile,
  onSaveBeanFile,
  onOpenBeanFile,
  onReadRuleFile,
  onSaveRuleFile,
  onOpenRuleFile,
  onInitRuleFiles,
  onCreateRuleFile,
  isDesktop,
  favaRunning,
  onLaunchFava,
  onStopFava,
  dueSchedulesCount,
  onOpenSchedules,
  onOpenSnippets,
}) => {
  const [tab, setTab] = useState<TabId>("overview");
  const [period, setPeriod] = useState<PeriodMode>("month");
  const [selectedYear, setSelectedYear] = useState<number>(
    new Date().getFullYear()
  );
  const [selectedMonth, setSelectedMonth] = useState<string>("");

  // Drill-down filters passed to Transactions tab
  const [txSearch, setTxSearch] = useState("");
  const [txCategory, setTxCategory] = useState("");
  const [txAccount, setTxAccount] = useState("");
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement | null>(null);

  const activeThemeMeta = useMemo(
    () => getDashboardTheme(dashboardTheme),
    [dashboardTheme]
  );
  const themePalette = activeThemeMeta.palette;

  useEffect(() => {
    if (!themeMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        themeMenuRef.current &&
        !themeMenuRef.current.contains(e.target as Node)
      ) {
        setThemeMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setThemeMenuOpen(false);
    };
    const doc = typeof activeDocument !== "undefined" ? activeDocument : document;
    doc.addEventListener("mousedown", handlePointerDown);
    doc.addEventListener("keydown", handleKeyDown);
    return () => {
      doc.removeEventListener("mousedown", handlePointerDown);
      doc.removeEventListener("keydown", handleKeyDown);
    };
  }, [themeMenuOpen]);

  // Sync default year & month when ledger loads/changes
  React.useEffect(() => {
    if (!ledger) return;
    if (ledger.availableMonths.length > 0) {
      if (!ledger.availableMonths.includes(selectedMonth)) {
        setSelectedMonth(ledger.availableMonths[0]);
      }
    }
    if (ledger.availableYears.length > 0) {
      if (!ledger.availableYears.includes(selectedYear)) {
        setSelectedYear(ledger.availableYears[0]);
      }
    }
  }, [ledger?.config.id, ledger?.parsedAt]);

  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const currentYear = now.getFullYear();

  const monthOptions = useMemo(() => {
    if (!ledger || ledger.availableMonths.length === 0) return [currentMonth];
    return ledger.availableMonths;
  }, [ledger, currentMonth]);

  const yearOptions = useMemo(() => {
    if (!ledger || ledger.availableYears.length === 0) return [currentYear];
    return ledger.availableYears;
  }, [ledger, currentYear]);

  const effectiveMonth =
    monthOptions.includes(selectedMonth) ? selectedMonth : monthOptions[0];
  const effectiveYear =
    yearOptions.includes(selectedYear) ? selectedYear : yearOptions[0];

  const filter = useMemo(
    () => ({
      period,
      selectedYear: effectiveYear,
      selectedMonth: effectiveMonth,
      anomalyThreshold,
      anomalyMultiplier,
      expenseGroupDepth,
      balanceGroupDepth,
      uncategorizedAccounts,
      reviewKeywords,
      accountAliases,
    }),
    [
      period,
      effectiveYear,
      effectiveMonth,
      anomalyThreshold,
      anomalyMultiplier,
      expenseGroupDepth,
      balanceGroupDepth,
      uncategorizedAccounts,
      reviewKeywords,
      accountAliases,
    ]
  );

  const analytics = useMemo(() => {
    if (!ledger) return null;
    return computeAnalytics(ledger, filter);
  }, [ledger, filter]);

  const failingAccountCount = useMemo(() => {
    if (!ledger) return 0;
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const iso = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;
    return computeReconciliationSnapshot(ledger, iso, accountAliases).filter(
      (r) => r.isFailing
    ).length;
  }, [ledger, accountAliases]);

  const handleDrillCategory = (cat: string) => {
    setTxSearch("");
    setTxAccount("");
    setTxCategory(cat);
    setTab("transactions");
  };

  const handleDrillMerchant = (merchant: string) => {
    setTxCategory("");
    setTxAccount("");
    setTxSearch(merchant);
    setTab("transactions");
  };

  const handleDrillAccount = (account: string) => {
    setTxCategory("");
    setTxSearch("");
    setTxAccount(account);
    setTab("transactions");
  };

  return (
    <div className="bcs-root" data-bcs-theme={dashboardTheme}>
      <header className="bcs-topbar">
        <div className="bcs-topbar-left">
          <div className="bcs-brand">Beancount Studio</div>
          <div className="bcs-topbar-ledger-group">
            <select
              className="bcs-select"
              value={activeLedgerId}
              onChange={(e) => void onSwitchLedger(e.target.value)}
            >
              {ledgers.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <button
              className="bcs-btn bcs-btn-icon"
              title={bi("添加或创建账本", "Add or create ledger")}
              aria-label={bi("添加账本", "Add ledger")}
              onClick={() => onOpenOnboarding("add")}
            >
              +
            </button>
            <div className="bcs-theme-wrap" ref={themeMenuRef}>
              <button
                type="button"
                className="bcs-btn bcs-btn-icon bcs-theme-trigger"
                title={bi(
                  `看板主题：${activeThemeMeta.name()}`,
                  `Dashboard theme: ${activeThemeMeta.name()}`
                )}
                aria-label={bi("切换看板主题", "Switch dashboard theme")}
                aria-expanded={themeMenuOpen}
                onClick={() => setThemeMenuOpen((prev) => !prev)}
              >
                <span className="bcs-theme-trigger-dots" aria-hidden="true">
                  <span
                    className="bcs-theme-trigger-dot"
                    style={{ backgroundColor: activeThemeMeta.swatches[1] }}
                  />
                  <span
                    className="bcs-theme-trigger-dot"
                    style={{ backgroundColor: activeThemeMeta.swatches[2] }}
                  />
                </span>
              </button>
              {themeMenuOpen && (
                <div
                  className="bcs-theme-popover"
                  role="menu"
                  aria-label={bi("选择看板主题", "Select dashboard theme")}
                >
                  {DASHBOARD_THEMES.map((t) => {
                    const active = t.id === dashboardTheme;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        className={`bcs-theme-option${active ? " active" : ""}`}
                        onClick={() => {
                          void onChangeTheme(t.id);
                          setThemeMenuOpen(false);
                        }}
                      >
                        <span className="bcs-theme-swatches" aria-hidden="true">
                          {t.swatches.map((col, idx) => (
                            <span
                              key={idx}
                              className="bcs-theme-swatch"
                              style={{ backgroundColor: col }}
                            />
                          ))}
                        </span>
                        <span className="bcs-theme-option-text">
                          <span className="bcs-theme-option-name">{t.name()}</span>
                          <span className="bcs-theme-option-desc">{t.desc()}</span>
                        </span>
                        {active && (
                          <span className="bcs-theme-check" aria-hidden="true">
                            ✓
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="bcs-topbar-period-group">
            <div className="bcs-seg">
              {(["month", "year", "all"] as PeriodMode[]).map((mode) => (
                <button
                  key={mode}
                  className={`bcs-seg-btn ${period === mode ? "active" : ""}`}
                  onClick={() => setPeriod(mode)}
                >
                  {mode === "month"
                    ? bi("按月", "Month")
                    : mode === "year"
                      ? bi("按年", "Year")
                      : bi("全部", "All")}
                </button>
              ))}
            </div>

            {period === "month" && ledger && (
              <select
                className="bcs-select"
                value={effectiveMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
              >
                {monthOptions.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            )}

            {period === "year" && ledger && (
              <select
                className="bcs-select"
                value={effectiveYear}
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
        </div>

        <div className="bcs-topbar-right">
          {isDesktop && (
            favaRunning ? (
              <>
                <button
                  className="bcs-btn bcs-btn-fava-active"
                  onClick={() => void onLaunchFava()}
                  disabled={!ledger}
                >
                  {bi("打开 Fava", "Open Fava")}
                </button>
                <button className="bcs-btn" onClick={onStopFava}>
                  {bi("停止", "Stop")}
                </button>
              </>
            ) : (
              <button
                className="bcs-btn"
                onClick={() => void onLaunchFava()}
                disabled={!ledger}
              >
                {bi("启动 Fava", "Launch Fava")}
              </button>
            )
          )}
          <button
            className="bcs-btn"
            onClick={onOpenImportCsv}
            disabled={!ledger}
          >
            {bi("导入 CSV", "Import CSV")}
          </button>
          <button
            className="bcs-btn"
            onClick={() =>
              onOpenExportReport({
                period,
                selectedYear: effectiveYear,
                selectedMonth: effectiveMonth,
              })
            }
            disabled={!ledger}
          >
            {bi("导出报告", "Export")}
          </button>
          <button
            className="bcs-btn"
            onClick={onOpenSchedules}
            disabled={!ledger}
            title={bi("周期 / 计划交易", "Scheduled Transactions")}
          >
            {bi("计划", "Schedules")}
            {dueSchedulesCount > 0 ? ` (${dueSchedulesCount})` : ""}
          </button>
          <button
            className="bcs-btn"
            onClick={onOpenSnippets}
            disabled={!ledger}
            title={bi("交易模板片段", "Transaction Snippets")}
          >
            {bi("模板", "Snippets")}
          </button>
          <button
            className="bcs-btn bcs-btn-primary"
            onClick={onOpenQuickEntry}
            disabled={!ledger}
          >
            {bi("+ 记一笔", "+ Add Entry")}
          </button>
          <button className="bcs-btn" onClick={() => void onRefresh()} disabled={loading}>
            {loading ? bi("加载中…", "Loading…") : bi("刷新", "Refresh")}
          </button>
        </div>
      </header>

      <nav className="bcs-tabs">
        <button
          className={`bcs-tab ${tab === "overview" ? "active" : ""}`}
          onClick={() => setTab("overview")}
        >
          {bi("总览看板", "Overview")}
        </button>
        <button
          className={`bcs-tab ${tab === "income" ? "active" : ""}`}
          onClick={() => setTab("income")}
        >
          {bi("收支损益", "Income")}
        </button>
        <button
          className={`bcs-tab ${tab === "assets" ? "active" : ""}`}
          onClick={() => setTab("assets")}
        >
          {bi("资产负债", "Balance Sheet")}
        </button>
        <button
          className={`bcs-tab ${tab === "accounts" ? "active" : ""}`}
          onClick={() => setTab("accounts")}
        >
          {bi("账户管理", "Accounts")}
        </button>
        <button
          className={`bcs-tab ${tab === "transactions" ? "active" : ""}`}
          onClick={() => setTab("transactions")}
        >
          {bi("流水与搜索", "Transactions")}
        </button>
        <button
          className={`bcs-tab ${tab === "review" ? "active" : ""}`}
          onClick={() => setTab("review")}
        >
          {bi("审核与平账", "Review")}
          {analytics && analytics.reviewItems.length > 0 && (
            <span className="bcs-tab-badge">
              {analytics.reviewItems.length}
            </span>
          )}
        </button>
      </nav>

      <main className="bcs-content">
        {error && (
          <div className="bcs-alert bcs-alert-error">
            <span>{bi(`加载账本失败：${error}`, `Failed to load ledger: ${error}`)}</span>
            {!ledger && (
              <div className="bcs-btn-group" style={{ marginLeft: 10 }}>
                <button
                  className="bcs-btn bcs-btn-primary"
                  onClick={() => onOpenOnboarding("welcome")}
                >
                  {bi("启动初始化向导", "Run Setup Wizard")}
                </button>
                <button
                  className="bcs-btn"
                  onClick={() => void onInitTemplate()}
                >
                  {bi("初始化空白账本", "Initialize Blank Ledger")}
                </button>
              </div>
            )}
          </div>
        )}

        {ledger && ledger.errors.length > 0 && (
          <div className="bcs-alert bcs-alert-warn">
            {bi(
              `解析提示：有 ${ledger.errors.length} 行未识别语法（首个：${ledger.errors[0].filePath}:${ledger.errors[0].lineNumber}）`,
              `Parse warning: ${ledger.errors.length} unrecognized line(s) (first: ${ledger.errors[0].filePath}:${ledger.errors[0].lineNumber})`
            )}
          </div>
        )}

        {!ledger && loading && (
          <div className="bcs-empty">
            {bi("正在解析 .bean 账本…", "Parsing .bean ledger…")}
          </div>
        )}

        {ledger && analytics && (
          <>
            {tab === "overview" && (
              <OverviewTab
                analytics={analytics}
                currency={ledger.operatingCurrency}
                themePalette={themePalette}
                failingAccountCount={failingAccountCount}
                dueSchedulesCount={dueSchedulesCount}
                onOpenSchedules={onOpenSchedules}
                onSelectCategory={handleDrillCategory}
                onSelectTag={(tag) => handleDrillMerchant(tag)}
                onSelectMerchant={handleDrillMerchant}
                onOpenSource={onOpenSource}
                onGoReview={() => setTab("review")}
              />
            )}
            {tab === "income" && (
              <IncomeStatementTab
                analytics={analytics}
                currency={ledger.operatingCurrency}
                themePalette={themePalette}
                onSelectCategory={handleDrillCategory}
                onSelectTag={(tag) => handleDrillMerchant(tag)}
              />
            )}
            {tab === "assets" && (
              <AssetsTab
                analytics={analytics}
                currency={ledger.operatingCurrency}
                themePalette={themePalette}
                onSelectAccount={(acct) =>
                  onOpenAccountDetail(acct, handleDrillAccount)
                }
              />
            )}
            {tab === "accounts" && (
              <AccountsTab
                ledger={ledger}
                accountAliases={accountAliases}
                ledgerRuleFiles={ledgerRuleFiles}
                onAddAccount={onAddAccount}
                onUpdateAccountName={onUpdateAccountName}
                onCloseAccount={onCloseAccount}
                onReopenAccount={onReopenAccount}
                onAddOpeningBalance={onAddOpeningBalance}
                onReadBeanFile={onReadBeanFile}
                onSaveBeanFile={onSaveBeanFile}
                onOpenBeanFile={onOpenBeanFile}
                onReadRuleFile={onReadRuleFile}
                onSaveRuleFile={onSaveRuleFile}
                onOpenRuleFile={onOpenRuleFile}
                onInitRuleFiles={onInitRuleFiles}
                onCreateRuleFile={onCreateRuleFile}
              />
            )}
            {tab === "transactions" && (
              <TransactionsTab
                ledger={ledger}
                filter={filter}
                accountAliases={accountAliases}
                initialSearch={txSearch}
                initialCategory={txCategory}
                initialAccount={txAccount}
                onUpdateCategory={onUpdatePosting}
                onEditTransaction={onEditTransaction}
                onOpenSource={onOpenSource}
              />
            )}
            {tab === "review" && (
              <ReviewTab
                ledger={ledger}
                reviewItems={analytics.reviewItems}
                accountAliases={accountAliases}
                uncategorizedAccounts={uncategorizedAccounts}
                canUndo={canUndo}
                onUpdateSingle={onUpdatePosting}
                onBatchUpdate={onBatchUpdate}
                onSaveBalanceBatch={onSaveBalanceBatch}
                onInspectAccount={(acct) =>
                  onOpenAccountDetail(acct, handleDrillAccount)
                }
                onUndo={onUndo}
                onOpenQuickEntry={onOpenQuickEntry}
                onEditTransaction={onEditTransaction}
                onOpenSource={onOpenSource}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
};
