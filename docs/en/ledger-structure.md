# Ledger structure

The setup wizard creates this layout. Existing ledgers can use any structure — the parser follows `include` directives recursively.

```text
<LedgerRoot>/
├── main.bean                  # Entry point: options & includes
├── accounts/                  # Account definitions (5-type split)
│   ├── accounts.bean          # Includes + opening pad/balance assertions
│   ├── assets.bean            # Assets:*
│   ├── liabilities.bean       # Liabilities:*
│   ├── equity.bean            # Equity:*
│   ├── expenses.bean          # Expenses:*
│   └── income.bean            # Income:*
├── bills/                     # Transactions (monthly by default)
│   └── YYYY/
│       ├── YYYY.bean          # Auto-maintained yearly include index
│       └── YYYYMM.bean        # Monthly transaction file
├── imports/
│   ├── rules/                 # double-entry-generator YAML rules (commit to Git)
│   ├── csv/                   # Raw CSV statements (gitignore)
│   └── bean/                  # Optional intermediate files (gitignore)
└── reports/                   # Exported HTML / PDF / PNG (gitignore)
```

## Bill organization

Chosen in the wizard (or via **Quick entry file pattern** in settings):

| Mode | Files |
| --- | --- |
| Monthly (default) | `bills/2026/202601.bean`, `202602.bean`, … plus `bills/2026/2026.bean` that includes them |
| Yearly | one file per year |
| Single file | everything in one `.bean` file |

New months and years are created automatically (including missing parent directories) and registered in the include index (`bills/YYYY/YYYY.bean` and `main.bean`). Each bill file keeps a unified `; === Reconciliation ===` anchor at the bottom: transactions insert above it, and `pad` / `balance` assertions append below it with a blank line separating `pad` and `balance`.

## Supported syntax

`include`, `option`, `plugin`, `open` / `close`, `pad`, `balance`, `note`, `price`-free multi-posting transactions, metadata (`name`, `note`, `orderId`, `method`), elided amounts (auto-balanced), `#tags`, `^links`, and `amortize` schedules.

## Recommended `.gitignore`

```gitignore
*.picklecache
reports/
imports/csv/
imports/bean/
```

## Editing safety

All writes preserve your line endings (CRLF/LF), indentation and comments. Changes are written through Obsidian's Vault API and can be undone from the dashboard.
