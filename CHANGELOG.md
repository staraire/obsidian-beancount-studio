# Changelog

## [0.1.1] - 2026-12-24

- Require Obsidian 1.7.2 for dashboard navigation and rename the dashboard command ID.
- Address Obsidian Community review findings on desktop export types, event handlers, regular expressions, and CSS.
- Attest build provenance for the released JavaScript and stylesheet.

- 将最低支持版本提升至 Obsidian 1.7.2，以支持打开看板，并更新看板命令 ID。
- 修复 Obsidian 社区审核指出的桌面导出类型、事件处理、正则表达式和 CSS 问题。
- 为发布的 JavaScript 和样式表生成构建来源证明。

## [0.1.0] - 2026-12-24

Initial public open-source release of **Beancount Studio** for Obsidian — **zero Python required**, Desktop & Mobile ready.

首个正式开源版本：**纯 TypeScript 实现**，零 Python 依赖，桌面端与移动端通用。

### Highlights / 核心特性
- **Pure TypeScript Beancount Engine**: Recursive `include`, `option`, `open`/`close`, `pad`, `balance`, `note`, multi-posting splits, metadata, auto-balanced elided amounts, and `amortize` schedules.
- **Built-in i18n (EN / ZH)**: Automatically follows Obsidian's language (`zh*` → Simplified Chinese, all other languages → English), with manual override in **Settings → General & Alerts → Language**.
- **6 Integrated Dashboard Views**: Overview Dashboard, Income Statement (account tree & `#tag`), Balance Sheet, Accounts & Import Rules Manager, Transactions Search & Inline Edit, and Review & Reconciliation Workbench.
- **Per-Account Reconciliation Workbench**: Enter real-world balances with live diffs; writes `balance` only on exact matches (avoiding Fava `Unused Pad entry` errors) or generates `pad` + `balance` when needed.
- **Smart CSV Statement Importer**: UTF-8 / GB18030 / GBK auto-detection, WeChat Pay / Alipay / custom CSV presets, `double-entry-generator` YAML rules, visual rule manager, two-layer deduplication, and automatic refund pairing.
- **Native CodeMirror 6 `.bean` / `.beancount` Editor**: Syntax highlighting, account/directive autocomplete, column-aligned formatting, and live diagnostics.
- **Offline HTML / PDF Financial Reports**: Inline SVG charts, A4 print layout, automated insights, privacy masking, and silent desktop PDF export.
- **4-Style Annual Spending Poster Exporter**: Editorial Paper, Neon Vinyl, Thermal Receipt, and Sunny Bento with live preview, privacy masking, and 2x Retina PNG export.
- **Optional Fava Launcher (Desktop)**: One-click start/stop for local Fava with safe Windows process-tree cleanup.
- **Obsidian Community Plugin Compliance**: Sentence case commands without plugin-name prefix, Settings `.setHeading()` API, and automated GitHub Actions CI & Release workflows.

### Installation / 安装方式
1. **Manual**: Download `main.js`, `manifest.json`, and `styles.css` from the assets below and place them in `<Vault>/.obsidian/plugins/beancount-studio/`.
2. **BRAT**: Add repository `staraire/obsidian-beancount-studio`.
3. Enable **Beancount Studio** in **Settings → Community plugins**.

**Documentation / 文档**: [English README](https://github.com/staraire/obsidian-beancount-studio#readme) · [简体中文 README](https://github.com/staraire/obsidian-beancount-studio/blob/main/README.zh-CN.md)
