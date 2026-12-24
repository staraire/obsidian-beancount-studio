import { App, PluginSettingTab, Setting } from "obsidian";
import type BeancountStudioPlugin from "./main";
import type { PluginSettings } from "./types";
import { bi, setLocale, type LanguageSetting, fallbackCurrency } from "./i18n";

export const DEFAULT_SETTINGS: PluginSettings = {
  language: "auto",
  ledgers: [
    {
      id: "default",
      name: "Main Ledger",
      mainFile: "main.bean",
      entryFilePattern: "bills/{YYYY}/{YYYY}{MM}.bean",
      insertBeforeMarker: "; === Reconciliation ===",
      defaultFromAccount: "",
      defaultToAccount: "",
    },
  ],
  activeLedgerId: "default",
  defaultCurrency: "",
  expenseGroupDepth: 2,
  balanceGroupDepth: 2,
  uncategorizedAccounts: [
    "Expenses:Uncategorized",
    "Expenses:FIXME",
    "Expenses:Unknown",
  ],
  reviewKeywords: ["FIXME", "TODO"],
  accountAliases: {},
  anomalyThreshold: 500,
  anomalyMultiplier: 3,
  autoRefresh: true,
  formatOnSave: false,
  favaCommand: "fava",
  favaPort: 5000,
  templates: [],
  scheduledTransactions: [],
  onboardingCompleted: false,
  importCategoryRules: [],
  importAccountMaps: [],
};

type SettingsTabId = "ledgers" | "rules" | "aliases" | "general";

function getSettingsTabs(): Array<{ id: SettingsTabId; label: string }> {
  return [
    { id: "ledgers", label: bi("账本配置", "Ledgers") },
    { id: "rules", label: bi("账户与分类", "Accounts & Rules") },
    { id: "aliases", label: bi("账户别名", "Aliases") },
    { id: "general", label: bi("通用与提醒", "General & Alerts") },
  ];
}

