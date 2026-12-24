# Recording & editing

## Quick add (command palette)

| Command | Writes |
| --- | --- |
| **Quick add transaction** | A balanced transaction (supports multiple postings / splits) |
| **Quick add balance assertion** | A `balance` directive |
| **Quick add account note** | A `note` directive |

Account fields have autocomplete. The target file follows the **Quick entry file pattern** setting (for example `bills/{YYYY}/{YYYYMM}.bean`).

## Inline editing

In the **Transactions** view you can edit date, payee, narration, accounts and amounts in place, recategorize many rows at once, or delete entries. Only the touched lines are rewritten — comments, indentation and line endings stay intact.

## Undo

Every write (quick add, inline edit, batch recategorize, balance assertion, CSV import) is undoable with multi-step undo from the dashboard.

## Native `.bean` editor

`.bean` and `.beancount` files open directly in Obsidian with:

- syntax highlighting
- autocomplete for accounts, directives, `#tags`, `^links`, currencies and **user transaction snippets**
- live diagnostics (unbalanced transactions, unknown accounts, malformed directives)
- **Format current .bean file** (`Ctrl+Shift+F` / `Cmd+Shift+F`) — column-aligns amounts including `{cost}`, `@ price`, and `@@ total` annotations while preserving `\t\t` posting-level metadata indentation
- Optional **Format .bean on save** toggle in Settings → General & Alerts

Example after formatting:

```beancount
2026-05-10 * "Broker" "Buy ETF"
	Assets:Invest:ETF                    100.00 SH {1.25 CNY} ; fund purchase
		amortize: "12m"
	Assets:Bank:Checking                -125.00 CNY @ 1.00 CNY
	Expenses:Fees                          5.00 CNY @@ 5.00 CNY ; fee
```

## Scheduled / recurring transactions

> Full illustrated guide: [Scheduled Transactions & Snippets](./schedules-and-snippets.md).

Click **Schedules** in the dashboard toolbar (or run **Manage scheduled transactions**) to configure fixed income or expenses such as rent, subscriptions, or SIPs.

- **Frequencies**: `daily`, `weekly`, `monthly`, `quarterly`, `yearly` (month-end dates clamp cleanly, e.g. `2026-01-31` → `2026-02-28`, leap years → `2024-02-29`).
- **Optional `endDate`**: automatically pauses the schedule once the next due date exceeds `endDate`.
- **Missed-period catch-up**: lists every overdue occurrence up to today (up to 24 per schedule). Click **Post** to write a single entry, **Skip** to advance without writing, or **Post All Due** to batch-record everything.
- **Overview banner**: whenever one or more schedules are due, a clickable blue banner appears at the top of the Overview tab.

## Transaction snippets (Templates)

> Full illustrated guide covering all 3 entry points: [Scheduled Transactions & Snippets](./schedules-and-snippets.md).

Click **Snippets** in the dashboard toolbar (or run **Quick add from snippet**) to manage reusable templates (stored in `settings.templates`).

- **Post Today**: writes the transaction using today's date in one click.
- **Fill Form**: opens the transaction modal pre-filled with the snippet so you can adjust the amount, date, or account before saving.
- **Editor autocomplete**: type the snippet name at the start of a line inside any `.bean` / `.beancount` file to expand it into a full transaction block with today's date:

```beancount
2026-05-20 * "Luckin" "Latte" #coffee #work
	Expenses:Food:Coffee  15.00 CNY
	Assets:Alipay  -15.00 CNY
```

## Live queries in Markdown notes

Embed real-time ledger data in any Obsidian note. All widgets use pure DOM rendering and **refresh automatically** whenever your `.bean` ledger changes.

### Inline metrics (`` `bcs:...` ``)

| Expression | Output | Period arg |
| --- | --- | --- |
| `` `bcs:net-worth` `` | Net worth (`Assets - Liabilities`) | — |
| `` `bcs:assets` `` | Total assets | — |
| `` `bcs:liabilities` `` | Total liabilities (positive magnitude) | — |
| `` `bcs:balance Assets:Bank` `` | Sum of all accounts matching prefix | — |
| `` `bcs:expense 2026` `` | Total expenses for period | `YYYY`, `YYYY-MM`, `all`, or omit (latest month) |
| `` `bcs:income 2026-05` `` | Total income for period | `YYYY`, `YYYY-MM`, `all`, or omit |
| `` `bcs:savings 2026` `` | `Income - Expense` for period | `YYYY`, `YYYY-MM`, `all`, or omit |
| `` `bcs:savings-rate 2026` `` | Savings rate percentage | `YYYY`, `YYYY-MM`, `all`, or omit |

### Code blocks (```` ```bcs ```` or ```` ```beancount-studio ````)

| Option | Values | Default |
| --- | --- | --- |
| `type` | `summary` \| `balances` \| `expenses` \| `recent` | `summary` |
| `period` | `YYYY`, `YYYY-MM`, or `all` | latest month |
| `account` | Account prefix filter (for `balances` & `recent`) | all relevant accounts |
| `limit` | Max rows (`1–100`) | `10` (for `expenses` / `recent`) |
| `title` | Custom card heading | localized default |

Copy-pasteable examples:

````markdown
```bcs
type: summary
period: 2026
title: 2026 Financial Summary
```

```bcs
type: expenses
period: 2026
limit: 5
title: Top 5 Expense Categories
```

```bcs
type: balances
account: Assets:Bank
title: Bank Accounts
```

```bcs
type: recent
limit: 8
title: Latest Transactions
```
````

![Live queries in Markdown note](../assets/live-query-en.png)

## Per-account display names

Rename how an account is displayed without touching the underlying Beancount account name — done from the **Accounts** view.
