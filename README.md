<div align="center">

# Beancount Studio

**Pure TypeScript double-entry accounting dashboard, reconciliation workbench, CSV smart importer, native `.bean` editor, and report/poster exporter for Obsidian.**

**Zero Python required · Desktop & Mobile ready · Local-first & Offline**

<p>
  <a href="https://community.obsidian.md/plugins/beancount-studio"><img src="https://img.shields.io/badge/Install-Obsidian%20Community%20Plugins-7c3aed?style=for-the-badge&logo=obsidian&logoColor=white" alt="Install from Obsidian Community Plugins"></a>
  <a href="./docs/en/index.md"><img src="https://img.shields.io/badge/Docs-Read%20the%20guide-2563eb?style=for-the-badge" alt="Documentation"></a>
</p>

<p>
  <a href="./README.md"><strong>English</strong></a> | <a href="./README.zh-CN.md">简体中文</a>
</p>

<p>
  <a href="https://github.com/staraire/obsidian-beancount-studio/releases"><img src="https://img.shields.io/github/v/release/staraire/obsidian-beancount-studio?style=flat-square&color=3b82f6" alt="Release"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/staraire/obsidian-beancount-studio?style=flat-square&color=10b981" alt="License"></a>
  <img src="https://img.shields.io/badge/Obsidian-1.7.2%2B-7c3aed?style=flat-square" alt="Obsidian">
  <img src="https://img.shields.io/badge/TypeScript-Pure%20TS-3178c6?style=flat-square" alt="TypeScript">
  <img src="https://img.shields.io/badge/Python-Not%20Required-16a34a?style=flat-square" alt="Zero Python">
  <a href="https://github.com/staraire/obsidian-beancount-studio/actions/workflows/ci.yml"><img src="https://github.com/staraire/obsidian-beancount-studio/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
</p>

</div>

![Beancount Studio Desktop & Mobile Dashboard](./docs/assets/showcase-en.png)

### 100% Fava Compatible & Optional Fava Dashboards

Every ledger uses **100% standard Beancount syntax** (0 errors in native Fava, zero vendor lock-in). You can also opt in per ledger under **Settings → Ledgers → Enable Fava Dashboards template** (off by default, requires `pip install fava-dashboards`) to auto-generate a matching `dashboards.yaml`:

<table>
  <tr>
    <th width="50%">Native Fava (0 Errors)</th>
    <th width="50%">Optional Fava Dashboards (<code>dashboards.yaml</code>)</th>
  </tr>
  <tr>
    <td width="50%"><img src="./docs/assets/fava-native-en.png" alt="Native Fava income statement" width="100%" /></td>
    <td width="50%"><img src="./docs/assets/fava-dashboard-en.png" alt="Optional Fava Dashboards view" width="100%" /></td>
  </tr>
</table>

---

## Built-in Themes

Matches your Obsidian theme by default, or switch anytime from the topbar or **Settings → General & Alerts → Dashboard theme** between **5 built-in themes** — only styles Beancount Studio (including synced chart colors and all modals) without affecting your other notes.

### Stardew Valley (Desktop & Mobile)

![Beancount Studio Stardew Valley Theme — Desktop & Mobile](./docs/assets/theme-stardew-en.png)

### Watercolor Journal · Matcha Botanical · Financial Editorial · Nightfall

![Beancount Studio Built-in Themes Gallery](./docs/assets/themes-gallery-en.png)

---

## Features

