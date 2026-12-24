import test from "node:test";
import assert from "node:assert/strict";
import { setLocale } from "../src/i18n";
import { getDemoLedgerFiles, getStarterLedgerFiles } from "../src/scaffold/ledgerTemplate";
import { parseBeancountFile } from "../src/parser/beancountParser";

const CJK = /[\u3400-\u9fff\uff00-\uffef]/;

for (const period of ["monthly", "yearly", "single"] as const) {
  test(`English demo & starter ledgers (${period}) contain no CJK and no :CN: prefix`, () => {
    setLocale("en");
    try {
      const sets = [
        getDemoLedgerFiles({ year: "2026", currency: "USD", period }),
        getStarterLedgerFiles({ year: "2026", currency: "USD", period }),
      ];
      for (const files of sets) {
        for (const [path, content] of Object.entries(files)) {
          assert.equal(CJK.test(content), false, `CJK found in ${path}: ${content.match(CJK)?.[0]}`);
          assert.equal(content.includes("Assets:Bank:CN:"), false, `Hardcoded :CN: prefix found in ${path}`);
        }
      }
    } finally {
      setLocale("en");
    }
  });
}

test("Starter import rule files follow UI language", () => {
  try {
    setLocale("en");
    const enFiles = getStarterLedgerFiles({ year: "2026", currency: "USD", period: "monthly" });
    assert.ok("imports/rules/custom.yaml" in enFiles);
    assert.ok(!("imports/rules/alipay.yaml" in enFiles));
    assert.ok(!("imports/rules/wechat.yaml" in enFiles));

    setLocale("zh");
    const zhFiles = getStarterLedgerFiles({ year: "2026", currency: "CNY", period: "monthly" });
    assert.ok("imports/rules/alipay.yaml" in zhFiles);
    assert.ok("imports/rules/wechat.yaml" in zhFiles);
    assert.ok(!("imports/rules/custom.yaml" in zhFiles));
  } finally {
    setLocale("en");
  }
});

test("Chinese demo ledger keeps Chinese narrations", () => {
  setLocale("zh");
  try {
    const files = getDemoLedgerFiles({ year: "2026", currency: "CNY", period: "single" });
    assert.match(files["main.bean"], /示例账本/);
    assert.match(files["main.bean"], /工资/);
  } finally {
    setLocale("en");
  }
});

test("English demo ledger parses the same number of transactions as Chinese", async () => {
  const count = async (locale: "en" | "zh") => {
    setLocale(locale);
    const files = getDemoLedgerFiles({ year: "2026", currency: "CNY", period: "single" });
    const parsed = await parseBeancountFile("main.bean", async (p: string) => files[p] ?? null);
    return parsed.transactions.length;
  };
  try {
    assert.equal(await count("en"), await count("zh"));
  } finally {
    setLocale("en");
  }
});

test("default currency follows the UI language (USD for English, CNY for Chinese)", () => {
  try {
    setLocale("en");
    assert.match(getStarterLedgerFiles({ year: "2026" })["main.bean"], /operating_currency" "USD"/);
    setLocale("zh");
    assert.match(getStarterLedgerFiles({ year: "2026" })["main.bean"], /operating_currency" "CNY"/);
  } finally {
    setLocale("en");
  }
});
