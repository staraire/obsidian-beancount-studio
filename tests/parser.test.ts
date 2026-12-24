import test from "node:test";
import assert from "node:assert/strict";
import { setLocale } from "../src/i18n";
import { parseBeancountFile } from "../src/parser/beancountParser";
import { buildLedgerData } from "../src/parser/ledgerEngine";
import {
  computeAccountDetail,
  computeAnalytics,
  computeReconciliationSnapshot,
} from "../src/analytics/metrics";
import {
  appendBalanceAssertion,
  appendBalanceAssertionsBatch,
  appendMultiTransaction,
  appendNoteDirective,
  appendTransaction,
  batchUpdatePostings,
  deleteTransaction,
  formatTransactionBlock,
  importTransactionsBatch,
  replaceTransaction,
  resolveEntryFilePath,
  restoreUndoEntries,
  validateTransactionDraft,
  type BeanFileAdapter,
} from "../src/writer/beanWriter";
import {
  getEntryFilePatternForPeriod,
  getStarterLedgerFiles,
  normalizeMainFilePath,
  scaffoldLedger,
  type ScaffoldAdapter,
} from "../src/scaffold/ledgerTemplate";
import { formatBeancountDocument } from "../src/editor/beancountFormat";
import { lintBeancountDocument } from "../src/editor/beancountLintCore";
import {
  buildImportPreview,
  detectCsvPresetAndHeader,
  importRowToTransactionDraft,
  parseCsvRows,
} from "../src/importer/csvImporter";
import {
  appendDegRuleToYaml,
  applyDegRules,
  matchTimeWindow,
  parseDegYaml,
  removeDegRuleFromYaml,
  updateDegRuleInYaml,
} from "../src/importer/degRules";
import {
  addAccountDirective,
  addOpeningBalance,
  closeAccountDirective,
  reopenAccountDirective,
  updateAccountDisplayName,
} from "../src/writer/accountWriter";
import {
  buildReportFileName,
  generateHtmlReport,
} from "../src/exporter/reportGenerator";

function makeMemoryReader(files: Record<string, string>) {
  return async (relPath: string): Promise<string | null> => {
    return Object.prototype.hasOwnProperty.call(files, relPath)
      ? files[relPath]
      : null;
  };
}

test("parses multi-file synthetic ledger with include, elided postings, amortize, pad+balance, and analytics", async () => {
  const files: Record<string, string> = {
    "ledger/main.bean": [
      'option "title" "DEMO_LEDGER"',
      'option "operating_currency" "CNY"',
      'include "accounts.bean"',
      'include "2026-01.bean"',
    ].join("\n"),
    "ledger/accounts.bean": [
      "2025-01-01 open Equity:Opening-Balances",
      "2025-01-01 open Equity:Amortization:Insurance",
      "2025-01-01 open Assets:Bank:Checking CNY ; 活期账户",
      "2025-01-01 open Assets:Wallet:Cash CNY ; 现金",
      "2025-01-01 open Liabilities:CreditCard:Demo CNY ; 信用卡",
      "2025-01-01 open Income:Salary CNY ; 工资收入",
      "2025-01-01 open Expenses:Food:Lunch CNY ; 午餐",
      "2025-01-01 open Expenses:Food:Coffee CNY ; 咖啡",
      "2025-01-01 open Expenses:Insurance CNY ; 保险",
      "2025-01-01 open Expenses:TODO CNY ; 待分类",
      "2025-01-01 close Assets:Wallet:Cash",
    ].join("\n"),
    "ledger/2026-01.bean": [
      "2026-01-01 balance Assets:Bank:Checking +1000.00 CNY",
      '2026-01-05 * "Employer" "Monthly Salary" #payroll',
      "\tAssets:Bank:Checking +10000.00 CNY",
      "\tIncome:Salary",
      '2026-01-10 * "Insurer" "Annual Policy"',
      "\tAssets:Bank:Checking -1200.00 CNY",
      "\tExpenses:Insurance",
      '\t\tamortize: "1 Year @2026-01-10 /Monthly"',
      '2026-01-15 * "Cafe" "Lunch" #dining',
      "\tExpenses:Food:Lunch 60.00 CNY",
      "\tLiabilities:CreditCard:Demo -60.00 CNY",
      '2026-01-16 * "Cafe" "Coffee" #dining',
      "\tExpenses:Food:Coffee 20.00 CNY",
      "\tLiabilities:CreditCard:Demo -20.00 CNY",
      '2026-01-20 ! "Unknown Shop" "Pending review"',
      "\tExpenses:TODO 45.00 CNY",
      "\tAssets:Bank:Checking -45.00 CNY",
      "2026-01-30 pad Assets:Bank:Checking Equity:Opening-Balances",
      "2026-01-31 balance Assets:Bank:Checking 9800.00 CNY",
    ].join("\n"),
  };

  const raw = await parseBeancountFile("ledger/main.bean", makeMemoryReader(files));
  assert.equal(raw.errors.length, 0, JSON.stringify(raw.errors));
  assert.equal(raw.accounts.size, 10);
  assert.equal(raw.transactions.length, 5);
  assert.equal(raw.accounts.get("Assets:Wallet:Cash")?.closeDate, "2025-01-01");

  const ledger = buildLedgerData(raw, {
    id: "demo",
    name: "Demo Ledger",
    mainFile: "ledger/main.bean",
  });

  // Verify 12 monthly amortize entries totaling 1200.00
  const amorts = ledger.transactions.filter((t) => t.syntheticType === "amortize");
  assert.equal(amorts.length, 12);
  const amortSum = amorts.reduce((acc, t) => {
    const exp = t.postings.find((p) => p.account === "Expenses:Insurance");
    return acc + (exp?.amount ?? 0);
  }, 0);
  assert.ok(Math.abs(amortSum - 1200) < 0.01);

  // Depth = 2 aggregates Expenses:Food:Lunch + Expenses:Food:Coffee -> Expenses:Food
  const analyticsD2 = computeAnalytics(ledger, {
    period: "month",
    selectedYear: 2026,
    selectedMonth: "2026-01",
    anomalyThreshold: 500,
    anomalyMultiplier: 3,
    expenseGroupDepth: 2,
    balanceGroupDepth: 2,
    uncategorizedAccounts: ["Expenses:TODO"],
    reviewKeywords: ["FIXME"],
    accountAliases: { "Expenses:Food": "餐饮汇总" },
  });

  const balOf = (acct: string) =>
    analyticsD2.balanceAccounts.find((a) => a.account === acct)?.balance ?? NaN;

  assert.ok(Math.abs(balOf("Assets:Bank:Checking") - 9800) < 0.01);
  assert.ok(Math.abs(balOf("Liabilities:CreditCard:Demo") - -80) < 0.01);
  assert.ok(Math.abs(analyticsD2.netWorth - 9720) < 0.01);
  assert.ok(Math.abs(analyticsD2.expense - 225) < 0.01);

  const foodCat = analyticsD2.expenseCategories.find((c) => c.account === "Expenses:Food");
  assert.ok(foodCat, "Expected Expenses:Food group when depth=2");
  assert.equal(foodCat.label, "餐饮汇总");
  assert.ok(Math.abs(foodCat.amount - 80) < 0.01);
  assert.equal(foodCat.count, 2);

  // Custom uncategorized account detection
  assert.equal(analyticsD2.reviewItems.length, 1);
  assert.ok(analyticsD2.reviewItems[0].reasons.includes("uncategorized"));
  assert.ok(analyticsD2.reviewItems[0].reasons.includes("flagged"));

  // Depth = 0 keeps leaf accounts separate
  const analyticsD0 = computeAnalytics(ledger, {
    period: "month",
    selectedYear: 2026,
    selectedMonth: "2026-01",
    anomalyThreshold: 500,
    anomalyMultiplier: 3,
    expenseGroupDepth: 0,
    balanceGroupDepth: 2,
  });
  assert.ok(analyticsD0.expenseCategories.some((c) => c.account === "Expenses:Food:Lunch"));
  assert.ok(analyticsD0.expenseCategories.some((c) => c.account === "Expenses:Food:Coffee"));
});

