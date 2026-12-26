import { App, Modal, Notice, Setting } from "obsidian";
import type {
  LedgerData,
  RecurringFrequency,
  ScheduledTransaction,
} from "../../types";
import {
  getDueOccurrences,
  getTodayISO,
  type DueOccurrence,
} from "../../scheduler/recurring";
import { formatMoney } from "../format";
import { bi, fallbackCurrency } from "../../i18n";
import { addAccountPickerSetting } from "./domAccountPicker";
import { applyModalTheme } from "../themes";

export interface SchedulesModalOptions {
  ledger: LedgerData;
  accountAliases?: Record<string, string>;
  schedules: ScheduledTransaction[];
  onSaveSchedules: (schedules: ScheduledTransaction[]) => Promise<void>;
  onPostOccurrence: (occurrence: DueOccurrence) => Promise<void>;
  onReviewAndPostOccurrence: (occurrence: DueOccurrence) => void;
  onSkipOccurrence: (occurrence: DueOccurrence) => Promise<void>;
}

const FREQ_LABELS: Record<RecurringFrequency, () => string> = {
  daily: () => bi("每日", "Daily"),
  weekly: () => bi("每周", "Weekly"),
  monthly: () => bi("每月", "Monthly"),
  quarterly: () => bi("每季", "Quarterly"),
  yearly: () => bi("每年", "Yearly"),
};

export class SchedulesModal extends Modal {
  private opts: SchedulesModalOptions;
  private schedules: ScheduledTransaction[];
  private showAddForm = false;
  private editingId: string | null = null;
  private confirmPostAll = false;

