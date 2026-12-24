import test from "node:test";
import assert from "node:assert/strict";
import { resolveLocale, setLocale, bi, biFmt } from "../src/i18n";
import { formatMoney, formatShortMoney } from "../src/ui/format";
import { computeAnalytics } from "../src/analytics/metrics";
import { generateHtmlReport } from "../src/exporter/reportGenerator";
import { computePosterMetrics } from "../src/exporter/posterAnalytics";
import { getPosterStyles, renderAnnualPosterHtml } from "../src/exporter/posterTemplates";
import type { LedgerData } from "../src/types";

function makeEnglishLedger(): LedgerData {
  return {
    config: {
      id: "en-test",
      name: "Family Ledger",
      mainFile: "main.bean",
    },
    operatingCurrency: "USD",
    currencies: ["USD"],
    options: { operating_currency: ["USD"] },
    plugins: [],
    accounts: new Map([
      ["Assets:Bank:Checking", { name: "Assets:Bank:Checking", kind: "Assets", openDate: "2026-01-01", currencies: ["USD"], displayName: "Checking", meta: {}, filePath: "accounts/assets.bean", lineNumber: 1 }],
      ["Income:Salary", { name: "Income:Salary", kind: "Income", openDate: "2026-01-01", currencies: ["USD"], displayName: "Salary", meta: {}, filePath: "accounts/income.bean", lineNumber: 1 }],
      ["Expenses:Food:Dining", { name: "Expenses:Food:Dining", kind: "Expenses", openDate: "2026-01-01", currencies: ["USD"], displayName: "Dining", meta: {}, filePath: "accounts/expenses.bean", lineNumber: 1 }],
      ["Expenses:Food:Grocery", { name: "Expenses:Food:Grocery", kind: "Expenses", openDate: "2026-01-01", currencies: ["USD"], displayName: "Grocery", meta: {}, filePath: "accounts/expenses.bean", lineNumber: 2 }],
      ["Expenses:Travel", { name: "Expenses:Travel", kind: "Expenses", openDate: "2026-01-01", currencies: ["USD"], displayName: "Travel", meta: {}, filePath: "accounts/expenses.bean", lineNumber: 3 }],
    ]),
    transactions: [
      {
        id: "t1",
        date: "2026-01-15",
        flag: "*",
        payee: "Acme Corp",
        narration: "January salary",
        tags: [],
        links: [],
        meta: {},
        postings: [
          { account: "Assets:Bank:Checking", amount: 5000, currency: "USD", meta: {}, lineNumber: 2 },
          { account: "Income:Salary", amount: -5000, currency: "USD", meta: {}, lineNumber: 3 },
        ],
        filePath: "bills/202601.bean",
        startLine: 1,
        endLine: 3,
      },
      {
        id: "t2",
        date: "2026-02-14",
        flag: "*",
        payee: "Starbucks",
        narration: "Latte",
        tags: ["coffee"],
        links: [],
        meta: {},
        postings: [
          { account: "Expenses:Food:Dining", amount: 18.5, currency: "USD", meta: {}, lineNumber: 6 },
          { account: "Assets:Bank:Checking", amount: -18.5, currency: "USD", meta: {}, lineNumber: 7 },
        ],
        filePath: "bills/202602.bean",
        startLine: 5,
        endLine: 7,
      },
      {
        id: "t3",
        date: "2026-03-08",
        flag: "*",
        payee: "Whole Foods",
        narration: "Weekly groceries",
        tags: [],
        links: [],
        meta: {},
        postings: [
          { account: "Expenses:Food:Grocery", amount: 142.3, currency: "USD", meta: {}, lineNumber: 10 },
          { account: "Assets:Bank:Checking", amount: -142.3, currency: "USD", meta: {}, lineNumber: 11 },
        ],
        filePath: "bills/202603.bean",
        startLine: 9,
        endLine: 11,
      },
    ],
    rawTransactions: [],
    pads: [],
    balances: [],
    balanceChecks: [],
    includedFiles: ["main.bean"],
    errors: [],
    availableMonths: ["2026-01", "2026-02", "2026-03"],
    availableYears: [2026],
    latestDate: "2026-03-08",
    parsedAt: Date.now(),
  };
}