function splitCommaList(value: string): string[] {
  return value
    .split(/[,，\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export class BeancountStudioSettingTab extends PluginSettingTab {
  plugin: BeancountStudioPlugin;
  private activeTab: SettingsTabId = "ledgers";
  private newAliasAccount = "";
  private newAliasLabel = "";
  private demoFolderPath = "DemoLedger";

  constructor(app: App, plugin: BeancountStudioPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    const tabBar = containerEl.createDiv({ cls: "bcs-settings-tabs" });
    for (const tab of getSettingsTabs()) {
      const btn = tabBar.createEl("button", {
        text: tab.label,
        cls: `bcs-settings-tab${this.activeTab === tab.id ? " active" : ""}`,
      });
      btn.type = "button";
      btn.addEventListener("click", () => {
        if (this.activeTab === tab.id) return;
        this.activeTab = tab.id;
        this.display();
      });
    }

    const panel = containerEl.createDiv({ cls: "bcs-settings-panel" });

    if (this.activeTab === "ledgers") {
      this.renderLedgersTab(panel);
    } else if (this.activeTab === "rules") {
      this.renderRulesTab(panel);
    } else if (this.activeTab === "aliases") {
      this.renderAliasesTab(panel);
    } else {
      this.renderGeneralTab(panel);
    }
  }

  private renderLedgersTab(containerEl: HTMLElement): void {
    new Setting(containerEl)
      .setName(bi("初始化向导 (Onboarding)", "Setup wizard"))
      .setDesc(
        bi(
          "通过 3 步可视化向导快速创建示例账本、空白账本或连接已有 .bean/.beancount 文件。",
          "Quickly create a demo ledger, blank ledger, or connect an existing .bean/.beancount file."
        )
      )
      .addButton((btn) =>
        btn
          .setButtonText(bi("运行初始化向导", "Run Setup Wizard"))
          .setCta()
          .onClick(() => {
            this.plugin.openOnboardingWizard("welcome", () => this.display());
          })
      );

    this.plugin.settings.ledgers.forEach((ledger, index) => {
      const box = containerEl.createDiv({ cls: "bcs-setting-ledger-box" });
      const header = new Setting(box).setName(
        bi(`账本 ${index + 1}`, `Ledger ${index + 1}`)
      );
      if (this.plugin.settings.ledgers.length > 1) {
        header.addExtraButton((btn) =>
          btn
            .setIcon("trash")
            .setTooltip(bi("删除此账本", "Remove this ledger"))
            .onClick(async () => {
              this.plugin.settings.ledgers.splice(index, 1);
              if (this.plugin.settings.activeLedgerId === ledger.id) {
                this.plugin.settings.activeLedgerId =
                  this.plugin.settings.ledgers[0].id;
              }
              await this.plugin.saveSettings();
              this.display();
              await this.plugin.reloadLedger();
            })
        );
      }

      new Setting(box).setName(bi("显示名称", "Display name")).addText((text) =>
        text
          .setPlaceholder("Main Ledger")
          .setValue(ledger.name)
          .onChange(async (val) => {
            ledger.name = val.trim() || ledger.id;
            await this.plugin.saveSettings();
            this.plugin.notifyDataChanged();
          })
      );

      new Setting(box)
        .setName(bi("账本路径 / main.bean", "Ledger path / main.bean"))
        .setDesc(
          bi(
            "相对于 Vault 根目录。可填文件夹（如 Finances/Ledger）或 main.bean 路径；若目录为空，可点击右侧「初始化空白账本」生成标准工程。",
            "Relative to vault root. Enter a folder (e.g. Finances/Ledger) or main.bean path. If empty, click Initialize Blank Ledger to scaffold a standard structure."
          )
        )
        .addText((text) => {
          text
            .setPlaceholder(
              bi(
                "Finances/Ledger 或 Finances/Ledger/main.bean",
                "Finances/Ledger or Finances/Ledger/main.bean"
              )
            )
            .setValue(ledger.mainFile)
            .onChange(async (val) => {
              ledger.mainFile = val.trim();
              await this.plugin.saveSettings();
            });
          text.inputEl.addClass("bcs-setting-w-260");
        })
        .addButton((btn) =>
          btn
            .setButtonText(bi("初始化空白账本", "Initialize Blank Ledger"))
            .onClick(async () => {
              await this.plugin.initLedgerFromTemplate(ledger.id, "empty");
              this.display();
            })
        );

      new Setting(box)
        .setName(bi("快速记账写入路径模板", "Quick entry file pattern"))
        .setDesc(
          bi(
            "相对于 main.bean 所在目录，支持 {YYYY}、{MM}、{DD}。留空则直接写入 main.bean。",
            "Relative to main.bean directory. Supports {YYYY}, {MM}, {DD}. Leave empty to write directly to main.bean."
          )
        )
        .addText((text) => {
          text
            .setPlaceholder("bills/{YYYY}/{YYYY}{MM}.bean")
            .setValue(ledger.entryFilePattern ?? "")
            .onChange(async (val) => {
              ledger.entryFilePattern = val.trim();
              await this.plugin.saveSettings();
            });
          text.inputEl.addClass("bcs-setting-w-260");
        });

      new Setting(box)
        .setName(
          bi("新交易插入标记（可选）", "Insert before marker (optional)")
        )
        .setDesc(
          bi(
            "若目标文件包含该注释行，新交易会插入到它之前；留空则追加到文件末尾。",
            "If the target file contains this comment line, new transactions are inserted before it; otherwise appended to the end."
          )
        )
        .addText((text) => {
          text
            .setPlaceholder(
              bi(
                "例如 ; === Reconciliation ===",
                "e.g. ; === Reconciliation ==="
              )
            )
            .setValue(ledger.insertBeforeMarker ?? "")
            .onChange(async (val) => {
              ledger.insertBeforeMarker = val;
              await this.plugin.saveSettings();
            });
          text.inputEl.addClass("bcs-setting-w-260");
        });

      new Setting(box)
        .setName(
          bi("默认支出/转出账户（可选）", "Default from / to accounts (optional)")
        )
        .setDesc(
          bi(
            "快速记一笔弹窗的默认 From / To 账户。",
            "Default From / To accounts for the Quick Entry modal."
          )
        )
        .addText((text) => {
          text
            .setPlaceholder(
              bi("From，如 Assets:Checking", "From, e.g. Assets:Checking")
            )
            .setValue(ledger.defaultFromAccount ?? "")
            .onChange(async (val) => {
              ledger.defaultFromAccount = val.trim();
              await this.plugin.saveSettings();
            });
          text.inputEl.addClass("bcs-setting-w-180");
        })
        .addText((text) => {
          text
            .setPlaceholder(
              bi("To，如 Expenses:Food", "To, e.g. Expenses:Food")
            )
            .setValue(ledger.defaultToAccount ?? "")
            .onChange(async (val) => {
              ledger.defaultToAccount = val.trim();
              await this.plugin.saveSettings();
            });
          text.inputEl.addClass("bcs-setting-w-180");
        });
    });

    new Setting(containerEl)
      .addButton((btn) =>
        btn
          .setButtonText(bi("+ 添加账本", "+ Add Ledger"))
          .setCta()
          .onClick(() => {
            this.plugin.openOnboardingWizard("add", () => this.display());
          })
      )
      .addButton((btn) =>
        btn
          .setButtonText(bi("手动添加配置行", "Add Entry Manually"))
          .onClick(async () => {
            const id = `ledger-${Date.now()}`;
            this.plugin.settings.ledgers.push({
              id,
              name: "New Ledger",
              mainFile: "",
              entryFilePattern: "bills/{YYYY}/{YYYY}{MM}.bean",
              insertBeforeMarker: "; === Reconciliation ===",
              defaultFromAccount: "",
              defaultToAccount: "",
            });
            await this.plugin.saveSettings();
            this.display();
          })
      );

    const demoBox = containerEl.createDiv({ cls: "bcs-setting-ledger-box" });
    new Setting(demoBox)
      .setName(bi("生成完整一年示例账本（Demo）", "Generate 1-year demo ledger"))
      .setDesc(
        bi(
          "输入一个 Vault 内的新目录或空目录路径，一键生成包含全年 12 个月虚拟流水的示例账本并自动添加到上方列表（不会覆盖已有文件）。",
          "Enter a new or empty folder path inside your vault to generate a 12-month sample ledger without overwriting existing files."
        )
      )
      .addText((text) => {
        text
          .setPlaceholder(bi("例如 Finances/Demo", "e.g. Finances/Demo"))
          .setValue(this.demoFolderPath)
          .onChange((val) => {
            this.demoFolderPath = val.trim();
          });
        text.inputEl.addClass("bcs-setting-w-220");
      })
      .addButton((btn) =>
        btn
          .setButtonText(bi("生成示例账本", "Create Demo Ledger"))
          .setCta()
          .onClick(async () => {
            const ok = await this.plugin.createDemoLedgerAtPath(
              this.demoFolderPath
            );
            if (ok) this.display();
          })
      );
  }

  private renderRulesTab(containerEl: HTMLElement): void {
    new Setting(containerEl)
      .setName(bi("支出分类聚合层级", "Expense grouping depth"))
      .setDesc(
        bi(
          "控制总览看板中 Expenses 账户的统计粒度。例如 Expenses:Food:Coffee 在 2 级时归入 Expenses:Food。",
          "Controls how Expenses accounts are grouped on the Overview tab (e.g. Expenses:Food:Coffee rolls up to Expenses:Food at depth 2)."
        )
      )
      .addDropdown((dd) => {
        dd.addOption("0", bi("完整末级账户 (不合并)", "Full leaf account"));
        dd.addOption(
          "2",
          bi("二级账户 (如 Expenses:Food)", "Depth 2 (e.g. Expenses:Food)")
        );
        dd.addOption(
          "3",
          bi(
            "三级账户 (如 Expenses:Food:Dining)",
            "Depth 3 (e.g. Expenses:Food:Dining)"
          )
        );
        dd.setValue(String(this.plugin.settings.expenseGroupDepth));
        dd.onChange(async (val) => {
          this.plugin.settings.expenseGroupDepth = Number(val);
          await this.plugin.saveSettings();
          this.plugin.notifyDataChanged();
        });
      });

    new Setting(containerEl)
      .setName(bi("资产负债分组层级", "Balance sheet grouping depth"))
      .setDesc(
        bi(
          "控制资产负债页中 Assets / Liabilities 账户的汇总层级。",
          "Controls how Assets and Liabilities accounts are grouped on the Balance Sheet tab."
        )
      )
      .addDropdown((dd) => {
        dd.addOption(
          "2",
          bi("二级账户 (如 Assets:Bank)", "Depth 2 (e.g. Assets:Bank)")
        );
        dd.addOption(
          "3",
          bi(
            "三级账户 (如 Assets:Bank:Checking)",
            "Depth 3 (e.g. Assets:Bank:Checking)"
          )
        );
        dd.setValue(String(this.plugin.settings.balanceGroupDepth));
        dd.onChange(async (val) => {
          this.plugin.settings.balanceGroupDepth = Number(val);
          await this.plugin.saveSettings();
          this.plugin.notifyDataChanged();
        });
      });

    new Setting(containerEl)
      .setName(bi("待审核 / 未分类账户", "Uncategorized / review accounts"))
      .setDesc(
        bi(
          "逗号分隔。命中这些账户的交易会出现在「审核与平账」队列中。",
          "Comma-separated. Transactions using these accounts appear in the Review & Reconcile queue."
        )
      )
      .addText((text) => {
        text
          .setPlaceholder("Expenses:Uncategorized, Expenses:FIXME")
          .setValue(this.plugin.settings.uncategorizedAccounts.join(", "))
          .onChange(async (val) => {
            this.plugin.settings.uncategorizedAccounts = splitCommaList(val);
            await this.plugin.saveSettings();
            this.plugin.notifyDataChanged();
          });
        text.inputEl.addClass("bcs-setting-w-300");
      });

    new Setting(containerEl)
      .setName(bi("待审核关键词", "Review keywords"))
      .setDesc(
        bi(
          "逗号分隔。商户、备注或元数据包含这些关键词时加入审核队列。",
          "Comma-separated. Transactions whose payee, narration, or metadata contain these keywords are flagged for review."
        )
      )
      .addText((text) => {
        text
          .setPlaceholder("FIXME, TODO")
          .setValue(this.plugin.settings.reviewKeywords.join(", "))
          .onChange(async (val) => {
            this.plugin.settings.reviewKeywords = splitCommaList(val);
            await this.plugin.saveSettings();
            this.plugin.notifyDataChanged();
          });
        text.inputEl.addClass("bcs-setting-w-260");
      });
  }

  private renderAliasesTab(containerEl: HTMLElement): void {
    containerEl.createEl("p", {
      text: bi(
        "用于覆盖 .bean 文件中的默认注释或英文账户名。显示名优先级：设置别名 > name 元数据 > ; 行尾注释 > 末级英文名。",
        "Override account display names from .bean files. Priority: Settings alias > name metadata > inline comment > leaf account name."
      ),
      cls: "setting-item-description",
    });

    const aliasEntries = Object.entries(this.plugin.settings.accountAliases);
    if (aliasEntries.length === 0) {
      containerEl.createDiv({
        text: bi(
          "暂无自定义别名。可在下方添加，例如 Expenses:Food → 餐饮。",
          "No custom aliases yet. Add one below (e.g. Expenses:Food → Dining)."
        ),
        cls: "bcs-muted",
      });
    } else {
      for (const [account, label] of aliasEntries) {
        new Setting(containerEl)
          .setName(account)
          .addText((text) =>
            text.setValue(label).onChange(async (val) => {
              const trimmed = val.trim();
              if (trimmed) {
                this.plugin.settings.accountAliases[account] = trimmed;
              } else {
                delete this.plugin.settings.accountAliases[account];
              }
              await this.plugin.saveSettings();
              this.plugin.notifyDataChanged();
            })
          )
          .addExtraButton((btn) =>
            btn
              .setIcon("trash")
              .setTooltip(bi("删除别名", "Delete alias"))
              .onClick(async () => {
                delete this.plugin.settings.accountAliases[account];
                await this.plugin.saveSettings();
                this.plugin.notifyDataChanged();
                this.display();
              })
          );
      }
    }

    new Setting(containerEl)
      .setName(bi("添加新别名", "Add alias"))
      .addText((text) => {
        text
          .setPlaceholder(
            bi("账户路径，如 Expenses:Food", "Account, e.g. Expenses:Food")
          )
          .setValue(this.newAliasAccount)
          .onChange((val) => {
            this.newAliasAccount = val.trim();
          });
        text.inputEl.addClass("bcs-setting-w-210");
      })
      .addText((text) => {
        text
          .setPlaceholder(bi("显示名称，如 餐饮", "Label, e.g. Dining"))
          .setValue(this.newAliasLabel)
          .onChange((val) => {
            this.newAliasLabel = val.trim();
          });
        text.inputEl.addClass("bcs-setting-w-140");
      })
      .addButton((btn) =>
        btn
          .setButtonText(bi("+ 添加", "+ Add"))
          .setCta()
          .onClick(async () => {
            if (!this.newAliasAccount || !this.newAliasLabel) return;
            this.plugin.settings.accountAliases[this.newAliasAccount] =
              this.newAliasLabel;
            this.newAliasAccount = "";
            this.newAliasLabel = "";
            await this.plugin.saveSettings();
            this.plugin.notifyDataChanged();
            this.display();
          })
      );
  }

  private renderGeneralTab(containerEl: HTMLElement): void {
    new Setting(containerEl)
      .setName(bi("界面语言 / Language", "Language"))
      .setDesc(
        bi(
          "默认自动跟随 Obsidian 语言；非中文环境将默认使用英文。看板和设置会立即更新，命令面板名称需重载 Obsidian 后生效。",
          "Follows Obsidian language automatically. All non-Chinese languages default to English. Dashboard and settings update immediately; Command Palette labels refresh after reloading Obsidian."
        )
      )
      .addDropdown((dd) => {
        dd.addOption(
          "auto",
          bi(
            "自动（跟随 Obsidian，其他语言默认英文）",
            "Auto (Follow Obsidian, default English)"
          )
        );
        dd.addOption("en", "English");
        dd.addOption("zh", "简体中文");
        dd.setValue(this.plugin.settings.language ?? "auto");
        dd.onChange(async (val) => {
          const lang = val as LanguageSetting;
          this.plugin.settings.language = lang;
          await this.plugin.saveSettings();
          setLocale(lang);
          this.plugin.refreshUiLocale();
          this.display();
        });
      });

    new Setting(containerEl)
      .setName(bi("自动监听 .bean 文件变更", "Watch .bean file changes"))
      .setDesc(
        bi(
          "当 Vault 中的 .bean 文件被外部修改时，自动刷新看板数据。",
          "Automatically reload the dashboard when .bean files are modified externally."
        )
      )
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.autoRefresh)
          .onChange(async (value) => {
            this.plugin.settings.autoRefresh = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName(bi("保存时自动格式化 .bean", "Format .bean on save"))
      .setDesc(
        bi(
          "在内置编辑器保存 .bean / .beancount 文件前自动对齐金额列与缩进。",
          "Automatically align posting amounts and indentation when saving .bean / .beancount files."
        )
      )
      .addToggle((toggle) =>
        toggle
          .setValue(Boolean(this.plugin.settings.formatOnSave))
          .onChange(async (value) => {
            this.plugin.settings.formatOnSave = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName(bi("默认主币种", "Default currency"))
      .setDesc(
        bi(
          "当账本未定义 option \"operating_currency\" 时使用的回退币种。",
          "Fallback currency when option \"operating_currency\" is not specified in main.bean."
        )
      )
      .addText((text) =>
        text
          .setPlaceholder(fallbackCurrency())
          .setValue(this.plugin.settings.defaultCurrency)
          .onChange(async (value) => {
            const ccy = value.trim().toUpperCase();
            this.plugin.settings.defaultCurrency = ccy;
            await this.plugin.saveSettings();
            this.plugin.notifyDataChanged();
          })
      );

    new Setting(containerEl)
      .setName(bi("大额消费提醒阈值", "Large expense threshold"))
      .setDesc(
        bi(
          "单笔支出达到该金额（主币种）时，在总览看板中标记为大额提醒。",
          "Flag single expenses at or above this amount (in operating currency) on the Overview tab."
        )
      )
      .addText((text) =>
        text
          .setPlaceholder("500")
          .setValue(String(this.plugin.settings.anomalyThreshold))
          .onChange(async (value) => {
            const parsed = Number(value);
            if (!Number.isNaN(parsed) && parsed > 0) {
              this.plugin.settings.anomalyThreshold = parsed;
              await this.plugin.saveSettings();
              this.plugin.notifyDataChanged();
            }
          })
      );

    new Setting(containerEl)
      .setName(bi("分类异常倍数", "Category anomaly multiplier"))
      .setDesc(
        bi(
          "当单笔支出高于该分类平均值的 N 倍（且 ≥ 200）时提示异常。",
          "Flag an expense when it exceeds N× the category average (and is at least 200)."
        )
      )
      .addText((text) =>
        text
          .setPlaceholder("3")
          .setValue(String(this.plugin.settings.anomalyMultiplier))
          .onChange(async (value) => {
            const parsed = Number(value);
            if (!Number.isNaN(parsed) && parsed >= 1.5) {
              this.plugin.settings.anomalyMultiplier = parsed;
              await this.plugin.saveSettings();
              this.plugin.notifyDataChanged();
            }
          })
      );

    new Setting(containerEl)
      .setName(bi("Fava Dashboard（桌面端）", "Fava dashboard (desktop)"))
      .setHeading();

    new Setting(containerEl)
      .setName(bi("Fava 启动命令", "Fava command"))
      .setDesc(
        bi(
          "用于从看板一键启动本地 Fava。需本机已安装 Python 与 fava。",
          "Command used to launch local Fava from the dashboard (requires Python and fava installed)."
        )
      )
      .addText((text) => {
        text
          .setPlaceholder(
            bi("fava 或 py -3 -m fava.cli", "fava or py -3 -m fava.cli")
          )
          .setValue(this.plugin.settings.favaCommand)
          .onChange(async (value) => {
            this.plugin.settings.favaCommand = value.trim() || "fava";
            await this.plugin.saveSettings();
          });
        text.inputEl.addClass("bcs-setting-w-240");
      });

    new Setting(containerEl)
      .setName(bi("Fava 端口", "Fava port"))
      .setDesc(
        bi(
          "本地 Fava 服务监听端口（默认 5000）。",
          "Port for the local Fava web server (default 5000)."
        )
      )
      .addText((text) =>
        text
          .setPlaceholder("5000")
          .setValue(String(this.plugin.settings.favaPort))
          .onChange(async (value) => {
            const parsed = parseInt(value, 10);
            if (!Number.isNaN(parsed) && parsed > 0 && parsed < 65536) {
              this.plugin.settings.favaPort = parsed;
              await this.plugin.saveSettings();
            }
          })
      );
  }
}
