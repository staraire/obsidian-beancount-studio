# Scheduled Transactions & Snippets

Beancount Studio ships two fast-entry tools for repeated bookkeeping: **Scheduled Transactions** for fixed recurring bills, and **Transaction Snippets** for frequent on-demand entries.

## Quick Comparison

| Aspect | Scheduled Transactions | Transaction Snippets |
| --- | --- | --- |
| Best for | Rent, mortgages, subscriptions, annual renewals, SIPs occurring on a **fixed schedule** | Breakfast, commute, coffee, taxi rides occurring **irregularly but frequently** |
| Trigger | **Due reminder** in the toolbar & Overview banner; confirm to post or skip | **On demand**: Snippets modal one-click post, Quick Entry bar, or `.bean` editor autocomplete |
| Scope | **Per-ledger** (each schedule stores its `ledgerId`) | **Per-ledger** (each snippet stores its `ledgerId`; legacy untagged snippets remain visible until edited) |
| Silent writes | Never — always asks you to confirm before writing `.bean` | Never — always triggered by your click or confirmation |

---

## 1. Scheduled / Recurring Transactions

How to open:
- Click **Schedules** in the dashboard toolbar (shows `Schedules (N)` when items are due)
- Or run **Manage scheduled transactions** from the Command Palette

![Scheduled transactions modal preview](../assets/schedules-en.png)

### Reminder-first (no silent background writes)

When a schedule reaches its **Next Due Date** (for example `2026-12-01`):
- The toolbar button displays **`Schedules (1)`**;
- A clickable blue banner appears at the top of the **Overview** tab: `📅 1 scheduled transaction(s) are due — click to post or skip →`.
- Clicking **Post** writes the entry for the exact due date into your `.bean` ledger and advances `nextDueDate` to the next cycle.
- Clicking **Skip** advances `nextDueDate` without writing anything (useful if you paused or canceled a renewal).

> **Why not auto-post silently?** Real-world subscriptions get canceled, change price, switch cards, or are already imported via CSV. Reminder-first keeps your ledger clean and duplicate-free.

### Where is data stored?

- **Schedule definitions** live in `<Vault>/.obsidian/plugins/beancount-studio/data.json` under `scheduledTransactions`. Nothing touches your `.bean` files until you click **Post**.
- **Posted transactions** are written to your configured entry path (default `bills/{YYYY}/{YYYY}{MM}.bean`) above the unified `; === Reconciliation ===` anchor. Missing year/month directories, `YYYY.bean`, and `main.bean` `include` lines are created automatically.

### Per-ledger isolation

Every schedule records the `ledgerId` of the ledger where it was created:
- Toolbar badges, Overview banners, **Due Occurrences**, and **All Schedules** only show items for the active ledger;
- Editing, pausing, or deleting a schedule never affects schedules belonging to other ledgers.

### Frequencies & month-end clamping

| Frequency | Advance rule | Month-end example |
| --- | --- | --- |
| `daily` | +1 day | `2026-01-31` → `2026-02-01` |
| `weekly` | +7 days | `2026-01-31` → `2026-02-07` |
| `monthly` | +1 month | `2026-01-31` → `2026-02-28` (leap year `2024-02-29`) |
| `quarterly` | +3 months | `2026-01-31` → `2026-04-30` |
| `yearly` | +12 months | `2024-02-29` → `2025-02-28` |

- **Optional `endDate`**: once `nextDueDate` moves past `endDate`, the schedule automatically disables itself.
- **Missed-period catch-up**: if you haven't opened Obsidian in a while, every overdue occurrence up to today (up to 24 per schedule) is listed. Click **Review & Post** to open a pre-filled confirmation form where you can adjust renewal amounts, dates, or accounts before saving, **Skip** an occurrence, or use **Post All Due** (with a second confirmation click).

### Creating & editing in place

- Click **+ Add Schedule** to create one, or **Edit** on any row to update name, frequency, due date, end date, amount, currency, accounts, and narration in place.
- **From Account** and **To Account** use a **searchable account combobox** matching display names, aliases, and full account paths with keyboard support (`↑` / `↓` / `Enter` / `Esc`).

---

## 2. Transaction Snippets

Snippets can be used from **3 convenient entry points**.

### Entry 1: Snippets modal (fastest one-click post)

Click **Snippets** in the dashboard toolbar (or run **Quick add from snippet**):

![Transaction snippets modal preview](../assets/snippets-en.png)

Each snippet row offers:
- **Post Today**: writes the transaction using today's date in one click;
- **Fill Form**: opens the Quick Entry modal pre-filled with the snippet so you can tweak amount, date, or accounts;
- **Edit**: edits the snippet in place (upserts by `id`);
- **Delete**: removes the snippet safely.

### Entry 2: Quick Entry single-row hybrid template bar

Inside the **+ Add Entry** modal, the top template bar stays on a single row:

![Quick Entry hybrid template bar preview](../assets/template-bar-en.png)

- **First 5 snippets** appear as clean one-click pill buttons **without inline `×` delete buttons** to prevent accidental deletion, with an active highlight on the applied snippet;
- **Overflow dropdown**: additional snippets collapse into **`More (N) ▾`** with a **`Manage / Edit Snippets…`** link at the bottom (or a direct **`Manage`** button when you have ≤ 5 snippets);
- **Save as template**: save your current entry as a new snippet at any time.

### Entry 3: `.bean` editor line-start autocomplete

Open any `.bean` or `.beancount` file and type a snippet name at the start of a line to expand it with today's date:

```beancount
2026-12-24 * "Blue Bottle" "Latte" #coffee
	Expenses:Food:Dining  6.50 USD
	Assets:Wallet:Digital  -6.50 USD
```

---

## FAQ

**Does editing or deleting a snippet/schedule change past transactions?**
No. Snippets and schedules are stored separately in `data.json`. Already-posted entries are plain-text Beancount transactions and remain untouched.

**Do schedules and snippets sync across devices?**
Yes, as long as `.obsidian/plugins/beancount-studio/data.json` is included in your sync method (Obsidian Sync, Git, etc.).
