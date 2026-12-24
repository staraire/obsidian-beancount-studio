# Settings, mobile & FAQ

Settings → **Beancount Studio** has three tabs.

## Ledgers

| Setting | Meaning |
| --- | --- |
| + Add Ledger | Open the setup wizard to create a demo/blank ledger or connect an existing `.bean` file |
| Display name | Name shown in the ledger switcher |
| Ledger path / main.bean | Entry file inside the vault |
| Quick entry file pattern | Where quick-add and imports write |
| Enable Fava Dashboards template | Off by default; generates `dashboards.yaml` and enables `fava_dashboards` in `main.bean` |

## Accounts & Rules

Expense / balance-sheet grouping depth, **Uncategorized / review accounts** and **Review keywords** (what appears in the Review tab). Account display names are edited directly in the dashboard's **Accounts** tab and saved to `.bean`.

## General & Alerts

| Setting | Meaning |
| --- | --- |
| Language | `Auto` / `English` / `Simplified Chinese` |
| Watch .bean file changes | Auto-refresh the dashboard |
| Format .bean on save | Automatically align posting amounts and indentation when saving `.bean` / `.beancount` files |
| Default currency | Fallback currency when the ledger sets no `operating_currency`. Leave empty for automatic: `USD` in English, `CNY` in Chinese (only used as initial default when creating a ledger) |
| Large expense threshold | Flags big single purchases |
| Category anomaly multiplier | Flags categories spiking vs. their average |
| Fava dashboard / command / port | Optional Fava launcher (desktop) |

## Language

Auto mode follows Obsidian: `zh*` → Simplified Chinese, **anything else → English**.

## Mobile

Everything except the items below works on Obsidian Mobile:

- Direct **PNG / PDF export** (use HTML export)
- **Fava launcher**

## FAQ

**Do I need Python or Fava?** No. Fava is optional and only used if you already have it.

**Is my data uploaded anywhere?** No. Everything is local; the plugin makes no network requests.

**Can I use my existing ledger?** Yes — choose *Connect an existing ledger*. It must be inside the vault.

**Why does Fava show “Unused Pad entry”?** A `pad` was written but the balance already matched. The workbench avoids this; remove the stray `pad` line.

**The plugin does not appear in Community plugins search.** New listings are mirrored hourly; use BRAT or manual install meanwhile.

**I found a bug.** [Open an issue](https://github.com/staraire/obsidian-beancount-studio/issues) with your Obsidian version, platform and steps to reproduce.
