# 导入 CSV 账单

运行 **导入账单 CSV（微信 / 支付宝 / 银行）**，或点看板里的导入按钮。

## 支持的来源

- **微信支付**、**支付宝** 导出账单
- **银行流水**（如工行、招行、农行、南京银行）及任意自定义 CSV
- 编码自动识别：UTF-8 / GB18030 / GBK

## 流程

1. 选择 CSV 文件（放进 `imports/csv/`，或选库内任意文件）。
2. 选择来源类型，以及对应的**支付方式账户**（如 `Assets:Alipay:Wallet`）。
3. 在预览中检查每一行的推测分类、对方账户和状态（新增、重复、忽略、退款）。
4. 必要时修改分类，确认后写入对应月份的账单文件。
5. 不满意可一键 **撤销** 整次导入。

## 规则（YAML）

规则兼容 [`double-entry-generator`](https://github.com/deb-sig/double-entry-generator) 格式，存放在 `imports/rules/*.yaml`。

```yaml
wechat:
  rules:
    - peer: 肯德基,麦当劳
      sep: ","
      targetAccount: Expenses:Food:FastFood
    - peer: 滴滴
      targetAccount: Expenses:Transport:Taxi
    - item: 红包
      ignore: true
```

在 **导入规则管理器**（看板 → 账户）中可以可视化编辑支付方式映射、分类 / 关键词规则以及 `ignore: true` 规则，YAML 注释会被保留。

## 去重

两层去重：

1. **订单号 / 交易号**：与已有条目的元数据比对。
2. **日期 + 金额 + 对方**：对没有订单号的条目做模糊匹配。

重复项会被标出，默认跳过。

## 退款配对

退款会与原消费配对（按订单号或金额 / 日期接近度），冲回到同一个支出账户，保证分类合计准确。

## 账户别名

设置 → **账户别名** 把账单里的账户名（如“招商银行(3967)”）映射到你的 Beancount 账户，导入时自动选对账户。

## 建议

- `imports/csv/` 不要提交 Git，`imports/rules/` 建议提交。
- 一次导入一个来源，导入后立即[核账](./reconciliation.md)。
