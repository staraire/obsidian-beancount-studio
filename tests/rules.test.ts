import test from "node:test";
import assert from "node:assert/strict";
import {
  appendDegRuleToYaml,
  buildRuleFileYaml,
  getRuleTemplatePresets,
  matchBestRuleFile,
  parseDegYaml,
  removeDegRuleFromYaml,
  updateDegRuleInYaml,
} from "../src/importer/degRules";
import { applyColumnMappingHints, buildImportPreview } from "../src/importer/csvImporter";

test("parseDegYaml parses metadata, matchHeaders list, columnMapping, and custom provider", () => {
  const yaml = [
    "defaultMinusAccount: Assets:Bank:CMB:Checking",
    "defaultPlusAccount: Expenses:Uncategorized",
    "defaultCurrency: CNY",
    "matchHeaders:",
    "  - 交易日期",
    "  - 交易金额",
    "  - 联机余额",
    'matchFilename: "cmb|招商|招行"',
    "columnMapping:",
    '  date: "交易日期"',
    '  payee: "交易对方"',
    '  narration: "交易摘要"',
    '  amount: "交易金额"',
    "cmb:",
    "  rules:",
    "    - type: 收入",
    "      targetAccount: Income:Salary",
  ].join("\n");

  const parsed = parseDegYaml(yaml);
  assert.equal(parsed.provider, "cmb");
  assert.deepEqual(parsed.matchHeaders, ["交易日期", "交易金额", "联机余额"]);
  assert.equal(parsed.matchFilename, "cmb|招商|招行");
  assert.deepEqual(parsed.columnMapping, {
    date: "交易日期",
    payee: "交易对方",
    narration: "交易摘要",
    amount: "交易金额",
  });
  assert.equal(parsed.rules.length, 1);
  assert.equal(parsed.rules[0].targetAccount, "Income:Salary");

  // Appending / updating / removing keeps metadata intact
  const appended = appendDegRuleToYaml(yaml, {
    peer: "Starbucks",
    targetAccount: "Expenses:Food",
  });
  const parsed2 = parseDegYaml(appended);
  assert.equal(parsed2.rules.length, 2);
  assert.deepEqual(parsed2.matchHeaders, ["交易日期", "交易金额", "联机余额"]);

  const updated = updateDegRuleInYaml(appended, 1, {
    peer: "Starbucks",
    targetAccount: "Expenses:Food:Coffee",
  });
  assert.equal(parseDegYaml(updated).rules[1].targetAccount, "Expenses:Food:Coffee");

  const removed = removeDegRuleFromYaml(updated, 1);
  assert.equal(parseDegYaml(removed).rules.length, 1);
});

test("buildRuleFileYaml round-trips cleanly through parseDegYaml", () => {
  const presets = getRuleTemplatePresets();
  const chase = presets.find((p) => p.id === "chase");
  assert.ok(chase);

  const yaml = buildRuleFileYaml({
    provider: "chase",
    defaultMinusAccount: "Liabilities:CreditCard:Chase",
    defaultPlusAccount: "Expenses:Uncategorized",
    defaultCurrency: "USD",
    title: "MY_LEDGER",
    matchHeaders: chase.matchHeaders,
    matchFilename: chase.matchFilename,
    columnMapping: {
      date: "Transaction Date",
      narration: "Description",
      amount: "Amount",
      category: "Category",
    },
    rules: chase.sampleRules,
  });

  const parsed = parseDegYaml(yaml);
  assert.equal(parsed.provider, "chase");
  assert.equal(parsed.defaultMinusAccount, "Liabilities:CreditCard:Chase");
  assert.deepEqual(parsed.matchHeaders, chase.matchHeaders);
  assert.equal(parsed.matchFilename, "chase");
  assert.equal(parsed.columnMapping?.date, "Transaction Date");
  assert.equal(parsed.rules.length, chase.sampleRules.length);
});