test("resolveEntryFilePath and beanWriter handle templates, markers, EOF append, CRLF, and undo", async () => {
  assert.equal(
    resolveEntryFilePath("ledger/main.bean", "2026-07-20", "entries/{YYYY}/{YYYY}{MM}.bean"),
    "ledger/entries/2026/202607.bean"
  );
  assert.equal(
    resolveEntryFilePath("ledger/main.bean", "2026-07-20", "{YYYY}-{MM}-{DD}.bean"),
    "ledger/2026-07-20.bean"
  );
  assert.equal(
    resolveEntryFilePath("ledger/main.bean", "2026-07-20", ""),
    "ledger/main.bean"
  );

  const mockPath = "mock/202607.bean";
  const marker = "; === Balance Assertions ===";
  const original = [
    "; Section comment",
    '2026-07-04 * "Demo Merchant" "Lunch"',
    '\torderId: "ORD123456"',
    "\tExpenses:Uncategorized 35.50 CNY",
    "\tAssets:Checking -35.50 CNY",
    "",
    marker,
    "2026-07-31 balance Assets:Checking 100.00 CNY",
    "",
  ].join("\r\n");

  const files = new Map<string, string>([[mockPath, original]]);
  const adapter: BeanFileAdapter = {
    read: async (p) => files.get(p) ?? "",
    write: async (p, c) => {
      files.set(p, c);
    },
    exists: async (p) => files.has(p),
  };

  const raw = await parseBeancountFile(mockPath, async (p) => files.get(p) ?? null);
  const tx = raw.transactions[0];

  const undoEdit = await batchUpdatePostings(adapter, [
    { tx, postingIndex: 0, newAccount: "Expenses:Food" },
  ]);
  assert.ok(files.get(mockPath)!.includes("\tExpenses:Food 35.50 CNY\r\n"));
  assert.ok(files.get(mockPath)!.includes("; Section comment\r\n"));

  await restoreUndoEntries(adapter, undoEdit);
  assert.equal(files.get(mockPath), original);

  // Append WITH marker -> inserted before marker
  await appendTransaction(
    adapter,
    mockPath,
    {
      date: "2026-07-20",
      flag: "*",
      payee: "Coffee Shop",
      narration: "Latte",
      amount: 32,
      currency: "CNY",
      fromAccount: "Assets:Checking",
      toAccount: "Expenses:Food",
    },
    marker
  );
  const afterMarkerAppend = files.get(mockPath)!;
  assert.ok(
    afterMarkerAppend.indexOf('2026-07-20 * "Coffee Shop" "Latte"') <
      afterMarkerAppend.indexOf(marker)
  );
  assert.ok(afterMarkerAppend.includes("\r\n"));

  // Append WITHOUT marker -> appended at EOF
  await appendTransaction(adapter, mockPath, {
    date: "2026-07-21",
    flag: "*",
    payee: "Bakery",
    narration: "Bread",
    amount: 15,
    currency: "CNY",
    fromAccount: "Assets:Checking",
    toAccount: "Expenses:Food",
  });
  const afterEofAppend = files.get(mockPath)!;
  assert.ok(
    afterEofAppend.indexOf('2026-07-21 * "Bakery" "Bread"') >
      afterEofAppend.indexOf(marker)
  );
});

for (const [locale, expectedCurrency, cardName, foodName] of [
  ["en", "USD", "Sample debit card", "Food & dining"],
  ["zh", "CNY", "示例储蓄卡", "餐饮"],
] as const) {
  test(`parses generated ${locale} starter ledger with 0 errors and valid conventions`, async () => {
    setLocale(locale);
    try {
      const files = getStarterLedgerFiles({ year: "2026", month: "01", period: "monthly" });
      const reader = async (relPath: string): Promise<string | null> => files[relPath] ?? null;

      const raw = await parseBeancountFile("main.bean", reader);
      assert.equal(raw.errors.length, 0, JSON.stringify(raw.errors));

      const kinds = new Set(Array.from(raw.accounts.values()).map((a) => a.kind));
      for (const k of ["Assets", "Liabilities", "Equity", "Income", "Expenses"]) {
        assert.ok(kinds.has(k as never), `Missing account kind: ${k}`);
      }

      assert.equal(raw.accounts.get("Assets:Bank:DemoBank:C0001")?.displayName, cardName);
      assert.equal(raw.accounts.get("Expenses:Food")?.displayName, foodName);

      const ledger = buildLedgerData(raw, {
        id: `starter-${locale}`,
        name: "Starter",
        mainFile: "main.bean",
      });
      assert.equal(ledger.operatingCurrency, expectedCurrency);
      const analytics = computeAnalytics(ledger, {
        period: "all",
        selectedYear: 2026,
        selectedMonth: "2026-01",
        anomalyThreshold: 500,
        anomalyMultiplier: 3,
      });
      assert.equal(analytics.netWorth, 0);
      assert.equal(analytics.income, 0);
      assert.equal(analytics.expense, 0);
      assert.equal(analytics.reviewItems.length, 0);
    } finally {
      setLocale("en");
    }
  });
}

test("scaffoldLedger auto-creates standard ledger in empty dir and refuses non-empty dir", async () => {
  assert.equal(normalizeMainFilePath("Finances/MyLedger"), "Finances/MyLedger/main.bean");
  assert.equal(normalizeMainFilePath("Finances/MyLedger/"), "Finances/MyLedger/main.bean");
  assert.equal(normalizeMainFilePath("Finances/MyLedger/custom.bean"), "Finances/MyLedger/custom.bean");

  const dirs = new Set<string>();
  const files = new Map<string, string>();
  const adapter: ScaffoldAdapter = {
    exists: async (p) => dirs.has(p) || files.has(p),
    isDirEmpty: async (dir) => {
      const prefix = `${dir}/`;
      for (const k of files.keys()) {
        if (k.startsWith(prefix)) return false;
      }
      for (const d of dirs) {
        if (d.startsWith(prefix)) return false;
      }
      return true;
    },
    mkdir: async (d) => {
      dirs.add(d);
    },
    write: async (f, c) => {
      files.set(f, c);
    },
  };

  // Vault root guard
  const rootRes = await scaffoldLedger(adapter, "main.bean");
  assert.equal(rootRes.created, false);
  assert.equal(rootRes.reason, "vault-root-not-allowed");

  // Non-empty directory guard
  dirs.add("Existing");
  files.set("Existing/note.md", "keep me");
  const nonEmptyRes = await scaffoldLedger(adapter, "Existing");
  assert.equal(nonEmptyRes.created, false);
  assert.equal(nonEmptyRes.reason, "dir-not-empty");
  assert.equal(files.get("Existing/note.md"), "keep me");

  // Empty/non-existent directory -> creates full standard ledger
  const okRes = await scaffoldLedger(adapter, "Finances/DemoLedger", {
    title: "DEMO",
    currency: "CNY",
    year: "2026",
    month: "01",
  });
  assert.equal(okRes.created, true);
  assert.equal(okRes.mainFile, "Finances/DemoLedger/main.bean");
  assert.ok(files.has("Finances/DemoLedger/main.bean"));
  assert.ok(files.has("Finances/DemoLedger/accounts/accounts.bean"));
  assert.ok(files.has("Finances/DemoLedger/bills/2026/202601.bean"));
  assert.ok(dirs.has("Finances/DemoLedger/imports/rules"));
  assert.ok(dirs.has("Finances/DemoLedger/imports/csv"));
  assert.ok(files.has("Finances/DemoLedger/imports/rules/custom.yaml"));
  assert.ok(!dirs.has("Finances/DemoLedger/datas/bean"));
  assert.ok(!dirs.has("Finances/DemoLedger/importers"));
  assert.ok(!files.has("Finances/DemoLedger/bills/template.bean"));

  const raw = await parseBeancountFile(
    okRes.mainFile,
    async (rel) => files.get(rel) ?? null
  );
  assert.equal(raw.errors.length, 0, JSON.stringify(raw.errors));
  const ledger = buildLedgerData(raw, {
    id: "demo",
    name: "DEMO",
    mainFile: okRes.mainFile,
  });
  const analytics = computeAnalytics(ledger, {
    period: "all",
    selectedYear: 2026,
    selectedMonth: "2026-01",
    anomalyThreshold: 500,
    anomalyMultiplier: 3,
  });
  assert.equal(analytics.netWorth, 0);
  assert.equal(analytics.income, 0);
  assert.equal(analytics.expense, 0);
  assert.equal(analytics.reviewItems.length, 0);
});

