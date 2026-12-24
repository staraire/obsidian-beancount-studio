# Getting started

## 1. Install

### From Obsidian Community Plugins (recommended)

1. Open **Settings → Community plugins** and turn off *Restricted mode* if needed.
2. Click **Browse**, search for **Beancount Studio**, then **Install** and **Enable**.

You can also open the [plugin page](https://community.obsidian.md/plugins/beancount-studio) and click **Add to Obsidian**.

> If the plugin does not show up in search yet, the community index is mirrored hourly — try again later, or install with BRAT / manually (see the [README](../../README.md#installation)).

### Other options

- **BRAT**: add the repository `staraire/obsidian-beancount-studio`.
- **Manual**: download `main.js`, `manifest.json`, `styles.css` from the latest [release](https://github.com/staraire/obsidian-beancount-studio/releases) into `<Vault>/.obsidian/plugins/beancount-studio/`.

Requires Obsidian **1.7.2+**. Works on Desktop and Mobile.

## 2. Run the setup wizard

The wizard opens on first launch. You can reopen it any time from the command palette (**Run setup wizard**) or the **`+`** button next to the ledger switcher.

| Choice | Use it when |
| --- | --- |
| **Try a 1-year demo ledger** | You just want to explore. Generates 12 months of sample transactions in an empty folder. |
| **Create a blank standard ledger** | You are starting from scratch. Creates `main.bean`, split `accounts/*.bean`, and starter import-rule templates. Choose monthly, yearly, or single-file bills. |
| **Connect an existing ledger** | You already have Beancount files in the vault. The plugin scans for `main.bean` and attaches it **without modifying** existing data. |

> The ledger must live **inside your vault**.

## 3. Open the dashboard

- Click the ribbon icon, or run **Open dashboard** from the command palette (`Ctrl/Cmd + P`).
- Use the ledger switcher at the top to change ledgers.

## 4. Add your first transaction

Run **Quick add transaction**, pick date, payee/narration, accounts and amount, then save. It is written into the right `.bean` file according to your *Quick entry file pattern* setting. Use the **Undo** button to revert.

## Next steps

- [Understand the ledger structure](./ledger-structure.md)
- [Import your WeChat Pay / Alipay / bank statements](./csv-import.md)
- [Reconcile account balances](./reconciliation.md)
