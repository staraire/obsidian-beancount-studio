import {
  FileSystemAdapter,
  Notice,
  Platform,
  Plugin,
  TAbstractFile,
  TFile,
  WorkspaceLeaf,
} from "obsidian";
import { dirname, parseBeancountFile } from "./parser/beancountParser";
import { renderHtmlToPngBytes } from "./exporter/mobilePosterPng";
import { buildLedgerData } from "./parser/ledgerEngine";
import {
  appendBalanceAssertion,
  appendBalanceAssertionsBatch,
  appendMultiTransaction,
  appendNoteDirective,
  batchUpdatePostings,
  deleteTransaction,
  ensureIncludeChain,
  importTransactionsBatch,
  replaceTransaction,
  resolveEntryFilePath,
  restoreUndoEntries,
  type BeanFileAdapter,
} from "./writer/beanWriter";
import {
  addAccountDirective,
  addOpeningBalance,
  closeAccountDirective,
  reopenAccountDirective,
  resolveAccountsEntryPath,
  updateAccountDisplayName,
  type NewAccountDraft,
  type OpeningBalanceDraft,
} from "./writer/accountWriter";
import {
  getEntryFilePatternForPeriod,
  getStarterRuleFiles,
  normalizeMainFilePath,
  scaffoldLedger,
  type ScaffoldAdapter,
  type ScaffoldMode,
} from "./scaffold/ledgerTemplate";
import {
  generateFavaDashboardsYaml,
  toggleFavaDashboardDirectiveInMainBean,
} from "./scaffold/favaDashboardTemplate";
import { withFileLock } from "./writer/fileLock";
import { BeancountStudioSettingTab, DEFAULT_SETTINGS } from "./settings";
import {
  BeancountStudioView,
  VIEW_TYPE_BEANCOUNT_STUDIO,
} from "./view";
import {
  BeancountFileView,
  VIEW_TYPE_BEANCOUNT_FILE,
} from "./editor/BeancountFileView";
import {
  TransactionModal,
  type TransactionModalTab,
} from "./ui/components/TransactionModal";
import { SchedulesModal } from "./ui/components/SchedulesModal";
import { SnippetsModal } from "./ui/components/SnippetsModal";
import { registerLiveQueryProcessors } from "./markdown/liveQueryProcessor";
import {
  applyPostOccurrence,
  applySkipOccurrence,
  type DueOccurrence,
} from "./scheduler/recurring";
import {
  OnboardingModal,
  type OnboardingContext,
  type OnboardingResult,
  type OnboardingSubmitParams,
} from "./ui/components/OnboardingModal";
import { AccountDetailModal } from "./ui/components/AccountDetailModal";
import { ExportReportModal } from "./ui/components/ExportReportModal";
import { ImportCsvModal } from "./ui/components/ImportCsvModal";
import type { PeriodMode } from "./analytics/metrics";
import { BeanSourceModal } from "./ui/components/BeanSourceModal";
import {
  appendDegRuleToYaml,
  removeDegRuleFromYaml,
  updateDegRuleInYaml,
  type DegRule,
} from "./importer/degRules";
import { bi, fallbackCurrency, getLocale, setLocale } from "./i18n";
import { normalizeDashboardTheme, setActiveDashboardTheme } from "./ui/themes";
import type {
  AccountInfo,
  BalanceAssertionDraft,
  DashboardThemeId,
  LedgerData,
  NoteDirectiveDraft,
  PluginSettings,
  PostingAccountUpdate,
  Transaction,
  TransactionDraft,
  TransactionTemplate,
  UndoEntry,
} from "./types";

interface ExportBrowserWindow {
  loadFile(filePath: string): Promise<void>;
  isDestroyed(): boolean;
  destroy(): void;
  setContentSize(width: number, height: number): void;
  webContents: {
    printToPDF(options: {
      pageSize: "A4";
      printBackground: boolean;
      preferCSSPageSize: boolean;
    }): Promise<Uint8Array>;
    executeJavaScript(code: string): Promise<unknown>;
    capturePage(bounds: {
      x: number;
      y: number;
      width: number;
      height: number;
    }): Promise<{ toPNG(): Uint8Array }>;
  };
}

interface ElectronRemote {
  BrowserWindow?: new (options: {
    show: boolean;
    width: number;
    height: number;
    useContentSize?: boolean;
    webPreferences?: { offscreen: boolean };
  }) => ExportBrowserWindow;
}

interface DesktopExportModules {
  electron: {
    remote?: ElectronRemote;
    shell?: { openPath(filePath: string): Promise<string> };
  };
  "@electron/remote": ElectronRemote;
  fs: typeof import("fs");
  os: typeof import("os");
  path: typeof import("path");
  url: typeof import("url");
  child_process: typeof import("child_process");
}

interface DesktopExportWindow extends Window {
  require?: <Name extends keyof DesktopExportModules>(name: Name) => DesktopExportModules[Name];
}

export default class BeancountStudioPlugin extends Plugin {
  settings: PluginSettings = DEFAULT_SETTINGS;
  currentLedger: LedgerData | null = null;
  loading = false;
  lastError: string | null = null;
  undoStack: UndoEntry[][] = [];
  favaRunning = false;
  favaLedgerPath: string | null = null;

  private listeners = new Set<() => void>();
  private refreshTimer: number | null = null;
  private suppressWatcherUntil = 0;
  private onboardingOpen = false;
  private favaProc: {
    pid?: number;
    kill: () => void;
    killed?: boolean;
  } | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();
    setLocale(this.settings.language);

    this.registerView(
      VIEW_TYPE_BEANCOUNT_STUDIO,
      (leaf: WorkspaceLeaf) => new BeancountStudioView(leaf, this)
    );

    this.registerView(
      VIEW_TYPE_BEANCOUNT_FILE,
      (leaf: WorkspaceLeaf) => new BeancountFileView(leaf, this)
    );

    for (const ext of ["bean", "beancount"]) {
      try {
        this.registerExtensions([ext], VIEW_TYPE_BEANCOUNT_FILE);
      } catch {
        // Another plugin may already own this extension (e.g. .beancount)
      }
    }

    this.addRibbonIcon("wallet", bi("打开 Beancount Studio", "Open Beancount Studio"), () => {
      void this.activateView();
    });

    this.addCommand({
      id: "open-dashboard",
      name: bi("打开 Beancount Studio 看板", "Open dashboard"),
      callback: () => {
        void this.activateView();
      },
    });

    this.addCommand({
      id: "quick-add-transaction",
      name: bi("快速记一笔（写入 .bean）", "Quick add transaction"),
      callback: () => {
        this.openQuickEntry();
      },
    });

    this.addCommand({
      id: "quick-add-balance",
      name: bi("快速添加余额断言 (balance)", "Quick add balance assertion"),
      callback: () => {
        this.openTransactionModal(undefined, "balance");
      },
    });

    this.addCommand({
      id: "quick-add-note",
      name: bi("快速添加账户备注 (note)", "Quick add account note"),
      callback: () => {
        this.openTransactionModal(undefined, "note");
      },
    });

    this.addCommand({
      id: "import-csv-statements",
      name: bi("导入账单 CSV（微信 / 支付宝 / 银行）", "Import CSV statements"),
      callback: () => {
        this.openImportCsvModal();
      },
    });

    this.addCommand({
      id: "export-html-pdf-report",
      name: bi("导出财务报告（HTML / PDF）", "Export report or annual poster"),
      callback: () => {
        this.openExportReportModal();
      },
    });

    this.addCommand({
      id: "run-onboarding-wizard",
      name: bi("运行初始化向导（快速配置账本）", "Run setup wizard"),
      callback: () => {
        this.openOnboardingWizard();
      },
    });

