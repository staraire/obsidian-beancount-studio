import type {
  Completion,
  CompletionContext,
  CompletionResult,
  CompletionSource,
} from "@codemirror/autocomplete";
import type { LedgerData, TransactionTemplate } from "../types";
import { bi, fallbackCurrency } from "../i18n";

function todayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatTemplateAsBeancount(
  tpl: TransactionTemplate,
  dateStr?: string
): string {
  const date = dateStr?.trim() || todayStr();
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const tags = (tpl.tags || [])
    .map((t) => (t.startsWith("#") ? t : `#${t}`))
    .join(" ");
  const links = (tpl.links || [])
    .map((l) => (l.startsWith("^") ? l : `^${l}`))
    .join(" ");
  const suffix = [tags, links].filter(Boolean).join(" ");
  const headerBase = tpl.payee.trim()
    ? `${date} ${tpl.flag} "${esc(tpl.payee.trim())}" "${esc(tpl.narration.trim())}"`
    : `${date} ${tpl.flag} "${esc(tpl.narration.trim())}"`;
  const header = suffix ? `${headerBase} ${suffix}` : headerBase;
  const lines = [header];
  for (const p of tpl.postings) {
    if (p.amount !== null && p.amount !== undefined && p.currency) {
      lines.push(`\t${p.account}  ${Number(p.amount).toFixed(2)} ${p.currency}`);
    } else {
      lines.push(`\t${p.account}`);
    }
  }
  return lines.join("\n");
}

export function createBeancountCompletionSource(
  getLedger: () => LedgerData | null,
  getAliases: () => Record<string, string>,
  getTemplates?: () => TransactionTemplate[]
): CompletionSource {
  return (context: CompletionContext): CompletionResult | null => {
    const ledger = getLedger();
    const aliases = getAliases();
    const line = context.state.doc.lineAt(context.pos);
    const before = line.text.slice(0, context.pos - line.from);

    // 0. User-defined transaction snippets at start of line
    if (getTemplates && !/^[ \t]/.test(before) && /^[A-Za-z0-9_\u4e00-\u9fa5-]+$/.test(before)) {
      const templates = getTemplates();
      const q = before.toLowerCase();
      const snippetOptions: Completion[] = templates
        .filter((t) => t.name.toLowerCase().includes(q))
        .map((t) => ({
          label: t.name,
          type: "snippet",
          detail: bi("模板片段", "Snippet"),
          apply: formatTemplateAsBeancount(t),
        }));
      if (snippetOptions.length > 0) {
        return {
          from: line.from,
          options: snippetOptions,
          filter: true,
        };
      }
    }

    // 1. Tag completion (#tag)
    const tagMatch = /#([A-Za-z0-9_./-]*)$/.exec(before);
    if (tagMatch && ledger) {
      const tags = new Set<string>();
      for (const tx of ledger.rawTransactions) {
        for (const t of tx.tags) tags.add(t);
      }
      const options: Completion[] = Array.from(tags)
        .sort()
        .map((t) => ({ label: t, type: "keyword" }));
      if (options.length > 0) {
        return {
          from: context.pos - tagMatch[1].length,
          options,
          filter: true,
        };
      }
    }

    // 2. Link completion (^link)
    const linkMatch = /\^([A-Za-z0-9_./-]*)$/.exec(before);
    if (linkMatch && ledger) {
      const links = new Set<string>();
      for (const tx of ledger.rawTransactions) {
        for (const l of tx.links) links.add(l);
      }
      const options: Completion[] = Array.from(links)
        .sort()
        .map((l) => ({ label: l, type: "variable" }));
      if (options.length > 0) {
        return {
          from: context.pos - linkMatch[1].length,
          options,
          filter: true,
        };
      }
    }

    // 3. Currency completion after amount number
    const ccyMatch = /[+-]?\d+(?:\.\d+)?\s+([A-Za-z]*)$/.exec(before);
    if (ccyMatch) {
      const ccys = new Set<string>(["CNY", "USD", "HKD", "EUR", "JPY"]);
      if (ledger) {
        if (ledger.operatingCurrency) ccys.add(ledger.operatingCurrency);
        for (const c of ledger.currencies) ccys.add(c);
      }
      return {
        from: context.pos - ccyMatch[1].length,
        options: Array.from(ccys)
          .sort()
          .map((c) => ({ label: c, type: "type" })),
        filter: true,
      };
    }

    // 4. Account completion on indented lines or after account directives
    const isAccountContext =
      /^[ \t]+[A-Za-z0-9:_-]*$/.test(before) ||
      /^\d{4}-\d{2}-\d{2}\s+(?:open|close|balance|pad|note)\s+(?:[A-Za-z0-9:_-]+\s+)?[A-Za-z0-9:_-]*$/.test(
        before
      );

    if (isAccountContext && ledger && ledger.accounts.size > 0) {
      const wordMatch = /([A-Za-z0-9:_-]*)$/.exec(before);
      const from = wordMatch ? context.pos - wordMatch[1].length : context.pos;
      const query = (wordMatch?.[1] || "").toLowerCase();

      const options: Completion[] = [];
      for (const acc of ledger.accounts.values()) {
        if (acc.closeDate) continue;
        const label = aliases[acc.name] || acc.displayName || "";
        if (
          query &&
          !acc.name.toLowerCase().includes(query) &&
          !label.toLowerCase().includes(query)
        ) {
          continue;
        }
        options.push({
          label: acc.name,
          detail: label || acc.kind,
          type: "class",
          apply: acc.name,
        });
      }
      if (options.length > 0) {
        options.sort((a, b) => a.label.localeCompare(b.label));
        return {
          from,
          options,
          filter: false,
        };
      }
    }

    // 5. Line-start directive snippets
    const snipMatch = /^([a-z]+)$/.exec(before);
    if (snipMatch) {
      const d = todayStr();
      const ccy = ledger?.operatingCurrency || fallbackCurrency();
      const snippets: Completion[] = [
        {
          label: "txn",
          detail: bi("新建交易模板", "New transaction template"),
          type: "snippet",
          apply: `${d} * "" ""\n\tExpenses:Food 0.00 ${ccy}\n\tAssets:Checking -0.00 ${ccy}`,
        },
        {
          label: "bal",
          detail: bi("余额断言 balance", "Balance assertion"),
          type: "snippet",
          apply: `${d} balance Assets:Checking 0.00 ${ccy}`,
        },
        {
          label: "pad",
          detail: bi("平账指令 pad", "Pad directive"),
          type: "snippet",
          apply: `${d} pad Assets:Checking Equity:Opening-Balances`,
        },
        {
          label: "open",
          detail: bi("新建账户 open", "Open account"),
          type: "snippet",
          apply: `${d} open Expenses:Category ${ccy} ; ${bi("名称", "Label")}`,
        },
        {
          label: "note",
          detail: bi("账户备注 note", "Account note"),
          type: "snippet",
          apply: `${d} note Assets:Checking ""`,
        },
      ];
      return {
        from: line.from,
        options: snippets,
        filter: true,
      };
    }

    return null;
  };
}
