import test from "node:test";
import assert from "node:assert/strict";
import {
  buildImportPreview,
  detectCsvPresetAndHeader,
  parseCsvRows,
} from "../src/importer/csvImporter";
import { withFileLock } from "../src/writer/fileLock";
import { formatBeancountDocument } from "../src/editor/beancountFormat";
import type { Transaction } from "../src/types";

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: overrides.id ?? "tx-1",
    date: overrides.date ?? "2026-05-10",
    flag: "*",
    payee: overrides.payee ?? "Luckin Coffee",
    narration: overrides.narration ?? "Latte",
    tags: [],
    links: [],
    meta: overrides.meta ?? {},
    postings: overrides.postings ?? [
      {
        account: "Expenses:Food:Coffee",
        amount: 15,
        currency: "CNY",
        lineNumber: 2,
        meta: {},
      },
      {
        account: "Assets:Alipay",
        amount: -15,
        currency: "CNY",
        lineNumber: 3,
        meta: {},
      },
    ],
    filePath: "bills/2026/202605.bean",
    startLine: 1,
    endLine: 3,
    ...overrides,
  };
}

test("buildImportPreview consumes fuzzy duplicates 1-to-1 and matches within ±3 days", () => {
  const existing = [
    makeTx({ id: "t1", date: "2026-05-10", payee: "Luckin Coffee", narration: "Latte" }),
  ];

  const mapping = {
    dateCol: 0,
    payeeCol: 1,
    narrationCol: 2,
    amountCol: 3,
    directionCol: 4,
    methodCol: -1,
    statusCol: -1,
    orderIdCol: 5,
    categoryCol: -1,
  };

  const rows = [
    ["2026-05-12", "Luckin Coffee", "Latte", "15.00", "支出", ""],
    ["2026-05-12", "Luckin Coffee", "Latte", "15.00", "支出", ""],
  ];

  const preview = buildImportPreview(rows, mapping, {
    existingTransactions: existing,
    defaultPaymentAccount: "Assets:Alipay",
    defaultExpenseAccount: "Expenses:Uncategorized",
    defaultIncomeAccount: "Income:Other",
    currency: "CNY",
    categoryRules: [],
    accountMaps: [],
  });

  assert.equal(preview.length, 2);
  const dups = preview.filter((r) => Boolean(r.duplicateReason));
  assert.equal(dups.length, 1, "Only one of the two identical rows should be flagged duplicate");
  assert.equal(preview[0].duplicateReason ? true : false, true);
  assert.equal(preview[1].duplicateReason, undefined);
});

test("buildImportPreview exact orderId match consumes fuzzy entry", () => {
  const existing = [
    makeTx({
      id: "t1",
      date: "2026-05-10",
      payee: "Luckin Coffee",
      narration: "Latte",
      meta: { orderId: "ORD-123" },
    }),
  ];

  const mapping = {
    dateCol: 0,
    payeeCol: 1,
    narrationCol: 2,
    amountCol: 3,
    directionCol: 4,
    methodCol: -1,
    statusCol: -1,
    orderIdCol: 5,
    categoryCol: -1,
  };

  const rows = [
    ["2026-05-10", "Luckin Coffee", "Latte", "15.00", "支出", "ORD-123"],
    ["2026-05-10", "Luckin Coffee", "Latte", "15.00", "支出", "ORD-456"],
  ];

  const preview = buildImportPreview(rows, mapping, {
    existingTransactions: existing,
    defaultPaymentAccount: "Assets:Alipay",
    defaultExpenseAccount: "Expenses:Uncategorized",
    defaultIncomeAccount: "Income:Other",
    currency: "CNY",
    categoryRules: [],
    accountMaps: [],
  });

  assert.equal(preview.length, 2);
  assert.ok(preview[0].duplicateReason, "Matching orderId must be marked duplicate");
  assert.equal(
    preview[1].duplicateReason,
    undefined,
    "Different orderId should not be falsely flagged by the already-consumed entry"
  );
});

test("withFileLock serializes concurrent read-modify-write on same path", async () => {
  let content = 0;
  const worker = async (delta: number, delayMs: number) =>
    withFileLock("bills/2026/202605.bean", async () => {
      const snapshot = content;
      await new Promise((r) => setTimeout(r, delayMs));
      content = snapshot + delta;
    });

  await Promise.all([worker(1, 20), worker(10, 5), worker(100, 1)]);
  assert.equal(content, 111);
});

test("formatBeancountDocument aligns postings with cost, price, and comments and preserves nested metadata", () => {
  const input = [
    '2026-05-10 * "Broker" "Buy ETF"',
    "\tAssets:Invest:ETF 100.00   SH {1.25 CNY} ; fund purchase",
    "\t\tamortize: \"12m\"",
    "\tAssets:Bank:Checking -125.00 CNY @ 1.00 CNY",
    "\tExpenses:Fees 5.00 CNY @@ 5.00 CNY ; fee",
  ].join("\n");

  const formatted = formatBeancountDocument(input);
  const lines = formatted.split("\n");
  assert.equal(lines.length, 5);
  assert.match(lines[1], /^\tAssets:Invest:ETF\s+100\.00 SH \{1\.25 CNY\} ; fund purchase$/);
  assert.equal(lines[2], '\t\tamortize: "12m"');
  assert.match(lines[3], /^\tAssets:Bank:Checking\s+-125\.00 CNY @ 1\.00 CNY$/);
  assert.match(lines[4], /^\tExpenses:Fees\s+5\.00 CNY @@ 5\.00 CNY ; fee$/);

  const amtCol1 = lines[1].indexOf("SH") - 1;
  const amtCol3 = lines[3].indexOf("CNY") - 1;
  const amtCol4 = lines[4].indexOf("CNY") - 1;
  assert.equal(amtCol1, amtCol3);
  assert.equal(amtCol3, amtCol4);
});

test("detectCsvPresetAndHeader detects English bank headers like Transaction Date and Type", () => {
  const csv =
    "Transaction Date,Description,Category,Type,Amount\n01/15/2027,Blue Bottle Coffee,Food & Drink,Sale,-6.50";
  const detected = detectCsvPresetAndHeader(parseCsvRows(csv));
  assert.equal(detected.mapping.dateCol, 0);
  assert.equal(detected.mapping.directionCol, 3);

  const preview = buildImportPreview(detected.dataRows, detected.mapping, {
    existingTransactions: [],
    defaultPaymentAccount: "Liabilities:Card:Chase",
    defaultExpenseAccount: "Expenses:Uncategorized",
    defaultIncomeAccount: "Income:Other",
    currency: "USD",
    categoryRules: [],
    accountMaps: [],
  });
  assert.equal(preview.length, 1);
  assert.equal(preview[0].date, "2027-01-15");
  assert.equal(Math.abs(preview[0].rawAmount), 6.5);
  assert.equal(preview[0].direction, "expense");
});