    this.addCommand({
      id: "format-beancount-file",
      name: bi("格式化当前 .bean 文件", "Format current .bean file"),
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(BeancountFileView);
        if (!view) return false;
        if (!checking) {
          if (view.runFormat()) {
            new Notice(bi("已格式化当前账本文件", "Formatted current ledger file"));
          }
        }
        return true;
      },
    });

    this.addCommand({
      id: "launch-fava-dashboard",
      name: bi("启动 Fava Dashboard（桌面端）", "Launch Fava dashboard (desktop)"),
      callback: () => {
        void this.launchFava();
      },
    });

    this.addCommand({
      id: "manage-scheduled-transactions",
      name: bi("管理周期 / 计划交易", "Manage scheduled transactions"),
      callback: () => {
        this.openSchedulesModal();
      },
    });

    this.addCommand({
      id: "quick-add-from-snippet",
      name: bi("从模板快速记一笔（Snippets）", "Quick add from snippet"),
      callback: () => {
        this.openSnippetsModal();
      },
    });

    registerLiveQueryProcessors(this);

    this.addSettingTab(new BeancountStudioSettingTab(this.app, this));

    // Watch .bean file changes
    const handleFileEvent = (file: TAbstractFile) => {
      if (!this.settings.autoRefresh) return;
      if (Date.now() < this.suppressWatcherUntil) return;
      if (
        file instanceof TFile &&
        (file.extension === "bean" || file.extension === "beancount")
      ) {
        this.scheduleRefresh();
      }
    };
    this.registerEvent(this.app.vault.on("modify", handleFileEvent));
    this.registerEvent(this.app.vault.on("create", handleFileEvent));
    this.registerEvent(this.app.vault.on("delete", handleFileEvent));

    // Upgrade guard for existing users & auto-launch wizard for brand-new installs
    if (!this.settings.onboardingCompleted) {
      this.app.workspace.onLayoutReady(() => {
        void this.checkFirstRunOnboarding();
      });
    }
  }

  private async checkFirstRunOnboarding(): Promise<void> {
    if (this.settings.onboardingCompleted) return;
    const adapter = this.app.vault.adapter;
    for (const ledger of this.settings.ledgers) {
      const normalized = normalizeMainFilePath(ledger.mainFile);
      if (normalized && (await adapter.exists(normalized))) {
        this.settings.onboardingCompleted = true;
        await this.saveSettings();
        return;
      }
    }
    this.openOnboardingWizard("welcome");
  }

  onunload(): void {
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
    this.stopFava(true);
  }

  async loadSettings(): Promise<void> {
    const saved = (await this.loadData()) as Partial<PluginSettings> | null;
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...(saved ?? {}),
      ledgers:
        saved?.ledgers && saved.ledgers.length > 0
          ? saved.ledgers.map((l) => ({
              entryFilePattern: "",
              insertBeforeMarker: "",
              defaultFromAccount: "",
              defaultToAccount: "",
              ...l,
            }))
          : DEFAULT_SETTINGS.ledgers.map((l) => ({ ...l })),
      uncategorizedAccounts:
        saved?.uncategorizedAccounts ?? [...DEFAULT_SETTINGS.uncategorizedAccounts],
      reviewKeywords:
        saved?.reviewKeywords ?? [...DEFAULT_SETTINGS.reviewKeywords],
      accountAliases: { ...(saved?.accountAliases ?? {}) },
      templates: Array.isArray(saved?.templates)
        ? saved.templates.map((t) => ({
            ...t,
            tags: [...(t.tags ?? [])],
            links: [...(t.links ?? [])],
            postings: (t.postings ?? []).map((p) => ({ ...p })),
          }))
        : [],
      onboardingCompleted: Boolean(saved?.onboardingCompleted),
      importCategoryRules: Array.isArray(saved?.importCategoryRules)
        ? saved.importCategoryRules.map((r) => ({ ...r }))
        : [],
      importAccountMaps: Array.isArray(saved?.importAccountMaps)
        ? saved.importAccountMaps.map((r) => ({ ...r }))
        : [],
    };
    setActiveDashboardTheme(this.settings.dashboardTheme);
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  onDataChanged(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  notifyDataChanged(): void {
    for (const cb of this.listeners) cb();
  }

  refreshUiLocale(): void {
    setLocale(this.settings.language);
    this.notifyDataChanged();
  }

  private scheduleRefresh(): void {
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
    }
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = null;
      void this.reloadLedger();
    }, 600);
  }

  private getFileAdapter(): BeanFileAdapter {
    const adapter = this.app.vault.adapter;
    return {
      read: (p: string) => adapter.read(p),
      write: (p: string, content: string) => adapter.write(p, content),
      exists: (p: string) => adapter.exists(p),
      mkdir: (dirPath: string) => adapter.mkdir(dirPath),
    };
  }

  private getScaffoldAdapter(): ScaffoldAdapter {
    const adapter = this.app.vault.adapter;
    return {
      exists: (p: string) => adapter.exists(p),
      isDirEmpty: async (dirPath: string) => {
        const listed = await adapter.list(dirPath);
        return listed.files.length === 0 && listed.folders.length === 0;
      },
      mkdir: (dirPath: string) => adapter.mkdir(dirPath),
      write: (filePath: string, content: string) => adapter.write(filePath, content),
    };
  }

  async initLedgerFromTemplate(
    ledgerId?: string,
    mode: ScaffoldMode = "empty"
  ): Promise<boolean> {
    const config =
      this.settings.ledgers.find(
        (l) => l.id === (ledgerId ?? this.settings.activeLedgerId)
      ) || this.settings.ledgers[0];
    if (!config || !config.mainFile.trim()) {
      new Notice(bi("请先填写账本文件夹或 main.bean 路径", "Please enter a ledger folder or main.bean path"));
      return false;
    }

    const normalizedMain = normalizeMainFilePath(config.mainFile);
    config.mainFile = normalizedMain;
    await this.saveSettings();

    this.suppressWatcherUntil = Date.now() + 2000;
    const res = await scaffoldLedger(
      this.getScaffoldAdapter(),
      normalizedMain,
      {
        title: config.name,
        currency: (this.settings.defaultCurrency || fallbackCurrency()),
        mode,
      }
    );

    if (res.created) {
      const label = mode === "demo" ? bi("一年示例账本", "1-year demo ledger") : bi("标准空白账本", "blank ledger");
      new Notice(bi(`已生成${label}（${res.createdFiles.length} 个文件）`, `Created ${label} (${res.createdFiles.length} files)`));
      await this.reloadLedger();
      return true;
    }

    if (res.reason === "dir-not-empty") {
      new Notice(bi("目标文件夹非空，未覆盖现有文件", "Target folder is not empty; existing files were not overwritten"));
    } else if (res.reason === "vault-root-not-allowed") {
      new Notice(bi("请指定一个子文件夹（例如 Finances/Ledger），不要直接指向 Vault 根目录", "Please choose a subfolder (e.g. Finances/Ledger) instead of the vault root"));
    } else if (res.reason === "main-exists") {
      new Notice(bi("main.bean 已存在，直接加载现有账本", "main.bean already exists; loading existing ledger"));
      await this.reloadLedger();
    }
    return false;
  }

  async createDemoLedgerAtPath(folderPath: string): Promise<boolean> {
    const rawPath = folderPath.trim();
    if (!rawPath) {
      new Notice(bi("请先输入示例账本的生成路径（例如 Finances/Demo）", "Please enter a folder path for the demo ledger (e.g. Finances/Demo)"));
      return false;
    }
    const normalizedMain = normalizeMainFilePath(rawPath);
    this.suppressWatcherUntil = Date.now() + 2000;
    const res = await scaffoldLedger(
      this.getScaffoldAdapter(),
      normalizedMain,
      {
        title: "DEMO_LEDGER",
        currency: (this.settings.defaultCurrency || fallbackCurrency()),
        mode: "demo",
      }
    );

    if (!res.created) {
      if (res.reason === "dir-not-empty") {
        new Notice(bi("目标文件夹非空，请换一个空目录或新目录名", "Target folder is not empty; please pick an empty or new folder"));
      } else if (res.reason === "vault-root-not-allowed") {
        new Notice(bi("请指定一个子文件夹（例如 Finances/Demo），不要直接指向 Vault 根目录", "Please choose a subfolder (e.g. Finances/Demo) instead of the vault root"));
      } else if (res.reason === "main-exists") {
        new Notice(bi("该路径已存在 main.bean，未覆盖现有文件", "main.bean already exists at that path; nothing was overwritten"));
      }
      return false;
    }

    let existing = this.settings.ledgers.find(
      (l) => normalizeMainFilePath(l.mainFile) === normalizedMain
    );
    if (!existing) {
      existing = {
        id: `demo-${Date.now()}`,
        name: bi("示例账本 (Demo)", "Demo Ledger"),
        mainFile: normalizedMain,
        entryFilePattern: "bills/{YYYY}/{YYYY}{MM}.bean",
        insertBeforeMarker: "; === Reconciliation ===",
        defaultFromAccount: "Assets:Wallet:Digital",
        defaultToAccount: "Expenses:Food",
      };
      this.settings.ledgers.push(existing);
    }
    this.settings.activeLedgerId = existing.id;
    await this.saveSettings();
    new Notice(bi(`已生成完整一年示例账本（${res.createdFiles.length} 个文件）`, `Created 1-year demo ledger (${res.createdFiles.length} files)`));
    await this.reloadLedger();
    return true;
  }

  listVaultBeanFiles(): string[] {
    return this.app.vault
      .getFiles()
      .filter((f) => f.name.toLowerCase() === "main.bean")
      .map((f) => f.path)
      .sort((a, b) => a.localeCompare(b));
  }

  listVaultCsvFiles(mainFile: string): string[] {
    const rootDir = dirname(normalizeMainFilePath(mainFile));
    const prefix = rootDir ? `${rootDir}/` : "";
    return this.app.vault
      .getFiles()
      .filter((f) => {
        if (f.extension.toLowerCase() !== "csv") return false;
        return prefix ? f.path.startsWith(prefix) : true;
      })
      .map((f) => f.path)
      .sort((a, b) => a.localeCompare(b));
  }

  listLedgerRuleFiles(mainFile: string): string[] {
    const rootDir = dirname(normalizeMainFilePath(mainFile));
    const prefix = rootDir ? `${rootDir}/` : "";
    const importsRulesPrefix = rootDir
      ? `${rootDir}/imports/rules/`
      : "imports/rules/";
    const legacyRulesPrefix = rootDir ? `${rootDir}/rules/` : "rules/";
    const priorityOf = (p: string): number => {
      if (p.startsWith(importsRulesPrefix)) return 0;
      if (p.startsWith(legacyRulesPrefix)) return 1;
      return 2;
    };
    return this.app.vault
      .getFiles()
      .filter((f) => {
        const ext = f.extension.toLowerCase();
        if (ext !== "yaml" && ext !== "yml") return false;
        if (prefix && !f.path.startsWith(prefix)) return false;
        if (/^dashboards\.(yaml|yml)$/i.test(f.name)) return false;
        return true;
      })
      .map((f) => f.path)
      .sort((a, b) => {
        const pa = priorityOf(a);
        const pb = priorityOf(b);
        if (pa !== pb) return pa - pb;
        const aCfg = /(^|\/)(config_)?(alipay|wechat)\.(yaml|yml)$/i.test(a) ? 0 : 1;
        const bCfg = /(^|\/)(config_)?(alipay|wechat)\.(yaml|yml)$/i.test(b) ? 0 : 1;
        if (aCfg !== bCfg) return aCfg - bCfg;
        return a.localeCompare(b);
      });
  }

  async initLedgerRuleFiles(mainFile: string): Promise<string[]> {
    const adapter = this.app.vault.adapter;
    const rootDir = dirname(normalizeMainFilePath(mainFile));
    const ensureDir = async (dirPath: string) => {
      if (!dirPath) return;
      if (!(await adapter.exists(dirPath))) {
        await adapter.mkdir(dirPath);
      }
    };
    const importsDir = rootDir ? `${rootDir}/imports` : "imports";
    const rulesDir = `${importsDir}/rules`;
    await ensureDir(importsDir);
    await ensureDir(rulesDir);

    const starter = getStarterRuleFiles(
      this.currentLedger?.operatingCurrency || (this.settings.defaultCurrency || fallbackCurrency()),
      this.currentLedger?.config.name || "MY_LEDGER"
    );
    let created = 0;
    for (const [relPath, content] of Object.entries(starter)) {
      const target = rootDir ? `${rootDir}/${relPath}` : relPath;
      if (!(await adapter.exists(target))) {
        await adapter.write(target, content);
        created++;
      }
    }
    if (created > 0) {
      new Notice(bi(`已初始化 ${created} 个导入规则文件（${rulesDir}/）`, `Initialized ${created} rule file(s) in ${rulesDir}/`));
    } else {
      new Notice(bi(`导入规则文件已存在（${rulesDir}/）`, `Import rule files already exist in ${rulesDir}/`));
    }
    return this.listLedgerRuleFiles(mainFile);
  }

  async createLedgerRuleFile(
    mainFile: string,
    fileName: string,
    content: string
  ): Promise<{ path: string; files: string[] }> {
    const adapter = this.app.vault.adapter;
    const rootDir = dirname(normalizeMainFilePath(mainFile));
    const ensureDir = async (dirPath: string) => {
      if (!dirPath) return;
      if (!(await adapter.exists(dirPath))) {
        await adapter.mkdir(dirPath);
      }
    };
    const base = fileName
      .replace(/\\/g, "/")
      .split("/")
      .pop()
      ?.trim()
      .replace(/[:*?"<>|]/g, "") || "";
    if (!base) {
      throw new Error(bi("请输入有效的规则文件名", "Please enter a valid rule file name"));
    }
    const cleanName = /\.(yaml|yml)$/i.test(base) ? base : `${base}.yaml`;
    const importsDir = rootDir ? `${rootDir}/imports` : "imports";
    const rulesDir = `${importsDir}/rules`;
    await ensureDir(importsDir);
    await ensureDir(rulesDir);
    const target = `${rulesDir}/${cleanName}`;
    if (await adapter.exists(target)) {
      throw new Error(
        bi(`规则文件已存在：${target}`, `Rule file already exists: ${target}`)
      );
    }
    await adapter.write(target, content);
    new Notice(bi(`已创建规则文件 ${target}`, `Created rule file ${target}`));
    return { path: target, files: this.listLedgerRuleFiles(mainFile) };
  }

  async readRuleFile(yamlPath: string): Promise<string> {
    return await this.app.vault.adapter.read(yamlPath);
  }

  async saveRuleFile(yamlPath: string, content: string): Promise<void> {
    await this.app.vault.adapter.write(yamlPath, content);
    new Notice(bi(`已保存规则文件 ${yamlPath}`, `Saved rule file ${yamlPath}`));
  }

  openRuleFile(yamlPath: string): void {
    const file = this.app.vault.getAbstractFileByPath(yamlPath);
    if (file instanceof TFile) {
      void this.app.workspace.getLeaf("tab").openFile(file);
    } else {
      this.openBeanFileAtLine(yamlPath, 1);
    }
  }

  async appendRuleToYamlFile(yamlPath: string, rule: DegRule): Promise<void> {
    const adapter = this.app.vault.adapter;
    const prev = await adapter.read(yamlPath);
    const next = appendDegRuleToYaml(prev, rule);
    await adapter.write(yamlPath, next);
    new Notice(bi(`已将规则写入 ${yamlPath}`, `Added rule to ${yamlPath}`));
  }

  async updateRuleInYamlFile(
    yamlPath: string,
    ruleIndex: number,
    rule: DegRule
  ): Promise<void> {
    const adapter = this.app.vault.adapter;
    const prev = await adapter.read(yamlPath);
    const next = updateDegRuleInYaml(prev, ruleIndex, rule);
    await adapter.write(yamlPath, next);
    new Notice(bi(`已更新 ${yamlPath} 中的规则`, `Updated rule in ${yamlPath}`));
  }

  async removeRuleFromYamlFile(
    yamlPath: string,
    ruleIndex: number
  ): Promise<void> {
    const adapter = this.app.vault.adapter;
    const prev = await adapter.read(yamlPath);
    const next = removeDegRuleFromYaml(prev, ruleIndex);
    await adapter.write(yamlPath, next);
    new Notice(bi(`已从 ${yamlPath} 删除规则`, `Removed rule from ${yamlPath}`));
  }

  async saveHtmlReportToLedger(
    html: string,
    fileName: string
  ): Promise<string> {
    if (!this.currentLedger) {
      throw new Error(bi("未加载账本", "No ledger loaded"));
    }
    const adapter = this.app.vault.adapter;
    const rootDir = dirname(
      normalizeMainFilePath(this.currentLedger.config.mainFile)
    );
    const reportsDir = rootDir ? `${rootDir}/reports` : "reports";
    if (!(await adapter.exists(reportsDir))) {
      await adapter.mkdir(reportsDir);
    }
    const targetPath = `${reportsDir}/${fileName}`;
    await adapter.write(targetPath, html);
    new Notice(bi(`已导出报告至 ${targetPath}`, `Exported report to ${targetPath}`));

    if (Platform.isDesktopApp && adapter instanceof FileSystemAdapter) {
      try {
        const absPath = adapter.getFullPath(targetPath);
        const electronMod = (window as DesktopExportWindow).require?.("electron");
        if (electronMod?.shell?.openPath) {
          void electronMod.shell.openPath(absPath);
        }
      } catch {
        // Ignore if electron shell is unavailable
      }
    }
    return targetPath;
  }

  async exportPdfReportToLedger(
    html: string,
    pdfFileName: string
  ): Promise<string> {
    if (!this.currentLedger) {
      throw new Error(bi("未加载账本", "No ledger loaded"));
    }
    const adapter = this.app.vault.adapter;
    if (!Platform.isDesktopApp || !(adapter instanceof FileSystemAdapter)) {
      new Notice(bi("移动端暂不支持直接生成 PDF，请使用「导出 HTML」", "Direct PDF export is desktop-only; please use Export HTML"));
      throw new Error(bi("当前平台不支持直接生成 PDF", "Direct PDF export is not supported on this platform"));
    }

    const rootDir = dirname(
      normalizeMainFilePath(this.currentLedger.config.mainFile)
    );
    const reportsDir = rootDir ? `${rootDir}/reports` : "reports";
    if (!(await adapter.exists(reportsDir))) {
      await adapter.mkdir(reportsDir);
    }
    const targetPath = `${reportsDir}/${pdfFileName}`;
    const absPdfPath = adapter.getFullPath(targetPath);

    const req = (window as DesktopExportWindow).require;
    if (!req) {
      throw new Error(bi("无法访问桌面端导出接口", "Desktop export API is unavailable"));
    }

    const fs = req("fs");
    const os = req("os");
    const pathMod = req("path");
    const urlMod = req("url");
    const cp = req("child_process");

    const tmpHtmlPath = pathMod.join(
      os.tmpdir(),
      `bcs-report-${Date.now()}.html`
    );
    fs.writeFileSync(tmpHtmlPath, html, "utf8");

    try {
      let exported = false;

      // Tier 1: Electron remote BrowserWindow.webContents.printToPDF
      try {
        const electronMod = req("electron");
        let BrowserWindow = electronMod?.remote?.BrowserWindow;
        if (!BrowserWindow) {
          try {
            BrowserWindow = req("@electron/remote")?.BrowserWindow;
          } catch {
            // @electron/remote not present
          }
        }
        if (BrowserWindow) {
          const win = new BrowserWindow({
            show: false,
            width: 1024,
            height: 800,
          });
          try {
            await win.loadFile(tmpHtmlPath);
            const pdfBuffer: Uint8Array = await win.webContents.printToPDF({
              pageSize: "A4",
              printBackground: true,
              preferCSSPageSize: true,
            });
            fs.writeFileSync(absPdfPath, pdfBuffer);
            exported = true;
          } finally {
            if (!win.isDestroyed()) win.destroy();
          }
        }
      } catch {
        // Fallback to headless browser below
      }

      // Tier 2: Silent headless Edge / Chrome fallback
      if (!exported) {
        const candidates = [
          "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
          "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
          "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
          "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
          "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
          "/usr/bin/google-chrome",
          "/usr/bin/chromium",
          "/usr/bin/chromium-browser",
        ];
        const browserPath = candidates.find((p) => fs.existsSync(p));
        if (!browserPath) {
          throw new Error(
            bi("未检测到 Edge / Chrome，无法直接生成 PDF，请改用「导出 HTML」", "Edge/Chrome not found for PDF export; please use Export HTML")
          );
        }
        const fileUrl = urlMod.pathToFileURL(tmpHtmlPath).href;
        await new Promise<void>((resolve, reject) => {
          cp.execFile(
            browserPath,
            [
              "--headless=new",
              "--disable-gpu",
              "--no-pdf-header-footer",
              `--print-to-pdf=${absPdfPath}`,
              fileUrl,
            ],
            { windowsHide: true, timeout: 30000 },
            (err: unknown) => {
              if (err) reject(err instanceof Error ? err : new Error(String(err)));
              else resolve();
            }
          );
        });
        exported = true;
      }

      if (!exported || !fs.existsSync(absPdfPath) || fs.statSync(absPdfPath).size === 0) {
        throw new Error(bi("PDF 文件生成失败或为空", "Generated PDF is empty or failed"));
      }

      new Notice(bi(`已导出 PDF 至 ${targetPath}`, `Exported PDF to ${targetPath}`));
      try {
        const electronMod = req("electron");
        if (electronMod?.shell?.openPath) {
          void electronMod.shell.openPath(absPdfPath);
        }
      } catch {
        // Ignore if shell openPath unavailable
      }
      return targetPath;
    } finally {
      try {
        if (fs.existsSync(tmpHtmlPath)) fs.unlinkSync(tmpHtmlPath);
      } catch {
        // Ignore cleanup failure
      }
    }
  }

  async exportPngPosterToLedger(
    html: string,
    pngFileName: string,
    width: number,
    estimatedHeight: number
  ): Promise<string> {
    if (!this.currentLedger) {
      throw new Error(bi("未加载账本", "No ledger loaded"));
    }
    const adapter = this.app.vault.adapter;
    const rootDir = dirname(
      normalizeMainFilePath(this.currentLedger.config.mainFile)
    );
    const reportsDir = rootDir ? `${rootDir}/reports` : "reports";
    if (!(await adapter.exists(reportsDir))) {
      await adapter.mkdir(reportsDir);
    }
    const targetPath = `${reportsDir}/${pngFileName}`;

    if (!Platform.isDesktopApp || !(adapter instanceof FileSystemAdapter)) {
      const pngBytes = await renderHtmlToPngBytes(html, width, estimatedHeight);
      const arrayBuf = pngBytes.buffer.slice(
        pngBytes.byteOffset,
        pngBytes.byteOffset + pngBytes.byteLength
      ) as ArrayBuffer;
      await adapter.writeBinary(targetPath, arrayBuf);

      const nav = navigator as Navigator & {
        share?: (data: ShareData) => Promise<void>;
        canShare?: (data: ShareData) => boolean;
      };
      let shared = false;
      try {
        const pngFile = new File([arrayBuf], pngFileName, { type: "image/png" });
        if (typeof nav.share === "function" && (!nav.canShare || nav.canShare({ files: [pngFile] }))) {
          await nav.share({ files: [pngFile], title: pngFileName });
          shared = true;
        }
      } catch (err) {
        // Ignore user cancelling the system share sheet
        if ((err as DOMException)?.name === "AbortError") {
          shared = true;
        }
      }

      const savedFile = this.app.vault.getAbstractFileByPath(targetPath);
      if (savedFile instanceof TFile) {
        void this.app.workspace.getLeaf(true).openFile(savedFile);
      }
      new Notice(
        shared
          ? bi(
              `已导出海报 PNG 至 ${targetPath}`,
              `Exported poster PNG to ${targetPath}`
            )
          : bi(
              `已导出高清海报 PNG 至 ${targetPath}（可点击右上角分享或保存到相册）`,
              `Exported poster PNG to ${targetPath} (use Share menu to save to Photos)`
            )
      );
      return targetPath;
    }

    const absPngPath = adapter.getFullPath(targetPath);

    const req = (window as DesktopExportWindow).require;
    if (!req) {
      throw new Error(bi("无法访问桌面端导出接口", "Desktop export API is unavailable"));
    }

    const fs = req("fs");
    const os = req("os");
    const pathMod = req("path");
    const urlMod = req("url");
    const cp = req("child_process");

    const tmpHtmlPath = pathMod.join(
      os.tmpdir(),
      `bcs-poster-${Date.now()}.html`
    );
    fs.writeFileSync(tmpHtmlPath, html, "utf8");

    try {
      let exported = false;
      let measuredHeight = estimatedHeight;
      let electronFallbackPng: Uint8Array | null = null;

      // Step 1: Use hidden Electron BrowserWindow at 1x zoom to measure EXACT poster height
      // (and keep a 1x fallback capture in case no Edge/Chrome is installed)
      try {
        const electronMod = req("electron");
        let BrowserWindow = electronMod?.remote?.BrowserWindow;
        if (!BrowserWindow) {
          try {
            BrowserWindow = req("@electron/remote")?.BrowserWindow;
          } catch {
            // @electron/remote not present
          }
        }
        if (BrowserWindow) {
          const win = new BrowserWindow({
            show: false,
            width,
            height: Math.min(Math.max(estimatedHeight, 600), 4000),
            useContentSize: true,
            webPreferences: {
              offscreen: true,
            },
          });
          try {
            await win.loadFile(tmpHtmlPath);
            await win.webContents.executeJavaScript(
              `(async () => {
                if (document.fonts && document.fonts.ready) {
                  await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]);
                }
                const imgs = Array.from(document.images || []);
                await Promise.all(imgs.map(async (im) => {
                  if (!im.complete) {
                    await new Promise((r) => { im.addEventListener("load", r, { once: true }); im.addEventListener("error", r, { once: true }); setTimeout(r, 2000); });
                  }
                  if (typeof im.decode === "function") { try { await im.decode(); } catch {} }
                }));
              })()`
            );
            await new Promise<void>((resolve) => window.setTimeout(resolve, 120));
            const measured = await win.webContents.executeJavaScript(
              "Math.ceil(document.querySelector('main')?.getBoundingClientRect().height || document.documentElement.scrollHeight)"
            );
            if (typeof measured === "number" && Number.isFinite(measured) && measured > 200) {
              measuredHeight = Math.min(measured, 12000);
            }
            win.setContentSize(width, measuredHeight);
            await new Promise<void>((resolve) => window.setTimeout(resolve, 120));
            const img = await win.webContents.capturePage({
              x: 0,
              y: 0,
              width,
              height: measuredHeight,
            });
            const pngBuffer = img.toPNG();
            if (pngBuffer && pngBuffer.length > 0) {
              electronFallbackPng = pngBuffer;
            }
          } finally {
            if (!win.isDestroyed()) win.destroy();
          }
        }
      } catch {
        // Proceed with estimatedHeight and headless browser
      }

      // Step 2: Prefer silent headless Edge / Chrome for true 2x Retina full-width PNG
      const candidates = [
        "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
        "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
        "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        "/usr/bin/google-chrome",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
      ];
      const browserPath = candidates.find((p) => fs.existsSync(p));
      if (browserPath) {
        try {
          const fileUrl = urlMod.pathToFileURL(tmpHtmlPath).href;
          const captureH = Math.max(400, Math.min(measuredHeight, 12000));
          const scaleFactor = width <= 480 ? 3 : 2;
          await new Promise<void>((resolve, reject) => {
            cp.execFile(
              browserPath,
              [
                "--headless=new",
                "--disable-gpu",
                "--hide-scrollbars",
                `--force-device-scale-factor=${scaleFactor}`,
                `--window-size=${width},${captureH}`,
                "--virtual-time-budget=2500",
                `--screenshot=${absPngPath}`,
                fileUrl,
              ],
              { windowsHide: true, timeout: 30000 },
              (err: unknown) => {
                if (err) reject(err instanceof Error ? err : new Error(String(err)));
                else resolve();
              }
            );
          });
          if (fs.existsSync(absPngPath) && fs.statSync(absPngPath).size > 0) {
            exported = true;
          }
        } catch {
          // Fall back to Electron 1x capture below
        }
      }

      if (!exported && electronFallbackPng) {
        fs.writeFileSync(absPngPath, electronFallbackPng);
        exported = true;
      }

      if (!exported || !fs.existsSync(absPngPath) || fs.statSync(absPngPath).size === 0) {
        throw new Error(
          browserPath
            ? bi("PNG 海报生成失败或为空", "Generated PNG poster is empty or failed")
            : bi("未检测到 Edge / Chrome，无法直接生成 PNG，请改用「导出海报 HTML」", "Edge/Chrome not found for PNG export; please use Export HTML")
        );
      }

      new Notice(bi(`已导出高清海报 PNG 至 ${targetPath}`, `Exported poster PNG to ${targetPath}`));
      try {
        const electronMod = req("electron");
        if (electronMod?.shell?.openPath) {
          void electronMod.shell.openPath(absPngPath);
        }
      } catch {
        // Ignore if shell openPath unavailable
      }
      return targetPath;
    } finally {
      try {
        if (fs.existsSync(tmpHtmlPath)) fs.unlinkSync(tmpHtmlPath);
      } catch {
        // Ignore cleanup failure
      }
    }
  }

  openExportReportModal(initialPeriod?: {
    period: PeriodMode;
    selectedYear: number;
    selectedMonth: string;
  }): void {
    if (!this.currentLedger) {
      new Notice(bi("请先打开 Beancount Studio 并加载账本", "Please open Beancount Studio and load a ledger first"));
      return;
    }
    const ledger = this.currentLedger;
    const fallbackYear =
      ledger.availableYears[0] ?? new Date().getFullYear();
    const fallbackMonth =
      ledger.availableMonths[0] ??
      `${fallbackYear}-${String(new Date().getMonth() + 1).padStart(2, "0")}`;

    new ExportReportModal(this.app, {
      ledger,
      baseFilter: {
        anomalyThreshold: this.settings.anomalyThreshold,
        anomalyMultiplier: this.settings.anomalyMultiplier,
        expenseGroupDepth: this.settings.expenseGroupDepth,
        balanceGroupDepth: this.settings.balanceGroupDepth,
        uncategorizedAccounts: this.settings.uncategorizedAccounts,
        reviewKeywords: this.settings.reviewKeywords,
        accountAliases: this.settings.accountAliases,
      },
      initialPeriod: initialPeriod ?? {
        period: "month",
        selectedYear: fallbackYear,
        selectedMonth: fallbackMonth,
      },
      onSaveHtml: (html, fileName) =>
        this.saveHtmlReportToLedger(html, fileName),
      onExportPdf: (html, pdfFileName) =>
        this.exportPdfReportToLedger(html, pdfFileName),
      onExportPosterPng: (html, pngFileName, width, estimatedHeight) =>
        this.exportPngPosterToLedger(html, pngFileName, width, estimatedHeight),
    }).open();
  }

  openImportCsvModal(): void {
    if (!this.currentLedger) {
      new Notice(bi("请先打开 Beancount Studio 并加载账本", "Please open Beancount Studio and load a ledger first"));
      return;
    }
    const mainFile = this.currentLedger.config.mainFile;
    new ImportCsvModal(this.app, {
      dashboardTheme: normalizeDashboardTheme(this.settings.dashboardTheme),
      ledger: this.currentLedger,
      accountAliases: this.settings.accountAliases,
      vaultCsvFiles: this.listVaultCsvFiles(mainFile),
      ledgerRuleFiles: this.listLedgerRuleFiles(mainFile),
      categoryRules: this.settings.importCategoryRules,
      accountMaps: this.settings.importAccountMaps,
      onSaveRules: async (categoryRules, accountMaps) => {
        this.settings.importCategoryRules = categoryRules;
        this.settings.importAccountMaps = accountMaps;
        await this.saveSettings();
      },
      onAppendRuleToYaml: (yamlPath, rule) =>
        this.appendRuleToYamlFile(yamlPath, rule),
      onUpdateRuleInYaml: (yamlPath, ruleIndex, rule) =>
        this.updateRuleInYamlFile(yamlPath, ruleIndex, rule),
      onRemoveRuleFromYaml: (yamlPath, ruleIndex) =>
        this.removeRuleFromYamlFile(yamlPath, ruleIndex),
      onOpenRuleFile: (yamlPath) => this.openRuleFile(yamlPath),
      onInitRuleFiles: () => this.initLedgerRuleFiles(mainFile),
      onCreateRuleFile: (fileName, content) =>
        this.createLedgerRuleFile(mainFile, fileName, content),
      onImport: (drafts) => this.importCsvTransactions(drafts),
    }).open();
  }

  async importCsvTransactions(drafts: TransactionDraft[]): Promise<void> {
    if (!this.currentLedger || drafts.length === 0) return;
    const ledger = this.currentLedger;
    this.suppressWatcherUntil = Date.now() + 2000;
    const res = await importTransactionsBatch(
      this.getFileAdapter(),
      ledger.config.mainFile,
      ledger.config.entryFilePattern,
      ledger.config.insertBeforeMarker,
      drafts
    );
    if (res.undoEntries.length > 0) {
      this.undoStack.push(res.undoEntries);
      if (this.undoStack.length > 20) this.undoStack.shift();
    }
    new Notice(
      bi(`已导入 ${res.count} 笔交易至 ${res.writtenFiles.length} 个文件（可在审核页撤销）`, `Imported ${res.count} transactions into ${res.writtenFiles.length} file(s) (undo available in Review)`)
    );
    await this.reloadLedger();
  }

  openOnboardingWizard(
    context: OnboardingContext = "welcome",
    onCompleted?: () => void
  ): void {
    if (this.onboardingOpen) return;
    this.onboardingOpen = true;
    new OnboardingModal(this.app, {
      context,
      defaultCurrency: (this.settings.defaultCurrency || fallbackCurrency()),
      vaultBeanFiles: this.listVaultBeanFiles(),
      onSubmit: (params) => this.completeOnboarding(params),
      onCompleted,
      onEnterDashboard: () => {
        void this.activateView();
      },
      onCloseModal: () => {
        this.onboardingOpen = false;
      },
    }).open();
  }

  async completeOnboarding(
    params: OnboardingSubmitParams
  ): Promise<OnboardingResult> {
    if (params.mode === "existing") {
      const mainFile = normalizeMainFilePath(params.existingMainFile);
      if (!mainFile) {
        return { ok: false, error: bi("请输入有效的账本文件路径", "Please enter a valid ledger file path") };
      }
      const exists = await this.app.vault.adapter.exists(mainFile);
      if (!exists) {
        return { ok: false, error: bi(`未找到文件：${mainFile}`, `File not found: ${mainFile}`) };
      }

      let profile = this.settings.ledgers.find(
        (l) => normalizeMainFilePath(l.mainFile) === mainFile
      );
      if (!profile) {
        profile = {
          id: `ledger-${Date.now()}`,
          name: params.ledgerName,
          mainFile,
          entryFilePattern: params.entryFilePattern,
          insertBeforeMarker: "",
          defaultFromAccount: "",
          defaultToAccount: "",
        };
        this.settings.ledgers.push(profile);
      } else {
        profile.name = params.ledgerName;
        profile.entryFilePattern = params.entryFilePattern;
      }
      this.settings.activeLedgerId = profile.id;
      this.settings.onboardingCompleted = true;
      await this.saveSettings();
      await this.reloadLedger();
      return {
        ok: true,
        mainFile,
        accountCount: this.currentLedger?.accounts.size ?? 0,
        txCount: this.currentLedger?.rawTransactions.length ?? 0,
      };
    }

    const normalizedMain = normalizeMainFilePath(params.folderPath);
    if (!normalizedMain) {
      return { ok: false, error: bi("请输入有效的文件夹路径", "Please enter a valid folder path") };
    }

    this.suppressWatcherUntil = Date.now() + 2000;
    const res = await scaffoldLedger(this.getScaffoldAdapter(), normalizedMain, {
      title: params.ledgerName,
      currency: params.currency,
      mode: params.mode,
      period: params.period,
    });

    if (!res.created) {
      if (res.reason === "dir-not-empty") {
        return {
          ok: false,
          error: bi("目标文件夹非空，请换一个空目录或新目录名", "Target folder is not empty; please pick an empty or new folder"),
        };
      }
      if (res.reason === "vault-root-not-allowed") {
        return {
          ok: false,
          error: bi("请指定子文件夹（例如 Finances/Ledger），不要直接指向 Vault 根目录", "Please choose a subfolder (e.g. Finances/Ledger) instead of the vault root"),
        };
      }
      if (res.reason === "main-exists") {
        return {
          ok: false,
          error: bi(`该路径已存在 ${normalizedMain}，如需连接请选择「连接已有账本」`, `${normalizedMain} already exists there; use Connect Existing Ledger instead`),
        };
      }
      return { ok: false, error: bi("创建账本失败", "Failed to create ledger") };
    }

    let profile = this.settings.ledgers.find(
      (l) => normalizeMainFilePath(l.mainFile) === normalizedMain
    );
    const entryFilePattern = getEntryFilePatternForPeriod(params.period);
    const defaults =
      params.mode === "demo"
        ? {
            defaultFromAccount: "Assets:Wallet:Digital",
            defaultToAccount: "Expenses:Food",
          }
        : { defaultFromAccount: "", defaultToAccount: "" };

    if (!profile) {
      profile = {
        id: `${params.mode}-${Date.now()}`,
        name: params.ledgerName,
        mainFile: normalizedMain,
        entryFilePattern,
        insertBeforeMarker: "; === Reconciliation ===",
        ...defaults,
      };
      this.settings.ledgers.push(profile);
    } else {
      profile.name = params.ledgerName;
      profile.entryFilePattern = entryFilePattern;
      profile.insertBeforeMarker = "; === Reconciliation ===";
    }

    this.settings.activeLedgerId = profile.id;
    this.settings.onboardingCompleted = true;
    await this.saveSettings();
    await this.reloadLedger();
    new Notice(
      bi(`已创建${params.mode === "demo" ? "示例账本" : "空白标准账本"}（${res.createdFiles.length} 个文件）`, `Created ${params.mode === "demo" ? "demo ledger" : "blank ledger"} (${res.createdFiles.length} files)`)
    );

    return {
      ok: true,
      mainFile: res.mainFile,
      createdFiles: res.createdFiles,
      accountCount: this.currentLedger?.accounts.size ?? 0,
      txCount: this.currentLedger?.rawTransactions.length ?? 0,
    };
  }

  async activateView(): Promise<void> {
    const { workspace } = this.app;
    let leaf: WorkspaceLeaf | null = null;
    const leaves = workspace.getLeavesOfType(VIEW_TYPE_BEANCOUNT_STUDIO);

    if (leaves.length > 0) {
      leaf = leaves[0];
    } else {
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({
        type: VIEW_TYPE_BEANCOUNT_STUDIO,
        active: true,
      });
    }
    await workspace.revealLeaf(leaf);
  }

  async launchFava(): Promise<void> {
    if (!Platform.isDesktopApp) {
      new Notice(bi("Fava 仅支持在 Obsidian 桌面端启动", "Fava can only be launched on Obsidian Desktop"));
      return;
    }
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) {
      new Notice(bi("当前 Vault 适配器不支持本地路径", "Current vault adapter does not expose local filesystem paths"));
      return;
    }
    const config =
      this.settings.ledgers.find((l) => l.id === this.settings.activeLedgerId) ||
      this.settings.ledgers[0];
    if (!config || !config.mainFile.trim()) {
      new Notice(bi("请先配置有效的账本 main.bean 路径", "Please configure a valid main.bean ledger path first"));
      return;
    }

    const mainFile = normalizeMainFilePath(config.mainFile);
    if (!(await adapter.exists(mainFile))) {
      new Notice(bi(`未找到文件: ${mainFile}`, `File not found: ${mainFile}`));
      return;
    }

    const absMain = adapter.getFullPath(mainFile);
    const port =
      this.settings.favaPort > 0 && this.settings.favaPort < 65536
        ? this.settings.favaPort
        : 5000;
    const url = `http://127.0.0.1:${port}`;

    if (this.favaRunning && this.favaLedgerPath === absMain) {
      window.open(url, "_blank");
      return;
    }

    if (this.favaProc) {
      this.stopFava(true);
    }

    const req = (window as unknown as { require?: (id: string) => unknown }).require;
    if (!req) {
      new Notice(bi("当前环境不支持启动本地进程", "Spawning local processes is not supported in this environment"));
      return;
    }

    const cp = req("child_process") as {
      execFileSync: (
        cmd: string,
        args: string[],
        opts: Record<string, unknown>
      ) => string;
      spawn: (
        cmd: string,
        args: string[],
        opts: Record<string, unknown>
      ) => {
        pid?: number;
        kill: () => void;
        killed?: boolean;
        stderr?: { on: (ev: string, cb: (chunk: unknown) => void) => void };
        on: (ev: string, cb: (...args: unknown[]) => void) => void;
      };
    };

    // Clear any orphan fava/python process still holding this port from a prior reload/crash
    this.cleanupOrphanFavaOnPort(cp, port);

    const cmd = (this.settings.favaCommand || "fava").trim();
    const lastSep = Math.max(absMain.lastIndexOf("/"), absMain.lastIndexOf("\\"));
    const cwd = lastSep > 0 ? absMain.slice(0, lastSep) : undefined;
    const sep = Platform.isWin ? ";" : ":";
    const extraPaths: string[] = [];
    if (cwd) {
      extraPaths.push(
        Platform.isWin ? `${cwd}\\.venv\\Scripts` : `${cwd}/.venv/bin`
      );
    }
    const pyBins = Platform.isWin ? ["py", "python"] : ["python3", "python"];
    for (const py of pyBins) {
      try {
        const pyArgs =
          py === "py"
            ? ["-3", "-c", "import sysconfig; print(sysconfig.get_path('scripts') or '')"]
            : ["-c", "import sysconfig; print(sysconfig.get_path('scripts') or '')"];
        const out = cp
          .execFileSync(py, pyArgs, {
            timeout: 1500,
            encoding: "utf8",
            windowsHide: true,
          })
          .trim();
        if (out) extraPaths.push(out);
      } catch {
        // Ignore if Python is unavailable
      }
      if (extraPaths.length > (cwd ? 1 : 0)) break;
    }

    const baseEnv = (typeof process !== "undefined" ? process.env : {}) as Record<
      string,
      string | undefined
    >;
    const env: Record<string, string | undefined> = {
      ...baseEnv,
      PATH:
        extraPaths.length > 0
          ? `${extraPaths.join(sep)}${sep}${baseEnv.PATH || ""}`
          : baseEnv.PATH,
    };

    const stderrChunks: Uint8Array[] = [];
    const decodeStderr = (): string => {
      if (stderrChunks.length === 0) return "";
      const totalLen = stderrChunks.reduce((s, c) => s + c.byteLength, 0);
      const merged = new Uint8Array(totalLen);
      let offset = 0;
      for (const c of stderrChunks) {
        merged.set(c, offset);
        offset += c.byteLength;
      }
      let text = new TextDecoder("utf-8").decode(merged);
      if (Platform.isWin && text.includes("\uFFFD")) {
        try {
          text = new TextDecoder("gbk").decode(merged);
        } catch {
          // Keep UTF-8 text if gbk decoder unavailable
        }
      }
      return text;
    };

    try {
      const splitCommandLine = (input: string): string[] => {
        const parts: string[] = [];
        let cur = "";
        let quote: string | null = null;
        for (let i = 0; i < input.length; i++) {
          const ch = input[i];
          if (quote) {
            if (ch === quote) {
              quote = null;
            } else {
              cur += ch;
            }
          } else if (ch === '"' || ch === "'") {
            quote = ch;
          } else if (/\s/.test(ch)) {
            if (cur) {
              parts.push(cur);
              cur = "";
            }
          } else {
            cur += ch;
          }
        }
        if (cur) parts.push(cur);
        return parts;
      };

      const cmdParts = splitCommandLine(cmd);
      const rawExe = cmdParts[0] || "fava";
      const prefixArgs = cmdParts.slice(1);
      let resolvedExe = rawExe;

      if (Platform.isWin && !/[\\/]/.test(rawExe) && !/\.[^.\\/]+$/.test(rawExe)) {
        try {
          const fsMod = req("fs") as { existsSync?: (p: string) => boolean } | undefined;
          if (typeof fsMod?.existsSync === "function") {
            const searchDirs = [
              ...extraPaths,
              ...(baseEnv.PATH || "").split(sep),
            ].filter(Boolean);
            for (const dir of searchDirs) {
              const candidate = `${dir.replace(/[\\/]+$/, "")}\\${rawExe}.exe`;
              if (fsMod.existsSync(candidate)) {
                resolvedExe = candidate;
                break;
              }
            }
          }
        } catch {
          // Fall back to rawExe on PATH
        }
      }

      const proc = cp.spawn(resolvedExe, [...prefixArgs, "-p", String(port), absMain], {
        cwd,
        env,
        shell: false,
        windowsHide: true,
      });
      this.favaProc = proc;
      this.favaRunning = true;
      this.favaLedgerPath = absMain;
      this.notifyDataChanged();

      proc.stderr?.on("data", (chunk: unknown) => {
        if (chunk instanceof Uint8Array) {
          stderrChunks.push(chunk);
        } else if (typeof chunk === "string") {
          stderrChunks.push(new TextEncoder().encode(chunk));
        }
      });

      proc.on("error", (err: unknown) => {
        if (this.favaProc !== proc) return;
        this.favaProc = null;
        this.favaRunning = false;
        this.favaLedgerPath = null;
        this.notifyDataChanged();
        new Notice(bi(`启动 Fava 失败: ${(err as Error)?.message || String(err)}`, `Failed to launch Fava: ${(err as Error)?.message || String(err)}`));
      });

      proc.on("exit", (code: unknown) => {
        if (this.favaProc !== proc) return;
        const wasRunning = this.favaRunning;
        this.favaProc = null;
        this.favaRunning = false;
        this.favaLedgerPath = null;
        this.notifyDataChanged();
        if (wasRunning && code !== 0 && code !== null) {
          const decoded = decodeStderr().trim();
          const missingCmd =
            decoded.includes("不是内部或外部命令") ||
            decoded.toLowerCase().includes("not recognized") ||
            decoded.toLowerCase().includes("command not found");
          if (missingCmd) {
            new Notice(
              bi(
                "未找到 Fava 命令：请先安装（pip install fava）或在「设置 → 通用与提醒 → Fava 启动命令」中填写完整路径",
                "Fava command not found: install it (pip install fava) or set the full path in Settings -> General & Alerts -> Fava command"
              ),
              8000
            );
          } else {
            const detail = decoded.split(/\r?\n/).slice(-2).join(" ");
            new Notice(
              bi(
                `Fava 已退出 (code ${String(code)})${detail ? `: ${detail}` : ""}`,
                `Fava exited (code ${String(code)})${detail ? `: ${detail}` : ""}`
              ),
              8000
            );
          }
        }
      });

      window.setTimeout(() => {
        if (this.favaRunning && this.favaLedgerPath === absMain) {
          window.open(url, "_blank");
          new Notice(bi(`Fava Dashboard 已启动: ${url}`, `Fava started: ${url}`));
        }
      }, 1200);
    } catch (err) {
      this.favaProc = null;
      this.favaRunning = false;
      this.favaLedgerPath = null;
      this.notifyDataChanged();
      new Notice(bi(`启动 Fava 失败: ${(err as Error).message}`, `Failed to launch Fava: ${(err as Error).message}`));
    }
  }

  private cleanupOrphanFavaOnPort(
    cp: {
      execFileSync: (
        cmd: string,
        args: string[],
        opts: Record<string, unknown>
      ) => unknown;
    },
    port: number
  ): void {
    if (!Platform.isWin) return;
    try {
      const ps = [
        `$p = ${Number(port) || 5000}`,
        `Get-CimInstance Win32_Process | Where-Object { ($_.Name -match '^(fava|python|pythonw)\\.exe$') -and ($_.CommandLine -match 'fava') -and ($_.CommandLine -match ("-p\\s+" + $p + "\\b") -or ($_.CommandLine -notmatch '-p\\s+\\d+')) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`,
      ].join("; ");
      cp.execFileSync(
        "powershell",
        ["-NoProfile", "-NonInteractive", "-Command", ps],
        {
          timeout: 4000,
          windowsHide: true,
        }
      );
    } catch {
      // Ignore cleanup failures
    }
  }

  stopFava(silent = false): void {
    const proc = this.favaProc;
    const port =
      this.settings.favaPort > 0 && this.settings.favaPort < 65536
        ? this.settings.favaPort
        : 5000;
    this.favaProc = null;
    this.favaRunning = false;
    this.favaLedgerPath = null;

    try {
      const req = (window as unknown as { require?: (id: string) => unknown }).require;
      const cp = req?.("child_process") as
        | {
            execFileSync: (
              cmd: string,
              args: string[],
              opts: Record<string, unknown>
            ) => unknown;
          }
        | undefined;
      if (Platform.isWin && proc?.pid && cp) {
        try {
          cp.execFileSync(
            "taskkill",
            ["/pid", String(proc.pid), "/T", "/F"],
            {
              timeout: 4000,
              windowsHide: true,
            }
          );
        } catch {
          // Process tree may have already exited
        }
      }
      if (cp) {
        this.cleanupOrphanFavaOnPort(cp, port);
      }
      if (proc) {
        proc.kill();
      }
    } catch {
      // Ignore cleanup errors
    }

    if (!silent) {
      new Notice(bi("已停止 Fava 服务", "Stopped Fava server"));
    }
    this.notifyDataChanged();
  }

  async setDashboardTheme(theme: DashboardThemeId): Promise<void> {
    this.settings.dashboardTheme = setActiveDashboardTheme(theme);
    await this.saveSettings();
    this.notifyDataChanged();
  }

  async switchLedger(ledgerId: string): Promise<void> {
    this.settings.activeLedgerId = ledgerId;
    await this.saveSettings();
    this.undoStack = [];
    await this.reloadLedger();
  }

  async reloadLedger(): Promise<void> {
    const config =
      this.settings.ledgers.find((l) => l.id === this.settings.activeLedgerId) ||
      this.settings.ledgers[0];
    if (!config || !config.mainFile.trim()) {
      this.lastError = bi("请先在插件设置中配置有效的账本文件夹或 main.bean 路径", "Please configure a valid ledger folder or main.bean path in settings");
      this.notifyDataChanged();
      return;
    }

    const normalizedMain = normalizeMainFilePath(config.mainFile);
    if (normalizedMain !== config.mainFile) {
      config.mainFile = normalizedMain;
      await this.saveSettings();
    }

    this.loading = true;
    this.lastError = null;
    this.notifyDataChanged();

    try {
      const adapter = this.app.vault.adapter;
      const mainExists = await adapter.exists(normalizedMain);
      if (!mainExists) {
        this.currentLedger = null;
        this.lastError = bi(`未找到文件: ${normalizedMain}（可在下方或设置中点击「初始化空白账本」）`, `File not found: ${normalizedMain} (click Initialize Blank Ledger below or in settings)`);
        return;
      }

      const raw = await parseBeancountFile(normalizedMain, async (relPath) => {
        const exists = await adapter.exists(relPath);
        if (!exists) return null;
        return adapter.read(relPath);
      });
      this.currentLedger = buildLedgerData(
        raw,
        config,
        (this.settings.defaultCurrency || fallbackCurrency())
      );
    } catch (err) {
      this.lastError = (err as Error).message || String(err);
    } finally {
      this.loading = false;
      this.notifyDataChanged();
    }
  }

  async updatePosting(
    tx: Transaction,
    postingIndex: number,
    newAccount: string
  ): Promise<void> {
    await this.batchUpdate([{ tx, postingIndex, newAccount }]);
  }

  async batchUpdate(updates: PostingAccountUpdate[]): Promise<void> {
    if (updates.length === 0) return;
    this.suppressWatcherUntil = Date.now() + 1500;
    const undoEntries = await batchUpdatePostings(this.getFileAdapter(), updates);
    if (undoEntries.length > 0) {
      this.undoStack.push(undoEntries);
      if (this.undoStack.length > 20) this.undoStack.shift();
      new Notice(bi(`已更新 ${updates.length} 笔分录并写回 .bean`, `Updated ${updates.length} posting(s) in .bean`));
      await this.reloadLedger();
    }
  }

  async undoLastChange(): Promise<void> {
    const entries = this.undoStack.pop();
    if (!entries || entries.length === 0) return;
    this.suppressWatcherUntil = Date.now() + 1500;
    await restoreUndoEntries(this.getFileAdapter(), entries);
    new Notice(bi("已撤销上次写入", "Undid last change"));
    await this.reloadLedger();
  }

  openQuickEntry(): void {
    this.openTransactionModal(undefined, "tx");
  }

  openSchedulesModal(): void {
    if (!this.currentLedger) {
      new Notice(
        bi("请先打开 Beancount Studio 并加载账本", "Please open Beancount Studio and load a ledger first")
      );
      return;
    }
    new SchedulesModal(this.app, {
      ledger: this.currentLedger,
      accountAliases: this.settings.accountAliases,
      schedules: this.settings.scheduledTransactions ?? [],
      onSaveSchedules: (schedules) => this.saveScheduledTransactions(schedules),
      onPostOccurrence: (occ) => this.postScheduledOccurrence(occ),
      onReviewAndPostOccurrence: (occ) => this.reviewAndPostScheduledOccurrence(occ),
      onSkipOccurrence: (occ) => this.skipScheduledOccurrence(occ),
    }).open();
  }

  async saveScheduledTransactions(
    schedules: NonNullable<typeof this.settings.scheduledTransactions>
  ): Promise<void> {
    this.settings.scheduledTransactions = schedules;
    await this.saveSettings();
    this.notifyDataChanged();
  }

  reviewAndPostScheduledOccurrence(occ: DueOccurrence): void {
    if (!this.currentLedger) return;
    const s = occ.schedule;
    const prefillDraft: TransactionDraft = {
      date: occ.dueDate,
      flag: s.flag,
      payee: s.payee,
      narration: s.narration,
      tags: [...(s.tags || [])],
      links: [],
      postings: [
        { account: s.toAccount, amount: s.amount.toFixed(2), currency: s.currency },
        { account: s.fromAccount, amount: (-s.amount).toFixed(2), currency: s.currency },
      ],
    };
    this.openTransactionModal(undefined, "tx", {
      prefillDraft,
      prefillHint: bi(
        `确认计划交易「${s.name}」（到期日 ${occ.dueDate}）—— 若续费金额或账户有变动，可直接修改后写入；写入后自动推进下次到期日。`,
        `Confirm scheduled "${s.name}" (due ${occ.dueDate}) — adjust amount or accounts if needed before saving; next due date advances on save.`
      ),
      onSaveOverride: async (confirmedDraft) => {
        await this.postScheduledOccurrence(occ, confirmedDraft);
      },
    });
  }

  async postScheduledOccurrence(
    occ: DueOccurrence,
    draftOverride?: TransactionDraft
  ): Promise<void> {
    if (!this.currentLedger) return;
    const s = occ.schedule;
    const draft: TransactionDraft = draftOverride ?? {
      date: occ.dueDate,
      flag: s.flag,
      payee: s.payee,
      narration: s.narration,
      tags: [...(s.tags || [])],
      links: [],
      postings: [
        { account: s.toAccount, amount: s.amount.toFixed(2), currency: s.currency },
        { account: s.fromAccount, amount: (-s.amount).toFixed(2), currency: s.currency },
      ],
    };
    await this.saveMultiTransaction(draft);
    const list = this.settings.scheduledTransactions ?? [];
    this.settings.scheduledTransactions = list.map((item) =>
      item.id === s.id ? applyPostOccurrence(item, occ.dueDate) : item
    );
    await this.saveSettings();
    this.notifyDataChanged();
  }

  async skipScheduledOccurrence(occ: DueOccurrence): Promise<void> {
    const list = this.settings.scheduledTransactions ?? [];
    this.settings.scheduledTransactions = list.map((item) =>
      item.id === occ.schedule.id ? applySkipOccurrence(item, occ.dueDate) : item
    );
    await this.saveSettings();
    this.notifyDataChanged();
  }

  openSnippetsModal(): void {
    if (!this.currentLedger) {
      new Notice(
        bi("请先打开 Beancount Studio 并加载账本", "Please open Beancount Studio and load a ledger first")
      );
      return;
    }
    const ledger = this.currentLedger;
    new SnippetsModal(this.app, {
      ledger,
      accountAliases: this.settings.accountAliases,
      templates: this.getTemplatesForLedger(ledger.config.id),
      onSaveTemplate: (tpl) => this.saveTemplate(tpl),
      onDeleteTemplate: (id) => this.deleteTemplate(id),
      onPostNow: (draft) => this.saveMultiTransaction(draft),
      onOpenInEditor: (tpl) => {
        const prefillDraft: TransactionDraft = {
          date: new Date().toISOString().slice(0, 10),
          flag: tpl.flag,
          payee: tpl.payee,
          narration: tpl.narration,
          tags: [...(tpl.tags || [])],
          links: [...(tpl.links || [])],
          postings: tpl.postings.map((p) => ({ ...p })),
        };
        this.openTransactionModal(undefined, "tx", { prefillDraft });
      },
    }).open();
  }

  openAccountDetail(
    account: string,
    onViewAllTransactions: (account: string) => void
  ): void {
    if (!this.currentLedger) return;
    new AccountDetailModal(this.app, {
      ledger: this.currentLedger,
      account,
      accountAliases: this.settings.accountAliases,
      onViewAllTransactions,
      onEditTransaction: (tx) => this.openTransactionModal(tx, "tx"),
      onOpenSource: (tx) => this.openSourceAtLine(tx),
      onOpenBalanceModal: () => this.openTransactionModal(undefined, "balance"),
      onOpenQuickEntry: () => this.openTransactionModal(undefined, "tx"),
    }).open();
  }

  openTransactionModal(
    editTx?: Transaction,
    initialTab: TransactionModalTab = "tx",
    options?: {
      prefillDraft?: TransactionDraft;
      prefillHint?: string;
      onSaveOverride?: (draft: TransactionDraft) => Promise<void>;
    }
  ): void {
    if (!this.currentLedger) {
      new Notice(bi("请先打开 Beancount Studio 并加载账本", "Please open Beancount Studio and load a ledger first"));
      return;
    }
    const ledger = this.currentLedger;
    new TransactionModal(this.app, {
      ledger,
      accountAliases: this.settings.accountAliases,
      templates: this.getTemplatesForLedger(ledger.config.id),
      editTx,
      prefillDraft: options?.prefillDraft,
      prefillHint: options?.prefillHint,
      initialTab,
      onSaveTransaction:
        options?.onSaveOverride ?? ((draft) => this.saveMultiTransaction(draft)),
      onUpdateTransaction: (tx, draft) => this.updateFullTransaction(tx, draft),
      onDeleteTransaction: (tx) => this.deleteTransactionEntry(tx),
      onSaveBalance: (draft) => this.saveBalanceAssertion(draft),
      onSaveNote: (draft) => this.saveNoteDirective(draft),
      onSaveTemplate: (tpl) => this.saveTemplate(tpl),
      onDeleteTemplate: (id) => this.deleteTemplate(id),
      onOpenSnippets: () => this.openSnippetsModal(),
    }).open();
  }

  async saveMultiTransaction(draft: TransactionDraft): Promise<void> {
    if (!this.currentLedger) return;
    const ledger = this.currentLedger;
    const targetFile = resolveEntryFilePath(
      ledger.config.mainFile,
      draft.date,
      ledger.config.entryFilePattern
    );
    this.suppressWatcherUntil = Date.now() + 1500;
    const undo = await appendMultiTransaction(
      this.getFileAdapter(),
      targetFile,
      draft,
      ledger.config.insertBeforeMarker
    );
    const incUndos = await ensureIncludeChain(
      this.getFileAdapter(),
      ledger.config.mainFile,
      targetFile
    );
    this.undoStack.push([undo, ...incUndos]);
    if (this.undoStack.length > 20) this.undoStack.shift();
    new Notice(bi(`已写入 ${targetFile}`, `Saved to ${targetFile}`));
    await this.reloadLedger();
  }

  async updateFullTransaction(
    tx: Transaction,
    draft: TransactionDraft
  ): Promise<void> {
    this.suppressWatcherUntil = Date.now() + 1500;
    const undo = await replaceTransaction(this.getFileAdapter(), tx, draft);
    this.undoStack.push([undo]);
    if (this.undoStack.length > 20) this.undoStack.shift();
    new Notice(bi(`已更新交易: ${tx.filePath}:${tx.startLine}`, `Updated transaction: ${tx.filePath}:${tx.startLine}`));
    await this.reloadLedger();
  }

  async deleteTransactionEntry(tx: Transaction): Promise<void> {
    this.suppressWatcherUntil = Date.now() + 1500;
    const undo = await deleteTransaction(this.getFileAdapter(), tx);
    this.undoStack.push([undo]);
    if (this.undoStack.length > 20) this.undoStack.shift();
    new Notice(bi(`已删除交易: ${tx.filePath}:${tx.startLine}`, `Deleted transaction: ${tx.filePath}:${tx.startLine}`));
    await this.reloadLedger();
  }

  async saveBalanceAssertionsBatch(
    drafts: BalanceAssertionDraft[]
  ): Promise<void> {
    if (!this.currentLedger || drafts.length === 0) return;
    const ledger = this.currentLedger;
    this.suppressWatcherUntil = Date.now() + 2000;
    const res = await appendBalanceAssertionsBatch(
      this.getFileAdapter(),
      ledger.config.mainFile,
      ledger.config.entryFilePattern,
      ledger.config.insertBeforeMarker,
      drafts
    );
    if (res.undoEntries.length > 0) {
      this.undoStack.push(res.undoEntries);
      if (this.undoStack.length > 20) this.undoStack.shift();
    }
    new Notice(
      bi(`已写入 ${res.count} 条核账记录至 ${res.writtenFiles.join(", ")}`, `Saved ${res.count} balance assertion(s) to ${res.writtenFiles.join(", ")}`)
    );
    await this.reloadLedger();
  }

  async saveBalanceAssertion(draft: BalanceAssertionDraft): Promise<void> {
    if (!this.currentLedger) return;
    const ledger = this.currentLedger;
    const targetFile = resolveEntryFilePath(
      ledger.config.mainFile,
      draft.date,
      ledger.config.entryFilePattern
    );
    this.suppressWatcherUntil = Date.now() + 1500;
    const undo = await appendBalanceAssertion(
      this.getFileAdapter(),
      targetFile,
      draft,
      ledger.config.insertBeforeMarker
    );
    const incUndos = await ensureIncludeChain(
      this.getFileAdapter(),
      ledger.config.mainFile,
      targetFile
    );
    this.undoStack.push([undo, ...incUndos]);
    if (this.undoStack.length > 20) this.undoStack.shift();
    new Notice(bi(`已写入余额断言至 ${targetFile}`, `Saved balance assertion to ${targetFile}`));
    await this.reloadLedger();
  }

  async saveNoteDirective(draft: NoteDirectiveDraft): Promise<void> {
    if (!this.currentLedger) return;
    const ledger = this.currentLedger;
    const targetFile = resolveEntryFilePath(
      ledger.config.mainFile,
      draft.date,
      ledger.config.entryFilePattern
    );
    this.suppressWatcherUntil = Date.now() + 1500;
    const undo = await appendNoteDirective(
      this.getFileAdapter(),
      targetFile,
      draft,
      ledger.config.insertBeforeMarker
    );
    const incUndos = await ensureIncludeChain(
      this.getFileAdapter(),
      ledger.config.mainFile,
      targetFile
    );
    this.undoStack.push([undo, ...incUndos]);
    if (this.undoStack.length > 20) this.undoStack.shift();
    new Notice(bi(`已写入备注至 ${targetFile}`, `Saved note to ${targetFile}`));
    await this.reloadLedger();
  }

  getTemplatesForLedger(ledgerId?: string): TransactionTemplate[] {
    const activeId =
      ledgerId ?? this.currentLedger?.config.id ?? this.settings.activeLedgerId;
    return (this.settings.templates ?? []).filter(
      (t) => !t.ledgerId || t.ledgerId === activeId
    );
  }

  async saveTemplate(tpl: TransactionTemplate): Promise<void> {
    const stamped: TransactionTemplate = {
      ...tpl,
      ledgerId:
        tpl.ledgerId ??
        this.currentLedger?.config.id ??
        this.settings.activeLedgerId,
    };
    const exists = this.settings.templates.some((t) => t.id === stamped.id);
    this.settings.templates = exists
      ? this.settings.templates.map((t) => (t.id === stamped.id ? stamped : t))
      : [...this.settings.templates, stamped];
    await this.saveSettings();
    new Notice(bi(`已保存模板「${stamped.name}」`, `Saved template "${stamped.name}"`));
  }

  async deleteTemplate(templateId: string): Promise<void> {
    this.settings.templates = this.settings.templates.filter(
      (t) => t.id !== templateId
    );
    await this.saveSettings();
    new Notice(bi("已删除模板", "Deleted template"));
  }

  async setLedgerFavaDashboards(
    ledgerId: string,
    enabled: boolean
  ): Promise<void> {
    const config = this.settings.ledgers.find((l) => l.id === ledgerId);
    if (!config) return;
    config.enableFavaDashboards = enabled;
    await this.saveSettings();

    if (!config.mainFile.trim()) {
      new Notice(
        bi(
          "请先配置账本路径 / main.bean 后再生成模板",
          "Please set Ledger path / main.bean first"
        )
      );
      return;
    }

    const mainFile = normalizeMainFilePath(config.mainFile);
    const dir = dirname(mainFile);
    const dashboardsPath = dir ? `${dir}/dashboards.yaml` : "dashboards.yaml";
    const adapter = this.app.vault.adapter;

    if (await adapter.exists(mainFile)) {
      await withFileLock(mainFile, async () => {
        const raw = await adapter.read(mainFile);
        const res = toggleFavaDashboardDirectiveInMainBean(raw, enabled);
        if (res.changed) {
          await adapter.write(mainFile, res.content);
        }
      });
    }

    if (enabled) {
      if (!(await adapter.exists(dashboardsPath))) {
        const ccy =
          (this.currentLedger?.config.id === ledgerId
            ? this.currentLedger.operatingCurrency
            : "") ||
          this.settings.defaultCurrency ||
          fallbackCurrency();
        const yaml = generateFavaDashboardsYaml({
          currency: ccy,
          locale: getLocale(),
        });
        await adapter.write(dashboardsPath, yaml);
      }
      new Notice(
        bi(
          `已启用 Fava Dashboard 模板：${dashboardsPath}（需安装 pip install fava-dashboards）`,
          `Enabled Fava Dashboards: ${dashboardsPath} (requires pip install fava-dashboards)`
        )
      );
    } else {
      new Notice(
        bi(
          "已在 main.bean 中停用 fava_dashboards（保留 dashboards.yaml）",
          "Disabled fava_dashboards in main.bean (kept dashboards.yaml)"
        )
      );
    }

    if (this.settings.activeLedgerId === ledgerId) {
      await this.reloadLedger();
    }
  }

  async regenerateFavaDashboards(ledgerId: string): Promise<void> {
    const config = this.settings.ledgers.find((l) => l.id === ledgerId);
    if (!config || !config.mainFile.trim()) {
      new Notice(
        bi(
          "请先配置账本路径 / main.bean",
          "Please set Ledger path / main.bean first"
        )
      );
      return;
    }
    const mainFile = normalizeMainFilePath(config.mainFile);
    const dir = dirname(mainFile);
    const dashboardsPath = dir ? `${dir}/dashboards.yaml` : "dashboards.yaml";
    const ccy =
      (this.currentLedger?.config.id === ledgerId
        ? this.currentLedger.operatingCurrency
        : "") ||
      this.settings.defaultCurrency ||
      fallbackCurrency();
    const yaml = generateFavaDashboardsYaml({
      currency: ccy,
      locale: getLocale(),
    });
    await this.app.vault.adapter.write(dashboardsPath, yaml);
    new Notice(
      bi(
        `已重新生成 Fava Dashboard 模板：${dashboardsPath}`,
        `Regenerated Fava Dashboards template: ${dashboardsPath}`
      )
    );
  }

  openSourceAtLine(tx: Transaction): void {
    this.openBeanFileAtLine(tx.filePath, tx.startLine);
  }

  openBeanFileAtLine(filePath: string, lineNumber?: number): void {
    const abstractFile = this.app.vault.getAbstractFileByPath(filePath);
    if (abstractFile instanceof TFile) {
      void (async () => {
        const existingLeaves = this.app.workspace.getLeavesOfType(
          VIEW_TYPE_BEANCOUNT_FILE
        );
        let leaf =
          existingLeaves.find(
            (l) =>
              l.view instanceof BeancountFileView &&
              l.view.file?.path === abstractFile.path
          ) ?? null;

        if (!leaf) {
          leaf = this.app.workspace.getLeaf("tab");
          await leaf.openFile(abstractFile);
          if (!(leaf.view instanceof BeancountFileView)) {
            await leaf.setViewState({
              type: VIEW_TYPE_BEANCOUNT_FILE,
              state: { file: abstractFile.path },
              active: true,
            });
          }
        }

        await this.app.workspace.revealLeaf(leaf);
        if (leaf.view instanceof BeancountFileView && lineNumber && lineNumber > 0) {
          window.setTimeout(() => {
            if (leaf?.view instanceof BeancountFileView) {
              leaf.view.scrollToLine(lineNumber);
            }
          }, 60);
        }
      })();
      return;
    }

    new BeanSourceModal(this.app, {
      filePath,
      targetLine: lineNumber,
      readFile: (p) => this.readBeanFile(p),
      saveFile: (p, content) => this.saveBeanFile(p, content),
    }).open();
  }

  async readBeanFile(filePath: string): Promise<string> {
    const adapter = this.app.vault.adapter;
    if (!(await adapter.exists(filePath))) {
      throw new Error(bi(`找不到文件: ${filePath}`, `File not found: ${filePath}`));
    }
    return adapter.read(filePath);
  }

  async saveBeanFile(filePath: string, content: string): Promise<void> {
    const adapter = this.app.vault.adapter;
    this.suppressWatcherUntil = Date.now() + 1500;
    await adapter.write(filePath, content);
    new Notice(bi(`已保存 ${filePath}`, `Saved ${filePath}`));
    await this.reloadLedger();
  }

  async addAccount(draft: NewAccountDraft, targetFile: string): Promise<void> {
    this.suppressWatcherUntil = Date.now() + 1500;
    const undo = await addAccountDirective(this.getFileAdapter(), targetFile, draft);
    this.undoStack.push([undo]);
    new Notice(bi(`已新建账户 ${draft.account}`, `Created account ${draft.account}`));
    await this.reloadLedger();
  }

  async updateAccountName(account: AccountInfo, newName: string): Promise<void> {
    this.suppressWatcherUntil = Date.now() + 1500;
    const undo = await updateAccountDisplayName(this.getFileAdapter(), account, newName);
    this.undoStack.push([undo]);
    new Notice(bi(`已更新显示名称: ${account.name}`, `Updated display name: ${account.name}`));
    await this.reloadLedger();
  }

  async closeAccount(account: AccountInfo, closeDate: string): Promise<void> {
    this.suppressWatcherUntil = Date.now() + 1500;
    const undo = await closeAccountDirective(this.getFileAdapter(), account, closeDate);
    this.undoStack.push([undo]);
    new Notice(bi(`已停用账户: ${account.name}`, `Closed account: ${account.name}`));
    await this.reloadLedger();
  }

  async reopenAccount(account: AccountInfo): Promise<void> {
    this.suppressWatcherUntil = Date.now() + 1500;
    const undo = await reopenAccountDirective(this.getFileAdapter(), account);
    this.undoStack.push([undo]);
    new Notice(bi(`已重新启用账户: ${account.name}`, `Reopened account: ${account.name}`));
    await this.reloadLedger();
  }

  async addOpeningBalance(draft: OpeningBalanceDraft): Promise<void> {
    if (!this.currentLedger) return;
    const entryFile = resolveAccountsEntryPath(this.currentLedger.config.mainFile);
    this.suppressWatcherUntil = Date.now() + 1500;
    const undo = await addOpeningBalance(this.getFileAdapter(), entryFile, draft);
    this.undoStack.push([undo]);
    new Notice(bi(`已添加期初余额: ${draft.account}`, `Added opening balance: ${draft.account}`));
    await this.reloadLedger();
  }
}
