# Beancount Studio (Obsidian Plugin)

A pure TypeScript **Beancount** dashboard, analytics, review queue, and safe line-accurate editor for **Obsidian** — zero Python runtime required, works on Desktop and Mobile.

## Features

- **Pure TypeScript Parser & Engine**: Recursively parses `include`, `option`, `open`/`close`, `pad`, `balance`, transactions, metadata, elided posting auto-balancing, and `amortize` metadata directly inside your Obsidian vault.
- **4 Generic Views**:
  - **Overview (`总览看板`)**: Net worth, income, expense, savings & savings rate KPIs, monthly trend chart, configurable-depth expense category breakdown (click to drill down), top merchants, and large/anomaly transaction alerts.
  - **Balance Sheet (`资产负债`)**: Assets, liabilities, and net worth summary with configurable account-hierarchy grouping and drill-down.
  - **Transactions (`流水与搜索`)**: Search by payee/narration/tag/account/metadata, prefix-aware category filter, inline category editing with safe write-back, and jump-to-source line.
  - **Review & Reconciliation (`审核与平账`)**: Queue for uncategorized accounts, configurable review keywords, flagged (`!`) entries, and undefined accounts; batch reclassification by merchant; undo stack; `pad + balance` verification; Quick Entry modal.
  - **Optional Fava Dashboard Launcher (Desktop)**: Click **启动 Fava** in the top bar (configurable command & port in Settings → 通用与提醒) to launch local Fava for the active ledger and open it in your browser.
- **Adaptable to Any Ledger Layout**: Everything user-specific is configurable in Plugin Settings (no hardcoded account names, currencies, or file structures).

## Standard Ledger Directory Structure

Point a ledger profile in Plugin Settings to any folder or `main.bean` path (e.g. `Finances/Ledger` or `Finances/Ledger/main.bean`). Initialization is **explicit (manual)** — no files are created automatically on load. Click **初始化空白账本** to generate a clean **¥0.00** standard ledger project in an empty folder, or use **生成完整一年示例账本（Demo）** at the bottom of **Settings → 账本配置** to generate a full 12-month synthetic demo ledger at any chosen folder path. (Existing non-empty folders are never overwritten.)

The generated structure matches the [`template/`](./template/) folder:

```text
<ledger-root>/
├── main.bean                  # Ledger entry (option, include accounts & yearly bills)
├── accounts/                  # Account definitions (split by Beancount root type)
│   ├── accounts.bean          # Entry file: includes 5 sub-files + opening pad/balance
│   ├── assets.bean            # Assets:*
│   ├── liabilities.bean       # Liabilities:*
│   ├── equity.bean            # Equity:* (Opening-Balances, Amortization:*)
│   ├── expenses.bean          # Expenses:*
│   └── income.bean            # Income:*
├── bills/                     # Monthly transaction files
│   ├── template.bean          # Monthly bill starter template
│   └── YYYY/
│       ├── YYYY.bean          # Yearly entry: includes YYYYMM.bean
│       └── YYYYMM.bean        # Monthly transactions + month-end pad/balance
├── datas/                     # Optional raw imports (csv/, bean/)
├── importers/                 # Optional importer scripts
└── tools/                     # Optional helper tools
```

## `accounts/` Conventions

1. **5-file split + `accounts.bean` entry**:
   - Define accounts in `assets.bean`, `liabilities.bean`, `equity.bean`, `expenses.bean`, and `income.bean`.
   - Use `accounts.bean` to `include` all 5 files and hold opening `pad` + `balance` assertions against `Equity:Opening-Balances`.
2. **Account naming**:
   - Standard Beancount colon-separated ASCII names, e.g. `Assets:Bank:CN:DemoBank:C0001`, `Liabilities:CreditCard:DemoBank:C8888`, `Expenses:Food`, `Income:Salary`.
   - Closed accounts use `YYYY-MM-DD close <Account>` and are automatically marked as closed in the Balance Sheet view and excluded from Quick Entry dropdowns.
3. **Display name priority**:
   1. Custom alias in **Plugin Settings → 账户显示名称自定义**
   2. Indented `name: "..."` metadata under `open`
   3. Inline `; comment` on the `open` line
   4. Last segment of the account name
4. **Amortization (`amortize`)**:
   - Declare corresponding `Equity:Amortization:<SubPath>` accounts in `equity.bean` when using `amortize: "1 Year @YYYY-MM-DD /Monthly"` metadata on postings.
5. **Opening balances & reconciliation**:
   - Place `pad` on a date before or equal to the corresponding `balance` assertion:
     ```beancount
     2026-01-01 pad Assets:Bank:CN:DemoBank:C0001 Equity:Opening-Balances
     2026-01-02 balance Assets:Bank:CN:DemoBank:C0001 +10000.00 CNY
     ```

## Configuration (Settings)

1. **General**
   - Auto-refresh on `.bean` file changes
   - Default fallback currency (used when `option "operating_currency"` is absent)
   - Anomaly threshold & category average multiplier
2. **Account & Category Compatibility**
   - **Expense Grouping Depth**: Leaf account (`0`), 2-level (`Expenses:Food`), or 3-level (`Expenses:Food:Dining`)
   - **Balance Grouping Depth**: 2-level (`Assets:Bank`) or 3-level (`Assets:Bank:Checking`)
   - **Uncategorized Accounts**: Comma-separated list (e.g. `Expenses:Uncategorized, Expenses:FIXME, Expenses:Unknown`)
   - **Review Keywords**: Comma-separated list (e.g. `FIXME, TODO`)
3. **Account Display Aliases**
   - Map any Beancount account path to a custom display name (overrides comments/metadata in `.bean` files).
4. **Multi-Ledger Profiles**
   - Display name & vault-relative `main.bean` path
   - Quick Entry target file template (relative to `main.bean`'s directory, supports `{YYYY}`, `{MM}`, `{DD}`; default `bills/{YYYY}/{YYYY}{MM}.bean`; leave empty to append to `main.bean`)
   - Optional insert-before comment marker (e.g. `; === Reconciliation ===`; leave empty to append at EOF)
   - Optional default `From` / `To` accounts for Quick Entry

## Development & Build

```bash
npm install
npm test
npm run typecheck
npm run build
```

By default, build output (`main.js`, `manifest.json`, `styles.css`) is written to `dist/`.
To build directly into an Obsidian vault plugin folder, set `OBSIDIAN_PLUGIN_DIR`:

```powershell
# PowerShell
$env:OBSIDIAN_PLUGIN_DIR = "path/to/your-vault/.obsidian/plugins/beancount-studio"
npm run build
```

```bash
# macOS / Linux
OBSIDIAN_PLUGIN_DIR="path/to/your-vault/.obsidian/plugins/beancount-studio" npm run build
```

## License

MIT