- **Pure TypeScript Parser Engine** — Recursively parses `include`, `option`, `open`/`close`, `pad`, `balance`, `note`, multi-posting transactions, metadata (`name`, `note`, `orderId`, `method`), auto-balanced elided amounts, and `amortize` schedules.
- **Zero External Runtime** — No Python, `bean-query`, or `bean-check` needed. Works identically on Obsidian Desktop and Mobile.
- **Line-Safe Writeback & Multi-Step Undo** — Every inline edit, batch recategorization, balance assertion, and CSV import preserves your original line endings (CRLF/LF), indentation, and comments, with one-click undo.
- **6 Integrated Views** — Overview Dashboard, Income Statement (account tree & `#tag`), Balance Sheet, Accounts & Rules Manager, Transactions Search & Inline Edit, and Review & Reconciliation Workbench.
- **Per-Account Reconciliation Workbench** — Enter real-world balances side-by-side with live diffs. Automatically writes `balance` only when diff is 0 (avoiding Fava `Unused Pad entry` errors) or generates `pad` + `balance` when needed.
- **Smart CSV Statement Importer** — Auto-detects UTF-8 / GB18030 / GBK, supports **13 built-in platform presets** (Alipay, WeChat, CMB, ICBC, CCB, BOC, JD, Chase, Amex, PayPal, Apple Card, Wise, Custom), auto-matches YAML rules (`matchHeaders` / `matchFilename` / `columnMapping`), allows switching rules across all 3 import steps, parses US/EU/compact dates & multi-currency symbols, and performs 1-to-1 ±3-day fuzzy deduplication with automatic refund pairing.
- **Visual Import Rule Manager** — Edit payment-method mappings, category/keyword rules (`sep: ','`), and `ignore: true` rules directly inside Obsidian while preserving YAML comments.
- **Native CodeMirror 6 `.bean` Editor** — Open `.bean` / `.beancount` files directly in Obsidian with syntax highlighting, account/directive autocomplete, column-aligned formatting, and live diagnostics.
- **Offline HTML / PDF Financial Reports** — Self-contained A4 reports with inline SVG charts, automated insights, privacy masking, and silent desktop PDF export (Electron `printToPDF` with headless Edge/Chrome fallback).
- **4-Style Annual Spending Poster Exporter** — Generate shareable long-image recaps with live preview, privacy masking, and up to 3x Retina PNG export:
  1. **Editorial Paper** — Warm paper data-journalism story with a 365-day sunburst and 6 spending-pattern charts.
  2. **Neon Vinyl** — Dark Wrapped-style replay with Spotlight Brand, brand footprints, and late-night memories.
  3. **Thermal Receipt** — Monospace retro check with torn zigzag edges, itemized totals, and dynamic SVG barcode.
  4. **A Year in Little Moments** — Watercolor memory journal featuring hand-painted illustrations, a full-year activity calendar, four-season vignettes, monthly trend, savings growth jar, and a closing letter.
