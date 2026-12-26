# Changelog

## [0.2.6] - 2026-12-26

- **Scoped Dashboard & Modal Themes**: Added 5 built-in theme presets alongside **Follow Obsidian** (default): **Watercolor Journal**, **Matcha Botanical**, **Financial Editorial**, **Stardew Valley** (9-slice pixel cedar wood frames, Pelican Town sky/starry-night backdrops, pixel KPI badges, and recessed inventory slots), and **Nightfall** (deep indigo dark theme with mint/amber cues). Themes are strictly scoped to Beancount Studio views and modals without altering other Obsidian notes, keep crisp native sans-serif `tabular-nums` numerals, and dynamically sync Chart.js palettes across Overview, Income Statement, Assets, and Account Detail.
- **Quick Theme Switcher & Settings**: Added a compact color-dot theme popover in the dashboard topbar (preserving the mobile 3×2 action grid) and a **Dashboard theme** selector under **Settings → General & Alerts**, plus accessible click/focus duplicate-reason inspection (`.bcs-import-reason-bar`) and sticky headers/footer in the CSV Import modal.
- **Tests**: Added unit tests for theme registry normalization, EN/ZH localization, palette validation, and the CSV duplicate-detection acceptance scenario.

- **独立作用域看板与弹窗主题系统**：在默认 **「跟随 Obsidian」** 之外新增 5 套精选氛围主题——**岁时手账**、**森林青岚**、**财经报刊**、**星露谷**（9-slice 像素切角橘红木框、鹈鹕镇晴空/夜空底、像素 KPI 小徽章与内凹格子槽）以及 **夜航 Nightfall**（深蓝暗色主题，含 CSV 导入弹窗专属高对比薄荷/琥珀语义）。所有主题严格限定在 Beancount Studio 视图与全部 9 个弹窗内、不污染 Obsidian 其他界面，数字保持原生清晰无衬线等宽对齐，并自动联动总览、收支损益、资产负债与账户详情的 Chart.js 图表配色。
- **快捷切换入口与导入弹窗体验增强**：在看板顶部 `+` 按钮旁新增双色圆点主题弹出菜单（完整保留移动端 3×2 按钮网格），并在 **设置 → 通用与提醒** 同步提供「看板主题」下拉框；CSV 导入弹窗新增支持鼠标/键盘/触屏查看的疑似重复原因说明条与固定表头/底栏。
- **单元测试**：补充主题注册表归一化、中英文文案、调色板校验及 CSV 去重验收场景测试。

## [0.2.5] - 2026-12-26

- **Watercolor Journal Annual Poster ("A Year in Little Moments")**: Replaced the 4th annual poster style (*Sunny Bento*) with a hand-painted watercolor memory journal (`src/exporter/posterJournal*.ts`, offline base64 WebP illustrations) featuring a full-year activity calendar, four-season vignettes, monthly trend, savings growth jar, closing letter, full EN/ZH localization, strict privacy masking, and a cover thumbnail preview in the Export modal.
- **Up to 3x HD PNG & Long-Poster Export**: Desktop PNG export now waits for fonts and image decoding, raises max capture height to `12000px`, and renders 480px posters at `3x` Retina scale (`1440px` wide). Mobile WebView PNG export also waits for fonts/images, raises height cap to `10000px`, and dynamically caps scale by total pixel/canvas height limits to prevent OOM on long posters.
- **Tests & Docs**: Added unit tests covering journal poster edge cases, locales, currencies, and privacy masking, and updated EN/ZH README and export guides.

- **全新水彩手账年度海报（「岁时记 / A Year in Little Moments」）**：将第 4 款年度消费海报风格（原 Sunny Bento）全面升级为手绘水彩记忆手账（`src/exporter/posterJournal*.ts`，离线内嵌 WebP 插画），包含全年活跃日历、四季片段卡片、月度趋势、储蓄成长罐与年终寄语，支持中英文切换、严格隐私脱敏，并在导出弹窗风格卡片中新增封面缩略图预览。
- **最高 3x 高清 PNG 与超长图导出增强**：桌面端 PNG 导出新增字体与图片解码等待，最大截取高度提升至 `12000px`，480px 宽海报默认采用 `3x` Retina 缩放（输出 `1440px` 宽）；移动端 WebView 导出同步增加字体/图片等待、高度上限提至 `10000px`，并按总像素（14M）与画布高度（8192）动态限幅防爆内存。
- **测试与文档同步**：补充手账海报边界场景、多语言、多币种与隐私模式单元测试，并同步更新中英文 README 与导出指南。

