# 账本结构

初始化向导会生成下面的结构。已有账本可以用任意结构，解析器会递归跟随 `include`。

```text
<账本根目录>/
├── main.bean                  # 入口：option 与 include
├── accounts/                  # 账户定义（按五大类拆分）
│   ├── accounts.bean          # include + 期初 pad/balance
│   ├── assets.bean            # Assets:*
│   ├── liabilities.bean       # Liabilities:*
│   ├── equity.bean            # Equity:*
│   ├── expenses.bean          # Expenses:*
│   └── income.bean            # Income:*
├── bills/                     # 交易（默认按月）
│   └── YYYY/
│       ├── YYYY.bean          # 自动维护的年度 include 索引
│       └── YYYYMM.bean        # 月度交易文件
├── imports/
│   ├── rules/                 # double-entry-generator YAML 规则（建议提交 Git）
│   ├── csv/                   # 原始 CSV 账单（加入 .gitignore）
│   └── bean/                  # 可选中间文件（加入 .gitignore）
└── reports/                   # 导出的 HTML / PDF / PNG（加入 .gitignore）
```

## 账单组织方式

在向导中选择（或在设置里修改 **快速记账写入路径模板**）：

| 模式 | 文件 |
| --- | --- |
| 按月（默认） | `bills/2026/202601.bean`、`202602.bean` …，另有 `bills/2026/2026.bean` 汇总 include |
| 按年 | 每年一个文件 |
| 单文件 | 全部写在一个 `.bean` 中 |

新的月份和年份会自动创建（含自动建父目录），并自动补齐 `bills/YYYY/YYYY.bean` 与 `main.bean` 的 `include` 索引。每个账单文件底部统一保留 `; === Reconciliation ===` 对账锚点：普通交易插入在锚点上方，`pad` / `balance` 追加在锚点下方，且两者之间保留一个空行。

## 支持的语法

`include`、`option`、`plugin`、`open` / `close`、`pad`、`balance`、`note`、多分录交易、元数据（`name`、`note`、`orderId`、`method`）、省略金额（自动配平）、`#标签`、`^链接` 以及 `amortize` 摊销。

## 推荐 `.gitignore`

```gitignore
*.picklecache
reports/
imports/csv/
imports/bean/
```

## 写入安全

所有写入都会保留原有的换行符（CRLF/LF）、缩进和注释，通过 Obsidian Vault API 写入，并可在看板中撤销。
