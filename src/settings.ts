import { App, PluginSettingTab, Setting } from "obsidian";
import type BeancountStudioPlugin from "./main";
import type { PluginSettings } from "./types";

export const DEFAULT_SETTINGS: PluginSettings = {
  ledgers: [
    {
      id: "default",
      name: "Main Ledger",
      mainFile: "main.bean",
      entryFilePattern: "bills/{YYYY}/{YYYY}{MM}.bean",
      insertBeforeMarker: "",
      defaultFromAccount: "",
      defaultToAccount: "",
    },
  ],
  activeLedgerId: "default",
  defaultCurrency: "CNY",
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
  favaCommand: "fava",
  favaPort: 5000,
  templates: [],
  onboardingCompleted: false,
  importCategoryRules: [],
  importAccountMaps: [],
};

type SettingsTabId = "ledgers" | "rules" | "aliases" | "general";

const SETTINGS_TABS: Array<{ id: SettingsTabId; label: string }> = [
  { id: "ledgers", label: "账本配置" },
  { id: "rules", label: "账户与分类" },
  { id: "aliases", label: "账户别名" },
  { id: "general", label: "通用与提醒" },
];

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

    containerEl.createEl("h2", { text: "Beancount Studio 设置" });

    const tabBar = containerEl.createDiv({ cls: "bcs-settings-tabs" });
    for (const tab of SETTINGS_TABS) {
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
      .setName("初始化向导 (Onboarding)")
      .setDesc("通过 3 步可视化向导快速创建示例账本、空白账本或连接已有 .bean/.beancount 文件。")
      .addButton((btn) =>
        btn
          .setButtonText("运行初始化向导")
          .setCta()
          .onClick(() => {
            this.plugin.openOnboardingWizard("welcome", () => this.display());
          })
      );

    this.plugin.settings.ledgers.forEach((ledger, index) => {
      const box = containerEl.createDiv({ cls: "bcs-setting-ledger-box" });
      const header = new Setting(box).setName(`账本 ${index + 1}`);
      if (this.plugin.settings.ledgers.length > 1) {
        header.addExtraButton((btn) =>
          btn
            .setIcon("trash")
            .setTooltip("删除此账本")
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

      new Setting(box).setName("显示名称").addText((text) =>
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
        .setName("账本路径 / main.bean")
        .setDesc(
          "相对于 Vault 根目录。可填文件夹（如 Finances/Ledger）或 main.bean 路径；若目录为空，可点击右侧「初始化空白账本」生成标准工程。"
        )
        .addText((text) => {
          text
            .setPlaceholder("Finances/Ledger 或 Finances/Ledger/main.bean")
            .setValue(ledger.mainFile)
            .onChange(async (val) => {
              ledger.mainFile = val.trim();
              await this.plugin.saveSettings();
            });
          text.inputEl.style.width = "260px";
        })
        .addButton((btn) =>
          btn.setButtonText("初始化空白账本").onClick(async () => {
            await this.plugin.initLedgerFromTemplate(ledger.id, "empty");
            this.display();
          })
        );

      new Setting(box)
        .setName("快速记账写入路径模板")
        .setDesc(
          "相对于 main.bean 所在目录，支持 {YYYY}、{MM}、{DD}。留空则直接写入 main.bean。"
        )
        .addText((text) => {
          text
            .setPlaceholder("bills/{YYYY}/{YYYY}{MM}.bean")
            .setValue(ledger.entryFilePattern ?? "")
            .onChange(async (val) => {
              ledger.entryFilePattern = val.trim();
              await this.plugin.saveSettings();
            });
          text.inputEl.style.width = "260px";
        });

      new Setting(box)
        .setName("新交易插入标记（可选）")
        .setDesc("若目标文件包含该注释行，新交易会插入到它之前；留空则追加到文件末尾。")
        .addText((text) => {
          text
            .setPlaceholder("例如 ; === Reconciliation ===")
            .setValue(ledger.insertBeforeMarker ?? "")
            .onChange(async (val) => {
              ledger.insertBeforeMarker = val;
              await this.plugin.saveSettings();
            });
          text.inputEl.style.width = "260px";
        });

      new Setting(box)
        .setName("默认支出/转出账户（可选）")
        .setDesc("快速记一笔弹窗的默认 From / To 账户。")
        .addText((text) => {
          text
            .setPlaceholder("From，如 Assets:Checking")
            .setValue(ledger.defaultFromAccount ?? "")
            .onChange(async (val) => {
              ledger.defaultFromAccount = val.trim();
              await this.plugin.saveSettings();
            });
          text.inputEl.style.width = "180px";
        })
        .addText((text) => {
          text
            .setPlaceholder("To，如 Expenses:Food")
            .setValue(ledger.defaultToAccount ?? "")
            .onChange(async (val) => {
              ledger.defaultToAccount = val.trim();
              await this.plugin.saveSettings();
            });
          text.inputEl.style.width = "180px";
        });
    });

    new Setting(containerEl)
      .addButton((btn) =>
        btn
          .setButtonText("+ 添加账本")
          .setCta()
          .onClick(() => {
            this.plugin.openOnboardingWizard("add", () => this.display());
          })
      )
      .addButton((btn) =>
        btn.setButtonText("手动添加配置行").onClick(async () => {
          const id = `ledger-${Date.now()}`;
          this.plugin.settings.ledgers.push({
            id,
            name: "New Ledger",
            mainFile: "",
            entryFilePattern: "bills/{YYYY}/{YYYY}{MM}.bean",
            insertBeforeMarker: "",
            defaultFromAccount: "",
            defaultToAccount: "",
          });
          await this.plugin.saveSettings();
          this.display();
        })
      );

    const demoBox = containerEl.createDiv({ cls: "bcs-setting-ledger-box" });
    new Setting(demoBox)
      .setName("生成完整一年示例账本（Demo）")
      .setDesc(
        "输入一个 Vault 内的新目录或空目录路径，一键生成包含全年 12 个月虚拟流水的示例账本并自动添加到上方列表（不会覆盖已有文件）。"
      )
      .addText((text) => {
        text
          .setPlaceholder("例如 Finances/Demo")
          .setValue(this.demoFolderPath)
          .onChange((val) => {
            this.demoFolderPath = val.trim();
          });
        text.inputEl.style.width = "220px";
      })
      .addButton((btn) =>
        btn
          .setButtonText("生成示例账本")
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
      .setName("支出分类聚合层级")
      .setDesc(
        "控制总览看板中 Expenses 账户的统计粒度。例如 Expenses:Food:Coffee 在 2 级时归入 Expenses:Food。"
      )
      .addDropdown((dd) => {
        dd.addOption("0", "完整末级账户 (不合并)");
        dd.addOption("2", "二级账户 (如 Expenses:Food)");
        dd.addOption("3", "三级账户 (如 Expenses:Food:Dining)");
        dd.setValue(String(this.plugin.settings.expenseGroupDepth));
        dd.onChange(async (val) => {
          this.plugin.settings.expenseGroupDepth = Number(val);
          await this.plugin.saveSettings();
          this.plugin.notifyDataChanged();
        });
      });

    new Setting(containerEl)
      .setName("资产负债分组层级")
      .setDesc("控制资产负债页中 Assets / Liabilities 账户的汇总层级。")
      .addDropdown((dd) => {
        dd.addOption("2", "二级账户 (如 Assets:Bank)");
        dd.addOption("3", "三级账户 (如 Assets:Bank:Checking)");
        dd.setValue(String(this.plugin.settings.balanceGroupDepth));
        dd.onChange(async (val) => {
          this.plugin.settings.balanceGroupDepth = Number(val);
          await this.plugin.saveSettings();
          this.plugin.notifyDataChanged();
        });
      });

    new Setting(containerEl)
      .setName("待审核 / 未分类账户")
      .setDesc("逗号分隔。命中这些账户的交易会出现在「审核与平账」队列中。")
      .addText((text) => {
        text
          .setPlaceholder("Expenses:Uncategorized, Expenses:FIXME")
          .setValue(this.plugin.settings.uncategorizedAccounts.join(", "))
          .onChange(async (val) => {
            this.plugin.settings.uncategorizedAccounts = splitCommaList(val);
            await this.plugin.saveSettings();
            this.plugin.notifyDataChanged();
          });
        text.inputEl.style.width = "300px";
      });

    new Setting(containerEl)
      .setName("待审核关键词")
      .setDesc("逗号分隔。商户、备注或元数据包含这些关键词时加入审核队列。")
      .addText((text) => {
        text
          .setPlaceholder("FIXME, TODO")
          .setValue(this.plugin.settings.reviewKeywords.join(", "))
          .onChange(async (val) => {
            this.plugin.settings.reviewKeywords = splitCommaList(val);
            await this.plugin.saveSettings();
            this.plugin.notifyDataChanged();
          });
        text.inputEl.style.width = "260px";
      });
  }

  private renderAliasesTab(containerEl: HTMLElement): void {
    containerEl.createEl("p", {
      text: "用于覆盖 .bean 文件中的默认注释或英文账户名。显示名优先级：设置别名 > name 元数据 > ; 行尾注释 > 末级英文名。",
      cls: "setting-item-description",
    });

    const aliasEntries = Object.entries(this.plugin.settings.accountAliases);
    if (aliasEntries.length === 0) {
      containerEl.createDiv({
        text: "暂无自定义别名。可在下方添加，例如 Expenses:Food → 餐饮。",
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
              .setTooltip("删除别名")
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
      .setName("添加新别名")
      .addText((text) => {
        text
          .setPlaceholder("账户路径，如 Expenses:Food")
          .setValue(this.newAliasAccount)
          .onChange((val) => {
            this.newAliasAccount = val.trim();
          });
        text.inputEl.style.width = "210px";
      })
      .addText((text) => {
        text
          .setPlaceholder("显示名称，如 餐饮")
          .setValue(this.newAliasLabel)
          .onChange((val) => {
            this.newAliasLabel = val.trim();
          });
        text.inputEl.style.width = "140px";
      })
      .addButton((btn) =>
        btn
          .setButtonText("+ 添加")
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
      .setName("自动监听 .bean 文件变更")
      .setDesc("当 Vault 中的 .bean 文件被外部修改时，自动刷新看板数据。")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.autoRefresh)
          .onChange(async (value) => {
            this.plugin.settings.autoRefresh = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("默认主币种")
      .setDesc("当账本未定义 option \"operating_currency\" 时使用的回退币种。")
      .addText((text) =>
        text
          .setPlaceholder("CNY")
          .setValue(this.plugin.settings.defaultCurrency)
          .onChange(async (value) => {
            const ccy = value.trim().toUpperCase();
            if (ccy) {
              this.plugin.settings.defaultCurrency = ccy;
              await this.plugin.saveSettings();
              this.plugin.notifyDataChanged();
            }
          })
      );

    new Setting(containerEl)
      .setName("大额消费提醒阈值")
      .setDesc("单笔支出达到该金额（主币种）时，在总览看板中标记为大额提醒。")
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
      .setName("分类异常倍数")
      .setDesc("当单笔支出高于该分类平均值的 N 倍（且 ≥ 200）时提示异常。")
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

    containerEl.createEl("h3", { text: "Fava Dashboard（桌面端）" });

    new Setting(containerEl)
      .setName("Fava 启动命令")
      .setDesc("用于从看板一键启动本地 Fava。需本机已安装 Python 与 fava。")
      .addText((text) => {
        text
          .setPlaceholder("fava 或 py -3 -m fava.cli")
          .setValue(this.plugin.settings.favaCommand)
          .onChange(async (value) => {
            this.plugin.settings.favaCommand = value.trim() || "fava";
            await this.plugin.saveSettings();
          });
        text.inputEl.style.width = "240px";
      });

    new Setting(containerEl)
      .setName("Fava 端口")
      .setDesc("本地 Fava 服务监听端口（默认 5000）。")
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
