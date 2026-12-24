# 核账

打开 **复盘 → 核账工作台**。

![核账工作台](../assets/reconciliation-zh.png)

## 思路

对每个资产 / 负债账户，填入银行或支付 App 里的**真实余额**，工作台会并排显示账本余额与实时差额。

## 会写入什么

| 差额 | 结果 |
| --- | --- |
| **0** | 只写 `balance`，不会加 `pad`，因此 Fava 不会报 *Unused Pad entry*。 |
| **≠ 0，选择「平账 (pad)」** | 写入 `pad` + `balance`，差额计入你选择的权益 / 收支账户。适合不想追查的小额差异。 |
| **≠ 0，选择「仅 balance」** | 只写 `balance`。补齐漏记交易之前 Beancount / Fava 会持续报错，起到提醒作用。 |

### `pad` 和 `balance` 的区别

- `balance` 是**断言**：“这个账户在这天必须等于 X”。
- `pad` 是**自动补差**：从另一个账户补上差额，让断言通过。

如果账户有盈利（利息、收益）导致实际比账本多，可以 **pad** 到 `Income:Interest` 之类的收入账户；如果是实际比账本少，最好先找出漏记的消费再补。

## 查找缺口

1. 导入该账户的 CSV，见 [CSV 导入](./csv-import.md)。
2. 检查重复和退款。
3. 重新打开工作台，差额足够小时再 pad。

## 建议

- 月底核账，以银行 App 次日 0 点的余额为准。
- 信用卡 / 贷款在 Beancount 中为负数。
- 余额宝等货基请与钱包余额拆成不同账户。
- 在账户 `open` 指令下添加 `reconcile: 7`（天数）元数据可自定义核账周期（默认 30 天）。
- 最新一条 `balance` 断言**失败**的账户会强制置顶并显示红色告警徽标，同时在总览顶部展示可点击横幅。
- 自动写入的 `pad` 与 `balance` 位于统一的 `; === Reconciliation ===` 锚点下方，且两者之间保留一个空行。

### `.bean` 配置与写入格式示例

```beancount
2025-01-01 open Assets:Bank:Checking CNY
  reconcile: 7
```

```beancount
; === Reconciliation ===
2026-04-30 pad Assets:Bank:Checking Equity:Opening-Balances

2026-05-01 balance Assets:Bank:Checking 12500.00 CNY
```
