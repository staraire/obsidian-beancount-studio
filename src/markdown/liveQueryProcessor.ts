import { MarkdownRenderChild } from "obsidian";
import type BeancountStudioPlugin from "../main";
import { bi } from "../i18n";
import { formatMoney } from "../ui/format";
import {
  evaluateBlockQuery,
  evaluateInlineQuery,
  parseBlockQuery,
} from "./liveQueryEngine";

class LiveBlockChild extends MarkdownRenderChild {
  private plugin: BeancountStudioPlugin;
  private source: string;
  private unsubscribe: (() => void) | null = null;

  constructor(containerEl: HTMLElement, plugin: BeancountStudioPlugin, source: string) {
    super(containerEl);
    this.plugin = plugin;
    this.source = source;
  }

  onload(): void {
    this.render();
    this.unsubscribe = this.plugin.onDataChanged(() => this.render());
  }

  onunload(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  private render(): void {
    const el = this.containerEl;
    el.empty();
    el.addClass("bcs-live-card");

    const ledger = this.plugin.currentLedger;
    if (!ledger) {
      el.createDiv({
        cls: "bcs-live-empty",
        text: bi(
          "账本尚未加载，请先打开 Beancount Studio 看板或检查账本配置。",
          "Ledger not loaded yet. Open Beancount Studio dashboard or check ledger settings."
        ),
      });
      return;
    }

    const query = parseBlockQuery(this.source);
    const result = evaluateBlockQuery(
      query,
      ledger,
      this.plugin.settings.accountAliases
    );

    const header = el.createDiv({ cls: "bcs-live-header" });
    header.createSpan({ cls: "bcs-live-title", text: result.title });
    if ("periodLabel" in result) {
      header.createSpan({ cls: "bcs-live-period", text: result.periodLabel });
    }

    if (result.type === "summary") {
      const grid = el.createDiv({ cls: "bcs-live-kpis" });
      const items: Array<{ label: string; value: string; tone?: string }> = [
        {
          label: bi("净资产", "Net Worth"),
          value: formatMoney(result.netWorth, result.currency),
          tone: result.netWorth >= 0 ? "good" : "bad",
        },
        {
          label: bi("总资产", "Assets"),
          value: formatMoney(result.assets, result.currency),
        },
        {
          label: bi("总负债", "Liabilities"),
          value: formatMoney(result.liabilities, result.currency),
        },
        {
          label: bi("收入", "Income"),
          value: formatMoney(result.income, result.currency),
          tone: "good",
        },
        {
          label: bi("支出", "Expense"),
          value: formatMoney(result.expense, result.currency),
          tone: "bad",
        },
        {
          label: bi("结余 / 储蓄率", "Savings / Rate"),
          value:
            result.savingsRate !== null
              ? `${formatMoney(result.savings, result.currency)} (${result.savingsRate.toFixed(1)}%)`
              : formatMoney(result.savings, result.currency),
          tone: result.savings >= 0 ? "good" : "bad",
        },
      ];
      for (const item of items) {
        const kpi = grid.createDiv({ cls: "bcs-live-kpi" });
        kpi.createDiv({ cls: "bcs-live-kpi-label", text: item.label });
        kpi.createDiv({
          cls: `bcs-live-kpi-value${item.tone ? ` ${item.tone}` : ""}`,
          text: item.value,
        });
      }
      return;
    }

    if (result.type === "balances") {
      if (result.rows.length === 0) {
        el.createDiv({
          cls: "bcs-live-empty",
          text: bi("没有匹配的账户余额", "No matching account balances"),
        });
        return;
      }
      const table = el.createEl("table", { cls: "bcs-live-table" });
      const thead = table.createEl("thead").createEl("tr");
      thead.createEl("th", { text: bi("账户", "Account") });
      thead.createEl("th", { cls: "num", text: bi("余额", "Balance") });
      const tbody = table.createEl("tbody");
      for (const row of result.rows) {
        const tr = tbody.createEl("tr");
        const tdAcc = tr.createEl("td");
        tdAcc.createSpan({ text: row.label });
        if (row.label !== row.account) {
          tdAcc.createEl("div", { cls: "bcs-live-sub", text: row.account });
        }
        tr.createEl("td", {
          cls: "num bcs-mono",
          text: formatMoney(row.balance, result.currency),
        });
      }
      const tfoot = table.createEl("tfoot").createEl("tr");
      tfoot.createEl("td", { text: bi("合计", "Total") });
      tfoot.createEl("td", {
        cls: "num bcs-mono",
        text: formatMoney(result.total, result.currency),
      });
      return;
    }

    if (result.type === "expenses") {
      if (result.rows.length === 0) {
        el.createDiv({
          cls: "bcs-live-empty",
          text: bi("当前周期无支出记录", "No expenses in this period"),
        });
        return;
      }
      const table = el.createEl("table", { cls: "bcs-live-table" });
      const thead = table.createEl("thead").createEl("tr");
      thead.createEl("th", { text: bi("分类", "Category") });
      thead.createEl("th", { cls: "num", text: bi("金额", "Amount") });
      thead.createEl("th", { cls: "num", text: bi("占比", "Share") });
      const tbody = table.createEl("tbody");
      for (const row of result.rows) {
        const tr = tbody.createEl("tr");
        tr.createEl("td", { text: row.label });
        tr.createEl("td", {
          cls: "num bcs-mono",
          text: formatMoney(row.amount, result.currency),
        });
        tr.createEl("td", {
          cls: "num bcs-mono",
          text: `${(row.share * 100).toFixed(1)}%`,
        });
      }
      return;
    }

    // recent
    if (result.rows.length === 0) {
      el.createDiv({
        cls: "bcs-live-empty",
        text: bi("暂无流水", "No transactions found"),
      });
      return;
    }
    const table = el.createEl("table", { cls: "bcs-live-table" });
    const thead = table.createEl("thead").createEl("tr");
    thead.createEl("th", { text: bi("日期", "Date") });
    thead.createEl("th", { text: bi("摘要", "Description") });
    thead.createEl("th", { text: bi("分类", "Category") });
    thead.createEl("th", { cls: "num", text: bi("金额", "Amount") });
    const tbody = table.createEl("tbody");
    for (const row of result.rows) {
      const tr = tbody.createEl("tr");
      tr.createEl("td", { cls: "bcs-mono", text: row.date });
      tr.createEl("td", {
        text: [row.payee, row.narration].filter(Boolean).join(" · ") || "—",
      });
      tr.createEl("td", { cls: "bcs-live-sub", text: row.category });
      tr.createEl("td", {
        cls: "num bcs-mono",
        text: formatMoney(row.amount, row.currency),
      });
    }
  }
}

class LiveInlineChild extends MarkdownRenderChild {
  private plugin: BeancountStudioPlugin;
  private expr: string;
  private unsubscribe: (() => void) | null = null;

