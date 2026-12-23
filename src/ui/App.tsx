import React, { useMemo, useState } from "react";
import type {
  AccountInfo,
  BalanceAssertionDraft,
  LedgerConfig,
  LedgerData,
  PostingAccountUpdate,
  Transaction,
} from "../types";
import type {
  NewAccountDraft,
  OpeningBalanceDraft,
} from "../writer/accountWriter";
import { computeAnalytics, type PeriodMode } from "../analytics/metrics";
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
  isDesktop: boolean;
  favaRunning: boolean;
  onLaunchFava: () => Promise<void>;
  onStopFava: () => void;
}

export const App: React.FC<AppProps> = ({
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
  isDesktop,
  favaRunning,
  onLaunchFava,
  onStopFava,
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
    <div className="bcs-root">
      <header className="bcs-topbar">
        <div className="bcs-topbar-left">
          <div className="bcs-brand">Beancount Studio</div>
          <select
            className="bcs-select"
            value={activeLedgerId}
            onChange={(e) => onSwitchLedger(e.target.value)}
          >
            {ledgers.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <button
            className="bcs-btn bcs-btn-icon"
            title="添加或创建账本"
            aria-label="添加账本"
            onClick={() => onOpenOnboarding("add")}
          >
            +
          </button>

          <div className="bcs-seg">
            {(["month", "year", "all"] as PeriodMode[]).map((mode) => (
              <button
                key={mode}
                className={`bcs-seg-btn ${period === mode ? "active" : ""}`}
                onClick={() => setPeriod(mode)}
              >
                {mode === "month" ? "按月" : mode === "year" ? "按年" : "全部"}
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
                  {y} 年
                </option>
              ))}
            </select>
          )}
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
                  打开 Fava
                </button>
                <button className="bcs-btn" onClick={onStopFava}>
                  停止
                </button>
              </>
            ) : (
              <button
                className="bcs-btn"
                onClick={() => void onLaunchFava()}
                disabled={!ledger}
              >
                启动 Fava
              </button>
            )
          )}
          <button
            className="bcs-btn"
            onClick={onOpenImportCsv}
            disabled={!ledger}
          >
            导入 CSV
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
            导出报告
          </button>
          <button
            className="bcs-btn bcs-btn-primary"
            onClick={onOpenQuickEntry}
            disabled={!ledger}
          >
            + 记一笔
          </button>
          <button className="bcs-btn" onClick={onRefresh} disabled={loading}>
            {loading ? "加载中…" : "刷新"}
          </button>
        </div>
      </header>

      <nav className="bcs-tabs">
        <button
          className={`bcs-tab ${tab === "overview" ? "active" : ""}`}
          onClick={() => setTab("overview")}
        >
          总览看板
        </button>
        <button
          className={`bcs-tab ${tab === "income" ? "active" : ""}`}
          onClick={() => setTab("income")}
        >
          收支损益
        </button>
        <button
          className={`bcs-tab ${tab === "assets" ? "active" : ""}`}
          onClick={() => setTab("assets")}
        >
          资产负债
        </button>
        <button
          className={`bcs-tab ${tab === "accounts" ? "active" : ""}`}
          onClick={() => setTab("accounts")}
        >
          账户管理
        </button>
        <button
          className={`bcs-tab ${tab === "transactions" ? "active" : ""}`}
          onClick={() => setTab("transactions")}
        >
          流水与搜索
        </button>
        <button
          className={`bcs-tab ${tab === "review" ? "active" : ""}`}
          onClick={() => setTab("review")}
        >
          审核与平账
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
            <span>加载账本失败：{error}</span>
            {!ledger && (
              <div className="bcs-btn-group" style={{ marginLeft: 10 }}>
                <button
                  className="bcs-btn bcs-btn-primary"
                  onClick={() => onOpenOnboarding("welcome")}
                >
                  启动初始化向导
                </button>
                <button
                  className="bcs-btn"
                  onClick={() => void onInitTemplate()}
                >
                  初始化空白账本
                </button>
              </div>
            )}
          </div>
        )}

        {ledger && ledger.errors.length > 0 && (
          <div className="bcs-alert bcs-alert-warn">
            解析提示：有 {ledger.errors.length} 行未识别语法（首个：{ledger.errors[0].filePath}:{ledger.errors[0].lineNumber}）
          </div>
        )}

        {!ledger && loading && <div className="bcs-empty">正在解析 .bean 账本…</div>}

        {ledger && analytics && (
          <>
            {tab === "overview" && (
              <OverviewTab
                analytics={analytics}
                currency={ledger.operatingCurrency}
                onSelectCategory={handleDrillCategory}
                onSelectMerchant={handleDrillMerchant}
                onOpenSource={onOpenSource}
                onGoReview={() => setTab("review")}
              />
            )}
            {tab === "income" && (
              <IncomeStatementTab
                analytics={analytics}
                currency={ledger.operatingCurrency}
                onSelectCategory={handleDrillCategory}
                onSelectTag={(tag) => handleDrillMerchant(tag)}
              />
            )}
            {tab === "assets" && (
              <AssetsTab
                analytics={analytics}
                currency={ledger.operatingCurrency}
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