test("accountWriter adds, renames (meta & comment), closes, reopens accounts and adds opening balance", async () => {
  const files = new Map<string, string>([
    [
      "ledger/main.bean",
      [
        'option "operating_currency" "CNY"',
        'include "accounts/accounts.bean"',
      ].join("\n"),
    ],
    [
      "ledger/accounts/accounts.bean",
      [
        'include "assets.bean"',
        'include "equity.bean"',
        'include "expenses.bean"',
      ].join("\n"),
    ],
    [
      "ledger/accounts/assets.bean",
      [
        "2026-01-01 open Assets:Bank:Checking CNY ; 活期",
        '  name: "旧名称"',
      ].join("\n"),
    ],
    ["ledger/accounts/equity.bean", "2026-01-01 open Equity:Opening-Balances\n"],
    [
      "ledger/accounts/expenses.bean",
      "2026-01-01 open Expenses:Food ; 餐饮\n",
    ],
  ]);

  const adapter: BeanFileAdapter = {
    read: async (p) => files.get(p) ?? "",
    write: async (p, c) => {
      files.set(p, c);
    },
    exists: async (p) => files.has(p),
  };
  const reader = async (p: string) => files.get(p) ?? null;

  // Add new account
  await addAccountDirective(adapter, "ledger/accounts/expenses.bean", {
    openDate: "2026-01-01",
    account: "Expenses:Books",
    displayName: "书籍",
  });

  let raw = await parseBeancountFile("ledger/main.bean", reader);
  assert.equal(raw.errors.length, 0);
  assert.equal(raw.accounts.get("Expenses:Books")?.displayName, "书籍");

  // Rename account with `name:` metadata
  await updateAccountDisplayName(
    adapter,
    raw.accounts.get("Assets:Bank:Checking")!,
    "工资卡"
  );
  // Rename account with inline `; comment`
  await updateAccountDisplayName(
    adapter,
    raw.accounts.get("Expenses:Food")!,
    "日常餐饮"
  );

  // Close & verify
  await closeAccountDirective(
    adapter,
    raw.accounts.get("Expenses:Books")!,
    "2026-12-01"
  );

  // Add opening balance
  await addOpeningBalance(adapter, "ledger/accounts/accounts.bean", {
    date: "2026-01-02",
    account: "Assets:Bank:Checking",
    amount: 5000,
    currency: "CNY",
    comment: "期初",
  });

  raw = await parseBeancountFile("ledger/main.bean", reader);
  assert.equal(raw.errors.length, 0, JSON.stringify(raw.errors));
  assert.equal(raw.accounts.get("Assets:Bank:Checking")?.displayName, "工资卡");
  assert.equal(raw.accounts.get("Expenses:Food")?.displayName, "日常餐饮");
  assert.equal(raw.accounts.get("Expenses:Books")?.closeDate, "2026-12-01");

  const ledger = buildLedgerData(raw, {
    id: "t",
    name: "T",
    mainFile: "ledger/main.bean",
  });
  assert.equal(ledger.balanceChecks.length, 1);
  assert.equal(ledger.balanceChecks[0].ok, true);

  // Reopen account
  await reopenAccountDirective(adapter, raw.accounts.get("Expenses:Books")!);
  raw = await parseBeancountFile("ledger/main.bean", reader);
  assert.equal(raw.accounts.get("Expenses:Books")?.closeDate, undefined);
});

test("scaffoldLedger demo mode creates full 12-month balanced year with no spillover", async () => {
  const dirs = new Set<string>();
  const files = new Map<string, string>();
  const adapter: ScaffoldAdapter = {
    exists: async (p) => dirs.has(p) || files.has(p),
    isDirEmpty: async (dir) => {
      const prefix = `${dir}/`;
      for (const k of files.keys()) {
        if (k.startsWith(prefix)) return false;
      }
      for (const d of dirs) {
        if (d.startsWith(prefix)) return false;
      }
      return true;
    },
    mkdir: async (d) => {
      dirs.add(d);
    },
    write: async (f, c) => {
      files.set(f, c);
    },
  };

  const res = await scaffoldLedger(adapter, "Finances/Demo", {
    mode: "demo",
    title: "DEMO_LEDGER",
    currency: "CNY",
    year: "2026",
  });
  assert.equal(res.created, true);
  assert.equal(res.mainFile, "Finances/Demo/main.bean");

  const raw = await parseBeancountFile(res.mainFile, async (p) => files.get(p) ?? null);
  assert.equal(raw.errors.length, 0, JSON.stringify(raw.errors));

  const ledger = buildLedgerData(raw, {
    id: "demo",
    name: "Demo",
    mainFile: res.mainFile,
  });
  assert.equal(ledger.availableMonths.length, 12);
  assert.equal(ledger.availableMonths[0], "2026-12");
  assert.equal(ledger.availableMonths[11], "2026-01");
  assert.ok(ledger.balanceChecks.every((c) => c.ok));

  const analytics = computeAnalytics(ledger, {
    period: "year",
    selectedYear: 2026,
    selectedMonth: "2026-12",
    anomalyThreshold: 500,
    anomalyMultiplier: 3,
  });
  assert.ok(analytics.income > 0);
  assert.ok(analytics.expense > 0);
  assert.ok(analytics.netWorth > 0);
  assert.ok(analytics.anomalies.length > 0);
  assert.equal(analytics.reviewItems.length, 2);
});

test("validateTransactionDraft, multi-posting append, replace, delete, balance & note round-trip", async () => {
  // Validation: balanced
  assert.equal(
    validateTransactionDraft({
      date: "2026-08-01",
      flag: "*",
      payee: "Market",
      narration: "Split",
      tags: ["groceries"],
      links: ["inv-1"],
      postings: [
        { account: "Expenses:Food", amount: "30.00", currency: "CNY" },
        { account: "Expenses:Home", amount: "20.00", currency: "CNY" },
        { account: "Assets:Checking", amount: "-50.00", currency: "CNY" },
      ],
    }).valid,
    true
  );

  // Validation: 1 elided posting auto-balances
  const elidedRes = validateTransactionDraft({
    date: "2026-08-01",
    flag: "*",
    payee: "Market",
    narration: "Auto",
    tags: [],
    links: [],
    postings: [
      { account: "Expenses:Food", amount: "30.00", currency: "CNY" },
      { account: "Assets:Checking", amount: "", currency: "CNY" },
    ],
  });
  assert.equal(elidedRes.valid, true);
  assert.equal(elidedRes.elidedCount, 1);
  assert.equal(elidedRes.elidedIndex, 1);

  // Validation: >1 elided posting rejected
  assert.equal(
    validateTransactionDraft({
      date: "2026-08-01",
      flag: "*",
      payee: "",
      narration: "Bad",
      tags: [],
      links: [],
      postings: [
        { account: "Expenses:Food", amount: "", currency: "CNY" },
        { account: "Assets:Checking", amount: "", currency: "CNY" },
      ],
    }).valid,
    false
  );

  // Validation: unbalanced rejected
  assert.equal(
    validateTransactionDraft({
      date: "2026-08-01",
      flag: "*",
      payee: "",
      narration: "Unbalanced",
      tags: [],
      links: [],
      postings: [
        { account: "Expenses:Food", amount: "30.00", currency: "CNY" },
        { account: "Assets:Checking", amount: "-20.00", currency: "CNY" },
      ],
    }).valid,
    false
  );

  const files = new Map<string, string>([
    [
      "l/main.bean",
      [
        'option "operating_currency" "CNY"',
        "2026-01-01 open Equity:Opening-Balances",
        "2026-01-01 open Assets:Checking CNY",
        "2026-01-01 open Expenses:Food CNY",
        "2026-01-01 open Expenses:Home CNY",
        'include "202608.bean"',
      ].join("\n"),
    ],
    ["l/202608.bean", ""],
  ]);
  const adapter: BeanFileAdapter = {
    read: async (p) => files.get(p) ?? "",
    write: async (p, c) => {
      files.set(p, c);
    },
    exists: async (p) => files.has(p),
  };
  const reader = async (p: string) => files.get(p) ?? null;

  // Append multi-posting split transaction with tags, links, comment
  await appendMultiTransaction(adapter, "l/202608.bean", {
    date: "2026-08-05",
    flag: "*",
    payee: "Supermarket",
    narration: "Weekly shop",
    tags: ["#weekly", "food"],
    links: ["^receipt-42"],
    meta: { orderId: "ORD-999" },
    postings: [
      { account: "Expenses:Food", amount: "65.50", currency: "CNY", comment: "fruit" },
      { account: "Expenses:Home", amount: "34.50", currency: "CNY" },
      { account: "Assets:Checking", amount: "-100.00", currency: "CNY" },
    ],
  });

  // Append balance assertion with pad + note
  await appendBalanceAssertion(adapter, "l/202608.bean", {
    date: "2026-08-06",
    account: "Assets:Checking",
    amount: 500,
    currency: "CNY",
    padSourceAccount: "Equity:Opening-Balances",
    comment: "reconciled",
  });
  await appendNoteDirective(adapter, "l/202608.bean", {
    date: "2026-08-06",
    account: "Assets:Checking",
    comment: "Updated mobile banking limit",
  });

  let raw = await parseBeancountFile("l/main.bean", reader);
  assert.equal(raw.errors.length, 0, JSON.stringify(raw.errors));
  assert.equal(raw.transactions.length, 1);
  assert.equal(raw.transactions[0].postings.length, 3);
  assert.deepEqual(raw.transactions[0].tags, ["weekly", "food"]);
  assert.deepEqual(raw.transactions[0].links, ["receipt-42"]);
  assert.equal(raw.transactions[0].meta.orderId, "ORD-999");

  const ledger = buildLedgerData(raw, { id: "t", name: "T", mainFile: "l/main.bean" });
  assert.equal(ledger.balanceChecks.length, 1);
  assert.equal(ledger.balanceChecks[0].ok, true);

  // Replace transaction preserving metadata
  const tx = raw.transactions[0];
  const undoReplace = await replaceTransaction(adapter, tx, {
    date: "2026-08-05",
    flag: "!",
    payee: "Supermarket",
    narration: "Weekly shop (edited)",
    tags: ["edited"],
    links: [],
    meta: { ...tx.meta },
    postings: [
      { account: "Expenses:Food", amount: "80.00", currency: "CNY" },
      { account: "Assets:Checking", amount: "-80.00", currency: "CNY" },
    ],
  });
  raw = await parseBeancountFile("l/main.bean", reader);
  assert.equal(raw.errors.length, 0);
  assert.equal(raw.transactions[0].flag, "!");
  assert.equal(raw.transactions[0].narration, "Weekly shop (edited)");
  assert.equal(raw.transactions[0].postings.length, 2);
  assert.equal(raw.transactions[0].meta.orderId, "ORD-999");

  // Delete transaction & undo
  const undoDelete = await deleteTransaction(adapter, raw.transactions[0]);
  raw = await parseBeancountFile("l/main.bean", reader);
  assert.equal(raw.errors.length, 0);
  assert.equal(raw.transactions.length, 0);

  await restoreUndoEntries(adapter, [undoDelete]);
  raw = await parseBeancountFile("l/main.bean", reader);
  assert.equal(raw.transactions.length, 1);

  await restoreUndoEntries(adapter, [undoReplace]);
  raw = await parseBeancountFile("l/main.bean", reader);
  assert.equal(raw.transactions[0].postings.length, 3);

  const preview = formatTransactionBlock(
    {
      date: "2026-08-07",
      flag: "*",
      payee: "",
      narration: "Solo",
      tags: [],
      links: [],
      postings: [
        { account: "Expenses:Food", amount: "10", currency: "CNY" },
        { account: "Assets:Checking", amount: "", currency: "CNY" },
      ],
    },
    "\n",
    true
  );
  assert.ok(preview.includes('2026-08-07 * "Solo"'));
  assert.ok(preview.includes("\tExpenses:Food 10.00 CNY"));
  assert.ok(preview.includes("\tAssets:Checking"));
});

