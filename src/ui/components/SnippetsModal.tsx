import { App, Modal, Notice, Setting } from "obsidian";
import type {
  LedgerData,
  TransactionDraft,
  TransactionTemplate,
} from "../../types";
import { getTodayISO } from "../../scheduler/recurring";
import { formatMoney } from "../format";
import { bi, fallbackCurrency } from "../../i18n";
import { addAccountPickerSetting } from "./domAccountPicker";
import { applyModalTheme } from "../themes";

export interface SnippetsModalOptions {
  ledger: LedgerData;
  accountAliases?: Record<string, string>;
  templates: TransactionTemplate[];
  onSaveTemplate: (tpl: TransactionTemplate) => Promise<void>;
  onDeleteTemplate: (id: string) => Promise<void>;
  onPostNow: (draft: TransactionDraft) => Promise<void>;
  onOpenInEditor: (tpl: TransactionTemplate) => void;
}

export class SnippetsModal extends Modal {
  private opts: SnippetsModalOptions;
  private templates: TransactionTemplate[];
  private showAddForm = false;
  private editingId: string | null = null;

  constructor(app: App, opts: SnippetsModalOptions) {
    super(app);
    this.opts = opts;
    this.templates = [...opts.templates];
  }

  onOpen(): void {
    this.modalEl.addClass("bcs-modal-wide");
    applyModalTheme(this.modalEl);
    this.render();
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private render(): void {
    const { contentEl } = this;
    contentEl.empty();

    const header = contentEl.createDiv({ cls: "bcs-modal-header-row" });
    header.createEl("h2", { text: bi("交易模板片段 (Snippets)", "Transaction Snippets") });
    const addBtn = header.createEl("button", {
      cls: "bcs-btn bcs-btn-primary",
      text: this.showAddForm
        ? bi("收起表单", "Hide Form")
        : bi("+ 新增模板", "+ Add Snippet"),
    });
    addBtn.type = "button";
    addBtn.addEventListener("click", () => {
      if (this.showAddForm) {
        this.showAddForm = false;
        this.editingId = null;
      } else {
        this.showAddForm = true;
        this.editingId = null;
      }
      this.render();
    });

    if (this.showAddForm) {
      const existing = this.editingId
        ? this.templates.find((t) => t.id === this.editingId)
        : undefined;
      this.renderForm(contentEl, existing);
    }

    const list = contentEl.createDiv({ cls: "bcs-modal-section" });
    if (this.templates.length === 0) {
      list.createDiv({
        cls: "bcs-live-empty",
        text: bi(
          "暂无模板片段。添加高频消费/定投模板后，可在这里一键入账，或在 .bean 编辑器里直接输入名称补全。",
          "No snippets yet. Add frequent transactions to post in one click or autocomplete in the .bean editor."
        ),
      });
      return;
    }

    for (const tpl of this.templates) {
      const row = list.createDiv({ cls: "bcs-snippet-row" });
      const info = row.createDiv({ cls: "bcs-schedule-info" });
      info.createDiv({
        cls: "bcs-schedule-title",
        text: tpl.name,
      });
      const firstAmt = tpl.postings.find((p) => {
        const n = Number(p.amount);
        return p.amount !== undefined && p.amount !== "" && Number.isFinite(n) && n > 0;
      });
      const summary = [
        tpl.payee,
        tpl.narration,
        firstAmt && firstAmt.currency
          ? formatMoney(Number(firstAmt.amount), firstAmt.currency)
          : "",
      ]
        .filter(Boolean)
        .join(" · ");
      info.createDiv({
        cls: "bcs-schedule-sub bcs-mono",
        text: summary || tpl.postings.map((p) => p.account).join(" / "),
      });

      const actions = row.createDiv({ cls: "bcs-btn-group" });
      const postBtn = actions.createEl("button", {
        cls: "bcs-btn bcs-btn-primary",
        text: bi("一键入账", "Post Today"),
      });
      postBtn.type = "button";
      postBtn.addEventListener("click", () => {
        postBtn.disabled = true;
        void (async () => {
          try {
            await this.opts.onPostNow({
              date: getTodayISO(),
              flag: tpl.flag,
              payee: tpl.payee,
              narration: tpl.narration,
              tags: [...(tpl.tags || [])],
              links: [...(tpl.links || [])],
              postings: tpl.postings.map((p) => ({ ...p })),
            });
            new Notice(bi(`已按模板入账：${tpl.name}`, `Posted snippet: ${tpl.name}`));
            this.close();
          } catch (err) {
            new Notice(String(err));
            postBtn.disabled = false;
          }
        })();
      });

      const fillBtn = actions.createEl("button", {
        cls: "bcs-btn",
        text: bi("填充记账", "Fill Form"),
      });
      fillBtn.type = "button";
      fillBtn.addEventListener("click", () => {
        this.close();
        this.opts.onOpenInEditor(tpl);
      });

      const editTplBtn = actions.createEl("button", {
        cls: "bcs-btn",
        text: bi("编辑", "Edit"),
      });
      editTplBtn.type = "button";
      editTplBtn.addEventListener("click", () => {
        this.editingId = tpl.id;
        this.showAddForm = true;
        this.render();
      });

      const delBtn = actions.createEl("button", {
        cls: "bcs-btn",
        text: bi("删除", "Delete"),
      });
      delBtn.type = "button";
      delBtn.addEventListener("click", () => {
        void (async () => {
          await this.opts.onDeleteTemplate(tpl.id);
          this.templates = this.templates.filter((t) => t.id !== tpl.id);
          this.render();
        })();
      });
    }
  }

  private renderForm(
    container: HTMLElement,
    existing?: TransactionTemplate
  ): void {
    const form = container.createDiv({ cls: "bcs-modal-form" });
    form.createEl("h4", {
      text: existing
        ? bi("编辑模板", "Edit Snippet")
        : bi("新增模板", "Add Snippet"),
    });
    const accounts = Array.from(this.opts.ledger.accounts.values())
      .filter((a) => !a.closeDate)
      .sort((a, b) => a.name.localeCompare(b.name));
    const defaultFrom =
      accounts.find((a) => a.kind === "Assets")?.name || "Assets:Cash";
    const defaultTo =
      accounts.find((a) => a.kind === "Expenses")?.name || "Expenses:Uncategorized";
    const defaultCcy = this.opts.ledger.operatingCurrency || fallbackCurrency();

    const posPosting = existing?.postings.find((p) => Number(p.amount) > 0);
    const negPosting = existing?.postings.find((p) => Number(p.amount) < 0);

    let name = existing?.name ?? "";
    let payee = existing?.payee ?? "";
    let narration = existing?.narration ?? "";
    let amount = posPosting ? Math.abs(Number(posPosting.amount)) : 0;
    let currency = posPosting?.currency || negPosting?.currency || defaultCcy;
    let fromAccount = negPosting?.account || defaultFrom;
    let toAccount = posPosting?.account || defaultTo;
    let tagsRaw = existing?.tags?.join(", ") ?? "";

    new Setting(form).setName(bi("模板名称", "Snippet Name")).addText((t) =>
      t
        .setValue(name)
        .setPlaceholder(bi("如：地铁通勤 / 早餐咖啡", "e.g. Subway / Coffee"))
        .onChange((v) => {
          name = v.trim();
        })
    );
    new Setting(form).setName(bi("商户 (Payee)", "Payee")).addText((t) =>
      t.setValue(payee).onChange((v) => {
        payee = v.trim();
      })
    );
    new Setting(form).setName(bi("摘要 (Narration)", "Narration")).addText((t) =>
      t.setValue(narration).onChange((v) => {
        narration = v.trim();
      })
    );
    new Setting(form).setName(bi("金额", "Amount")).addText((t) => {
      t.inputEl.type = "number";
      t.setValue(amount > 0 ? String(amount) : "")
        .setPlaceholder("15.00")
        .onChange((v) => {
          amount = Number(v) || 0;
        });
    });
    new Setting(form).setName(bi("币种", "Currency")).addText((t) =>
      t.setValue(currency).onChange((v) => {
        currency = v.trim().toUpperCase() || defaultCcy;
      })
    );
    const fromAccounts = [...accounts].sort((a, b) => {
      const rank = (k: string) =>
        k === "Assets" ? 0 : k === "Liabilities" ? 1 : k === "Income" ? 2 : 3;
      const d = rank(a.kind) - rank(b.kind);
      return d !== 0 ? d : a.name.localeCompare(b.name);
    });
    const toAccounts = [...accounts].sort((a, b) => {
      const rank = (k: string) =>
        k === "Expenses" ? 0 : k === "Assets" ? 1 : k === "Liabilities" ? 2 : 3;
      const d = rank(a.kind) - rank(b.kind);
      return d !== 0 ? d : a.name.localeCompare(b.name);
    });

    addAccountPickerSetting(form, {
      label: bi("转出账户", "From Account"),
      accounts: fromAccounts,
      accountAliases: this.opts.accountAliases,
      initialValue: fromAccount,
      onChange: (v) => {
        fromAccount = v;
      },
    });
    addAccountPickerSetting(form, {
      label: bi("分类/转入账户", "To Account"),
      accounts: toAccounts,
      accountAliases: this.opts.accountAliases,
      initialValue: toAccount,
      onChange: (v) => {
        toAccount = v;
      },
    });
    new Setting(form).setName(bi("标签（逗号分隔）", "Tags (comma-separated)")).addText((t) =>
      t
        .setValue(tagsRaw)
        .setPlaceholder("coffee, work")
        .onChange((v) => {
          tagsRaw = v;
        })
    );

    new Setting(form)
      .addButton((b) =>
        b.setButtonText(bi("取消", "Cancel")).onClick(() => {
          this.showAddForm = false;
          this.editingId = null;
          this.render();
        })
      )
      .addButton((b) =>
        b
          .setButtonText(
            existing
              ? bi("保存修改", "Save Changes")
              : bi("保存模板", "Save Snippet")
          )
          .setCta()
          .onClick(async () => {
            if (!name || amount <= 0) {
              new Notice(
                bi("请填写模板名称和大于 0 的金额", "Enter a snippet name and amount > 0")
              );
              return;
            }
            const tpl: TransactionTemplate = {
              id: existing?.id ?? `tpl-${Date.now()}`,
              ledgerId: existing?.ledgerId ?? this.opts.ledger.config.id,
              name,
              flag: existing?.flag ?? "*",
              payee: payee || name,
              narration: narration || name,
              tags: tagsRaw
                .split(/[,，\s]+/)
                .map((s) => s.trim().replace(/^#/, ""))
                .filter(Boolean),
              links: existing?.links ? [...existing.links] : [],
              postings: [
                { account: toAccount, amount: amount.toFixed(2), currency },
                { account: fromAccount, amount: (-amount).toFixed(2), currency },
              ],
            };
            await this.opts.onSaveTemplate(tpl);
            this.templates = existing
              ? this.templates.map((t) => (t.id === existing.id ? tpl : t))
              : [...this.templates, tpl];
            this.showAddForm = false;
            this.editingId = null;
            this.render();
          })
      );
  }
}
