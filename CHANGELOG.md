# Changelog

## [0.1.0] - 2026-12-24

Initial public open-source release of **Beancount Studio** for Obsidian (**zero Python required**, Desktop & Mobile ready).

### Highlights
- **Pure TypeScript Beancount engine**: Recursive `include`, `option`, `open`/`close`, `pad`, `balance`, `note`, multi-posting splits, metadata, auto-balanced elided amounts, and `amortize` schedules.
- **Built-in i18n (EN / ZH)**: Automatically follows Obsidian's language (`zh*` → Simplified Chinese, all other languages → English), with manual override in **Settings → General & Alerts → Language**.
- **6 Integrated Dashboard Views**: Overview Dashboard, Income Statement (account tree & `#tag`), Balance Sheet, Accounts & Import Rules Manager, Transactions Search & Inline Edit, and Review & Reconciliation Workbench.
- **Per-Account Reconciliation Workbench**: Enter real-world balances with live diffs; omits `pad` on exact matches to avoid Fava `Unused Pad entry` errors.
- **CSV Smart Importer**: UTF-8 / GB18030 / GBK detection, WeChat/Alipay/custom presets, `double-entry-generator` YAML rules, visual rule manager, two-layer deduplication, and smart refund pairing.
- **Native CodeMirror 6 `.bean` / `.beancount` Editor**: Syntax highlighting, account/directive autocomplete, column-aligned formatting, and live diagnostics.
- **Offline HTML / PDF Financial Reports**: Inline SVG charts, A4 print layout, automated insights, privacy masking, and silent desktop PDF export.
- **4-Style Annual Spending Poster Exporter**: Editorial Paper, Neon Vinyl, Thermal Receipt, and Sunny Bento with live preview, privacy mask, and 2x PNG export.
- **Obsidian Community Plugin Compliance**: Sentence case commands without plugin-name prefix, Settings `.setHeading()` API, safe Windows Fava process-tree cleanup, and automated GitHub Actions CI & Release workflows.