  constructor(containerEl: HTMLElement, plugin: BeancountStudioPlugin, expr: string) {
    super(containerEl);
    this.plugin = plugin;
    this.expr = expr;
  }

  onload(): void {
    this.render();
    this.unsubscribe = this.plugin.onDataChanged(() => this.render());
  }

  onunload(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  private render(): void {
    const el = this.containerEl;
    el.removeClass("good", "bad", "neutral", "error");
    const ledger = this.plugin.currentLedger;
    if (!ledger) {
      el.setText("…");
      el.setAttr("title", bi("账本尚未加载", "Ledger not loaded"));
      return;
    }
    const res = evaluateInlineQuery(
      this.expr,
      ledger,
      this.plugin.settings.accountAliases
    );
    el.setText(res.text);
    if (res.error) {
      el.addClass("error");
      el.setAttr("title", res.error);
    } else if (res.tone) {
      el.addClass(res.tone);
      el.setAttr("title", `bcs:${this.expr}`);
    }
  }
}

export function registerLiveQueryProcessors(plugin: BeancountStudioPlugin): void {
  const renderBlock = (source: string, el: HTMLElement, ctx: { addChild: (child: MarkdownRenderChild) => void }) => {
    const wrapper = el.createDiv();
    ctx.addChild(new LiveBlockChild(wrapper, plugin, source));
  };

  plugin.registerMarkdownCodeBlockProcessor("bcs", renderBlock);
  plugin.registerMarkdownCodeBlockProcessor("beancount-studio", renderBlock);

  plugin.registerMarkdownPostProcessor((el, ctx) => {
    const codes = Array.from(el.querySelectorAll("code"));
    for (const code of codes) {
      if (code.parentElement?.tagName === "PRE") continue;
      const raw = code.textContent?.trim() || "";
      if (!raw.toLowerCase().startsWith("bcs:")) continue;
      const expr = raw.slice(4).trim();
      const span = document.createElement("span");
      span.className = "bcs-inline-metric bcs-mono";
      code.replaceWith(span);
      ctx.addChild(new LiveInlineChild(span, plugin, expr));
    }
  });
}