test("scaffoldLedger supports yearly and single-file layouts and .beancount extension", async () => {
  assert.equal(
    normalizeMainFilePath("Finances/ledger.beancount"),
    "Finances/ledger.beancount"
  );
  assert.equal(getEntryFilePatternForPeriod("monthly"), "bills/{YYYY}/{YYYY}{MM}.bean");
  assert.equal(getEntryFilePatternForPeriod("yearly"), "bills/{YYYY}.bean");
  assert.equal(getEntryFilePatternForPeriod("single"), "");

  for (const period of ["yearly", "single"] as const) {
    for (const mode of ["empty", "demo"] as const) {
      const dirs = new Set<string>();
      const files = new Map<string, string>();
      const adapter: ScaffoldAdapter = {
        exists: async (p) => dirs.has(p) || files.has(p),
        isDirEmpty: async (dir) => {
          const prefix = `${dir}/`;
          for (const k of files.keys()) if (k.startsWith(prefix)) return false;
          for (const d of dirs) if (d.startsWith(prefix)) return false;
          return true;
        },
        mkdir: async (d) => {
          dirs.add(d);
        },
        write: async (f, c) => {
          files.set(f, c);
        },
      };

      const folder = `Finances/${mode}-${period}`;
      const res = await scaffoldLedger(adapter, folder, {
        mode,
        period,
        title: `TEST_${mode}_${period}`,
        currency: "USD",
        year: "2026",
      });
      assert.equal(res.created, true);

      if (period === "yearly") {
        assert.ok(files.has(`${folder}/bills/2026.bean`));
        assert.ok(!files.has(`${folder}/bills/2026/202601.bean`));
      } else {
        assert.ok(!files.has(`${folder}/bills/2026.bean`));
        assert.ok(!dirs.has(`${folder}/bills`));
      }

      const raw = await parseBeancountFile(res.mainFile, async (p) => files.get(p) ?? null);
      assert.equal(raw.errors.length, 0, `${mode}/${period}: ${JSON.stringify(raw.errors)}`);

      const ledger = buildLedgerData(raw, {
        id: `${mode}-${period}`,
        name: "Test",
        mainFile: res.mainFile,
      });
      assert.equal(ledger.operatingCurrency, "USD");

      if (mode === "demo") {
        assert.equal(ledger.availableMonths.length, 12);
        assert.ok(
          ledger.balanceChecks.every((c) => c.ok),
          `${mode}/${period} balance checks failed`
        );
      }
    }
  }
});

test("formatBeancountDocument aligns amounts, preserves CRLF/comments, and is idempotent", () => {
  const input = [
    "; Header comment",
    '2026-08-01 * "Cafe" "Morning"',
    "\tExpenses:Food 25.50 CNY ; latte",
    "\tAssets:Bank:Checking -25.50 CNY",
    "",
    '2026-08-02 * "Market" "Auto"',
    "\tExpenses:Home 100.00 CNY",
    "\tAssets:Bank:Checking",
  ].join("\r\n");

  const formatted = formatBeancountDocument(input);
  assert.ok(formatted.includes("\r\n"));
  assert.ok(formatted.includes("; latte"));

  const lines = formatted.split("\r\n");
  const cnyIdx1 = lines[2].indexOf("CNY");
  const cnyIdx2 = lines[3].indexOf("CNY");
  assert.equal(cnyIdx1, cnyIdx2, `Expected aligned CNY column:\n${formatted}`);
  assert.ok(lines[7].trim() === "Assets:Bank:Checking");

  // Idempotent
  assert.equal(formatBeancountDocument(formatted), formatted);
});

test("lintBeancountDocument detects unbalanced, multi-elided, undefined, closed accounts, and bad directives", async () => {
  const accounts = new Map([
    [
      "Assets:Checking",
      {
        name: "Assets:Checking",
        kind: "Assets" as const,
        openDate: "2026-01-01",
        currencies: ["CNY"],
        displayName: "活期",
        meta: {},
        filePath: "accounts.bean",
        lineNumber: 1,
      },
    ],
    [
      "Expenses:Food",
      {
        name: "Expenses:Food",
        kind: "Expenses" as const,
        openDate: "2026-01-01",
        currencies: ["CNY"],
        displayName: "餐饮",
        meta: {},
        filePath: "accounts.bean",
        lineNumber: 2,
      },
    ],
    [
      "Assets:Old",
      {
        name: "Assets:Old",
        kind: "Assets" as const,
        openDate: "2025-01-01",
        closeDate: "2026-05-01",
        currencies: ["CNY"],
        displayName: "旧卡",
        meta: {},
        filePath: "accounts.bean",
        lineNumber: 3,
      },
    ],
  ]);

  // Valid balanced
  const okText = [
    '2026-06-01 * "Cafe" "Tea"',
    "\tExpenses:Food 20.00 CNY",
    "\tAssets:Checking -20.00 CNY",
  ].join("\n");
  assert.equal(lintBeancountDocument(okText, accounts).length, 0);

  // Unbalanced error
  const unbalText = [
    '2026-06-01 * "Cafe" "Tea"',
    "\tExpenses:Food 20.00 CNY",
    "\tAssets:Checking -15.00 CNY",
  ].join("\n");
  const unbalDiags = lintBeancountDocument(unbalText, accounts);
  assert.equal(unbalDiags.length, 1);
  assert.equal(unbalDiags[0].severity, "error");
  assert.ok(
    unbalDiags[0].message.includes("借贷不平衡") ||
      unbalDiags[0].message.includes("does not balance")
  );

  // >1 elided error
  const multiElided = [
    '2026-06-01 * "Cafe" "Tea"',
    "\tExpenses:Food",
    "\tAssets:Checking",
  ].join("\n");
  const elidedDiags = lintBeancountDocument(multiElided, accounts);
  assert.equal(elidedDiags.length, 1);
  assert.equal(elidedDiags[0].severity, "error");

  // Undefined + closed warnings
  const warnText = [
    '2026-06-01 * "Shop" "Misc"',
    "\tExpenses:Unknown 10.00 CNY",
    "\tAssets:Old -10.00 CNY",
  ].join("\n");
  const warnDiags = lintBeancountDocument(warnText, accounts);
  assert.equal(warnDiags.length, 2);
  assert.ok(warnDiags.every((d) => d.severity === "warning"));

  // Bad top-level directive
  const badDir = lintBeancountDocument("this is invalid", accounts);
  assert.equal(badDir.length, 1);
  assert.equal(badDir[0].severity, "error");
});