test("resolveLocale defaults non-Chinese languages to English", () => {
  assert.equal(resolveLocale("auto", "zh"), "zh");
  assert.equal(resolveLocale("auto", "zh-CN"), "zh");
  assert.equal(resolveLocale("auto", "zh-TW"), "zh");
  assert.equal(resolveLocale("auto", "en"), "en");
  assert.equal(resolveLocale("auto", "en-US"), "en");
  assert.equal(resolveLocale("auto", "ja"), "en");
  assert.equal(resolveLocale("auto", "fr-FR"), "en");
  assert.equal(resolveLocale("auto", "de"), "en");
  assert.equal(resolveLocale("auto", ""), "en");
  assert.equal(resolveLocale("en", "zh-CN"), "en");
  assert.equal(resolveLocale("zh", "en-US"), "zh");
});

test("bi, biFmt and formatShortMoney respect active locale", () => {
  setLocale("en");
  assert.equal(bi("中文", "English"), "English");
  assert.equal(biFmt("共 {n} 笔", "{n} txns", { n: 5 }), "5 txns");
  assert.equal(formatShortMoney(25000, "CNY"), "¥25.0k");
  assert.equal(formatMoney(123.45, "GBP"), "£123.45");
  assert.equal(formatMoney(1000, "JPY"), "¥1,000.00");
  assert.equal(formatMoney(88.5, "HKD"), "HK$88.50");

  setLocale("zh");
  assert.equal(bi("中文", "English"), "中文");
  assert.equal(biFmt("共 {n} 笔", "{n} txns", { n: 5 }), "共 5 笔");
  assert.equal(formatShortMoney(25000, "CNY"), "¥2.50万");

  setLocale("en");
});

test("English HTML report and all 4 poster styles contain no CJK characters", () => {
  setLocale("en");
  const ledger = makeEnglishLedger();
  const snapshot = computeAnalytics(ledger, {
    period: "year",
    selectedYear: 2026,
    selectedMonth: "2026-03",
    expenseGroupDepth: 2,
    balanceGroupDepth: 2,
    uncategorizedAccounts: ["Expenses:Uncategorized"],
    reviewKeywords: ["FIXME", "TODO"],
    accountAliases: {},
    anomalyThreshold: 500,
    anomalyMultiplier: 3,
  });

  const report = generateHtmlReport(ledger, snapshot);
  assert.match(report, /<html lang="en">/);
  assert.doesNotMatch(report, /[\u4e00-\u9fff]/);

  const metrics = computePosterMetrics(ledger, 2026, {});
  const styles = getPosterStyles();
  assert.equal(styles.length, 4);
  for (const style of styles) {
    assert.doesNotMatch(style.name, /[\u4e00-\u9fff]/);
    const rendered = renderAnnualPosterHtml(style.id, metrics, {
      privacyMode: false,
      exportMode: true,
    });
    assert.match(rendered.html, /<html lang="en">/);
    assert.doesNotMatch(rendered.html, /[\u4e00-\u9fff]/);
  }
});

test("Chinese HTML report and poster styles render Chinese", () => {
  setLocale("zh");
  const ledger = makeEnglishLedger();
  const snapshot = computeAnalytics(ledger, {
    period: "year",
    selectedYear: 2026,
    selectedMonth: "2026-03",
    expenseGroupDepth: 2,
    balanceGroupDepth: 2,
    uncategorizedAccounts: ["Expenses:Uncategorized"],
    reviewKeywords: ["FIXME", "TODO"],
    accountAliases: {},
    anomalyThreshold: 500,
    anomalyMultiplier: 3,
  });
  const report = generateHtmlReport(ledger, snapshot);
  assert.match(report, /<html lang="zh-CN">/);
  assert.match(report, /财务报告/);

  const metrics = computePosterMetrics(ledger, 2026, {});
  const rendered = renderAnnualPosterHtml("editorial", metrics, {
    privacyMode: false,
  });
  assert.match(rendered.html, /<html lang="zh-CN">/);
  assert.match(rendered.html, /这一年，钱都去哪了/);

  setLocale("en");
});
