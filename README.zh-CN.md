<div align="center">

# Beancount Studio

**纯 TypeScript 实现的 Obsidian Beancount 复式记账插件 —— 集财务看板、逐账户核账工作台、CSV 智能导入、原生 `.bean` 编辑器与 HTML/PDF 报告及年度消费海报导出于一体。**

**零 Python 依赖 · 桌面与移动端通用 · 本地优先 & 完全离线**

<p>
  <a href="./README.md">English</a> | <a href="./README.zh-CN.md"><strong>简体中文</strong></a>
</p>

<p>
  <a href="https://community.obsidian.md/plugins/beancount-studio"><img src="https://img.shields.io/badge/Install-Obsidian%20Community%20Plugins-7c3aed?style=for-the-badge&logo=obsidian&logoColor=white" alt="Install"></a>
  <a href="./docs/zh-CN/index.md"><img src="https://img.shields.io/badge/%E6%96%87%E6%A1%A3-%E4%BD%BF%E7%94%A8%E6%8C%87%E5%8D%97-2563eb?style=for-the-badge" alt="Docs"></a>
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

![Beancount Studio 桌面端与手机端看板预览](./docs/assets/showcase-zh.png)

### 100% 兼容原生 Fava & 可选 Fava Dashboards

所有账本均遵循 **100% 标准 Beancount 语法**（原生 Fava 0 错误直接打开，零厂商锁定）。还可在 **设置 → 账本配置 → 启用 Fava Dashboard 模板** 中按账本单独开启（默认关闭，需安装 `pip install fava-dashboards`），一键生成同款 `dashboards.yaml`：

<table>
  <tr>
    <th width="50%">原生 Fava（0 错误兼容）</th>
    <th width="50%">可选 Fava Dashboards 模板（<code>dashboards.yaml</code>）</th>
  </tr>
  <tr>
    <td width="50%"><img src="./docs/assets/fava-native-zh.png" alt="原生 Fava 损益表" width="100%" /></td>
    <td width="50%"><img src="./docs/assets/fava-dashboard-zh.png" alt="Fava Dashboards 模板效果" width="100%" /></td>
  </tr>
</table>

---

## 内置主题皮肤

默认跟随当前 Obsidian 外观，也可随时从顶栏双色圆点或 **设置 → 通用与提醒 → 看板主题** 一键切换 **5 套内置皮肤** ——仅作用于 Beancount Studio 自己的看板与全部弹窗（图表配色自动联动），不影响你的其他笔记。

### 星露谷主题（桌面端 & 手机端）

![Beancount Studio 星露谷主题桌面端与手机端预览](./docs/assets/theme-stardew-zh.png)

### 岁时手账 · 森林青岚 · 财经报刊 · 夜航 Nightfall

![Beancount Studio 内置主题皮肤总览](./docs/assets/themes-gallery-zh.png)

---

## 核心特性

- **纯本地 TypeScript 解析引擎**：递归解析 `include`、`option`、`open`/`close`、`pad`、`balance`、`note`、多行拆单分录、元数据（`name` / `note` / `orderId` / `method`）、自动配平缺省金额与 `amortize` 周期均摊。
- **零外部运行时依赖**：无需安装 Python、`bean-query` 或 `bean-check`，桌面端与移动端一致体验。
- **行级安全写回与多步撤销**：所有行内编辑、批量重分类、余额断言与 CSV 导入均保留原有换行符（CRLF/LF）、缩进与注释，并支持一键撤销。
- **六大视图一体**：总览看板、收支损益（科目树 & `#tag`）、资产负债、账户与导入规则管理、流水搜索与行内编辑、审核与逐账户核账工作台。
- **逐账户余额核账工作台**：对照真实银行/钱包余额实时计算差额；差额为 0 仅写入 `balance`（避免 Fava 报 `Unused Pad entry`），有差额时一键生成 `pad + balance`。
- **CSV 账单智能导入**：自动识别 UTF-8 / GB18030 / GBK，内置 **13 个国内外平台预设**（支付宝、微信、招行、工行、建行、中行、京东、Chase、Amex、PayPal、Apple Card、Wise、自定义），支持 YAML 规则自动匹配（`matchHeaders` / `matchFilename` / `columnMapping`）、导入 3 步随时切换规则、美式/欧式/紧凑日期与多币种符号解析、±3 天 1 对 1 模糊去重与智能退款冲减配对。
- **可视化导入规则管理**：在「账户管理 → 导入映射规则」内直接增删改支付方式、分类/多关键词（`sep: ','`）与忽略规则，保留 YAML 注释。
- **原生 CodeMirror 6 `.bean` 编辑器**：打开 `.bean` / `.beancount` 文件即享语法高亮、账户/指令补全、一键金额对齐格式化与实时语法/余额检查。
- **离线 HTML / PDF 财务报告**：内置纯 SVG 图表、A4 打印样式、自动摘要与隐私脱敏模式，桌面端支持静默直出 PDF 文件。
- **4 套非模板化年度消费海报**：支持弹窗实时预览、隐私打码与最高 3x（1440px）高清 PNG 长图导出：
  1. **纸感叙事（Editorial Paper）**：暖纸美数课风格，365 天径向太阳图与六大消费规律可视化。
  2. **霓虹黑胶（Neon Vinyl）**：暗黑 Wrapped 潮流风，Spotlight 品牌打卡、常去店铺与深夜记忆。
  3. **热敏小票（Thermal Receipt）**：锯齿边缘复古小票，分类/商户明细、等价换算与动态条形码。
  4. **岁月手账（A Year in Little Moments）**：水彩手绘回忆长卷，包含年度记录日历、生活物件分类、春夏秋冬四季插画、月度趋势、储蓄成长罐与年度回忆信件。
