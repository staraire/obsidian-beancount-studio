import assert from "node:assert/strict";
import test from "node:test";
import type { AccountInfo, LedgerData, Transaction } from "../src/types";
import { computePosterMetrics } from "../src/exporter/posterAnalytics";
import { POSTER_STYLES, renderAnnualPosterHtml } from "../src/exporter/posterTemplates";
import { setLocale } from "../src/i18n";

function makeTx(
  id: string,
  date: string,
  payee: string,
  narration: string,
  expAccount: string,
  amount: number,
  meta: Record<string, string> = {}
): Transaction {
  return {
    id,
    date,
    flag: "*",
    payee,
    narration,
    tags: [],
    links: [],
    meta,
    postings: [
      { account: expAccount, amount, currency: "CNY", meta: {}, lineNumber: 2 },
      { account: "Assets:Bank", amount: -amount, currency: "CNY", meta: {}, lineNumber: 3 },
    ],
    filePath: "bills/2026/202601.bean",
    startLine: 1,
    endLine: 3,
  };
}

function makeIncomeTx(id: string, date: string, acc: string, amount: number): Transaction {
  return {
    id,
    date,
    flag: "*",
    payee: "Employer",
    narration: "Income",
    tags: [],
    links: [],
    meta: {},
    postings: [
      { account: "Assets:Bank", amount, currency: "CNY", meta: {}, lineNumber: 2 },
      { account: acc, amount: -amount, currency: "CNY", meta: {}, lineNumber: 3 },
    ],
    filePath: "bills/2026/202601.bean",
    startLine: 1,
    endLine: 3,
  };
}

function makeLedger(txs: Transaction[]): LedgerData {
  const accounts = new Map<string, AccountInfo>();
  accounts.set("Expenses:CateringFruits", {
    name: "Expenses:CateringFruits",
    kind: "Expenses",
    openDate: "2025-01-01",
    currencies: ["CNY"],
    displayName: "餐饮水果",
    meta: {},
    filePath: "accounts/expenses.bean",
    lineNumber: 1,
  });
  accounts.set("Expenses:CarCost", {
    name: "Expenses:CarCost",
    kind: "Expenses",
    openDate: "2025-01-01",
    currencies: ["CNY"],
    displayName: "养车护车",
    meta: {},
    filePath: "accounts/expenses.bean",
    lineNumber: 2,
  });
  return {
    config: { id: "family", name: "家庭账本", mainFile: "main.bean" },
    operatingCurrency: "CNY",
    currencies: ["CNY"],
    options: {},
    plugins: [],
    accounts,
    transactions: txs,
    rawTransactions: txs,
    pads: [],
    balances: [],
    balanceChecks: [],
    includedFiles: [],
    errors: [],
    availableYears: [2026],
    availableMonths: ["2026-11", "2026-09", "2026-01"],
    latestDate: "2026-11-26",
    parsedAt: Date.now(),
  };
}

