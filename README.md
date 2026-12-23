# Beancount Studio

纯 TypeScript 实现的 **Obsidian Beancount 复式记账插件** —— **零 Python 依赖**，桌面端与移动端通用，集账本管理、数据分析、CSV 智能导入、原生 `.bean` 编辑器、安全行级写回与 HTML/PDF 报告导出于一体。

> 当前版本：**v1.0.0** · 最低支持 Obsidian **1.5.0** · 开源协议：**MIT**

---

## 目录

1. [核心特性](#核心特性)
2. [安装与启用](#安装与启用)
3. [快速上手](#快速上手)
4. [标准账本目录结构](#标准账本目录结构)
5. [六大视图详解](#六大视图详解)
6. [记账、拆单与余额断言](#记账拆单与余额断言)
7. [CSV 账单智能导入与 YAML 规则](#csv-账单智能导入与-yaml-规则)
8. [原生 `.bean` / `.beancount` 编辑器](#原生-bean--beancount-编辑器)
9. [HTML / PDF 财务报告导出](#html--pdf-财务报告导出)
10. [设置项、命令面板与可选 Fava](#设置项命令面板与可选-fava)
11. [开发与构建](#开发与构建)

---

## 核心特性

- **纯本地 TypeScript 解析引擎**：递归解析 `include`、`option`、`open`/`close`、`pad`、`balance`、`note`、交易分录、元数据（含 `name` / `note` / `orderId` / `method`）、自动配平缺省金额分录及 `amortize` 周期均摊。
- **零外部运行时依赖**：无需安装 Python、`bean-query` 或 `bean-check`，打开即用，桌面端与移动端一致体验。
- **行级安全写回与多步撤销**：所有编辑、分类改写、余额断言、批量导入均保留文件原有换行符（CRLF/LF）、缩进与注释，并支持一键撤销；新增月度/年度 `.bean` 文件时自动补全 `include` 链。
- **全流程账单导入**：支持微信支付 / 支付宝 / 通用 CSV（自动识别 UTF-8 / GB18030 / GBK），兼容 `double-entry-generator` YAML 规则格式，支持两层去重、智能退款配对与反向冲减。
- **可视化导入映射规则管理**：在「账户管理 → 导入映射规则」内直接增删改支付方式、消费分类、多关键词（`sep: ','`）与忽略规则，保留 YAML 注释。
- **原生 CodeMirror 6 源码编辑**：打开 `.bean` / `.beancount` 文件即享语法高亮、账户/指令补全、一键对齐格式化与实时语法/余额检查。
- **离线 HTML / PDF 财务报告**：内置纯 SVG 图表、A4 打印样式、自动财务要点摘要与隐私脱敏模式，桌面端支持静默直出 PDF 文件。

---

## 安装与启用

### 方式一：从 Release 手动安装（推荐）
1. 下载 `v1.0.0` 发布包中的 `main.js`、`manifest.json`、`styles.css`。
2. 放到你的 Vault 目录下：
   `<Vault>/.obsidian/plugins/beancount-studio/`
3. 打开 Obsidian → **设置 → 第三方插件** → 刷新列表 → 启用 **Beancount Studio**。

### 方式二：源码构建部署
```powershell
git clone https://gitee.com/Star-air/beancount-studio.git
cd beancount-studio
npm install

# PowerShell 直接构建并部署到指定 Vault 插件目录
$env:OBSIDIAN_PLUGIN_DIR = "D:\你的Vault\.obsidian\plugins\beancount-studio"
npm run build
```

---

## 快速上手

首次启用并打开看板时（或点击顶栏账本下拉框右侧的 **`+`** 按钮），会弹出 **2 步添加账本向导**（已禁用点击遮罩误触关闭）：

1. **体验一年示例账本（推荐新手）**：自动在指定空目录生成完整 12 个月虚构数据，立即体验所有图表与对账功能。
2. **创建空白标准账本**：在指定空目录生成五类账户、`main.bean`、默认导入规则 `imports/rules/{alipay,wechat}.yaml`，支持按月（`bills/YYYY/YYYYMM.bean`）、按年（`bills/YYYY.bean`）或单文件三种组织方式。
3. **连接已有账本**：自动扫描 Vault 内的 `main.bean` 入口文件，直接挂载，**不改动任何原文件**。

---

## 标准账本目录结构

```text
<LedgerRoot>/
├── main.bean                  # 主入口：option 与 include accounts / bills
├── accounts/                  # 科目定义（五类拆分）
│   ├── accounts.bean          # 汇总 include + 期初 pad/balance 断言
│   ├── assets.bean            # Assets:*（储蓄卡、存单、电子钱包、基金）
│   ├── liabilities.bean       # Liabilities:*（信用卡等）
│   ├── equity.bean            # Equity:*（Opening-Balances、Amortization:*）
│   ├── expenses.bean          # Expenses:*
│   └── income.bean            # Income:*
├── bills/                     # 交易流水（默认按月拆分）
│   └── YYYY/
│       ├── YYYY.bean          # 年度 include 汇总（插件自动维护）
│       └── YYYYMM.bean        # 月度交易文件
├── imports/                   # 外部账单导入区（与账本隔离）
│   ├── rules/                 # double-entry-generator YAML 规则（建议纳入 Git）
│   │   ├── alipay.yaml
│   │   └── wechat.yaml
│   ├── csv/                   # 原始 CSV 账单（建议写入 .gitignore）
│   └── bean/                  # 可选：旧工具转换中间产物（建议写入 .gitignore）
└── reports/                   # 导出的 HTML / PDF 财务报告（建议写入 .gitignore）
```

### 推荐 `.gitignore`（账本根目录）
```gitignore
*.picklecache
reports/
imports/csv/
imports/bean/
```

### 账户显示名优先级
1. **插件设置 → 账户显示名称自定义**
2. `open` 指令下方缩进的 `name: "..."` 元数据
3. `open` 行尾的 `; 中文注释`
4. 账户路径末级英文名

> 提示：你也可以在 `open` 指令下添加 `note: "招行万事达卡(二类卡)"` 作为补充备注。

---

## 六大视图详解

1. **总览看板**
   - 净资产、期间收入、期间支出、净结余与储蓄率 KPI（含环比/同比变化徽章）。
   - **消费节奏与账本健康条**：日均支出、笔均、最大单笔、待审核与余额断言异常提醒（点击直达「审核与平账」）。
   - 月度收支趋势图、支出分类占比（点击下钻至对应流水）、Top 商户排行与大额异常提醒。
2. **收支损益**
   - 横向收入去向分解条。
   - **「按科目树（含环比）」 / 「按标签 (#tag)」** 双视图切换，支持折叠展开与下钻。
   - 月度净结余柱状图。
3. **资产负债**
   - 总资产、总负债、净资产、资产负债率 4 张 KPI。
   - 净资产历史趋势面积图。
   - 隐藏零余额 / 隐藏已关闭开关、分组小计与每账户最近对账状态徽章（`✓ MM-DD` / `✓ Pad` / `⚠ 差异` / `未对账`）。
   - 点击任意账户弹出 **账户详情窗口**，查看余额历史曲线、最近流水与快捷操作。
4. **账户管理**
   - 支持 **可视化管理** 与 **源码直编 (`.bean`)** 切换。
   - 分资产 / 负债 / 支出 / 收入 / 权益 5 类新建账户、行内修改显示名、关闭/重开账户。
   - **期初余额**子标签：可视化添加 `pad + balance`。
   - **导入映射规则**子标签：按账本可视化管理 `imports/rules/*.yaml`（支付方式 → 账户/忽略、消费分类/商户/商品多关键词 → 科目/忽略、搜索筛选、打开 YAML 原文、老账本一键初始化规则）。
5. **流水与搜索**
   - 按关键词（商户/说明/备注/标签/orderId）、分类前缀、账户与最小金额筛选。
   - 支持行内下拉改分类即时写回、拆单徽章标识、`编辑` / `打开源码行`。
6. **审核与平账**
   - 自动汇总未分类账户、命中审核关键词（`FIXME` / `TODO`）、带 `!` 标记及未开户交易。
   - 支持按商户批量重分类与多步撤销。

---

## 记账、拆单与余额断言

点击顶栏 **`+ 记一笔`** 或使用命令面板：

- **交易（`tx`）**：支持多行拆单、自动配平、一键取反、商户历史联想、`#tag` / `^link` 标签、自定义模板套用与保存、实时 `.bean` 预览、`Ctrl/Cmd + Enter` 快捷提交。
- **余额断言（`balance`）**：可选勾选自动生成 `pad`（会自动将 `pad` 日期设为断言日前一天，符合 Beancount 在当天期初校验 `balance` 的规则）。
- **账户备注（`note`）**：向指定账户追加日期备注。
- 点击流水里的 **「编辑」** 可直接修改或删除已有交易（保留原有元数据）。

---

## CSV 账单智能导入与 YAML 规则

点击顶栏 **`导入 CSV`**（严格限定扫描当前账本目录下的 CSV 与规则文件）：

1. **第 1 步：选择文件**
   - 支持拖拽/选择本地 CSV，或从当前账本目录下发现的 CSV 列表点选。
   - 纯本地自动识别 **UTF-8 / GB18030 / GBK** 编码与表头预设（微信支付 / 支付宝 / 自定义）。
2. **第 2 步：映射与规则**
   - 自动加载 `<LedgerRoot>/imports/rules/alipay.yaml` 或 `wechat.yaml`（向后兼容旧 `rules/` 目录）；老账本无规则时提供 **「一键初始化 imports/rules/」**。
   - **支付方式 → 账户映射**：两列行式下拉，支持选择账户或 **`（忽略此支付方式）`**。
   - **消费分类 → 科目映射**：自动提取 CSV 中的消费分类，支持选择科目或 **`（忽略此分类）`**，原地更新 YAML。
   - **补充商户 / 商品关键词规则**：支持 `peer` / `item` 多关键词逗号分隔（中英文逗号自动归一化为 `sep: ','`）。
   - **规则优先级**：按 `double-entry-generator` **后者覆盖前者** 规则执行；后续带有 `targetAccount` 的更具体规则会自动清除前面宽泛规则的 `ignore: true`（例如 `item: 收益发放` 可覆盖 `category: 投资理财 → ignore: true`）。
3. **第 3 步：预览与导入**
   - **两层去重**：`orderId` 精确匹配 + 日期/金额/商户模糊匹配，重复项默认取消勾选。
   - **智能退款配对**：自动识别支付宝退款单（`<原单号>_<流水号>`）：
     - 若同份 CSV 中原单已 `交易关闭` → 自动跳过退款单（显示 **`原单已关闭`**），不重复也不产生空账。
     - 若为部分退款或跨月退款 → 自动生成反向冲减分录（`支付账户 +金额`、`原支出科目 -金额`），优先自动继承原单支出科目（显示 **`退款冲减`**）。
   - **自动维护 `include`**：导入写入新的月度/年度 `.bean` 文件时，自动将缺失的 `include` 注册到 `bills/YYYY/YYYY.bean` 与 `main.bean`。
   - 状态列直接显示原因：`已关闭` / `原单已关闭` / `规则忽略` / `不计收支` / `重复` / `退款冲减` / `内部转账` / `可导入`。

---

## 原生 `.bean` / `.beancount` 编辑器

在 Obsidian 内直接点击打开 `.bean` 或 `.beancount` 文件即可使用（独立 `try/catch` 注册，与 `beancount-finance` 等插件兼容）：

- Beancount 语法高亮
- 账户名、指令与日期智能补全
- 实时语法检查与诊断（未配平、多缺省分录、未定义账户、已关闭账户、非法指令等）
- 命令面板 **「格式化当前 .bean 文件」**：金额列自动对齐，保留原有 CRLF/LF 与注释，支持幂等执行

---

## HTML / PDF 财务报告导出

点击顶栏 **`导出报告`**（或命令面板「导出财务报告（HTML / PDF）」）：

- 可选统计周期：**按月 / 按年 / 全部**，弹窗内实时预览净资产、收入、支出、储蓄率。
- 可勾选报告模块：财务摘要与核心 KPI（含自动生成中文要点）、月度收支趋势（内联 SVG 图表 + 明细表）、收支结构与 `#tag`、资产负债快照与对账徽章、Top 10 商户与单笔大额支出、账本健康与异常提醒。
- **隐私脱敏模式**：自动隐藏银行卡 4 位尾号与单笔交易说明，适合分享。
- **导出 HTML**：保存为 `<LedgerRoot>/reports/<周期>.html`，桌面端自动用默认浏览器打开，自带打印按钮。
- **导出 PDF（桌面端静默直出）**：直接生成 `<LedgerRoot>/reports/<周期>.pdf` 并自动打开（优先调用 Electron `printToPDF`，不可用时自动无头调用本机 Edge/Chrome，不弹系统打印框）。

---

## 设置项、命令面板与可选 Fava

### 主要设置项
- **通用与提醒**：`.bean` 改动自动刷新、默认兜底币种、异常大额阈值与均值倍数、可选 Fava 启动命令与端口（桌面端）。
- **账户与分类兼容**：支出分组层级、资产负债分组层级、未分类账户列表、审核关键词（`FIXME, TODO`）。
- **账户显示名称自定义**：全局覆盖账户别名。
- **多账本配置**：维护任意数量账本（主入口 `main.bean`、快速记账路径模板 `{YYYY}/{MM}/{DD}`、插入标记行、默认收付账户）。

### 常用命令面板指令
- `打开 Beancount Studio 看板`
- `快速记一笔（写入 .bean）`
- `快速添加余额断言 (balance)`
- `快速添加账户备注 (note)`
- `导入账单 CSV（微信 / 支付宝 / 银行）`
- `导出财务报告（HTML / PDF）`
- `格式化当前 .bean 文件`
- `运行初始化向导（快速配置账本）`
- `启动 Fava Dashboard（桌面端）`

### 可选 Fava 启动器（桌面端）
如果你本机装有 Python 与 Fava，可点击顶栏 **「启动 Fava」** 一键拉起当前账本的 Fava Web 界面并在浏览器打开；不安装也不影响插件的任何核心功能。

---

## 开发与构建

```bash
npm install
npm test          # 运行 18 项纯 TS 单元测试
npm run typecheck # TypeScript 类型检查
npm run build     # 产出 dist/main.js, dist/manifest.json, dist/styles.css
```

如需构建后直接部署到 Obsidian 插件目录：

```powershell
# PowerShell
$env:OBSIDIAN_PLUGIN_DIR = "path/to/vault/.obsidian/plugins/beancount-studio"
npm run build
```

```bash
# macOS / Linux
OBSIDIAN_PLUGIN_DIR="path/to/vault/.obsidian/plugins/beancount-studio" npm run build
```

## License

MIT
