# Recording & editing

## Quick add (command palette)

| Command | Writes |
| --- | --- |
| **Quick add transaction** | A balanced transaction (supports multiple postings / splits) |
| **Quick add balance assertion** | A `balance` directive |
| **Quick add account note** | A `note` directive |

Account fields have autocomplete. The target file follows the **Quick entry file pattern** setting (for example `bills/{YYYY}/{YYYYMM}.bean`).

## Inline editing

In the **Transactions** view you can edit date, payee, narration, accounts and amounts in place, recategorize many rows at once, or delete entries. Only the touched lines are rewritten — comments, indentation and line endings stay intact.

## Undo

Every write (quick add, inline edit, batch recategorize, balance assertion, CSV import) is undoable with multi-step undo from the dashboard.

## Native `.bean` editor

`.bean` and `.beancount` files open directly in Obsidian with:

- syntax highlighting
- autocomplete for accounts, directives, `#tags`, `^links`, currencies and snippets
- live diagnostics (unbalanced transactions, unknown accounts, malformed directives)
- **Format current .bean file** — column-aligns amounts

## Per-account display names

Rename how an account is displayed without touching the underlying Beancount account name — done from the **Accounts** view.
