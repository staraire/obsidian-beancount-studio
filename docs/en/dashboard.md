# Dashboard views

Open with **Open dashboard**. The top bar has the ledger switcher, a date range, and shortcuts for schedules, snippets, quick add, import, and export.

![Dashboard overview](../assets/dashboard-en.png)

| View | What you see |
| --- | --- |
| **Overview** | Net worth, income / expense / savings rate, monthly trends, category breakdown, calendar heatmap, large-expense and anomaly alerts |
| **Income statement** | Income and expenses as an account tree, filterable by `#tag`, drill down into any account |
| **Balance sheet (Assets)** | Assets and liabilities grouped by your configured depth, with balances over time |
| **Accounts** | All accounts with balances, display names, and the import-rule / alias manager |
| **Transactions** | Search, filter, inline edit, batch recategorize, delete |
| **Review** | Uncategorized transactions and the reconciliation workbench — see [Reconciliation](./reconciliation.md) |

## Tips

- Click any account, category or chart bar to open its detail modal with the underlying transactions.
- **Expense grouping depth** and **Balance sheet grouping depth** (Settings → Accounts & Rules) control how deep account trees collapse.
- **Large expense threshold** and **Category anomaly multiplier** (Settings → General & Alerts) tune the alerts on the Overview.
- The dashboard refreshes automatically when `.bean` files change (**Watch .bean file changes**).
- Use **View source** on an entry to open the exact `.bean` lines.