test("computeAnalytics builds netWorthHistory, income/expense trees, and computeAccountDetail", async () => {
  const files: Record<string, string> = {
    "nw/main.bean": [
      'option "operating_currency" "CNY"',
      "2026-01-01 open Equity:Opening-Balances",
      "2026-01-01 open Assets:Checking CNY",
      "2026-01-01 open Liabilities:Card CNY",
      "2026-01-01 open Income:Salary CNY",
      "2026-01-01 open Expenses:Food:Lunch CNY",
      "2026-01-01 open Expenses:Food:Coffee CNY",
      "2026-01-01 open Expenses:Rent CNY",
      '2026-01-05 * "Employer" "Jan Salary"',
      "\tAssets:Checking 10000.00 CNY",
      "\tIncome:Salary -10000.00 CNY",
      '2026-01-10 * "Cafe" "Lunch" #dining',
      "\tExpenses:Food:Lunch 60.00 CNY",
      "\tLiabilities:Card -60.00 CNY",
      '2026-02-05 * "Employer" "Feb Salary"',
      "\tAssets:Checking 10000.00 CNY",
      "\tIncome:Salary -10000.00 CNY",
      '2026-02-08 * "Cafe" "Coffee" #dining',
      "\tExpenses:Food:Coffee 30.00 CNY",
      "\tLiabilities:Card -30.00 CNY",
      '2026-02-15 * "Landlord" "Rent"',
      "\tExpenses:Rent 3000.00 CNY",
      "\tAssets:Checking -3000.00 CNY",
      "2026-02-28 balance Assets:Checking 17000.00 CNY",
    ].join("\n"),
  };

  const raw = await parseBeancountFile("nw/main.bean", makeMemoryReader(files));
  assert.equal(raw.errors.length, 0);
  const ledger = buildLedgerData(raw, {
    id: "nw",
    name: "NW",
    mainFile: "nw/main.bean",
  });

  const analytics = computeAnalytics(ledger, {
    period: "year",
    selectedYear: 2026,
    selectedMonth: "2026-02",
    anomalyThreshold: 500,
    anomalyMultiplier: 3,
  });

  assert.equal(analytics.netWorthHistory.length, 2);
  assert.equal(analytics.netWorthHistory[0].month, "2026-01");
  assert.equal(analytics.netWorthHistory[0].netWorth, 9940);
  assert.equal(analytics.netWorthHistory[1].month, "2026-02");
  assert.equal(analytics.netWorthHistory[1].assets, 17000);
  assert.equal(analytics.netWorthHistory[1].liabilities, 90);
  assert.equal(analytics.netWorthHistory[1].netWorth, 16910);

  // Tree rollup: Expenses:Food rolls up Lunch + Coffee
  const foodNode = analytics.expenseTree.find((n) => n.account === "Expenses:Food");
  assert.ok(foodNode);
  assert.equal(foodNode.amount, 90);
  assert.equal(foodNode.children.length, 2);
  assert.equal(analytics.incomeTree.length, 1);
  assert.equal(analytics.incomeTree[0].amount, 20000);

  // Account detail
  const detail = computeAccountDetail(ledger, "Assets:Checking");
  assert.equal(detail.currentBalance, 17000);
  assert.equal(detail.totalInflow, 20000);
  assert.equal(detail.totalOutflow, 3000);
  assert.equal(detail.monthlyBalances.length, 2);
  assert.equal(detail.lastBalanceCheck?.ok, true);
  assert.equal(detail.recentTransactions.length, 3);
  assert.equal(detail.recentTransactions[0].tx.date, "2026-02-15");

  // Monthly comparison (2026-02 vs 2026-01), pace, tagBreakdown, debtRatio, reconcile metadata
  const feb = computeAnalytics(ledger, {
    period: "month",
    selectedYear: 2026,
    selectedMonth: "2026-02",
    anomalyThreshold: 500,
    anomalyMultiplier: 3,
  });
  assert.ok(feb.comparison);
  assert.equal(feb.comparison.prevLabel, "2026-01");
  assert.equal(feb.comparison.prevNetWorth, 9940);
  assert.equal(feb.comparison.netWorthDelta, 6970);
  assert.equal(feb.comparison.prevIncome, 10000);
  assert.equal(feb.comparison.prevExpense, 60);
  assert.equal(feb.expenseTree[0]?.account, "Expenses:Rent");
  const febFood = feb.expenseTree.find((n) => n.account === "Expenses:Food");
  assert.equal(febFood?.prevAmount, 60);
  assert.equal(febFood?.delta, -30);

  assert.equal(feb.pace.expenseTxCount, 2);
  assert.equal(feb.pace.maxTxExpense, 3000);
  assert.equal(feb.tagBreakdown.length, 1);
  assert.equal(feb.tagBreakdown[0].tag, "dining");
  assert.equal(feb.tagBreakdown[0].amount, 30);
  assert.ok(Math.abs(feb.debtRatio - 90 / 17000) < 1e-6);

  const chkBal = feb.balanceAccounts.find((a) => a.account === "Assets:Checking");
  assert.equal(chkBal?.lastCheckDate, "2026-02-28");
  assert.equal(chkBal?.lastCheckOk, true);
  assert.equal(feb.failedBalanceCheckCount, 0);
});

test("csvImporter detects WeChat/Alipay presets, applies rules, deduplicates, and batch writes with undo", async () => {
  const wechatCsv = [
    "微信支付账单明细",
    "昵称：[Demo]",
    "----------------------微信支付账单明细列表--------------------",
    "交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注",
    '2026-08-01 12:30:00,商户消费,瑞幸咖啡,"冰美式, 大杯",支出,¥18.50,零钱,支付成功,WX1001,M1,/',
    "2026-08-02 09:00:00,商户消费,地铁出行,通勤,支出,¥4.00,招商银行储蓄卡,支付成功,WX1002,M2,/",
    "2026-08-03 18:00:00,商户消费,某店,已关闭订单,支出,¥99.00,零钱,交易关闭,WX1003,M3,/",
    "2026-08-04 10:00:00,红包,张三,转账,收入,¥100.00,/,已存入零钱,WX1004,M4,/",
  ].join("\r\n");

  const rows = parseCsvRows(wechatCsv);
  const det = detectCsvPresetAndHeader(rows);
  assert.equal(det.preset, "wechat");
  assert.equal(det.dataRows.length, 4);

  const preview = buildImportPreview(det.dataRows, det.mapping, {
    currency: "CNY",
    defaultPaymentAccount: "Assets:Wallet:Digital",
    defaultExpenseAccount: "Expenses:Uncategorized",
    defaultIncomeAccount: "Income:Other",
    categoryRules: [
      { id: "r1", keyword: "瑞幸", account: "Expenses:Food:Coffee", direction: "expense" },
    ],
    accountMaps: [
      { id: "m1", methodKeyword: "招商银行", account: "Assets:Bank:CMB" },
    ],
    existingTransactions: [
      {
        id: "ex1",
        date: "2026-08-02",
        flag: "*",
        payee: "地铁出行",
        narration: "通勤",
        tags: [],
        links: [],
        meta: { orderId: "WX1002" },
        postings: [
          { account: "Expenses:Transport", amount: 4, currency: "CNY", meta: {}, lineNumber: 2 },
          { account: "Assets:Bank:CMB", amount: -4, currency: "CNY", meta: {}, lineNumber: 3 },
        ],
        filePath: "l/bills/2026/202608.bean",
        startLine: 1,
        endLine: 3,
      },
    ],
  });

  assert.equal(preview.length, 4);
  // Row 0: matched category rule, selected
  assert.equal(preview[0].selected, true);
  assert.equal(preview[0].targetAccount, "Expenses:Food:Coffee");
  assert.equal(preview[0].narration, "冰美式, 大杯");
  // Row 1: duplicate orderId -> deselected
  assert.equal(preview[1].selected, false);
  assert.ok(
    preview[1].duplicateReason === "单号已存在" ||
      preview[1].duplicateReason === "Order ID exists"
  );
  assert.equal(preview[1].paymentAccount, "Assets:Bank:CMB");
  // Row 2: closed status -> skipped
  assert.equal(preview[2].selected, false);
  assert.ok(preview[2].skipReason);
  // Row 3: income -> selected
  assert.equal(preview[3].selected, true);
  assert.equal(preview[3].direction, "income");

  // Batch write selected drafts & round-trip parse + undo
  const files = new Map<string, string>([
    [
      "l/main.bean",
      [
        'option "operating_currency" "CNY"',
        "2026-01-01 open Assets:Wallet:Digital CNY",
        "2026-01-01 open Expenses:Food:Coffee CNY",
        "2026-01-01 open Income:Other CNY",
        'include "bills/2026/202608.bean"',
      ].join("\n"),
    ],
    ["l/bills/2026/202608.bean", "; 2026-08\n"],
  ]);
  const adapter: BeanFileAdapter = {
    read: async (p) => files.get(p) ?? "",
    write: async (p, c) => {
      files.set(p, c);
    },
    exists: async (p) => files.has(p),
  };

  const drafts = preview
    .filter((r) => r.selected)
    .map((r) => importRowToTransactionDraft(r, "CNY"));
  const res = await importTransactionsBatch(
    adapter,
    "l/main.bean",
    "bills/{YYYY}/{YYYY}{MM}.bean",
    undefined,
    drafts
  );
  assert.equal(res.count, 2);
  assert.equal(res.writtenFiles.length, 1);

  const raw = await parseBeancountFile("l/main.bean", async (p) => files.get(p) ?? null);
  assert.equal(raw.errors.length, 0, JSON.stringify(raw.errors));
  assert.equal(raw.transactions.length, 2);

  await restoreUndoEntries(adapter, res.undoEntries);
  assert.equal(files.get("l/bills/2026/202608.bean"), "; 2026-08\n");

  // Alipay preset detection
  const alipayRows = parseCsvRows(
    [
      "交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注",
      "2026-08-05 14:00:00,餐饮美食,星巴克,sb@x,拿铁,支出,35.00,余额宝,交易成功,ALI2001,S1,/",
    ].join("\n")
  );
  assert.equal(detectCsvPresetAndHeader(alipayRows).preset, "alipay");
});