- **内置多套主题皮肤**：默认跟随当前 Obsidian 外观，另内置 **5 套精选皮肤**（**岁时手账**、**森林青岚**、**财经报刊**、**星露谷** 像素切角木框与小徽章、**夜航 Nightfall** 暗色模式），支持从顶栏双色圆点或 **设置 → 通用与提醒 → 看板主题** 一键切换，图表配色自动联动且不影响其他笔记。
- **内置中英文双语（i18n）**：默认跟随 Obsidian 语言设置；中文环境显示简体中文，**其他所有语言默认英文**。也可在「设置 → 通用与提醒 → 界面语言」手动切换。
- **可选 Fava 启动器（桌面端）**：本机若已安装 Python 与 Fava，可从顶栏一键启停 Fava，Windows 下安全清理整个进程树并采用 `shell: false` 避免命令注入风险。
- **周期 / 计划交易（Schedules）**：支持每日 / 每周 / 每月 / 每季 / 每年频率（含月末日期自动夹紧），自动计算多期漏记并支持一键入账或跳过。
- **交易模板片段（Snippets）与补全**：高频交易保存为模板后可一键按今日入账，或在 `.bean` 编辑器行首输入模板名直接补全展开。
- **笔记内嵌实时查询（`bcs:`）**：在任意 Obsidian 笔记中使用行内 `` `bcs:net-worth` `` 或 `` ```bcs `` 代码块（`summary` / `balances` / `expenses` / `recent`），账本变更后自动刷新。

---

## 安装与启用

### 方式一：从 Obsidian 社区插件安装（推荐）

1. 打开 **设置 → 第三方插件 → 浏览**。
2. 搜索 **Beancount Studio**，点击 **安装** 并 **启用**。

也可以打开[插件页面](https://community.obsidian.md/plugins/beancount-studio)，点击 **Add to Obsidian**。新发布的版本大约每小时同步到客户端列表一次。

### 方式二：从 GitHub Release 手动安装

1. 前往 [GitHub Releases](https://github.com/staraire/obsidian-beancount-studio/releases) 下载最新版本的 `main.js`、`manifest.json`、`styles.css`。
2. 放到你的 Vault 目录下：
   ```text
   <Vault>/.obsidian/plugins/beancount-studio/
   ```
3. 打开 Obsidian → **设置 → 第三方插件** → 刷新列表 → 启用 **Beancount Studio**。

### 方式三：通过 BRAT 安装

1. 安装 [BRAT](https://github.com/TfTHacker/obsidian42-brat) 插件。
2. 添加仓库：`staraire/obsidian-beancount-studio`。
3. 启用 **Beancount Studio**。

### 方式四：源码构建部署

```bash
git clone https://github.com/staraire/obsidian-beancount-studio.git
cd obsidian-beancount-studio
npm install
npm run build
```

直接部署到指定 Vault 插件目录：

```powershell
# PowerShell
$env:OBSIDIAN_PLUGIN_DIR = "D:\你的Vault\.obsidian\plugins\beancount-studio"
npm run build
```

```bash
# macOS / Linux
OBSIDIAN_PLUGIN_DIR="path/to/vault/.obsidian/plugins/beancount-studio" npm run build
```

---

## 使用文档

完整使用指南：**[简体中文](./docs/zh-CN/index.md)** · **[English](./docs/en/index.md)**

[快速开始](./docs/zh-CN/getting-started.md) · [账本结构](./docs/zh-CN/ledger-structure.md) · [看板视图](./docs/zh-CN/dashboard.md) · [记账与编辑](./docs/zh-CN/recording-and-editing.md) · [计划与模板](./docs/zh-CN/schedules-and-snippets.md) · [CSV 导入](./docs/zh-CN/csv-import.md) · [核账](./docs/zh-CN/reconciliation.md) · [报告与海报](./docs/zh-CN/export.md) · [设置与常见问题](./docs/zh-CN/settings-and-faq.md)

---

## 快速上手

首次启用并打开看板（或点击账本下拉框旁的 **`+`** 按钮），初始化向导提供三种方式：

1. **体验一年示例账本（推荐新手）**：在空目录生成 12 个月完整虚构流水，立即体验所有图表、报告与海报。
2. **创建空白标准账本**：自动生成 `main.bean`、五类 `accounts/*.bean` 与 `imports/rules/*.yaml` 规则模板（支持按月 / 按年 / 单文件）。
3. **连接已有账本**：自动扫描 Vault 内的 `main.bean` 入口文件直接挂载，**不改动任何原文件**。

### 标准账本目录结构

```text
<LedgerRoot>/
├── main.bean                  # 主入口：option 与 include
├── accounts/                  # 五类账户定义
│   ├── accounts.bean          # include 汇总 + 期初 pad/balance
│   ├── assets.bean            # Assets:*
│   ├── liabilities.bean       # Liabilities:*
│   ├── equity.bean            # Equity:*
│   ├── expenses.bean          # Expenses:*
│   └── income.bean            # Income:*
├── bills/                     # 交易流水（默认按月拆分）
│   └── YYYY/
│       ├── YYYY.bean          # 插件自动维护年度 include
│       └── YYYYMM.bean        # 月度交易文件
├── imports/                   # 外部账单导入区
│   ├── rules/                 # double-entry-generator YAML 规则（建议提交 Git）
│   ├── csv/                   # 原始 CSV 账单（建议写入 .gitignore）
│   └── bean/                  # 旧工具中间产物（建议写入 .gitignore）
└── reports/                   # 导出的 HTML / PDF / PNG 报告（建议写入 .gitignore）
```

推荐账本根目录 `.gitignore`：

```gitignore
*.picklecache
reports/
imports/csv/
imports/bean/
```

---

## 多语言（i18n）

插件内置 **简体中文** 与 **English**：

- **自动模式（默认）**：跟随 Obsidian 界面语言。`zh`、`zh-CN`、`zh-TW` 显示简体中文，**其余所有语言默认显示英文**。
- **手动覆盖**：可在 **设置 → Beancount Studio → 通用与提醒 → 界面语言 / Language** 随时切换 `自动` / `English` / `简体中文`。

---

## 常用命令面板指令

- `打开 Beancount Studio 看板` / `Open Beancount Studio Dashboard`
- `快速记一笔（写入 .bean）` / `Quick Add Transaction`
- `快速添加余额断言 (balance)` / `Quick Add Balance Assertion`
- `快速添加账户备注 (note)` / `Quick Add Account Note`
- `从模板快速记一笔（Snippets）` / `Quick add from snippet`
- `管理周期 / 计划交易` / `Manage scheduled transactions`
- `导入账单 CSV（微信 / 支付宝 / 银行）` / `Import CSV Statements`
- `导出财务报告（HTML / PDF）` / `Export Report / Annual Poster`
- `格式化当前 .bean 文件` / `Format Current .bean File`
- `运行初始化向导（快速配置账本）` / `Run Setup Wizard`
- `启动 Fava Dashboard（桌面端）` / `Launch Fava Dashboard (Desktop)`

---

## 开发与构建

```bash
npm install
npm run typecheck   # TypeScript 类型检查
npm test            # 运行全部单元测试（解析器、海报、i18n）
npm run dev         # 开发监听构建
npm run build       # 生产构建 -> dist/
```

## 权限与隐私说明

Beancount Studio 坚持本地优先，不会将任何账本数据、账户信息或流水发送到外部服务器。

| 权限 | 用途 | 适用端 |
| --- | --- | --- |
| Vault 文件读写 | 通过 Obsidian Vault API 读写 `.bean` / `.beancount`、CSV、YAML 规则与导出报告。 | 桌面端与移动端 |
| 桌面端 `fs` / `os` / `child_process` | 仅在用户主动触发 PDF/PNG 报告导出（Electron `printToPDF` / 无头 Edge/Chrome）或启动本地 Fava（`shell: false`）时按需调用。 | 仅桌面端 |
| 网络请求 | 无。 | — |

## 参与贡献

欢迎提交 Issue 和 Pull Request！
请先阅读 [CONTRIBUTING.md](./CONTRIBUTING.md)，了解我们的 **GitHub Flow** 分支协作流程、PR 规范与多语言约定。

## 开源协议

[MIT](./LICENSE) © 2026 [staraire](https://github.com/staraire)