- **Built-in Themes** — Matches your current Obsidian theme by default, plus **5 built-in themes** (**Watercolor Journal**, **Matcha Botanical**, **Financial Editorial**, **Stardew Valley** with pixel wood frames & KPI badges, and **Nightfall** dark mode) switchable from the topbar or **Settings → General & Alerts → Dashboard theme**, with synced Chart.js palettes and zero impact on other notes.
- **Built-in i18n (EN / ZH)** — Automatically follows Obsidian's language setting. Chinese (`zh*`) displays Simplified Chinese; **all other languages default to English**. You can also override it anytime in **Settings → General & Alerts → Language**.
- **Optional Fava Launcher (Desktop)** — If you already have Python and Fava installed, launch/stop Fava for the active ledger directly from the toolbar with safe Windows process-tree cleanup and `shell: false`.
- **Scheduled / Recurring Transactions** — Define daily, weekly, monthly, quarterly, or yearly schedules (rent, subscriptions, SIPs) with missed-period catch-up, one-click posting, or skipping.
- **Transaction Snippets & Autocomplete** — Save frequent transactions as reusable snippets for one-click posting or instant expansion at line start inside the `.bean` editor.
- **Live Queries in Markdown Notes** — Embed dynamic numbers with inline `` `bcs:net-worth` `` syntax or `` ```bcs `` code blocks (`summary`, `balances`, `expenses`, `recent`) that refresh automatically when your ledger changes.

---

## Installation

### Option 1: Obsidian Community Plugins (Recommended)

1. Open **Settings → Community plugins → Browse**.
2. Search for **Beancount Studio**, then **Install** and **Enable**.

Or open the [plugin page](https://community.obsidian.md/plugins/beancount-studio) and click **Add to Obsidian**. New releases are mirrored into the in-app list about once an hour.

### Option 2: Manual Installation

1. Download `main.js`, `manifest.json`, and `styles.css` from the latest [GitHub Release](https://github.com/staraire/obsidian-beancount-studio/releases).
2. Place them inside your vault at:
   ```text
   <Vault>/.obsidian/plugins/beancount-studio/
   ```
3. Open **Obsidian → Settings → Community plugins**, reload plugins, and enable **Beancount Studio**.

### Option 3: Install via BRAT

1. Install the [BRAT](https://github.com/TfTHacker/obsidian42-brat) plugin.
2. Add the beta plugin repository: `staraire/obsidian-beancount-studio`.
3. Enable **Beancount Studio** in Community plugins.

### Option 4: Build from Source

```bash
git clone https://github.com/staraire/obsidian-beancount-studio.git
cd obsidian-beancount-studio
npm install
npm run build
```

To build and deploy directly into an Obsidian vault plugin folder:

```powershell
# PowerShell
$env:OBSIDIAN_PLUGIN_DIR = "path/to/vault/.obsidian/plugins/beancount-studio"
npm run build
```

```bash
# macOS / Linux
OBSIDIAN_PLUGIN_DIR="path/to/vault/.obsidian/plugins/beancount-studio" npm run build
```

---

## Documentation

Full user guide: **[English](./docs/en/index.md)** · **[简体中文](./docs/zh-CN/index.md)**

[Getting started](./docs/en/getting-started.md) · [Ledger structure](./docs/en/ledger-structure.md) · [Dashboard](./docs/en/dashboard.md) · [Recording & editing](./docs/en/recording-and-editing.md) · [Schedules & snippets](./docs/en/schedules-and-snippets.md) · [CSV import](./docs/en/csv-import.md) · [Reconciliation](./docs/en/reconciliation.md) · [Reports & posters](./docs/en/export.md) · [Settings & FAQ](./docs/en/settings-and-faq.md)

---

## Quick Start

On first launch (or by clicking the **`+`** button next to the ledger switcher), the **Setup Wizard** offers three paths:

1. **Try a 1-Year Demo Ledger** — Generates 12 months of sample transactions in an empty folder so you can explore every chart, report, and poster immediately.
2. **Create a Blank Standard Ledger** — Scaffolds `main.bean`, split `accounts/*.bean` files, and starter `imports/rules/*.yaml` templates (monthly, yearly, or single-file organization).
3. **Connect an Existing Ledger** — Scans your vault for `main.bean` entry files and attaches them without modifying any existing data.

### Recommended Ledger Structure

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
├── imports/                   # Isolated import workspace
│   ├── rules/                 # double-entry-generator YAML rules (commit to Git)
│   ├── csv/                   # Raw CSV statements (add to .gitignore)
│   └── bean/                  # Optional legacy intermediate files (.gitignore)
└── reports/                   # Exported HTML / PDF / PNG reports (.gitignore)
```

Recommended `.gitignore` inside `<LedgerRoot>/`:

```gitignore
*.picklecache
reports/
imports/csv/
imports/bean/
```

---

## Internationalization (i18n)

Beancount Studio ships with built-in **English** and **Simplified Chinese** support:

- **Auto mode (default)**: Follows Obsidian's language. `zh`, `zh-CN`, `zh-TW`, etc. display Simplified Chinese. **All other languages default to English.**
- **Manual override**: Go to **Settings → Beancount Studio → General & Alerts → Language** to switch between `Auto`, `English`, and `简体中文` at any time.

---

## Commands

Open the Command Palette (`Ctrl/Cmd + P`):

- `Open Beancount Studio Dashboard`
- `Quick Add Transaction`
- `Quick Add Balance Assertion`
- `Quick Add Account Note`
- `Quick add from snippet`
- `Manage scheduled transactions`
- `Import CSV Statements`
- `Export Report / Annual Poster`
- `Format Current .bean File`
- `Run Setup Wizard`
- `Launch Fava Dashboard (Desktop)`

---

## Development

```bash
npm install
npm run typecheck   # TypeScript type checking
npm test            # Unit tests (parser, poster, i18n)
npm run dev         # Watch mode build
npm run build       # Production bundle -> dist/
```

## Permissions & Privacy

Beancount Studio is local-first and never transmits your ledger data, accounts, or transactions to any server.

| Access | Purpose | Scope |
| --- | --- | --- |
| Vault file access | Read/write `.bean`, `.beancount`, CSV, YAML rules, and exported reports via Obsidian's Vault API. | Desktop & Mobile |
| Desktop `fs` / `os` / `child_process` | Only used on demand for optional PDF/PNG report export (Electron `printToPDF` / headless Edge/Chrome) and the optional Fava launcher (`shell: false`). | Desktop only |
| Network | None. | — |

## Contributing

Contributions, bug reports, and feature requests are welcome!
Please read [CONTRIBUTING.md](./CONTRIBUTING.md) for our **GitHub Flow** branching model, pull request guidelines, and i18n conventions.

## License

[MIT](./LICENSE) © 2026 [staraire](https://github.com/staraire)
