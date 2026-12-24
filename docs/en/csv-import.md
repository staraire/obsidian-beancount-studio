# Importing CSV statements

Run **Import CSV statements** (or use the import button in the dashboard).

## Supported sources

- **WeChat Pay** and **Alipay** exports
- **International & bank statements** (Chase, Amex, PayPal, Apple Card, Wise, ICBC, CMB, CCB, BOC, JD, and any custom CSV)
- Auto-parses US/EU/compact dates (`MM/DD/YYYY`, `DD/MM/YYYY`, `YYYYMMDD`), currency symbols (`¥`, `$`, `€`, `£`, `HK$`, `NT$`, `S$`), parentheses negatives `($45.20)`, and English directions (`Sale`, `Purchase`, `Return`, `Refund`, `Deposit`)
- Encodings are auto-detected: UTF-8 / GB18030 / GBK

> The importer understands Chinese statement column headers and values. Everything else in the UI is bilingual.

## Workflow

1. Choose a CSV file (drop it into `imports/csv/` or pick any file in the vault).
2. The importer **auto-matches** the best rule file in `imports/rules/*.yaml` (priority: `matchHeaders` → preset → `matchFilename`). You can **switch rules at any of the 3 steps** (Step 3 live-recomputes the preview) or click **+ New Rule** to save the current CSV headers and column mapping.
3. Pick the **payment-method account** it belongs to (e.g. `Assets:Bank:Checking`).
4. Review the preview: every row shows the guessed category, counter-account and status (new, duplicate, ignored, refund).
5. Fix categories if needed, then confirm. Missing year/month files and `include` indexes are created automatically.
6. Not happy? **Undo** reverts the whole import.

## Rules (YAML)

Rules are compatible with [`double-entry-generator`](https://github.com/deb-sig/double-entry-generator) format and live in `imports/rules/*.yaml`.

### Auto-matching priority

When you select a CSV file, the importer automatically selects the best rule file in `imports/rules/`:

1. **`matchHeaders`** (highest priority): matches the CSV header column names.
2. **Preset**: matches the detected preset (`alipay` / `wechat`).
3. **`matchFilename`**: matches filename keywords or patterns (e.g. `chase`, `alipay_record`).

You can override or switch the rule file in **all 3 steps** of the import modal (Step 3 recomputes the preview immediately).

### Complete YAML rule example

```yaml
title: My Ledger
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

### 13 built-in platform presets

| Region | Built-in presets |
| --- | --- |
| China | Alipay (`alipay`), WeChat Pay (`wechat`), CMB (`cmb`), ICBC (`icbc`), CCB (`ccb`), BOC (`boc`), JD Finance (`jd`) |
| International | Chase (`chase`), Amex (`amex`), PayPal (`paypal`), Apple Card (`apple_card`), Wise (`wise`) |
| Generic | Custom (`custom`) |

Use the **Import rules manager** (dashboard → Accounts) to create new rule files from these presets and edit payment-method mappings, category / keyword rules and `ignore: true` rules visually. YAML comments are preserved.

## Deduplication

Two layers:

1. **Order ID / transaction ID** stored as metadata on existing entries (exact match consumes the candidate so it cannot affect other rows).
2. **Date (±3 days) + amount + counterparty** fuzzy match with **1-to-1 consumption** (so two identical payments against one existing entry only flag one as duplicate).

Duplicates are flagged and skipped by default.

## Refund pairing

Refunds are matched with their original expense (by order ID or amount/date proximity) and booked back to the same expense account, so category totals stay accurate.

## Payment method mappings

Under **Accounts → Import Rules** in the dashboard, map statement account names (e.g. "Example Bank Debit Card (1234)") to your Beancount accounts so the importer picks the right one automatically.

## Tips

- Keep `imports/csv/` out of Git; commit `imports/rules/`.
- Import one source at a time and reconcile afterwards — see [Reconciliation](./reconciliation.md).
