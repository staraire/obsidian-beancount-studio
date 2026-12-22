import {
  FileSystemAdapter,
  Notice,
  Platform,
  Plugin,
  TAbstractFile,
  TFile,
  WorkspaceLeaf,
} from "obsidian";
import { parseBeancountFile } from "./parser/beancountParser";
import { buildLedgerData } from "./parser/ledgerEngine";
import {
  appendTransaction,
  batchUpdatePostings,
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
  normalizeMainFilePath,
  scaffoldLedger,
  type ScaffoldAdapter,
  type ScaffoldMode,
} from "./scaffold/ledgerTemplate";
import { BeancountStudioSettingTab, DEFAULT_SETTINGS } from "./settings";
import {
  BeancountStudioView,
  VIEW_TYPE_BEANCOUNT_STUDIO,
} from "./view";
import { QuickEntryModal } from "./ui/components/QuickEntryModal";
import { BeanSourceModal } from "./ui/components/BeanSourceModal";
import type {
  AccountInfo,
  LedgerData,
  NewTransactionDraft,
  PluginSettings,
  PostingAccountUpdate,
  Transaction,
  UndoEntry,
} from "./types";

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
  private favaProc: {
    pid?: number;
    kill: () => void;
    killed?: boolean;
  } | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();

    this.registerView(
      VIEW_TYPE_BEANCOUNT_STUDIO,
      (leaf: WorkspaceLeaf) => new BeancountStudioView(leaf, this)
    );

    this.addRibbonIcon("wallet", "打开 Beancount Studio", () => {
      void this.activateView();
    });

    this.addCommand({
      id: "open-beancount-studio",
      name: "打开 Beancount Studio 看板",
      callback: () => {
        void this.activateView();
      },
    });

    this.addCommand({
      id: "quick-add-transaction",
      name: "快速记一笔（写入 .bean）",
      callback: () => {
        this.openQuickEntry();
      },
    });

    this.addCommand({
      id: "launch-fava-dashboard",
      name: "启动 Fava Dashboard（桌面端）",
      callback: () => {
        void this.launchFava();
      },
    });

    this.addSettingTab(new BeancountStudioSettingTab(this.app, this));

    // Watch .bean file changes
    const handleFileEvent = (file: TAbstractFile) => {
      if (!this.settings.autoRefresh) return;
      if (Date.now() < this.suppressWatcherUntil) return;
      if (file instanceof TFile && file.extension === "bean") {
        this.scheduleRefresh();
      }
    };
    this.registerEvent(this.app.vault.on("modify", handleFileEvent));
    this.registerEvent(this.app.vault.on("create", handleFileEvent));
    this.registerEvent(this.app.vault.on("delete", handleFileEvent));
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
    };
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
      new Notice("请先填写账本文件夹或 main.bean 路径");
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
        currency: this.settings.defaultCurrency,
        mode,
      }
    );

    if (res.created) {
      const label = mode === "demo" ? "一年示例账本" : "标准空白账本";
      new Notice(`已生成${label}（${res.createdFiles.length} 个文件）`);
      await this.reloadLedger();
      return true;
    }

    if (res.reason === "dir-not-empty") {
      new Notice("目标文件夹非空，未覆盖现有文件");
    } else if (res.reason === "vault-root-not-allowed") {
      new Notice("请指定一个子文件夹（例如 Finances/Ledger），不要直接指向 Vault 根目录");
    } else if (res.reason === "main-exists") {
      new Notice("main.bean 已存在，直接加载现有账本");
      await this.reloadLedger();
    }
    return false;
  }

  async createDemoLedgerAtPath(folderPath: string): Promise<boolean> {
    const rawPath = folderPath.trim();
    if (!rawPath) {
      new Notice("请先输入示例账本的生成路径（例如 Finances/Demo）");
      return false;
    }
    const normalizedMain = normalizeMainFilePath(rawPath);
    this.suppressWatcherUntil = Date.now() + 2000;
    const res = await scaffoldLedger(
      this.getScaffoldAdapter(),
      normalizedMain,
      {
        title: "DEMO_LEDGER",
        currency: this.settings.defaultCurrency,
        mode: "demo",
      }
    );

    if (!res.created) {
      if (res.reason === "dir-not-empty") {
        new Notice("目标文件夹非空，请换一个空目录或新目录名");
      } else if (res.reason === "vault-root-not-allowed") {
        new Notice("请指定一个子文件夹（例如 Finances/Demo），不要直接指向 Vault 根目录");
      } else if (res.reason === "main-exists") {
        new Notice("该路径已存在 main.bean，未覆盖现有文件");
      }
      return false;
    }

    let existing = this.settings.ledgers.find(
      (l) => normalizeMainFilePath(l.mainFile) === normalizedMain
    );
    if (!existing) {
      existing = {
        id: `demo-${Date.now()}`,
        name: "示例账本 (Demo)",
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
    new Notice(`已生成完整一年示例账本（${res.createdFiles.length} 个文件）`);
    await this.reloadLedger();
    return true;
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
      new Notice("Fava 仅支持在 Obsidian 桌面端启动");
      return;
    }
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) {
      new Notice("当前 Vault 适配器不支持本地路径");
      return;
    }
    const config =
      this.settings.ledgers.find((l) => l.id === this.settings.activeLedgerId) ||
      this.settings.ledgers[0];
    if (!config || !config.mainFile.trim()) {
      new Notice("请先配置有效的账本 main.bean 路径");
      return;
    }

    const mainFile = normalizeMainFilePath(config.mainFile);
    if (!(await adapter.exists(mainFile))) {
      new Notice(`未找到文件: ${mainFile}`);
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
      new Notice("当前环境不支持启动本地进程");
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
      const proc = cp.spawn(cmd, ["-p", String(port), absMain], {
        cwd,
        env,
        shell: true,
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
        this.favaProc = null;
        this.favaRunning = false;
        this.favaLedgerPath = null;
        this.notifyDataChanged();
        new Notice(`启动 Fava 失败: ${(err as Error)?.message || String(err)}`);
      });

      proc.on("exit", (code: unknown) => {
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
              "未找到 Fava 命令：请先安装（pip install fava）或在「设置 → 通用与提醒 → Fava 启动命令」中填写完整路径",
              8000
            );
          } else {
            const detail = decoded.split(/\r?\n/).slice(-2).join(" ");
            new Notice(
              `Fava 已退出 (code ${String(code)})${detail ? `: ${detail}` : ""}`,
              8000
            );
          }
        }
      });

      window.setTimeout(() => {
        if (this.favaRunning && this.favaLedgerPath === absMain) {
          window.open(url, "_blank");
          new Notice(`Fava Dashboard 已启动: ${url}`);
        }
      }, 1200);
    } catch (err) {
      this.favaProc = null;
      this.favaRunning = false;
      this.favaLedgerPath = null;
      this.notifyDataChanged();
      new Notice(`启动 Fava 失败: ${(err as Error).message}`);
    }
  }

  stopFava(silent = false): void {
    const proc = this.favaProc;
    if (!proc) {
      this.favaRunning = false;
      this.favaLedgerPath = null;
      return;
    }
    this.favaProc = null;
    this.favaRunning = false;
    this.favaLedgerPath = null;

    try {
      if (Platform.isWin && proc.pid) {
        const req = (window as unknown as { require?: (id: string) => unknown }).require;
        const cp = req?.("child_process") as
          | {
              spawn: (
                cmd: string,
                args: string[],
                opts: Record<string, unknown>
              ) => void;
            }
          | undefined;
        cp?.spawn("taskkill", ["/pid", String(proc.pid), "/T", "/F"], {
          windowsHide: true,
        });
      }
      proc.kill();
    } catch {
      // Ignore cleanup errors
    }

    if (!silent) {
      new Notice("已停止 Fava 服务");
    }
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
      this.lastError = "请先在插件设置中配置有效的账本文件夹或 main.bean 路径";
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
        this.lastError = `未找到文件: ${normalizedMain}（可在下方或设置中点击「初始化空白账本」）`;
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
        this.settings.defaultCurrency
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
      new Notice(`已更新 ${updates.length} 笔分录并写回 .bean`);
      await this.reloadLedger();
    }
  }

  async undoLastChange(): Promise<void> {
    const entries = this.undoStack.pop();
    if (!entries || entries.length === 0) return;
    this.suppressWatcherUntil = Date.now() + 1500;
    await restoreUndoEntries(this.getFileAdapter(), entries);
    new Notice("已撤销上次写入");
    await this.reloadLedger();
  }

  openQuickEntry(): void {
    if (!this.currentLedger) {
      new Notice("请先打开 Beancount Studio 并加载账本");
      return;
    }
    const ledger = this.currentLedger;
    new QuickEntryModal(
      this.app,
      ledger,
      this.settings.accountAliases,
      async (draft: NewTransactionDraft) => {
        const targetFile = resolveEntryFilePath(
          ledger.config.mainFile,
          draft.date,
          ledger.config.entryFilePattern
        );
        this.suppressWatcherUntil = Date.now() + 1500;
        const undo = await appendTransaction(
          this.getFileAdapter(),
          targetFile,
          draft,
          ledger.config.insertBeforeMarker
        );
        this.undoStack.push([undo]);
        new Notice(`已写入 ${targetFile}`);
        await this.reloadLedger();
      }
    ).open();
  }

  openSourceAtLine(tx: Transaction): void {
    this.openBeanFileAtLine(tx.filePath, tx.startLine);
  }

  openBeanFileAtLine(filePath: string, lineNumber?: number): void {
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
      throw new Error(`找不到文件: ${filePath}`);
    }
    return adapter.read(filePath);
  }

  async saveBeanFile(filePath: string, content: string): Promise<void> {
    const adapter = this.app.vault.adapter;
    this.suppressWatcherUntil = Date.now() + 1500;
    await adapter.write(filePath, content);
    new Notice(`已保存 ${filePath}`);
    await this.reloadLedger();
  }

  async addAccount(draft: NewAccountDraft, targetFile: string): Promise<void> {
    this.suppressWatcherUntil = Date.now() + 1500;
    const undo = await addAccountDirective(this.getFileAdapter(), targetFile, draft);
    this.undoStack.push([undo]);
    new Notice(`已新建账户 ${draft.account}`);
    await this.reloadLedger();
  }

  async updateAccountName(account: AccountInfo, newName: string): Promise<void> {
    this.suppressWatcherUntil = Date.now() + 1500;
    const undo = await updateAccountDisplayName(this.getFileAdapter(), account, newName);
    this.undoStack.push([undo]);
    new Notice(`已更新显示名称: ${account.name}`);
    await this.reloadLedger();
  }

  async closeAccount(account: AccountInfo, closeDate: string): Promise<void> {
    this.suppressWatcherUntil = Date.now() + 1500;
    const undo = await closeAccountDirective(this.getFileAdapter(), account, closeDate);
    this.undoStack.push([undo]);
    new Notice(`已停用账户: ${account.name}`);
    await this.reloadLedger();
  }

  async reopenAccount(account: AccountInfo): Promise<void> {
    this.suppressWatcherUntil = Date.now() + 1500;
    const undo = await reopenAccountDirective(this.getFileAdapter(), account);
    this.undoStack.push([undo]);
    new Notice(`已重新启用账户: ${account.name}`);
    await this.reloadLedger();
  }

  async addOpeningBalance(draft: OpeningBalanceDraft): Promise<void> {
    if (!this.currentLedger) return;
    const entryFile = resolveAccountsEntryPath(this.currentLedger.config.mainFile);
    this.suppressWatcherUntil = Date.now() + 1500;
    const undo = await addOpeningBalance(this.getFileAdapter(), entryFile, draft);
    this.undoStack.push([undo]);
    new Notice(`已添加期初余额: ${draft.account}`);
    await this.reloadLedger();
  }
}
