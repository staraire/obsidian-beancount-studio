# Reconciliation

Open **Review → Reconciliation workbench**.

![Reconciliation workbench](../assets/reconciliation-en.png)

## Idea

For every asset / liability account, type the **real balance** from your bank or payment app. The workbench shows the ledger balance next to it with a live difference.

## What gets written

| Difference | Result |
| --- | --- |
| **0** | Writes only a `balance` directive. No `pad` is added, so Fava never reports *Unused Pad entry*. |
| **≠ 0, you choose “Pad”** | Writes `pad` + `balance` using your chosen equity / expense account. Use this for small gaps you do not want to investigate. |
| **≠ 0, you choose “Balance only”** | Writes only `balance`. Beancount (and Fava) will report an error until you add the missing transactions — useful as a reminder. |

### `pad` vs `balance`

- `balance` is an **assertion**: “this account must equal X on this date”.
- `pad` **auto-fills** the difference from another account so the assertion passes.

If the account earned money (interest, gains) and the ledger is lower than reality, choose **Pad** into an income account such as `Income:Interest`; otherwise missing spending is better found and recorded first.

## Finding the gap

1. Import the CSV for that account — see [CSV import](./csv-import.md).
2. Check duplicates and refunds.
3. Re-open the workbench; if the difference is small enough, pad it.

## Tips

- Reconcile at month end, using the balance shown by the bank app at 00:00 of the next day.
- Credit cards / loans use negative balances in Beancount.
- Money-market funds (e.g. Yu’e Bao) should be separate accounts from the wallet balance.
- Add `reconcile: 7` (days) metadata under an account's `open` directive to customize its overdue interval (defaults to 30 days).
- Any account whose latest `balance` assertion is **failing** is always pinned to the top with a red alert badge and triggers a clickable warning banner on the Overview tab.
- Generated `pad` and `balance` directives are separated by a blank line below the unified `; === Reconciliation ===` anchor.

### Example `.bean` configuration & output

```beancount
2025-01-01 open Assets:Bank:Checking CNY
  reconcile: 7
```

```beancount
; === Reconciliation ===
2026-04-30 pad Assets:Bank:Checking Equity:Opening-Balances

2026-05-01 balance Assets:Bank:Checking 12500.00 CNY
```