test("degRules parses alipay/wechat YAML rules, applies last-match-wins, time windows, and ignore", () => {
  const alipayYaml = [
    "defaultMinusAccount: Assets:FIXME",
    "defaultPlusAccount: Expenses:FIXME",
    "defaultCurrency: CNY",
    "alipay:",
    "  rules:",
    "    - type: 收入 # generic income",
    "      targetAccount: Income:Other",
    "      methodAccount: Assets:Alipay",
    "    - type: 收入 # specific override",
    "      item: 商品",
    "      targetAccount: Income:Alipay:ShouKuanMa",
    "      methodAccount: Assets:Alipay",
    "    - category: 餐饮美食",
    "      targetAccount: Expenses:CateringFruits",
    "    - category: 投资理财",
    "      ignore: true",
    "    - method: 支付宝小荷包(消费荷包)",
    "      fullMatch: false",
    "      methodAccount: Assets:Web:Alipay:Purse:Consume",
  ].join("\n");

  const cfg = parseDegYaml(alipayYaml);
  assert.equal(cfg.provider, "alipay");
  assert.equal(cfg.defaultMinusAccount, "Assets:FIXME");
  assert.equal(cfg.rules.length, 5);

  // Generic + specific override (last-match-wins)
  const incomeRes = applyDegRules(
    {
      rawType: "收入",
      rawCategory: "其他",
      peer: "客户",
      item: "商品A",
      method: "余额宝",
      amount: 50,
      time: "12:00",
    },
    cfg.rules
  );
  assert.equal(incomeRes.targetAccount, "Income:Alipay:ShouKuanMa");
  assert.equal(incomeRes.methodAccount, "Assets:Alipay");

  // Substring method match + category match
  const foodRes = applyDegRules(
    {
      rawType: "支出",
      rawCategory: "餐饮美食",
      peer: "美团",
      item: "外卖",
      method: "支付宝小荷包(消费荷包)&红包",
      amount: 32,
      time: "12:30",
    },
    cfg.rules
  );
  assert.equal(foodRes.targetAccount, "Expenses:CateringFruits");
  assert.equal(foodRes.methodAccount, "Assets:Web:Alipay:Purse:Consume");
  assert.equal(foodRes.ignore, false);

  // Ignore rule
  const ignoreRes = applyDegRules(
    {
      rawType: "不计收支",
      rawCategory: "投资理财",
      peer: "基金",
      item: "买入",
      method: "余额宝",
      amount: 1000,
      time: "15:00",
    },
    cfg.rules
  );
  assert.equal(ignoreRes.ignore, true);

  // Time windows including cross-midnight
  assert.equal(matchTimeWindow("12:30", "11:00-15:00"), true);
  assert.equal(matchTimeWindow("16:00", "11:00-15:00"), false);
  assert.equal(matchTimeWindow("23:58", "23:55-00:10"), true);
  assert.equal(matchTimeWindow("00:05", "23:55-00:10"), true);
  assert.equal(matchTimeWindow("12:00", "23:55-00:10"), false);

  // End-to-end buildImportPreview using degConfig
  const rows = parseCsvRows(
    [
      "交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注",
      "2026-08-10 12:15:00,餐饮美食,瑞幸咖啡,r@x,拿铁,支出,18.00,支付宝小荷包(消费荷包)&红包,交易成功,ALI9001,S1,/",
      "2026-08-10 15:00:00,投资理财,蚂蚁基金,f@x,买入,不计收支,500.00,余额宝,交易成功,ALI9002,S2,/",
    ].join("\n")
  );
  const det = detectCsvPresetAndHeader(rows);
  const preview = buildImportPreview(det.dataRows, det.mapping, {
    currency: "CNY",
    defaultPaymentAccount: "Assets:FIXME",
    defaultExpenseAccount: "Expenses:FIXME",
    defaultIncomeAccount: "Income:Other",
    categoryRules: [],
    accountMaps: [],
    existingTransactions: [],
    degConfig: cfg,
  });
  assert.equal(preview[0].selected, true);
  assert.equal(preview[0].paymentAccount, "Assets:Web:Alipay:Purse:Consume");
  assert.equal(preview[0].targetAccount, "Expenses:CateringFruits");
  assert.equal(preview[1].selected, false);
  assert.ok(
    preview[1].skipReason?.includes("ignore") ||
      preview[1].skipReason?.includes("Ignored")
  );

  // Append rule round-trip
  const updatedYaml = appendDegRuleToYaml(alipayYaml, {
    method: "招商银行储蓄卡(3967)",
    fullMatch: false,
    methodAccount: "Assets:Bank:CN:CMB:C3967",
  });
  const cfg2 = parseDegYaml(updatedYaml);
  assert.equal(cfg2.rules.length, 6);
  assert.equal(cfg2.rules[5].methodAccount, "Assets:Bank:CN:CMB:C3967");
});

test("degRules supports line tracking, multi-keyword sep append, update, and remove preserving comments", () => {
  const sample = [
    "# 顶层注释",
    "defaultMinusAccount: Assets:FIXME",
    "alipay:",
    "  rules:",
    "    # 分类规则注释",
    "    - category: 餐饮美食",
    "      targetAccount: Expenses:Food",
    "",
    "    - method: 余额宝",
    "      fullMatch: false",
    "      methodAccount: Assets:Alipay",
    "",
  ].join("\n");

  const parsed0 = parseDegYaml(sample);
  assert.equal(parsed0.rules.length, 2);
  assert.equal(parsed0.rules[0].lineStart, 5);
  assert.equal(parsed0.rules[0].lineEnd, 6);
  assert.equal(parsed0.rules[1].lineStart, 8);
  assert.equal(parsed0.rules[1].lineEnd, 10);

  // Append multi-keyword rule with sep
  const appended = appendDegRuleToYaml(sample, {
    peer: "瑞幸,星巴克",
    sep: ",",
    targetAccount: "Expenses:Coffee",
  });
  const parsed1 = parseDegYaml(appended);
  assert.equal(parsed1.rules.length, 3);
  assert.equal(parsed1.rules[2].sep, ",");
  const matchStarbucks = applyDegRules(
    {
      rawType: "支出",
      rawCategory: "餐饮美食",
      peer: "星巴克咖啡",
      item: "拿铁",
      method: "余额宝",
      amount: 35,
      time: "10:00",
    },
    parsed1.rules
  );
  assert.equal(matchStarbucks.targetAccount, "Expenses:Coffee");
  assert.equal(matchStarbucks.methodAccount, "Assets:Alipay");

  // Update rule in place while preserving comments
  const updated = updateDegRuleInYaml(appended, 0, {
    ...parsed1.rules[0],
    targetAccount: "Expenses:CateringFruits",
  });
  assert.ok(updated.includes("# 顶层注释"));
  assert.ok(updated.includes("# 分类规则注释"));
  const parsed2 = parseDegYaml(updated);
  assert.equal(parsed2.rules[0].targetAccount, "Expenses:CateringFruits");
  assert.equal(parsed2.rules[1].methodAccount, "Assets:Alipay");

  // Remove middle rule
  const removed = removeDegRuleFromYaml(updated, 1);
  assert.ok(removed.includes("# 分类规则注释"));
  const parsed3 = parseDegYaml(removed);
  assert.equal(parsed3.rules.length, 2);
  assert.equal(parsed3.rules[0].targetAccount, "Expenses:CateringFruits");
  assert.equal(parsed3.rules[1].peer, "瑞幸,星巴克");
});