## [0.2.4] - 2026-12-25

- **Mobile UI Layout**: Redesigned phone screens (`<= 640px`) with a 3×2 topbar action grid, 3×2 segmented tab grid, 2×2 KPI & pace cards, horizontal viewport lock, bottom floating toolbar safe padding, and zero-scroll mobile card layouts for Overview anomalies, Assets/Liabilities, Accounts, Transactions, Review/Reconciliation, Account Detail, and CSV Import preview tables.
- **Mobile Modals & Forms**: Made `Quick Entry` tabs fit in one non-scrolling row, converted posting rows into structured cards, fixed Obsidian Mobile date-picker calendar icon overlap, stacked `Schedules` & `Snippets` add/edit forms vertically, fixed `domAccountPicker` dropdown typography, turned Settings tabs into a 3-column grid, hid desktop-only PDF export on mobile, and unified solid accent primary buttons across desktop and mobile.
- **Responsive Chart Rotation**: Updated `ChartCanvas` with `ResizeObserver` and `orientationchange` handling plus container `max-width` constraints so bar/line and doughnut charts (with bottom legends on narrow screens) restore cleanly when rotating between landscape and portrait.
- **Native Mobile PNG Poster Export**: Added pure WebView rendering (`src/exporter/mobilePosterPng.ts`: HTML → SVG `<foreignObject>` → high-DPI Canvas → PNG) saving to `reports/<file>.png`, invoking the system Share Sheet when available, and opening the exported image inside Obsidian.
- **README Showcases**: Added equal-height side-by-side desktop + mobile dark-mode showcase images (`showcase-en.png` / `showcase-zh.png`) with full topbars and due-schedule banners in both READMEs.

- **手机端界面全面适配**：窄屏（`<= 640px`）顶部操作栏与主导航标签改为 3×2 网格，KPI 与节奏统计条改为 2×2 布局，锁定水平视口并增加底栏安全留白；将总览大额异常提醒、资产/负债账户明细、账户管理、流水列表、审核队列、逐账户核账、账户详情流水及 CSV 导入预览表全面转为无横向滚动卡片布局。
- **弹窗、表单与主按钮统一**：「快速录入」顶部 `交易 / 余额断言 / 备注` 压缩为单行免滑动，分录行卡片化；修复移动端日期框左侧日历图标与数字重叠；「计划 / 模板」新增编辑表单纵向全宽排版；修复 `domAccountPicker` 下拉项样式类名；设置页标签改为 3 列网格；移动端隐藏桌面端专用的 PDF 导出按钮；统一桌面端与移动端主按钮（`+ 记一笔`）为全紫实心。
- **横竖屏切换图表还原**：`ChartCanvas` 新增 `ResizeObserver` 与 `orientationchange` 动态响应及 `max-width` 约束，修复横屏切回竖屏后柱状/曲线图与环形图（窄屏图例自动移至底部）无法还原的问题。
- **移动端原生 PNG 海报导出**：新增纯 WebView 渲染链路（`src/exporter/mobilePosterPng.ts`：HTML → SVG `<foreignObject>` → 高清 Canvas → PNG），无需 Python/Electron，自动保存到 `reports/<file>.png` 并支持调起系统分享面板（保存相册）及在 Obsidian 内打开预览。
- **README 展示图升级**：中英文 README 更新为桌面端（含完整顶栏按钮与到期提醒横幅）与手机端严格等高齐平的暗色并排展示图（`showcase-en.png` / `showcase-zh.png`）。

## [0.2.3] - 2026-12-24

- **Dashboard Charts**: Added `12M / 24M / Yearly / All` range switcher anchored to the selected period (compressed to keep Y-axis visible). Added doughnut slice percentage labels (≥ 6%), inline legend percentages, centered totals, and `Expense / Income / Tags` switcher on Overview.
- **Per-Ledger Transaction Snippets**: Transaction templates (`Snippets`) now store `ledgerId` and filter per active ledger (legacy untagged snippets remain visible until edited).
- **Scheduled Transaction Confirmation**: Clicking **Review & Post** opens a pre-filled confirmation form so renewal amounts, dates, or accounts can be adjusted before saving (advancing `nextDueDate` only after save). **Post All Due** now requires a second confirmation click. Fixed Snippets "Edit & Post" to use `prefillDraft`.
- **Optional Fava Dashboards Template**: Added a per-ledger toggle (**Settings → Ledgers → Enable Fava Dashboards template**, off by default) that generates `dashboards.yaml` (`jinja2` KPI cards + ECharts Overview & Balance Sheet dashboards) and toggles the `fava_dashboards` directive in `main.bean`.
- **Streamlined Settings UI**: Consolidated Ledgers actions into a single top bar (`+ Add Ledger` / `Add Entry Manually`), removed the redundant **Insert before marker**, **Generate 1-year demo ledger** box, and **Aliases** tab (display names are edited in **Accounts**; legacy `accountAliases` remain supported).
- **Docs & Screenshots**: Added illustrated EN/ZH **Schedules & Snippets** guide, updated **Dashboard** screenshots with range & breakdown switchers, and added side-by-side EN/ZH **Native Fava** & **Fava Dashboards** screenshots in both READMEs.