test("computePosterMetrics calculates concentration, brands, peak 3 days, and weekday averages", () => {
  setLocale("zh");
  const txs: Transaction[] = [
    makeIncomeTx("i1", "2026-01-15", "Income:Salary:CLM", 20000),
    makeIncomeTx("i2", "2026-02-01", "Income:Interest:Deposit", 1500),
    makeTx("k1", "2026-01-08", "肯德基(幸福店)", "套餐", "Expenses:CateringFruits:Dining", 40, {
      payTime: "2026-01-08 17:30:00",
    }),
    makeTx("k2", "2026-01-15", "肯德基(幸福店)", "套餐", "Expenses:CateringFruits:Dining", 50, {
      payTime: "2026-01-15 18:10:00",
    }),
    makeTx("k3", "2026-01-22", "肯德基(幸福店)", "套餐", "Expenses:CateringFruits:Dining", 45, {
      payTime: "2026-01-22 23:20:00",
    }),
    makeTx("k4", "2026-01-29", "肯德基(喜悦汇店)", "套餐", "Expenses:CateringFruits:Dining", 35),
    makeTx("g1", "2026-01-10", "盒马", "买菜", "Expenses:CateringFruits:Grocery", 120),
    makeTx("p1", "2026-09-25", "中国石化", "加油", "Expenses:CarCost:Fuel", 500),
    makeTx("p2", "2026-09-26", "中国石化", "加油", "Expenses:CarCost:Fuel", 800),
    makeTx("p3", "2026-09-27", "中国石化", "加油", "Expenses:CarCost:Fuel", 900),
    makeTx("s1", "2026-09-02", "便利店", "水", "Expenses:CateringFruits:Dining", 5),
    makeTx("b1", "2026-11-26", "人保", "车险", "Expenses:CarCost:Fuel", 3000),
    {
      ...makeTx("pad1", "2026-11-27", "", "Padding inserted for Balance", "Expenses:Uncategorized", 999),
      isSynthetic: true,
      syntheticType: "pad",
    },
  ];

  const m = computePosterMetrics(makeLedger(txs), 2026);
  assert.equal(m.totalIncome, 21500);
  assert.equal(m.interestIncome, 1500);
  assert.equal(m.totalExpense, 5495);
  assert.equal(m.txCount, 10);
  assert.ok(m.concentration.topCount >= 1);
  assert.ok(m.concentration.bottomCount >= 1);
  assert.equal(m.spotlightBrand?.name, "肯德基 KFC");
  assert.equal(m.spotlightBrand?.thursdayCount, 4);
  assert.equal(m.spotlightBrand?.topStore, "肯德基(幸福店)");
  assert.equal(m.peak3Days.month, 11);
  assert.equal(m.peak3Days.windowTotal, 3000);
  assert.equal(m.diningCurve.hasSplit, true);
  assert.equal(m.timeMemory.lateNightCount, 1);
  assert.equal(m.timeMemory.latestTx?.time, "23:20");
  assert.equal(m.categories[0].name, "养车护车");
  assert.equal(m.top10PctDays.dailyMask.length, m.daysCovered);
});

test("computePosterMetrics handles empty year gracefully", () => {
  const m = computePosterMetrics(makeLedger([]), 2026);
  assert.equal(m.totalExpense, 0);
  assert.equal(m.txCount, 0);
  assert.equal(m.savingsRate, 0);
  assert.equal(m.spotlightBrand, null);
});

test("all 4 poster styles render self-contained HTML with inline SVG and support privacyMode", () => {
  const txs: Transaction[] = [
    makeIncomeTx("i1", "2026-01-15", "Income:Salary:CLM", 12000),
    makeIncomeTx("i2", "2026-02-01", "Income:Interest:Deposit", 600),
    makeTx("k1", "2026-01-08", "肯德基", "套餐", "Expenses:CateringFruits:Dining", 45),
    makeTx("g1", "2026-01-10", "盒马", "买菜", "Expenses:CateringFruits:Grocery", 120),
    makeTx("f1", "2026-05-02", "中国石化", "加油", "Expenses:CarCost:Fuel", 400),
  ];
  const m = computePosterMetrics(makeLedger(txs), 2026);
  assert.equal(POSTER_STYLES.length, 4);

  for (const style of POSTER_STYLES) {
    const pub = renderAnnualPosterHtml(style.id, m, { privacyMode: false, exportMode: false });
    assert.ok(pub.html.includes("<svg"), `${style.id} should include inline SVG`);
    assert.ok(pub.estimatedHeight > 600, `${style.id} estimatedHeight should be realistic`);
    assert.ok(!pub.html.includes("https://"), `${style.id} should not depend on external CDNs`);

    const priv = renderAnnualPosterHtml(style.id, m, { privacyMode: true, exportMode: true });
    assert.ok(priv.html.includes("**,***.**"), `${style.id} should mask money in privacyMode`);
    assert.ok(!priv.html.includes("12,000.00"), `${style.id} should not leak total income in privacyMode`);
  }
});