  constructor(app: App, opts: SchedulesModalOptions) {
    super(app);
    this.opts = opts;
    this.schedules = [...opts.schedules];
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
    const today = getTodayISO();
    const ledgerId = this.opts.ledger.config.id;
    const due = getDueOccurrences(this.schedules, today, ledgerId);

    const header = contentEl.createDiv({ cls: "bcs-modal-header-row" });
    header.createEl("h2", { text: bi("周期 / 计划交易", "Scheduled Transactions") });
    const addBtn = header.createEl("button", {
      cls: "bcs-btn bcs-btn-primary",
      text: this.showAddForm
        ? bi("收起表单", "Hide Form")
        : bi("+ 新增计划", "+ Add Schedule"),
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

    // Due occurrences
    const dueSection = contentEl.createDiv({ cls: "bcs-modal-section" });
    const dueHeader = dueSection.createDiv({ cls: "bcs-modal-subheader" });
    dueHeader.createEl("h3", {
      text: bi(`到期提醒 (${due.length})`, `Due Occurrences (${due.length})`),
    });
    if (due.length > 1) {
      const postAllBtn = dueHeader.createEl("button", {
        cls: "bcs-btn bcs-btn-primary",
        text: this.confirmPostAll
          ? bi(`确认批量入账 ${due.length} 笔？`, `Confirm Post All (${due.length})?`)
          : bi("全部入账", "Post All Due"),
      });
      postAllBtn.type = "button";
      postAllBtn.addEventListener("click", () => {
        if (!this.confirmPostAll) {
          this.confirmPostAll = true;
          postAllBtn.textContent = bi(
            `确认批量入账 ${due.length} 笔？`,
            `Confirm Post All (${due.length})?`
          );
          return;
        }
        postAllBtn.disabled = true;
        void (async () => {
          try {
            for (const occ of due) {
              await this.opts.onPostOccurrence(occ);
            }
            new Notice(bi(`已入账 ${due.length} 笔到期交易`, `Posted ${due.length} due transaction(s)`));
            this.close();
          } catch (err) {
            new Notice(String(err));
            postAllBtn.disabled = false;
            this.confirmPostAll = false;
          }
        })();
      });
    }

    if (due.length === 0) {
      dueSection.createDiv({
        cls: "bcs-live-empty",
        text: bi("当前没有到期未处理的计划交易。", "No due scheduled transactions."),
      });
    } else {
      for (const occ of due) {
        const row = dueSection.createDiv({ cls: "bcs-schedule-row due" });
        const info = row.createDiv({ cls: "bcs-schedule-info" });
        info.createDiv({
          cls: "bcs-schedule-title",
          text: `${occ.dueDate} · ${occ.schedule.name}`,
        });
        info.createDiv({
          cls: "bcs-schedule-sub bcs-mono",
          text: `${formatMoney(occ.schedule.amount, occ.schedule.currency)}  ${occ.schedule.fromAccount} → ${occ.schedule.toAccount}`,
        });
        const actions = row.createDiv({ cls: "bcs-btn-group" });
        const postBtn = actions.createEl("button", {
          cls: "bcs-btn bcs-btn-primary",
          text: bi("确认入账", "Review & Post"),
        });
        postBtn.type = "button";
        postBtn.addEventListener("click", () => {
          this.close();
          this.opts.onReviewAndPostOccurrence(occ);
        });
        const skipBtn = actions.createEl("button", {
          cls: "bcs-btn",
          text: bi("跳过", "Skip"),
        });
        skipBtn.type = "button";
        skipBtn.addEventListener("click", () => {
          skipBtn.disabled = true;
          void (async () => {
            try {
              await this.opts.onSkipOccurrence(occ);
              new Notice(bi(`已跳过：${occ.schedule.name} (${occ.dueDate})`, `Skipped: ${occ.schedule.name} (${occ.dueDate})`));
              this.close();
            } catch (err) {
              new Notice(String(err));
              skipBtn.disabled = false;
            }
          })();
        });
      }
    }

    // Add / edit form
    if (this.showAddForm) {
      const existing = this.editingId
        ? this.schedules.find((s) => s.id === this.editingId)
        : undefined;
      this.renderForm(contentEl, today, existing);
    }

    // All schedules list (scoped to active ledger while preserving other ledgers' schedules on save)
    const visibleSchedules = this.schedules.filter(
      (s) => !s.ledgerId || s.ledgerId === ledgerId
    );
    const listSection = contentEl.createDiv({ cls: "bcs-modal-section" });
    listSection.createEl("h3", {
      text: bi(
        `全部计划 (${visibleSchedules.length})`,
        `All Schedules (${visibleSchedules.length})`
      ),
    });
    if (visibleSchedules.length === 0) {
      listSection.createDiv({
        cls: "bcs-live-empty",
        text: bi(
          "还没有周期交易，点击右上角「+ 新增计划」添加房租、订阅、定投等。",
          "No scheduled transactions yet. Click '+ Add Schedule' for rent, subscriptions, or SIPs."
        ),
      });
    } else {
      for (const sch of visibleSchedules) {
        const row = listSection.createDiv({
          cls: `bcs-schedule-row${sch.enabled ? "" : " disabled"}`,
        });
        const info = row.createDiv({ cls: "bcs-schedule-info" });
        const titleRow = info.createDiv({ cls: "bcs-schedule-title" });
        titleRow.createSpan({ text: sch.name });
        titleRow.createSpan({
          cls: "bcs-badge bcs-badge-muted",
          text: FREQ_LABELS[sch.frequency](),
        });
        info.createDiv({
          cls: "bcs-schedule-sub bcs-mono",
          text: `${bi("下次", "Next")}: ${sch.nextDueDate} · ${formatMoney(sch.amount, sch.currency)} · ${sch.fromAccount} → ${sch.toAccount}`,
        });
        const actions = row.createDiv({ cls: "bcs-btn-group" });
        const editBtn = actions.createEl("button", {
          cls: "bcs-btn",
          text: bi("编辑", "Edit"),
        });
        editBtn.type = "button";
        editBtn.addEventListener("click", () => {
          this.editingId = sch.id;
          this.showAddForm = true;
          this.render();
        });
        const toggleBtn = actions.createEl("button", {
          cls: "bcs-btn",
          text: sch.enabled ? bi("停用", "Pause") : bi("启用", "Enable"),
        });
        toggleBtn.type = "button";
        toggleBtn.addEventListener("click", () => {
          void (async () => {
            this.schedules = this.schedules.map((s) =>
              s.id === sch.id ? { ...s, enabled: !s.enabled } : s
            );
            await this.opts.onSaveSchedules(this.schedules);
            this.render();
          })();
        });
        const delBtn = actions.createEl("button", {
          cls: "bcs-btn",
          text: bi("删除", "Delete"),
        });
        delBtn.type = "button";
        delBtn.addEventListener("click", () => {
          void (async () => {
            this.schedules = this.schedules.filter((s) => s.id !== sch.id);
            await this.opts.onSaveSchedules(this.schedules);
            this.render();
          })();
        });
      }
    }
  }

  private renderForm(
    container: HTMLElement,
    today: string,
    existing?: ScheduledTransaction
  ): void {
    const form = container.createDiv({ cls: "bcs-modal-form" });
    form.createEl("h4", {
      text: existing
        ? bi("编辑计划", "Edit Schedule")
        : bi("新增计划", "Add Schedule"),
    });
    const accounts = Array.from(this.opts.ledger.accounts.values())
      .filter((a) => !a.closeDate)
      .sort((a, b) => a.name.localeCompare(b.name));
    const defaultFrom =
      accounts.find((a) => a.kind === "Assets")?.name || "Assets:Cash";
    const defaultTo =
      accounts.find((a) => a.kind === "Expenses")?.name || "Expenses:Uncategorized";
    const defaultCcy = this.opts.ledger.operatingCurrency || fallbackCurrency();

    const draft: ScheduledTransaction = existing
      ? { ...existing, tags: existing.tags ? [...existing.tags] : undefined }
      : {
          id: `sch-${Date.now()}`,
          ledgerId: this.opts.ledger.config.id,
          name: "",
          frequency: "monthly",
          nextDueDate: today,
          endDate: "",
          enabled: true,
          flag: "*",
          payee: "",
          narration: "",
          amount: 0,
          currency: defaultCcy,
          fromAccount: defaultFrom,
          toAccount: defaultTo,
        };

    new Setting(form).setName(bi("计划名称", "Name")).addText((t) =>
      t
        .setValue(draft.name)
        .setPlaceholder(bi("如：房租 / Netflix 会员", "e.g. Rent / Netflix"))
        .onChange((v) => {
          draft.name = v.trim();
        })
    );

    new Setting(form).setName(bi("重复频率", "Frequency")).addDropdown((d) => {
      d.addOption("daily", FREQ_LABELS.daily());
      d.addOption("weekly", FREQ_LABELS.weekly());
      d.addOption("monthly", FREQ_LABELS.monthly());
      d.addOption("quarterly", FREQ_LABELS.quarterly());
      d.addOption("yearly", FREQ_LABELS.yearly());
      d.setValue(draft.frequency);
      d.onChange((v) => {
        draft.frequency = v as RecurringFrequency;
      });
    });

    new Setting(form).setName(bi("下次到期日", "Next Due Date")).addText((t) => {
      t.inputEl.type = "date";
      t.setValue(draft.nextDueDate).onChange((v) => {
        draft.nextDueDate = v.trim();
      });
    });

    new Setting(form)
      .setName(bi("结束日期（可选）", "End Date (optional)"))
      .addText((t) => {
        t.inputEl.type = "date";
        t.setValue(draft.endDate ?? "").onChange((v) => {
          draft.endDate = v.trim();
        });
      });

    new Setting(form).setName(bi("金额", "Amount")).addText((t) => {
      t.inputEl.type = "number";
      t.setValue(draft.amount > 0 ? String(draft.amount) : "")
        .setPlaceholder("100.00")
        .onChange((v) => {
          draft.amount = Number(v) || 0;
        });
    });

    new Setting(form).setName(bi("币种", "Currency")).addText((t) =>
      t.setValue(draft.currency).onChange((v) => {
        draft.currency = v.trim().toUpperCase() || defaultCcy;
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
      label: bi("转出 / 支付账户", "From Account"),
      accounts: fromAccounts,
      accountAliases: this.opts.accountAliases,
      initialValue: draft.fromAccount,
      onChange: (v) => {
        draft.fromAccount = v;
      },
    });

    addAccountPickerSetting(form, {
      label: bi("转入 / 分类账户", "To Account"),
      accounts: toAccounts,
      accountAliases: this.opts.accountAliases,
      initialValue: draft.toAccount,
      onChange: (v) => {
        draft.toAccount = v;
      },
    });

    new Setting(form).setName(bi("摘要 / 备注", "Narration")).addText((t) =>
      t.setValue(draft.narration).onChange((v) => {
        draft.narration = v.trim();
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
              : bi("保存计划", "Save Schedule")
          )
          .setCta()
          .onClick(async () => {
            if (!draft.name || !draft.nextDueDate || draft.amount <= 0) {
              new Notice(
                bi(
                  "请填写计划名称、到期日和大于 0 的金额",
                  "Please enter name, due date, and amount > 0"
                )
              );
              return;
            }
            if (!draft.narration) draft.narration = draft.name;
            if (!draft.payee) draft.payee = draft.name;
            if (!draft.endDate) delete draft.endDate;
            this.schedules = existing
              ? this.schedules.map((s) => (s.id === existing.id ? draft : s))
              : [...this.schedules, draft];
            await this.opts.onSaveSchedules(this.schedules);
            this.showAddForm = false;
            this.editingId = null;
            new Notice(
              existing
                ? bi("已更新计划交易", "Updated scheduled transaction")
                : bi("已保存计划交易", "Saved scheduled transaction")
            );
            this.render();
          })
      );
  }
}
