import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { parseBeancountFile } from "../src/parser/beancountParser";
import { buildLedgerData } from "../src/parser/ledgerEngine";
import { computeAnalytics } from "../src/analytics/metrics";
import {
  appendTransaction,
  batchUpdatePostings,
  resolveEntryFilePath,
  restoreUndoEntries,
  type BeanFileAdapter,
} from "../src/writer/beanWriter";
import {
  normalizeMainFilePath,
  scaffoldLedger,
  type ScaffoldAdapter,
} from "../src/scaffold/ledgerTemplate";
import {
  addAccountDirective,
  addOpeningBalance,
  closeAccountDirective,
  reopenAccountDirective,
  updateAccountDisplayName,
} from "../src/writer/accountWriter";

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

test("parses starter template/main.bean from disk with 0 errors and valid conventions", async () => {
  const reader = async (relPath: string): Promise<string | null> => {
    const abs = path.resolve(process.cwd(), relPath);
    try {
      return await fs.readFile(abs, "utf8");
    } catch {
      return null;
    }
  };

  const raw = await parseBeancountFile("template/main.bean", reader);
  assert.equal(raw.errors.length, 0, JSON.stringify(raw.errors));

  const kinds = new Set(Array.from(raw.accounts.values()).map((a) => a.kind));
  for (const k of ["Assets", "Liabilities", "Equity", "Income", "Expenses"]) {
    assert.ok(kinds.has(k as never), `Missing account kind: ${k}`);
  }

  assert.equal(
    raw.accounts.get("Assets:Bank:CN:DemoBank:C0001")?.displayName,
    "示例储蓄卡"
  );
  assert.equal(raw.accounts.get("Expenses:Food")?.displayName, "餐饮");

  const ledger = buildLedgerData(raw, {
    id: "template",
    name: "Template",
    mainFile: "template/main.bean",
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
  assert.ok(dirs.has("Finances/DemoLedger/datas/csv"));
  assert.ok(dirs.has("Finances/DemoLedger/datas/bean"));
  assert.ok(dirs.has("Finances/DemoLedger/importers"));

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
