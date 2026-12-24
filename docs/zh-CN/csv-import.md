# 导入 CSV 账单

运行 **导入账单 CSV（微信 / 支付宝 / 银行）**，或点看板里的导入按钮。

## 支持的来源

- **微信支付**、**支付宝** 导出账单
- **国内外银行与平台流水**（招行、工行、建行、中行、京东金融、Chase、Amex、PayPal、Apple Card、Wise 及任意自定义 CSV）
- 自动解析美式/欧式/紧凑日期（`MM/DD/YYYY`、`DD/MM/YYYY`、`YYYYMMDD`）、多币种符号（`¥`、`$`、`€`、`£`、`HK$`、`NT$`、`S$`）、括号负数 `($45.20)` 与英文方向词（`Sale`、`Purchase`、`Return`、`Refund`、`Deposit`）
- 编码自动识别：UTF-8 / GB18030 / GBK

## 流程

1. 选择 CSV 文件（放进 `imports/csv/`，或选库内任意文件）。
2. 插件会自动匹配 `imports/rules/*.yaml` 中最合适的规则文件（优先级：`matchHeaders` → 预设 → `matchFilename`）；你在**导入的 3 个步骤里都可以随时切换规则**（第 3 步实时重算预览），也可点击 **+ 新建规则** 直接保存当前表头与列映射。
3. 确认对应的**支付方式账户**（如 `Assets:Alipay:Wallet`）。
4. 在预览中检查每一行的推测分类、对方账户和状态（新增、重复、忽略、退款）。
5. 必要时修改分类，确认后写入对应月份的账单文件（跨年目录、`YYYY.bean` 与 `main.bean` 的 `include` 会自动创建并维护）。
6. 不满意可一键 **撤销** 整次导入。

## 规则（YAML）

规则兼容 [`double-entry-generator`](https://github.com/deb-sig/double-entry-generator) 格式，存放在 `imports/rules/*.yaml`。

### 自动识别优先级

选择 CSV 文件后，导入器会按以下优先级自动匹配 `imports/rules/` 下的规则文件：

1. **`matchHeaders`**（最高优先级）：匹配 CSV 表头列名。
2. **内置预设**：匹配自动识别到的预设（`alipay` / `wechat`）。
3. **`matchFilename`**：匹配文件名关键词（如 `chase`、`alipay_record`、`cmb`）。

在导入弹窗的**全部 3 个步骤**中都可以随时切换规则（第 3 步会实时重算预览）。

### 完整 YAML 规则示例

```yaml
title: 我的账本
provider: chase
matchHeaders:
  - Transaction Date
  - Description
  - Category
  - Type
  - Amount
matchFilename:
  - chase
columnMapping:
  date: Transaction Date
  payee: Description
  narration: Description
  amount: Amount
  direction: Type
  category: Category
defaultMinusAccount: Liabilities:CreditCard:Chase
defaultPlusAccount: Expenses:Uncategorized

chase:
  rules:
    - peer: Starbucks,Blue Bottle
      sep: ","
      targetAccount: Expenses:Food:Coffee
    - peer: Uber
      targetAccount: Expenses:Transport:Taxi
    - item: Payment Thank You
      ignore: true
```

### 13 个内置平台预设

| 地区 / 类型 | 内置预设 |
| --- | --- |
| 国内常用 | 支付宝（`alipay`）、微信支付（`wechat`）、招商银行（`cmb`）、工商银行（`icbc`）、建设银行（`ccb`）、中国银行（`boc`）、京东金融（`jd`） |
| 国际常用 | Chase（`chase`）、Amex（`amex`）、PayPal（`paypal`）、Apple Card（`apple_card`）、Wise（`wise`） |
| 通用 | 自定义（`custom`） |

在 **导入规则管理器**（看板 → 账户）中可以从上述预设一键新建规则文件，并可视化编辑支付方式映射、分类 / 关键词规则以及 `ignore: true` 规则，YAML 注释会被保留。

## 去重

两层去重：

1. **订单号 / 交易号**：与已有条目的元数据精确比对（命中后自动消耗该候选，避免影响其他行）。
2. **日期（±3 天）+ 金额 + 对方**：采用 **1 对 1 消耗**的模糊匹配（同日两笔相同消费面对账本里 1 笔已有记录时，只会将其中 1 笔标为重复）。

重复项会被标出，默认跳过。

## 退款配对

退款会与原消费配对（按订单号或金额 / 日期接近度），冲回到同一个支出账户，保证分类合计准确。

## 支付方式映射

在看板 **账户管理 → 导入映射规则** 中把账单里的账户名（如“招商银行(3967)”）映射到你的 Beancount 账户，导入时自动选对账户。

## 建议

- `imports/csv/` 不要提交 Git，`imports/rules/` 建议提交。
- 一次导入一个来源，导入后立即[核账](./reconciliation.md)。