test("degRules clears earlier ignore when later specific rule targets an account, not for method-only rules", () => {
  const yaml = [
    "alipay:",
    "  rules:",
    "    - category: 投资理财",
    "      ignore: true",
    "    - method: 余额宝",
    "      methodAccount: Assets:Alipay",
    "    - type: 其他",
    "      item: 收益发放",
    "      methodAccount: Income:Alipay:YuEBao:PnL",
    "      targetAccount: Assets:Alipay",
  ].join("\n");
  const cfg = parseDegYaml(yaml);

  // Fund purchase: broad ignore + method-only rule -> still ignored
  const buy = applyDegRules(
    {
      rawType: "不计收支",
      rawCategory: "投资理财",
      peer: "蚂蚁基金",
      item: "买入",
      method: "余额宝",
      amount: 100,
      time: "",
    },
    cfg.rules
  );
  assert.equal(buy.ignore, true);

  // YuEBao earnings: later specific rule with targetAccount overrides ignore
  const earn = applyDegRules(
    {
      rawType: "其他",
      rawCategory: "投资理财",
      peer: "景顺长城货币A",
      item: "余额宝-收益发放",
      method: "余额宝",
      amount: 0.07,
      time: "",
    },
    cfg.rules
  );
  assert.equal(earn.ignore, false);
  assert.equal(earn.targetAccount, "Assets:Alipay");
  assert.equal(earn.methodAccount, "Income:Alipay:YuEBao:PnL");
});

test("csvImporter smart refund pairing skips closed originals and reverses partial/cross-month refunds", () => {
  const rows = parseCsvRows(
    [
      "交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注",
      "2026-12-19 10:00:00,数码电器,x***0,x@a,ThinkPad二手笔记本,支出,597.34,支付宝余额,交易关闭,ORIG100,S1,/",
      "2026-12-19 11:00:00,退款,x***0,x@a,退款-ThinkPad二手笔记本,不计收支,597.34,支付宝余额,退款成功,ORIG100_999,S1,/",
      "2026-12-18 09:00:00,餐饮美食,盒马,h@a,曲奇饼干等多件,支出,95.60,余额宝,交易成功,ORIG200,S2,/",
      "2026-12-18 14:00:00,退款,盒马,h@a,退款-曲奇饼干,不计收支,20.00,余额宝,退款成功,ORIG200_111,S2,/",
      "2026-12-20 12:00:00,退款,海澜之家,hl@a,退款-上月背包,不计收支,218.87,中国银行储蓄卡(1136),退款成功,OLD300_222,S3,/",
    ].join("\n")
  );
  const det = detectCsvPresetAndHeader(rows);
  const preview = buildImportPreview(det.dataRows, det.mapping, {
    currency: "CNY",
    defaultPaymentAccount: "Assets:Alipay",
    defaultExpenseAccount: "Expenses:Uncategorized",
    defaultIncomeAccount: "Income:Other",
    categoryRules: [
      { id: "r1", keyword: "餐饮美食", account: "Expenses:Food", direction: "any" },
    ],
    accountMaps: [],
    existingTransactions: [
      {
        date: "2026-11-28",
        flag: "*",
        payee: "海澜之家",
        narration: "背包",
        tags: [],
        links: [],
        meta: { orderId: "OLD300" },
        filePath: "bills/2026/202611.bean",
        lineNumber: 1,
        postings: [
          { account: "Expenses:DressUp", amount: 218.87, currency: "CNY", rawAmount: "218.87 CNY", isElided: false },
          { account: "Assets:Bank:CN:BOC:C1136", amount: -218.87, currency: "CNY", rawAmount: "-218.87 CNY", isElided: false },
        ],
      } as any,
    ],
  });

  // Closed original + its refund -> both skipped
  assert.equal(preview[0].selected, false);
  assert.equal(preview[1].selected, false);
  assert.ok(
    preview[1].skipReason === "原单已关闭" ||
      preview[1].skipReason === "Original order closed"
  );

  // Partial refund of successful order in same CSV -> refund reversal inheriting Expenses:Food
  assert.equal(preview[3].selected, true);
  assert.equal(preview[3].direction, "refund");
  assert.equal(preview[3].targetAccount, "Expenses:Food");
  const draft = importRowToTransactionDraft(preview[3], "CNY");
  assert.equal(draft.postings[0].account, "Assets:Alipay");
  assert.equal(draft.postings[0].amount, "20.00");
  assert.equal(draft.postings[1].account, "Expenses:Food");
  assert.equal(draft.postings[1].amount, "-20.00");

  // Cross-month refund matching ledger orderId -> refund reversal inheriting Expenses:DressUp
  assert.equal(preview[4].selected, true);
  assert.equal(preview[4].direction, "refund");
  assert.equal(preview[4].targetAccount, "Expenses:DressUp");
});

test("importTransactionsBatch auto-registers missing monthly and yearly include directives idempotently", async () => {
  const store = new Map<string, string>([
    [
      "Ledger/main.bean",
      'option "title" "T"\ninclude "accounts/accounts.bean"\ninclude "bills/2026/2026.bean"\n',
    ],
    ["Ledger/bills/2026/2026.bean", 'include "202607.bean"\n'],
  ]);
  const adapter = {
    exists: async (p: string) => store.has(p),
    mkdir: async () => {},
    read: async (p: string) => store.get(p) ?? "",
    write: async (p: string, c: string) => {
      store.set(p, c);
    },
  };
  const drafts = [
    {
      date: "2026-08-05",
      flag: "*" as const,
      payee: "A",
      narration: "aug",
      tags: [],
      links: [],
      meta: {},
      postings: [
        { account: "Expenses:Food", amount: "10.00", currency: "CNY" },
        { account: "Assets:Alipay", amount: "-10.00", currency: "CNY" },
      ],
    },
    {
      date: "2027-01-02",
      flag: "*" as const,
      payee: "B",
      narration: "jan",
      tags: [],
      links: [],
      meta: {},
      postings: [
        { account: "Expenses:Food", amount: "20.00", currency: "CNY" },
        { account: "Assets:Alipay", amount: "-20.00", currency: "CNY" },
      ],
    },
  ];

  await importTransactionsBatch(
    adapter,
    "Ledger/main.bean",
    "bills/{YYYY}/{YYYY}{MM}.bean",
    undefined,
    drafts
  );
  assert.ok(store.get("Ledger/bills/2026/2026.bean")?.includes('include "202608.bean"'));
  assert.ok(store.get("Ledger/bills/2027/2027.bean")?.includes('include "202701.bean"'));
  assert.ok(store.get("Ledger/main.bean")?.includes('include "bills/2027/2027.bean"'));

  // Run again — no duplicate include lines
  await importTransactionsBatch(
    adapter,
    "Ledger/main.bean",
    "bills/{YYYY}/{YYYY}{MM}.bean",
    undefined,
    drafts
  );
  const y26 = store.get("Ledger/bills/2026/2026.bean") ?? "";
  assert.equal((y26.match(/include "202608\.bean"/g) ?? []).length, 1);
  const mainTxt = store.get("Ledger/main.bean") ?? "";
  assert.equal((mainTxt.match(/include "bills\/2027\/2027\.bean"/g) ?? []).length, 1);
});

