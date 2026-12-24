import test from "node:test";
import assert from "node:assert/strict";
import { sliceOrAggregateTrend } from "../src/ui/components/chartHelpers";
import type { MonthlyPoint } from "../src/analytics/metrics";

function makePoints(count: number, startYear = 2023): MonthlyPoint[] {
  const out: MonthlyPoint[] = [];
  let y = startYear;
  let m = 1;
  for (let i = 0; i < count; i++) {
    const month = `${y}-${String(m).padStart(2, "0")}`;
    out.push({ month, income: 1000, expense: 400, net: 600 });
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

test("sliceOrAggregateTrend handles empty array", () => {
  for (const mode of ["12m", "24m", "yearly", "all"] as const) {
    const res = sliceOrAggregateTrend([], mode);
    assert.deepEqual(res.labels, []);
    assert.deepEqual(res.income, []);
    assert.deepEqual(res.expense, []);
    assert.deepEqual(res.net, []);
    assert.equal(res.isYearly, mode === "yearly");
  }
});

test("sliceOrAggregateTrend slices 12m, 24m, and all correctly", () => {
  const pts = makePoints(36, 2024);
  const r12 = sliceOrAggregateTrend(pts, "12m");
  assert.equal(r12.labels.length, 12);
  assert.equal(r12.labels[0], "2026-01");
  assert.equal(r12.labels[11], "2026-12");
  assert.equal(r12.isYearly, false);

  const r24 = sliceOrAggregateTrend(pts, "24m");
  assert.equal(r24.labels.length, 24);
  assert.equal(r24.labels[0], "2025-01");
  assert.equal(r24.labels[23], "2026-12");

  const rAll = sliceOrAggregateTrend(pts, "all");
  assert.equal(rAll.labels.length, 36);
  assert.equal(rAll.labels[0], "2024-01");
  assert.equal(rAll.labels[35], "2026-12");
});

test("sliceOrAggregateTrend aggregates yearly sums cleanly", () => {
  const pts = makePoints(25, 2024);
  const res = sliceOrAggregateTrend(pts, "yearly");
  assert.equal(res.isYearly, true);
  assert.deepEqual(res.labels, ["2024", "2025", "2026"]);
  assert.deepEqual(res.income, [12000, 12000, 1000]);
  assert.deepEqual(res.expense, [4800, 4800, 400]);
  assert.deepEqual(res.net, [7200, 7200, 600]);
});

test("sliceOrAggregateTrend anchors 12m/24m to anchorMonth when future amortized months exist", () => {
  // 2025-01 .. 2027-10 (34 months)
  const pts = makePoints(34, 2025);
  const r12 = sliceOrAggregateTrend(pts, "12m", "2026-09");
  assert.equal(r12.labels.length, 12);
  assert.equal(r12.labels[0], "2025-10");
  assert.equal(r12.labels[11], "2026-09");

  const r24 = sliceOrAggregateTrend(pts, "24m", "2026-09");
  assert.equal(r24.labels.length, 21);
  assert.equal(r24.labels[0], "2025-01");
  assert.equal(r24.labels[20], "2026-09");

  const rAll = sliceOrAggregateTrend(pts, "all", "2026-09");
  assert.equal(rAll.labels.length, 34);
  assert.equal(rAll.labels[33], "2027-10");
});
