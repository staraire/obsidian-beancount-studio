import { App, Modal, Notice, Setting } from "obsidian";
import type { LedgerData, NewTransactionDraft } from "../../types";
import { getAccountLabel } from "../../analytics/metrics";
import { bi, fallbackCurrency } from "../../i18n";
import { applyModalTheme } from "../themes";

function todayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export class QuickEntryModal extends Modal {
  private ledger: LedgerData;
  private aliases: Record<string, string>;
  private onSubmit: (draft: NewTransactionDraft) => Promise<void>;
  private draft: NewTransactionDraft;

  constructor(
    app: App,
    ledger: LedgerData,
    aliases: Record<string, string>,
    onSubmit: (draft: NewTransactionDraft) => Promise<void>
  ) {
    super(app);
    this.ledger = ledger;
    this.aliases = aliases;
    this.onSubmit = onSubmit;

    const fromCandidates = Array.from(ledger.accounts.values())
      .filter(
        (a) =>
          (a.kind === "Assets" || a.kind === "Liabilities" || a.kind === "Income") &&
          !a.closeDate
      )
      .sort((a, b) => a.name.localeCompare(b.name));
    const toCandidates = Array.from(ledger.accounts.values())
      .filter(
        (a) =>
          (a.kind === "Expenses" || a.kind === "Assets" || a.kind === "Liabilities") &&
          !a.closeDate
      )
      .sort((a, b) => a.name.localeCompare(b.name));

    const defaultFrom =
      ledger.config.defaultFromAccount &&
      fromCandidates.some((a) => a.name === ledger.config.defaultFromAccount)
        ? ledger.config.defaultFromAccount
        : fromCandidates[0]?.name || "Assets:Cash";

    const defaultTo =
      ledger.config.defaultToAccount &&
      toCandidates.some((a) => a.name === ledger.config.defaultToAccount)
        ? ledger.config.defaultToAccount
        : toCandidates.find((a) => a.kind === "Expenses")?.name ||
          toCandidates[0]?.name ||
          "Expenses:Uncategorized";

    this.draft = {
      date: todayStr(),
      flag: "*",
      payee: "",
      narration: "",
      amount: 0,
      currency: ledger.operatingCurrency || fallbackCurrency(),
      fromAccount: defaultFrom,
      toAccount: defaultTo,
      categoryNote: "",
    };
  }

  onOpen(): void {
    const { contentEl, modalEl } = this;
    applyModalTheme(modalEl);
    contentEl.empty();
    contentEl.createEl("h2", { text: bi("快速记一笔", "Quick Entry") });

    const fromAccounts = Array.from(this.ledger.accounts.values())
      .filter(
        (a) =>
          (a.kind === "Assets" || a.kind === "Liabilities" || a.kind === "Income") &&
          !a.closeDate
      )
      .sort((a, b) => a.name.localeCompare(b.name));
    const toAccounts = Array.from(this.ledger.accounts.values())
      .filter(
        (a) =>
          (a.kind === "Expenses" || a.kind === "Assets" || a.kind === "Liabilities") &&
          !a.closeDate
      )
      .sort((a, b) => a.name.localeCompare(b.name));

    new Setting(contentEl).setName(bi("日期", "Date")).addText((text) => {
      text.inputEl.type = "date";
      text
        .setValue(this.draft.date)
        .onChange((val) => {
          this.draft.date = val.trim();
        });
    });

    new Setting(contentEl).setName(bi("商户 / 收款方", "Payee")).addText((text) =>
      text
        .setPlaceholder(bi("例如：Coffee Shop", "e.g. Coffee Shop"))
        .setValue(this.draft.payee)
        .onChange((val) => {
          this.draft.payee = val;
        })
    );

    new Setting(contentEl).setName(bi("备注 / 说明", "Narration")).addText((text) =>
      text
        .setPlaceholder(bi("例如：Lunch", "e.g. Lunch"))
        .setValue(this.draft.narration)
        .onChange((val) => {
          this.draft.narration = val;
        })
    );

    new Setting(contentEl).setName(bi(`金额 (${this.draft.currency})`, `Amount (${this.draft.currency})`)).addText((text) =>
      text
        .setPlaceholder("0.00")
        .setValue("")
        .onChange((val) => {
          const num = parseFloat(val);
          this.draft.amount = Number.isNaN(num) ? 0 : num;
        })
    );

    new Setting(contentEl).setName(bi("来源账户 (From / 负向)", "From Account (-)")).addDropdown((dd) => {
      for (const acc of fromAccounts) {
        dd.addOption(
          acc.name,
          `${getAccountLabel(acc.name, this.ledger.accounts, this.aliases)} (${acc.name})`
        );
      }
      dd.setValue(this.draft.fromAccount);
      dd.onChange((val) => {
        this.draft.fromAccount = val;
      });
    });

    new Setting(contentEl).setName(bi("去向账户 (To / 正向)", "To Account (+)")).addDropdown((dd) => {
      for (const acc of toAccounts) {
        dd.addOption(
          acc.name,
          `${getAccountLabel(acc.name, this.ledger.accounts, this.aliases)} (${acc.name})`
        );
      }
      dd.setValue(this.draft.toAccount);
      dd.onChange((val) => {
        this.draft.toAccount = val;
      });
    });

    new Setting(contentEl)
      .setName(bi("状态标记", "Flag"))
      .setDesc(
        bi(
          "Beancount 交易标志：* 表示已确认，! 表示待核对（会自动进入「审核与平账」队列）",
          "Beancount flag: * cleared, ! pending review (appears in Review Queue)"
        )
      )
      .addDropdown((dd) => {
      dd.addOption("*", bi("已确认 (*)", "Cleared (*)"));
      dd.addOption("!", bi("待核对 (!)", "Pending (!)"));
      dd.setValue(this.draft.flag);
      dd.onChange((val) => {
        this.draft.flag = val === "!" ? "!" : "*";
      });
    });

    new Setting(contentEl).addButton((btn) =>
      btn
        .setButtonText(bi("写入 .bean 文件", "Save to .bean"))
        .setCta()
        .onClick(async () => {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(this.draft.date)) {
            new Notice(bi("日期格式必须为 YYYY-MM-DD", "Date must be YYYY-MM-DD"));
            return;
          }
          if (this.draft.amount <= 0) {
            new Notice(bi("请输入大于 0 的金额", "Amount must be greater than 0"));
            return;
          }
          if (!this.draft.payee.trim() && !this.draft.narration.trim()) {
            new Notice(bi("请填写商户或备注", "Please enter a payee or narration"));
            return;
          }
          try {
            await this.onSubmit(this.draft);
            this.close();
          } catch (err) {
            new Notice(bi(`写入失败: ${(err as Error).message}`, `Failed to save: ${(err as Error).message}`));
          }
        })
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
