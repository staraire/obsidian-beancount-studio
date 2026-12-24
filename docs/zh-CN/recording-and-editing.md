# 记账与编辑

## 快速记账（命令面板）

| 命令 | 写入内容 |
| --- | --- |
| **快速记一笔（写入 .bean）** | 一笔配平的交易（支持多分录 / 拆分） |
| **快速添加余额断言 (balance)** | 一条 `balance` |
| **快速添加账户备注 (note)** | 一条 `note` |

账户输入框支持自动补全，目标文件由 **快速记账写入路径模板** 决定（例如 `bills/{YYYY}/{YYYYMM}.bean`）。

## 行内编辑

在 **流水** 视图可直接修改日期、商家、备注、账户和金额，也可批量改分类或删除。只会重写被修改的行，注释、缩进和换行符保持不变。

## 撤销

每次写入（快速记账、行内编辑、批量改分类、余额断言、CSV 导入）都可以在看板中多步撤销。

## 原生 `.bean` 编辑器

`.bean` / `.beancount` 文件可直接在 Obsidian 中打开，支持：

- 语法高亮
- 账户、指令、`#标签`、`^链接`、币种与**自定义模板片段（Snippets）**的自动补全
- 实时诊断（借贷不平、未知账户、格式错误的指令）
- **格式化当前 .bean 文件**（`Ctrl+Shift+F` / `Cmd+Shift+F`）：对齐金额列并支持 `{成本}`、`@ 价格`、`@@ 总价` 注解，同时保留 `\t\t` 嵌套 metadata 缩进
- 在 **设置 → 通用与提醒** 中可选开启 **保存时自动格式化 .bean**

格式化效果示例：

```beancount
2026-05-10 * "Broker" "Buy ETF"
	Assets:Invest:ETF                    100.00 SH {1.25 CNY} ; fund purchase
		amortize: "12m"
	Assets:Bank:Checking                -125.00 CNY @ 1.00 CNY
	Expenses:Fees                          5.00 CNY @@ 5.00 CNY ; fee
```

## 周期 / 计划交易（Schedules）

> 完整图文教程见：[周期 / 计划交易与交易模板片段](./schedules-and-snippets.md)。

点击看板顶栏 **计划**（或运行 **管理周期 / 计划交易**）可配置房租、订阅会员、基金定投等固定收支。

- **重复频率**：`daily`（每日）、`weekly`（每周）、`monthly`（每月）、`quarterly`（每季）、`yearly`（每年），支持月末日期自动夹紧（如 `2026-01-31` → `2026-02-28`，闰年 → `2024-02-29`）。
- **可选结束日期 `endDate`**：超过结束日期后自动停用该计划。
- **多期漏记补算**：自动列出截至今日所有到期未处理的期数（每条计划最多 24 期），支持单笔 **入账**、**跳过** 或一键 **全部入账**。
- **总览提醒横幅**：有到期计划时，总览顶部会自动出现可点击的蓝色提醒横幅。

## 交易模板片段（Snippets）

> 完整图文教程与 3 种使用入口见：[周期 / 计划交易与交易模板片段](./schedules-and-snippets.md)。

点击看板顶栏 **模板**（或运行 **从模板快速记一笔（Snippets）**）管理高频交易模板（保存在 `settings.templates`）。

- **一键入账**：直接使用今日日期快速写入账本。
- **填充编辑**：带着模板内容打开记账弹窗，方便临时改金额、日期或账户。
- **编辑器补全**：在 `.bean` / `.beancount` 文件行首输入模板名称即可自动补全展开：

```beancount
2026-05-20 * "Luckin" "Latte" #coffee #work
	Expenses:Food:Coffee  15.00 CNY
	Assets:Alipay  -15.00 CNY
```

## 笔记内嵌实时查询（`bcs:`）

在任意 Obsidian 笔记中嵌入实时财务数据，所有组件均为纯 DOM 安全渲染，**账本更新后自动刷新**。

### 行内指标（`` `bcs:...` ``）

| 语法 | 返回内容 | 时间参数 |
| --- | --- | --- |
| `` `bcs:net-worth` `` | 净资产（`Assets - Liabilities`） | — |
| `` `bcs:assets` `` | 总资产 | — |
| `` `bcs:liabilities` `` | 总负债（正数展示） | — |
| `` `bcs:balance Assets:Bank` `` | 指定前缀账户余额合计 | — |
| `` `bcs:expense 2026` `` | 期间支出 | `YYYY`、`YYYY-MM`、`all`，留空默认最新月 |
| `` `bcs:income 2026-05` `` | 期间收入 | `YYYY`、`YYYY-MM`、`all`，留空默认最新月 |
| `` `bcs:savings 2026` `` | 期间结余（收入 - 支出） | `YYYY`、`YYYY-MM`、`all`，留空默认最新月 |
| `` `bcs:savings-rate 2026` `` | 储蓄率百分比 | `YYYY`、`YYYY-MM`、`all`，留空默认最新月 |

### 代码块（```` ```bcs ```` 或 ```` ```beancount-studio ````）

| 参数 | 可选值 | 默认值 |
| --- | --- | --- |
| `type` | `summary` \| `balances` \| `expenses` \| `recent` | `summary` |
| `period` | `YYYY`、`YYYY-MM` 或 `all` | 最新月 |
| `account` | 账户前缀筛选（用于 `balances` / `recent`） | 全部相关账户 |
| `limit` | 最大显示行数（`1–100`） | `10`（用于 `expenses` / `recent`） |
| `title` | 自定义卡片标题 | 默认中文标题 |

可直接复制使用的示例：

````markdown
```bcs
type: summary
period: 2026
title: 2026 财务概览
```

```bcs
type: expenses
period: 2026
limit: 5
title: Top 5 分类支出
```

```bcs
type: balances
account: Assets:Bank
title: 银行卡余额
```

```bcs
type: recent
limit: 8
title: 最近流水
```
````

![笔记内嵌实时查询预览](../assets/live-query-zh.png)

## 账户显示名称

在 **账户** 视图可以修改账户的显示名称，不会改动底层 Beancount 账户名。
