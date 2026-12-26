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

function assertCleanHtml(html: string, label: string) {
  // Strip base64 WebP payloads before substring checks (random base64 can contain "NaN")
  const stripped = html.replace(/data:image\/webp;base64,[A-Za-z0-9+/=]+/g, "data:image/webp;base64,__IMG__");
  assert.ok(!stripped.includes("NaN"), `${label}: contains NaN`);
  assert.ok(!stripped.includes("Infinity"), `${label}: contains Infinity`);
  assert.ok(!stripped.includes("undefined"), `${label}: contains undefined`);
  assert.ok(!/https?:\/\//i.test(stripped), `${label}: contains external URL`);
}

test("journal poster (bento) handles all edge cases, locales, currencies, and strict privacy", () => {
  const styles = POSTER_STYLES.find((s) => s.id === "bento");
  assert.ok(styles, "bento styleId must be preserved");
  assert.ok(styles.previewColors.includes("#F8F1E3"));

  // 1. Empty ledger
  setLocale("zh");
  const emptyM = computePosterMetrics(makeLedger([]), 2026);
  const emptyRes = renderAnnualPosterHtml("bento", emptyM, { privacyMode: false, exportMode: true });
  assertCleanHtml(emptyRes.html, "empty ledger");
  assert.ok(emptyRes.html.includes("岁月手账"));
  assert.ok(emptyRes.html.includes("data:image/webp;base64,"), "must embed offline WebP data URIs");

  // 2. Income-only
  const incOnlyM = computePosterMetrics(
    makeLedger([makeIncomeTx("i1", "2026-03-01", "Income:Salary", 50000)]),
    2026
  );
  const incOnlyRes = renderAnnualPosterHtml("bento", incOnlyM, { privacyMode: false, exportMode: true });
  assertCleanHtml(incOnlyRes.html, "income-only");
  assert.ok(incOnlyRes.html.includes("50,000.00"));

  // 3. Expense-only (zero income -> savingsRate displayed as em dash, no crash)
  const expOnlyM = computePosterMetrics(
    makeLedger([makeTx("e1", "2026-04-02", "Cafe", "Latte", "Expenses:Coffee", 28)]),
    2026
  );
  const expOnlyRes = renderAnnualPosterHtml("bento", expOnlyM, { privacyMode: false, exportMode: true });
  assertCleanHtml(expOnlyRes.html, "expense-only");
  assert.ok(expOnlyRes.html.includes("—"));

  // 4. Negative savings
  const negM = computePosterMetrics(
    makeLedger([
      makeIncomeTx("i1", "2026-01-01", "Income:Salary", 10000),
      makeTx("e1", "2026-02-01", "Rent", "Rent", "Expenses:Rent", 15000),
    ]),
    2026
  );
  const negRes = renderAnnualPosterHtml("bento", negM, { privacyMode: false, exportMode: true });
  assertCleanHtml(negRes.html, "negative savings");
  assert.ok(negRes.html.includes("-50.0%"), "negative savings rate must stay negative");
  assert.ok(negRes.html.includes("有些年份用来积累"), "negative savings should use gentle copy");

  // 5. Partial current year vs full year
  const partialM = computePosterMetrics(
    makeLedger([makeTx("e1", "2026-05-10", "Shop", "Meal", "Expenses:Food", 88)]),
    2026
  );
  partialM.endDate = "2026-05-10";
  const partialRes = renderAnnualPosterHtml("bento", partialM, { privacyMode: false, exportMode: true });
  assertCleanHtml(partialRes.html, "partial year");
  assert.ok(partialRes.html.includes("未到日期"), "partial year heatmap should mark upcoming dates");

  // 6. Leap year 2024 (366 days)
  const leapLedger = makeLedger([
    makeTx("l1", "2024-02-29", "Cafe", "Coffee", "Expenses:Coffee", 32),
    makeTx("l2", "2024-12-31", "Store", "Food", "Expenses:Food", 120),
  ]);
  const leapM = computePosterMetrics(leapLedger, 2024);
  assert.equal(leapM.daysCovered, 366);
  const leapRes = renderAnnualPosterHtml("bento", leapM, { privacyMode: false, exportMode: true });
  assertCleanHtml(leapRes.html, "leap year 2024");
  assert.ok(leapRes.html.includes('data-d="2024-02-29"'), "leap day Feb 29 must be rendered in heatmap");

  // 7. Ultra-long category name & large amounts & HTML escaping
  const longLedger = makeLedger([
    makeIncomeTx("i1", "2026-01-01", "Income:Salary", 9876543.21),
    makeTx(
      "e1",
      "2026-01-15",
      "Vendor <script>alert(1)</script>",
      "Big",
      "Expenses:SuperUltraLongCategoryNameForOverflowTestingPurpose",
      1234567.89
    ),
  ]);
  const longM = computePosterMetrics(longLedger, 2026);
  const longRes = renderAnnualPosterHtml("bento", longM, { privacyMode: false, exportMode: true });
  assertCleanHtml(longRes.html, "ultra-long & large amounts");
  assert.ok(!longRes.html.includes("<script>alert(1)</script>"), "must escape HTML");

  // 8. Different currencies (USD, EUR)
  const usdLedger = makeLedger([
    makeIncomeTx("i1", "2026-01-01", "Income:Salary", 6000),
    makeTx("e1", "2026-01-05", "Roaster", "Coffee", "Expenses:Coffee", 15),
  ]);
  usdLedger.operatingCurrency = "USD";
  const usdM = computePosterMetrics(usdLedger, 2026);
  usdM.currency = "USD";
  const usdRes = renderAnnualPosterHtml("bento", usdM, { privacyMode: false, exportMode: true });
  assertCleanHtml(usdRes.html, "USD currency");
  assert.ok(usdRes.html.includes("$"));

  // 9. English locale mode
  setLocale("en");
  const enM = computePosterMetrics(
    makeLedger([
      makeIncomeTx("i1", "2026-01-01", "Income:Salary", 80000),
      makeTx("e1", "2026-01-05", "Cafe", "Latte", "Expenses:Coffee", 18),
      makeTx("e2", "2026-02-05", "Cafe", "Latte", "Expenses:Coffee", 18),
      makeTx("e3", "2026-03-05", "Landlord", "Rent", "Expenses:Rent", 2200),
    ]),
    2026
  );
  const enRes = renderAnnualPosterHtml("bento", enM, { privacyMode: false, exportMode: true });
  assertCleanHtml(enRes.html, "English locale");
  assert.ok(enRes.html.includes("A Year in Little Moments"));
  assert.ok(enRes.html.includes("2 coffee entries"));
  assert.ok(!/岁月手账/.test(enRes.html), "EN mode should not contain Chinese poster title");

  // 10. Strict privacy mode (no raw amounts, no SVG data-d or amount leaks)
  setLocale("zh");
  const privRes = renderAnnualPosterHtml("bento", enM, { privacyMode: true, exportMode: true });
  assertCleanHtml(privRes.html, "privacy mode");
  assert.ok(privRes.html.includes("**,***.**"));
  assert.ok(!privRes.html.includes("80,000.00"));
  assert.ok(!privRes.html.includes("2,200.00"));
  assert.ok(!privRes.html.includes("data-d="), "privacy mode must omit per-day date attributes");

  // Reset locale back to zh
  setLocale("zh");
});
