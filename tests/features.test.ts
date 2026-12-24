import test from "node:test";
import assert from "node:assert/strict";
import { parseBeancountFile } from "../src/parser/beancountParser";
import { buildLedgerData } from "../src/parser/ledgerEngine";
import { computeReconciliationSnapshot } from "../src/analytics/metrics";
import {
  advanceDate,
  applyPostOccurrence,
  applySkipOccurrence,
  getDueOccurrences,
} from "../src/scheduler/recurring";
import {
  evaluateBlockQuery,
  evaluateInlineQuery,
  parseBlockQuery,
} from "../src/markdown/liveQueryEngine";
import { formatTemplateAsBeancount } from "../src/editor/beancountAutocomplete";
import type { ScheduledTransaction, TransactionTemplate } from "../src/types";

async function makeSyntheticLedger() {
  const bean = [
    'option "title" "Test Ledger"',
    'option "operating_currency" "CNY"',
    "2026-01-01 open Assets:Bank CNY",
    "  reconcile: 7",
    "2026-01-01 open Assets:Cash CNY",
    "2026-01-01 open Liabilities:Card CNY",
    "2026-01-01 open Equity:Opening-Balances CNY",
    "2026-01-01 open Income:Salary CNY",
    "2026-01-01 open Expenses:Food CNY",
    "2026-01-01 open Expenses:Rent CNY",
    "",
    '2026-05-01 * "Employer" "Salary"',
    "  Assets:Bank  10000.00 CNY",
    "  Income:Salary  -10000.00 CNY",
    "",
    '2026-05-05 * "Landlord" "May Rent"',
    "  Expenses:Rent  3000.00 CNY",
    "  Assets:Bank  -3000.00 CNY",
    "",
    '2026-05-10 * "Cafe" "Lunch"',
    "  Expenses:Food  100.00 CNY",
    "  Liabilities:Card  -100.00 CNY",
    "",
    "2026-05-12 balance Assets:Bank 9999.00 CNY",
    "2026-05-01 balance Assets:Cash 0.00 CNY",
  ].join("\n");

  const raw = await parseBeancountFile("main.bean", async (p) =>
    p === "main.bean" ? bean : null
  );
  return buildLedgerData(raw, {
    id: "test",
    name: "Test",
    mainFile: "main.bean",
  });
}

test("computeReconciliationSnapshot honors custom reconcile days and forces failing assertions first", async () => {
  const ledger = await makeSyntheticLedger();
  const rows = computeReconciliationSnapshot(ledger, "2026-05-13");

  assert.equal(rows[0].account, "Assets:Bank", "Failing account must sort first");
  assert.equal(rows[0].isFailing, true);
  assert.equal(rows[0].isOverdue, true);
  assert.equal(rows[0].reconcileDays, 7);
  assert.ok(rows[0].failingDiff !== undefined);

  const cashRow = rows.find((r) => r.account === "Assets:Cash");
  assert.ok(cashRow);
  assert.equal(cashRow.isFailing, false);
  assert.equal(cashRow.reconcileDays, 30);
});

test("advanceDate handles all frequencies and month-end clamping", () => {
  assert.equal(advanceDate("2026-01-31", "daily"), "2026-02-01");
  assert.equal(advanceDate("2026-01-31", "weekly"), "2026-02-07");
  assert.equal(advanceDate("2026-01-31", "monthly"), "2026-02-28");
  assert.equal(advanceDate("2024-01-31", "monthly"), "2024-02-29");
  assert.equal(advanceDate("2026-01-31", "quarterly"), "2026-04-30");
  assert.equal(advanceDate("2024-02-29", "yearly"), "2025-02-28");
});

test("getDueOccurrences catches up missed periods and applyPost/Skip advance cleanly", () => {
  const sch: ScheduledTransaction = {
    id: "s1",
    ledgerId: "test",
    name: "Rent",
    frequency: "monthly",
    nextDueDate: "2026-03-01",
    endDate: "2026-05-15",
    enabled: true,
    flag: "*",
    payee: "Landlord",
    narration: "Rent",
    amount: 3000,
    currency: "CNY",
    fromAccount: "Assets:Bank",
    toAccount: "Expenses:Rent",
  };

  const due = getDueOccurrences([sch], "2026-06-01", "test");
  assert.deepEqual(
    due.map((d) => d.dueDate),
    ["2026-03-01", "2026-04-01", "2026-05-01"]
  );

  const afterPost = applyPostOccurrence(sch, "2026-03-01");
  assert.equal(afterPost.nextDueDate, "2026-04-01");
  assert.equal(afterPost.lastPostedDate, "2026-03-01");
  assert.equal(afterPost.enabled, true);

  const afterSkipFinal = applySkipOccurrence(
    { ...sch, nextDueDate: "2026-05-01" },
    "2026-05-01"
  );
  assert.equal(afterSkipFinal.nextDueDate, "2026-06-01");
  assert.equal(afterSkipFinal.enabled, false);
});