- **看板图表升级**：月度收支趋势与净结余走势新增 `近 12 月 / 近 24 月 / 按年 / 全部` 切换（锚定当前所选月份，密集区间自动压缩并保持纵坐标常驻可见）；环形图新增扇区百分比标注（≥ 6%）、图例百分比、中心汇总金额，以及总览页 `支出 / 收入 / 标签` 切换。
- **交易模板按账本隔离**：模板（Snippets）绑定 `ledgerId`，仅展示当前账本模板（未标记的旧模板在编辑前仍兼容可见）。
- **计划交易确认入账**：单笔到期项改为 **「确认入账」**，弹出预填确认表单，支持临时修改续费金额、日期或账户后再写入（仅在写入成功后推进下次到期日）；「全部入账」新增二次点击确认；修复模板「填充编辑」使用 `prefillDraft`。
- **可选 Fava Dashboards 模板**：在 **设置 → 账本配置** 新增按账本独立的 **「启用 Fava Dashboard 模板」** 开关（默认关闭），自动生成 `dashboards.yaml`（`jinja2` KPI 卡片 + ECharts 总览与资产负债看板）并在 `main.bean` 中启停 `fava_dashboards` 扩展。
- **精简设置页**：账本配置合并为顶部单行操作栏（`+ 添加账本` / `手动添加配置行`），移除冗余的「新交易插入标记」、底部示例账本区块及「账户别名」页签（保留底层兼容，账户显示名直接在看板「账户管理」中修改）。
- **文档与截图**：新增中英文图文版《周期交易与模板片段指南》，更新看板截图，并在中英文 README 开头并排展示原生 Fava（0 错误）与 Fava Dashboards 效果截图。

## [0.2.2] - 2026-12-24

- Replace plain text account inputs in **Schedules** and **Snippets** modals with a searchable account combobox (aliases, display names, account paths, keyboard navigation).
- Add in-place **Edit** buttons to both **Schedules** and **Snippets** modals (`saveTemplate` now upserts by `id`).
- Scope the **All Schedules** list to the active ledger while preserving other ledgers' schedules on save.
- Redesign the **Quick Entry** template bar into a clean single-row layout: up to 5 pill buttons without accidental inline `×` delete buttons, active highlight, a `More (N) ▾` overflow dropdown, and a `Manage` shortcut to **Snippets**.

- 将「周期/计划交易」和「交易模板片段」弹窗中的账户输入框替换为可搜索下拉选择框（支持别名/显示名/路径搜索与键盘操作）。
- 为「计划」与「模板」均增加原地**编辑**按钮（`saveTemplate` 改为按 `id` 覆盖更新）。
- 修复「全部计划」列表按当前账本严格隔离显示，保存时保留其他账本数据。
- 优化「快速录入」模板栏为单行混合方案：前 5 个常用模板一键点选（移除易误点的 `×`）、高亮当前套用项、超出收进「更多 (N) ▾」下拉，并提供直达「模板」管理的入口。

## [0.2.1] - 2026-12-24

- Integrate `eslint-plugin-obsidianmd` (mirroring the Obsidian community plugin review scanner) into `npm run lint`, CI, and Release workflows.
- Fix all ESLint `no-misused-promises` errors in `SchedulesModal` and `SnippetsModal`, and clean up `prefer-create-el` and unused-import warnings.

- 全仓接入 `eslint-plugin-obsidianmd`（镜像 Obsidian 社区插件审核规则）并写入 `npm run lint`、CI 与 Release 工作流。
- 修复 `SchedulesModal` 与 `SnippetsModal` 中全部 `no-misused-promises` 错误，并清理 `prefer-create-el` 与未使用导入警告。