test("reportGenerator outputs self-contained printable HTML with inline SVG and privacy masking", async () => {
  assert.equal(buildReportFileName("2026-12"), "2026-12.html");
  assert.equal(buildReportFileName("2026 年"), "2026.html");
  assert.equal(buildReportFileName("2026", "pdf"), "2026.pdf");
  assert.equal(buildReportFileName("全部"), "all.html");

  const files = new Map<string, string>();
  const dirs = new Set<string>();
  const adapter: ScaffoldAdapter = {
    exists: async (p) => files.has(p) || dirs.has(p),
    isDirEmpty: async () => true,
    mkdir: async (d) => {
      dirs.add(d);
    },
    write: async (p, c) => {
      files.set(p, c);
    },
  };
  const res = await scaffoldLedger(adapter, "Finances/Demo", {
    title: "DEMO_REPORT",
    currency: "CNY",
    year: "2026",
    mode: "demo",
  });
  assert.equal(res.created, true);
  const raw = await parseBeancountFile(res.mainFile, async (p) => files.get(p) ?? null);
  const ledger = buildLedgerData(raw, {
    id: "demo",
    name: "示例账本",
    mainFile: res.mainFile,
  });
  const snap = computeAnalytics(ledger, {
    period: "year",
    selectedYear: 2026,
    selectedMonth: "2026-12",
    anomalyThreshold: 500,
    anomalyMultiplier: 3,
  });

  const html = generateHtmlReport(ledger, snap);
  assert.ok(html.includes("<!DOCTYPE html>"));
  assert.ok(html.includes("@media print"));
  assert.ok(html.includes("window.print()"));
  assert.ok(html.includes("<svg"));
  assert.ok(
    html.includes("财务摘要与核心指标") ||
      html.includes("Executive Summary & KPIs")
  );
  assert.ok(
    html.includes("月度收支趋势") || html.includes("Monthly Cash Flow")
  );
  assert.ok(
    html.includes("资产负债快照") || html.includes("Balance Sheet")
  );

  const masked = generateHtmlReport(ledger, snap, { privacyMode: true });
  assert.ok(masked.includes("隐私脱敏") || masked.includes("Privacy Mode"));
  assert.ok(masked.includes("****"));
});

test("computeReconciliationSnapshot uses strict < balanceDate and appendBalanceAssertionsBatch omits pad on exact match", async () => {
  const store = new Map<string, string>([
    [
      "Rec/main.bean",
      'option "title" "REC"\noption "operating_currency" "CNY"\n2026-01-01 open Assets:Bank:Card CNY\n2026-01-01 open Equity:Opening-Balances\n2026-01-01 open Expenses:Food\ninclude "bills/2026/2026.bean"\n',
    ],
    ["Rec/bills/2026/2026.bean", 'include "202612.bean"\n'],
    [
      "Rec/bills/2026/202612.bean",
      [
        '2026-12-01 * "Init"',
        "  Assets:Bank:Card 1000.00 CNY",
        "  Equity:Opening-Balances -1000.00 CNY",
        "",
        '2026-12-20 * "Lunch"',
        "  Expenses:Food 50.00 CNY",
        "  Assets:Bank:Card -50.00 CNY",
        "",
      ].join("\n"),
    ],
  ]);

  const raw = await parseBeancountFile("Rec/main.bean", async (p) => store.get(p) ?? null);
  const ledger = buildLedgerData(raw, {
    id: "rec",
    name: "REC",
    mainFile: "Rec/main.bean",
  });

  // Start of 2026-12-20 excludes 2026-12-20 Lunch
  const snapBefore = computeReconciliationSnapshot(ledger, "2026-12-20");
  assert.equal(snapBefore.length, 1);
  assert.equal(snapBefore[0].bookBalance, 1000);
  assert.equal(snapBefore[0].isOverdue, true);

  // Start of 2026-12-21 includes 2026-12-20 Lunch
  const snapAfter = computeReconciliationSnapshot(ledger, "2026-12-21");
  assert.equal(snapAfter[0].bookBalance, 950);

  const adapter = {
    exists: async (p: string) => store.has(p),
    mkdir: async () => {},
    read: async (p: string) => store.get(p) ?? "",
    write: async (p: string, c: string) => {
      store.set(p, c);
    },
  };

  // Batch: 1 exact balance (no pad) + 1 padded balance
  const res = await appendBalanceAssertionsBatch(
    adapter,
    "Rec/main.bean",
    "bills/{YYYY}/{YYYY}{MM}.bean",
    undefined,
    [
      {
        date: "2026-12-21",
        account: "Assets:Bank:Card",
        amount: 950,
        currency: "CNY",
      },
      {
        date: "2027-01-01",
        account: "Assets:Bank:Card",
        amount: 900,
        currency: "CNY",
        padSourceAccount: "Expenses:Food",
      },
    ]
  );
  assert.equal(res.count, 2);
  const dec = store.get("Rec/bills/2026/202612.bean") ?? "";
  assert.ok(!dec.includes(" pad "));
  assert.ok(dec.includes("2026-12-21 balance Assets:Bank:Card 950.00 CNY"));
  const jan = store.get("Rec/bills/2027/202701.bean") ?? "";
  assert.ok(jan.includes("2026-12-31 pad Assets:Bank:Card Expenses:Food"));
  assert.ok(jan.includes("2027-01-01 balance Assets:Bank:Card 900.00 CNY"));
  assert.ok((store.get("Rec/main.bean") ?? "").includes('include "bills/2027/2027.bean"'));
});

test("transactions insert above reconciliation marker while balance assertions append below it", async () => {
  const store = new Map<string, string>();
  const adapter = {
    exists: async (p: string) => store.has(p),
    read: async (p: string) => store.get(p) ?? "",
    write: async (p: string, c: string) => {
      store.set(p, c);
    },
  };
  const marker = "; === Reconciliation ===";
  const file = "M/bills/2027/202701.bean";

  // 1. First transaction creates file with reconciliation marker below it
  await appendTransaction(
    adapter,
    file,
    {
      date: "2027-01-05",
      flag: "*",
      payee: "Cafe",
      narration: "Coffee",
      amount: 25,
      currency: "CNY",
      fromAccount: "Assets:Wallet",
      toAccount: "Expenses:Food",
    },
    marker
  );
  let content = store.get(file) ?? "";
  assert.ok(content.indexOf("Coffee") < content.indexOf(marker));

  // 2. Second transaction inserts above marker
  await appendTransaction(
    adapter,
    file,
    {
      date: "2027-01-06",
      flag: "*",
      payee: "Metro",
      narration: "Commute",
      amount: 5,
      currency: "CNY",
      fromAccount: "Assets:Wallet",
      toAccount: "Expenses:Transport",
    },
    marker
  );
  content = store.get(file) ?? "";
  assert.ok(content.indexOf("Commute") < content.indexOf(marker));

  // 3. Single balance assertion appends below marker
  await appendBalanceAssertion(
    adapter,
    file,
    {
      date: "2027-01-31",
      account: "Assets:Wallet",
      amount: 500,
      currency: "CNY",
    },
    marker
  );
  content = store.get(file) ?? "";
  assert.ok(content.indexOf("2027-01-31 balance") > content.indexOf(marker));

  // 4. Batch balance assertion also appends below marker
  await appendBalanceAssertionsBatch(
    adapter,
    "M/main.bean",
    "bills/{YYYY}/{YYYY}{MM}.bean",
    marker,
    [
      {
        date: "2027-01-31",
        account: "Assets:Bank",
        amount: 1000,
        currency: "CNY",
      },
    ]
  );
  content = store.get(file) ?? "";
  assert.ok(content.indexOf("Assets:Bank") > content.indexOf(marker));
});

test("importTransactionsBatch creates missing year directory via mkdir before writing", async () => {
  const dirs = new Set<string>(["L", "L/bills"]);
  const files = new Map<string, string>([
    ["L/main.bean", 'option "operating_currency" "CNY"\ninclude "bills/2026/2026.bean"\n'],
  ]);
  const createdDirs: string[] = [];
  const adapter = {
    exists: async (p: string) => dirs.has(p) || files.has(p),
    mkdir: async (d: string) => {
      createdDirs.push(d);
      dirs.add(d);
    },
    read: async (p: string) => files.get(p) ?? "",
    write: async (p: string, c: string) => {
      files.set(p, c);
    },
  };

  await importTransactionsBatch(
    adapter,
    "L/main.bean",
    "bills/{YYYY}/{YYYY}{MM}.bean",
    "; === Reconciliation ===",
    [
      {
        date: "2027-01-02",
        flag: "*",
        payee: "Coffee",
        narration: "Latte",
        tags: [],
        links: [],
        postings: [
          { account: "Expenses:Food", amount: "20.00", currency: "CNY" },
          { account: "Assets:Wallet", amount: "-20.00", currency: "CNY" },
        ],
      },
    ]
  );

  assert.ok(createdDirs.includes("L/bills/2027"), `Expected L/bills/2027 in ${JSON.stringify(createdDirs)}`);
  assert.ok((files.get("L/bills/2027/2027.bean") ?? "").includes('include "202701.bean"'));
  assert.ok((files.get("L/main.bean") ?? "").includes('include "bills/2027/2027.bean"'));
  assert.ok((files.get("L/bills/2027/202701.bean") ?? "").includes("; === Reconciliation ==="));
});
