import test from "node:test";
import assert from "node:assert/strict";
import {
  FAVA_DASHBOARDS_DIRECTIVE,
  generateFavaDashboardsYaml,
  toggleFavaDashboardDirectiveInMainBean,
} from "../src/scaffold/favaDashboardTemplate";

test("toggleFavaDashboardDirectiveInMainBean inserts, disables, and re-enables cleanly", () => {
  const base = 'option "title" "Demo"\noption "operating_currency" "USD"\n\ninclude "accounts/accounts.bean"\n';

  // Enable inserts after last option
  const r1 = toggleFavaDashboardDirectiveInMainBean(base, true);
  assert.equal(r1.changed, true);
  assert.ok(r1.content.includes(FAVA_DASHBOARDS_DIRECTIVE));
  assert.ok(
    r1.content.indexOf('option "operating_currency"') <
      r1.content.indexOf(FAVA_DASHBOARDS_DIRECTIVE)
  );
  assert.ok(
    r1.content.indexOf(FAVA_DASHBOARDS_DIRECTIVE) <
      r1.content.indexOf('include "accounts/accounts.bean"')
  );

  // Idempotent enable
  const r2 = toggleFavaDashboardDirectiveInMainBean(r1.content, true);
  assert.equal(r2.changed, false);

  // Disable comments out
  const r3 = toggleFavaDashboardDirectiveInMainBean(r1.content, false);
  assert.equal(r3.changed, true);
  assert.ok(r3.content.includes(`; ${FAVA_DASHBOARDS_DIRECTIVE}`));

  // Re-enable uncomments
  const r4 = toggleFavaDashboardDirectiveInMainBean(r3.content, true);
  assert.equal(r4.changed, true);
  assert.ok(!r4.content.includes(`; ${FAVA_DASHBOARDS_DIRECTIVE}`));
  assert.ok(r4.content.includes(FAVA_DASHBOARDS_DIRECTIVE));
});

test("toggleFavaDashboardDirectiveInMainBean preserves CRLF", () => {
  const base = 'option "title" "Demo"\r\ninclude "accounts.bean"\r\n';
  const r = toggleFavaDashboardDirectiveInMainBean(base, true);
  assert.equal(r.changed, true);
  assert.ok(r.content.includes("\r\n"));
  assert.ok(!/(?<!\r)\n/.test(r.content));
});

test("generateFavaDashboardsYaml generates localized zh and en dashboards", () => {
  const zh = generateFavaDashboardsYaml({ currency: "CNY", locale: "zh" });
  assert.ok(zh.includes("name: 总览"));
  assert.ok(zh.includes("name: 资产负债"));
  assert.ok(zh.includes("月度收支趋势"));
  assert.ok(zh.includes("¥"));

  const en = generateFavaDashboardsYaml({ currency: "USD", locale: "en" });
  assert.ok(en.includes("name: Overview"));
  assert.ok(en.includes("name: Balance Sheet"));
  assert.ok(en.includes("Monthly Cash Flow"));
  assert.ok(en.includes("$"));
});