## [0.2.0] - 2026-12-24

### Added / 新增
- **Multi-platform CSV Rules & Auto-Recognition**: Added `matchHeaders`, `matchFilename`, and `columnMapping` support in YAML rules, 13 built-in platform presets (Alipay, WeChat, CMB, ICBC, CCB, BOC, JD, Chase, Amex, PayPal, Apple Card, Wise, Custom), rule switching across all 3 import steps, and inline `+ New Rule` creation.
- **International CSV Parsing**: Support for US/EU/compact dates (`MM/DD/YYYY`, `DD/MM/YYYY`, `YYYYMMDD`), multi-currency symbols (`€`, `£`, `HK$`, `NT$`, `S$`), parentheses negatives `($45.20)`, English directions (`Sale`, `Purchase`, `Return`, `Refund`, `Deposit`), and English bank headers (`Transaction Date`, `Type`).
- **Scheduled / Recurring Transactions**: New `SchedulesModal` supporting `daily`, `weekly`, `monthly`, `quarterly`, and `yearly` frequencies with month-end clamping, missed-period catch-up, one-click posting, or skipping.
- **Transaction Snippets & Autocomplete**: New `SnippetsModal` reusing saved templates for one-click posting or form loading, plus line-start snippet expansion in the `.bean` editor.
- **Live Queries in Markdown Notes**: Inline `` `bcs:...` `` metrics and `` ```bcs `` / `` ```beancount-studio `` code blocks (`summary`, `balances`, `expenses`, `recent`) that auto-refresh on ledger changes.
- **Reconciliation Intervals & Failing Alerts**: Per-account `reconcile: <days>` metadata support; failing latest `balance` assertions are pinned to the top and trigger a clickable warning banner on Overview.
- **Optional Format on Save & `version-bump.mjs`**: Added `formatOnSave` setting and automated version syncing script.
- **Docs & Screenshots**: Added Demo-rendered dark-theme UI screenshots under `docs/assets/` and updated EN/ZH documentation and Permissions & Privacy tables.

### Fixed & Improved / 修复与改进
- **Security**: Removed `shell: true` from Fava launcher (`cp.spawn` now uses argument arrays and Windows `.exe` resolution).
- **Concurrency Safety**: Added per-file async mutex `FileLock` across `beanWriter` and `accountWriter`.
- **CSV Deduplication**: Upgraded fuzzy matching to 1-to-1 candidate consumption with a ±3-day window; exact `orderId` matches now consume their fuzzy entry.
- **`.bean` Conventions & Formatter**: Unified `; === Reconciliation ===` anchor, blank line between `pad` and `balance`, automatic cross-year directory creation (`mkdir`) and `include` chain updates, and formatter support for `{cost}`, `@ price`, and `@@ total` annotations while preserving nested metadata indentation.
- **UI**: Fixed `FolderPathInput` dropdown CSS cascade alignment.
- **i18n**: Ledger creation no longer overwrites global `defaultCurrency`; unified currency symbols and locale-aware starter rules/accounts.

- **多平台 CSV 规则与自动识别**：支持 YAML 规则 `matchHeaders` / `matchFilename` / `columnMapping`、13 个内置平台预设、导入 3 步随时切换规则与内联新建规则。
- **国际化 CSV 解析**：支持美式/欧式/紧凑日期、多币种符号、括号负数、英文方向词与英文银行表头（`Transaction Date` / `Type`）。
- **周期 / 计划交易**：支持 5 种频率（含月末日期夹紧）、多期漏记补算、一键入账或跳过。
- **交易模板片段（Snippets）与补全**：支持一键入账、填充编辑与 `.bean` 编辑器行首补全展开。
- **笔记内嵌实时查询**：支持 `` `bcs:...` `` 行内指标与 `` ```bcs `` 代码块（`summary` / `balances` / `expenses` / `recent`），账本变化自动刷新。
- **核账周期与失败告警**：支持 `reconcile: <天数>` 元数据；断言失败账户强制置顶并在总览展示告警横幅。
- **安全与稳定性**：Fava 启动移除 `shell: true`、新增按文件路径串行化的 `FileLock`、CSV 模糊去重改为 ±3 天 1 对 1 消耗、统一 `; === Reconciliation ===` 锚点与 `pad`/`balance` 空行、跨年自动建目录与补 `include`、格式化器支持 `{}`/`@`/`@@` 注解、修复目录选择器下拉样式。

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