test("liveQueryEngine evaluates inline and block queries accurately", async () => {
  const ledger = await makeSyntheticLedger();

  assert.equal(evaluateInlineQuery("net-worth", ledger).text, "¥6,900.00");
  assert.equal(evaluateInlineQuery("assets", ledger).text, "¥7,000.00");
  assert.equal(evaluateInlineQuery("liabilities", ledger).text, "¥100.00");
  assert.equal(evaluateInlineQuery("balance Assets:Bank", ledger).text, "¥7,000.00");
  assert.equal(evaluateInlineQuery("income 2026-05", ledger).text, "¥10,000.00");
  assert.equal(evaluateInlineQuery("expense 2026-05", ledger).text, "¥3,100.00");
  assert.equal(evaluateInlineQuery("savings-rate 2026-05", ledger).text, "69.0%");

  const summary = evaluateBlockQuery(
    parseBlockQuery("type: summary\nperiod: 2026-05\ntitle: May Overview"),
    ledger
  );
  assert.equal(summary.type, "summary");
  if (summary.type === "summary") {
    assert.equal(summary.title, "May Overview");
    assert.equal(summary.netWorth, 6900);
    assert.equal(summary.income, 10000);
    assert.equal(summary.expense, 3100);
  }

  const expenses = evaluateBlockQuery(
    parseBlockQuery("type: expenses\nperiod: 2026-05\nlimit: 5"),
    ledger
  );
  assert.equal(expenses.type, "expenses");
  if (expenses.type === "expenses") {
    assert.equal(expenses.rows[0].account, "Expenses:Rent");
    assert.equal(expenses.rows[0].amount, 3000);
  }

  const recent = evaluateBlockQuery(
    parseBlockQuery("type: recent\nlimit: 2"),
    ledger
  );
  assert.equal(recent.type, "recent");
  if (recent.type === "recent") {
    assert.equal(recent.rows.length, 2);
    assert.equal(recent.rows[0].date, "2026-05-10");
  }
});

test("formatTemplateAsBeancount formats snippet with tags and postings", () => {
  const tpl: TransactionTemplate = {
    id: "t1",
    name: "coffee",
    flag: "*",
    payee: "Luckin",
    narration: "Latte",
    tags: ["coffee", "#work"],
    links: [],
    postings: [
      { account: "Expenses:Food:Coffee", amount: "15", currency: "CNY" },
      { account: "Assets:Alipay", amount: "-15", currency: "CNY" },
    ],
  };

  const out = formatTemplateAsBeancount(tpl, "2026-05-20");
  assert.equal(
    out,
    [
      '2026-05-20 * "Luckin" "Latte" #coffee #work',
      "\tExpenses:Food:Coffee  15.00 CNY",
      "\tAssets:Alipay  -15.00 CNY",
    ].join("\n")
  );
});

test("templates filter by ledgerId while keeping legacy untagged templates visible", () => {
  const base = {
    flag: "*" as const,
    payee: "Shop",
    narration: "Buy",
    tags: [],
    links: [],
    postings: [
      { account: "Expenses:Food", amount: "10", currency: "CNY" },
      { account: "Assets:Cash", amount: "-10", currency: "CNY" },
    ],
  };
  const all: TransactionTemplate[] = [
    { id: "t-a", ledgerId: "ledger-a", name: "A only", ...base },
    { id: "t-b", ledgerId: "ledger-b", name: "B only", ...base },
    { id: "t-legacy", name: "Legacy", ...base },
  ];
  const forLedger = (id: string) =>
    all.filter((t) => !t.ledgerId || t.ledgerId === id);

  assert.deepEqual(
    forLedger("ledger-a").map((t) => t.id),
    ["t-a", "t-legacy"]
  );
  assert.deepEqual(
    forLedger("ledger-b").map((t) => t.id),
    ["t-b", "t-legacy"]
  );
});
