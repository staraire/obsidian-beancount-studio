# Importing CSV statements

Run **Import CSV statements** (or use the import button in the dashboard).

## Supported sources

- **WeChat Pay** and **Alipay** exports
- **Bank statements** (e.g. ICBC, CMB, ABC, NJCB) and any custom CSV
- Encodings are auto-detected: UTF-8 / GB18030 / GBK

> The importer understands Chinese statement column headers and values. Everything else in the UI is bilingual.

## Workflow

1. Choose a CSV file (drop it into `imports/csv/` or pick any file in the vault).
2. Pick the source type and the **payment-method account** it belongs to (e.g. `Assets:Alipay:Wallet`).
3. Review the preview: every row shows the guessed category, counter-account and status (new, duplicate, ignored, refund).
4. Fix categories if needed, then confirm. Rows are appended to the correct monthly bill file.
5. Not happy? **Undo** reverts the whole import.

## Rules (YAML)

Rules are compatible with [`double-entry-generator`](https://github.com/deb-sig/double-entry-generator) format and live in `imports/rules/*.yaml`.

```yaml
wechat:
  rules:
    - peer: KFC,McDonalds
      sep: ","
      targetAccount: Expenses:Food:FastFood
    - peer: Uber
      targetAccount: Expenses:Transport:Taxi
    - item: Red packet
      ignore: true
```

Use the **Import rules manager** (dashboard → Accounts) to edit payment-method mappings, category / keyword rules and `ignore: true` rules visually. YAML comments are preserved.

## Deduplication

Two layers:

1. **Order ID / transaction ID** stored as metadata on existing entries.
2. **Date + amount + counterparty** fuzzy match for entries without an ID.

Duplicates are flagged and skipped by default.

## Refund pairing

Refunds are matched with their original expense (by order ID or amount/date proximity) and booked back to the same expense account, so category totals stay accurate.

## Account aliases

Settings → **Aliases** maps statement account names (e.g. "Example Bank Debit Card (1234)") to your Beancount accounts, so the importer picks the right one automatically.

## Tips

- Keep `imports/csv/` out of Git; commit `imports/rules/`.
- Import one source at a time and reconcile afterwards — see [Reconciliation](./reconciliation.md).