test("matchBestRuleFile respects priority: headers > preset > filename > none", () => {
  const candidates = [
    {
      path: "imports/rules/cmb.yaml",
      config: parseDegYaml(
        buildRuleFileYaml({
          provider: "cmb",
          defaultMinusAccount: "Assets:Bank:CMB",
          defaultPlusAccount: "Expenses:Uncategorized",
          defaultCurrency: "CNY",
          matchHeaders: ["交易日期", "交易金额", "联机余额"],
          matchFilename: "cmb|招商",
        })
      ),
    },
    {
      path: "imports/rules/alipay.yaml",
      config: parseDegYaml(
        buildRuleFileYaml({
          provider: "alipay",
          defaultMinusAccount: "Assets:Wallet:Digital",
          defaultPlusAccount: "Expenses:Uncategorized",
          defaultCurrency: "CNY",
        })
      ),
    },
    {
      path: "imports/rules/chase.yaml",
      config: parseDegYaml(
        buildRuleFileYaml({
          provider: "chase",
          defaultMinusAccount: "Liabilities:CreditCard:Chase",
          defaultPlusAccount: "Expenses:Uncategorized",
          defaultCurrency: "USD",
          matchHeaders: ["Transaction Date", "Post Date", "Description"],
          matchFilename: "chase",
        })
      ),
    },
  ];

  // Header match wins even if filename looks unrelated
  const byHeader = matchBestRuleFile(candidates, {
    fileName: "export_202603.csv",
    headers: ["交易日期", "交易时间", "交易金额", "联机余额", "交易摘要"],
    detectedPreset: "custom",
  });
  assert.equal(byHeader?.path, "imports/rules/cmb.yaml");
  assert.equal(byHeader?.reason, "headers");

  // Built-in preset match
  const byPreset = matchBestRuleFile(candidates, {
    fileName: "bill.csv",
    headers: ["交易时间", "商品说明", "收/付款方式"],
    detectedPreset: "alipay",
  });
  assert.equal(byPreset?.path, "imports/rules/alipay.yaml");
  assert.equal(byPreset?.reason, "preset");

  // Filename match fallback
  const byFilename = matchBestRuleFile(candidates, {
    fileName: "Chase_2026_03.csv",
    headers: ["ColA", "ColB"],
    detectedPreset: "custom",
  });
  assert.equal(byFilename?.path, "imports/rules/chase.yaml");
  assert.equal(byFilename?.reason, "filename");

  // No match returns null
  const none = matchBestRuleFile(candidates, {
    fileName: "mystery_statement.csv",
    headers: ["Foo", "Bar", "Baz"],
    detectedPreset: "custom",
  });
  assert.equal(none, null);
});

test("applyColumnMappingHints overrides column indices by header name", () => {
  const headers = ["Post Date", "Merchant", "Memo", "Total", "Type"];
  const base = {
    dateCol: -1,
    payeeCol: -1,
    narrationCol: -1,
    amountCol: -1,
    directionCol: -1,
    methodCol: -1,
    orderIdCol: -1,
    categoryCol: -1,
    statusCol: -1,
  };
  const mapped = applyColumnMappingHints(headers, base, {
    date: "Post Date",
    payee: "Merchant",
    narration: "Memo",
    amount: "Total",
    category: "Type",
  });
  assert.equal(mapped.dateCol, 0);
  assert.equal(mapped.payeeCol, 1);
  assert.equal(mapped.narrationCol, 2);
  assert.equal(mapped.amountCol, 3);
  assert.equal(mapped.categoryCol, 4);
  assert.equal(mapped.orderIdCol, -1);
});

test("buildImportPreview supports US/EU/compact dates, multi-currency symbols, parentheses negatives, and English directions", () => {
  const mapping = {
    dateCol: 0,
    payeeCol: 1,
    narrationCol: 2,
    amountCol: 3,
    directionCol: 4,
    methodCol: -1,
    orderIdCol: -1,
    categoryCol: -1,
    statusCol: -1,
  };
  const dataRows = [
    ["03/15/2026", "Whole Foods", "Groceries", "($45.20)", "Sale"],
    ["15/03/2026", "London Cafe", "Latte", "£6.50", "Purchase"],
    ["20260316", "Berlin Shop", "Refund", "€12.00", "Return"],
    ["2026-03-17", "Acme Corp", "Payroll", "HK$12,500.00", "Deposit"],
  ];
  const rows = buildImportPreview(dataRows, mapping, {
    currency: "USD",
    defaultPaymentAccount: "Assets:Bank:Checking",
    defaultExpenseAccount: "Expenses:Uncategorized",
    defaultIncomeAccount: "Income:Other",
    categoryRules: [],
    accountMaps: [],
    existingTransactions: [],
  });
  assert.equal(rows.length, 4);
  assert.equal(rows[0].date, "2026-03-15");
  assert.equal(rows[0].rawAmount, 45.2);
  assert.equal(rows[0].direction, "expense");
  assert.equal(rows[1].date, "2026-03-15");
  assert.equal(rows[1].rawAmount, 6.5);
  assert.equal(rows[1].direction, "expense");
  assert.equal(rows[2].date, "2026-03-16");
  assert.equal(rows[2].rawAmount, 12);
  assert.equal(rows[2].direction, "refund");
  assert.equal(rows[3].date, "2026-03-17");
  assert.equal(rows[3].rawAmount, 12500);
  assert.equal(rows[3].direction, "income");
});
