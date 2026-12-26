import React from "react";
import { createRoot, type Root } from "react-dom/client";
import { ItemView, Platform, WorkspaceLeaf } from "obsidian";
import type BeancountStudioPlugin from "./main";
import { App } from "./ui/App";
import { normalizeDashboardTheme } from "./ui/themes";
import { getDueOccurrences, getTodayISO } from "./scheduler/recurring";

export const VIEW_TYPE_BEANCOUNT_STUDIO = "beancount-studio-view";

export class BeancountStudioView extends ItemView {
  private plugin: BeancountStudioPlugin;
  private root: Root | null = null;
  private viewContainerEl: HTMLElement | null = null;
  private unsubscribe: (() => void) | null = null;

  constructor(leaf: WorkspaceLeaf, plugin: BeancountStudioPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string {
    return VIEW_TYPE_BEANCOUNT_STUDIO;
  }

  getDisplayText(): string {
    return "Beancount Studio";
  }

  getIcon(): string {
    return "wallet";
  }

  async onOpen(): Promise<void> {
    const container = this.containerEl.children[1] as HTMLElement;
    container.empty();
    container.addClass("bcs-view-container");
    this.viewContainerEl = container;
    this.root = createRoot(container);
    this.renderApp();
    this.unsubscribe = this.plugin.onDataChanged(() => this.renderApp());

    if (!this.plugin.currentLedger && !this.plugin.loading) {
      await this.plugin.reloadLedger();
      if (
        !this.plugin.currentLedger &&
        !this.plugin.settings.onboardingCompleted
      ) {
        this.plugin.openOnboardingWizard("welcome");
      }
    }
  }

  renderApp(): void {
    if (!this.root) return;
    const dashboardTheme = normalizeDashboardTheme(
      this.plugin.settings.dashboardTheme
    );
    this.viewContainerEl?.setAttribute("data-bcs-theme", dashboardTheme);
    this.root.render(
      React.createElement(App, {
        dashboardTheme,
        onChangeTheme: (theme) => this.plugin.setDashboardTheme(theme),
        ledgers: this.plugin.settings.ledgers,
        activeLedgerId: this.plugin.settings.activeLedgerId,
        ledger: this.plugin.currentLedger,
        loading: this.plugin.loading,
        error: this.plugin.lastError,
        anomalyThreshold: this.plugin.settings.anomalyThreshold,
        anomalyMultiplier: this.plugin.settings.anomalyMultiplier,
        expenseGroupDepth: this.plugin.settings.expenseGroupDepth,
        balanceGroupDepth: this.plugin.settings.balanceGroupDepth,
        uncategorizedAccounts: this.plugin.settings.uncategorizedAccounts,
        reviewKeywords: this.plugin.settings.reviewKeywords,
        accountAliases: this.plugin.settings.accountAliases,
        ledgerRuleFiles: this.plugin.currentLedger
          ? this.plugin.listLedgerRuleFiles(
              this.plugin.currentLedger.config.mainFile
            )
          : [],
        canUndo: this.plugin.undoStack.length > 0,
        onSwitchLedger: (id: string) => this.plugin.switchLedger(id),
        onRefresh: () => this.plugin.reloadLedger(),
        onInitTemplate: () => this.plugin.initLedgerFromTemplate(),
        onOpenOnboarding: (context) =>
          this.plugin.openOnboardingWizard(context ?? "add"),
        onOpenQuickEntry: () => this.plugin.openQuickEntry(),
        onOpenImportCsv: () => this.plugin.openImportCsvModal(),
        onOpenExportReport: (periodState) =>
          this.plugin.openExportReportModal(periodState),
        onOpenAccountDetail: (account, onDrill) =>
          this.plugin.openAccountDetail(account, onDrill),
        onEditTransaction: (tx) => this.plugin.openTransactionModal(tx, "tx"),
        onUpdatePosting: (tx, idx, newAcc) =>
          this.plugin.updatePosting(tx, idx, newAcc),
        onBatchUpdate: (updates) => this.plugin.batchUpdate(updates),
        onSaveBalanceBatch: (drafts) =>
          this.plugin.saveBalanceAssertionsBatch(drafts),
        onUndo: () => this.plugin.undoLastChange(),
        onOpenSource: (tx) => this.plugin.openSourceAtLine(tx),
        onAddAccount: (draft, targetFile) =>
          this.plugin.addAccount(draft, targetFile),
        onUpdateAccountName: (account, newName) =>
          this.plugin.updateAccountName(account, newName),
        onCloseAccount: (account, closeDate) =>
          this.plugin.closeAccount(account, closeDate),
        onReopenAccount: (account) => this.plugin.reopenAccount(account),
        onAddOpeningBalance: (draft) => this.plugin.addOpeningBalance(draft),
        onReadBeanFile: (filePath) => this.plugin.readBeanFile(filePath),
        onSaveBeanFile: (filePath, content) =>
          this.plugin.saveBeanFile(filePath, content),
        onOpenBeanFile: (filePath, lineNumber) =>
          this.plugin.openBeanFileAtLine(filePath, lineNumber),
        onReadRuleFile: (yamlPath) => this.plugin.readRuleFile(yamlPath),
        onSaveRuleFile: (yamlPath, content) =>
          this.plugin.saveRuleFile(yamlPath, content),
        onOpenRuleFile: (yamlPath) => this.plugin.openRuleFile(yamlPath),
        onInitRuleFiles: () =>
          this.plugin.currentLedger
            ? this.plugin.initLedgerRuleFiles(
                this.plugin.currentLedger.config.mainFile
              )
            : Promise.resolve([]),
        onCreateRuleFile: (fileName, content) =>
          this.plugin.currentLedger
            ? this.plugin.createLedgerRuleFile(
                this.plugin.currentLedger.config.mainFile,
                fileName,
                content
              )
            : Promise.reject(new Error("No ledger loaded")),
        isDesktop: Platform.isDesktopApp,
        favaRunning: this.plugin.favaRunning,
        onLaunchFava: () => this.plugin.launchFava(),
        onStopFava: () => this.plugin.stopFava(),
        dueSchedulesCount: this.plugin.currentLedger
          ? getDueOccurrences(
              this.plugin.settings.scheduledTransactions ?? [],
              getTodayISO(),
              this.plugin.currentLedger.config.id
            ).length
          : 0,
        onOpenSchedules: () => this.plugin.openSchedulesModal(),
        onOpenSnippets: () => this.plugin.openSnippetsModal(),
      })
    );
  }

  async onClose(): Promise<void> {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    if (this.root) {
      this.root.unmount();
      this.root = null;
    }
  }
}
