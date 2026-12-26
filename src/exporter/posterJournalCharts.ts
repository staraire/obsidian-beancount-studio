import type { PosterMetrics } from "./posterAnalytics";
import type { MoneyFormatter } from "./posterJournalCopy";
import { bi, isZh } from "../i18n";

const finite = (n: number) => (Number.isFinite(n) ? n : 0);
const clamp01 = (n: number) => Math.min(1, Math.max(0, finite(n)));

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function isoDate(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * Full-year calendar heatmap (365/366 days, leap-year safe).
 * Distinguishes:
 * - future/uncovered days (date > m.endDate)
 * - covered zero-spend days
 * - 4 warm watercolor intensity levels from honey-cream to caramel brown
 *
 * Strictly hides raw amounts and tooltip leaks in privacyMode.
 */
export function renderYearHeatmapSvg(m: PosterMetrics, privacyMode: boolean): string {
  const year = m.year;
  const totalDays = isLeapYear(year) ? 366 : 365;
  const dailyMap = new Map<string, number>();
  for (const pt of m.dailySeries) {
    dailyMap.set(pt.date, pt.amount);
  }

  const positiveAmounts = m.dailySeries
    .map((pt) => pt.amount)
    .filter((v) => v > 0)
    .sort((a, b) => a - b);

  // Quantile thresholds for organic visual spread even when rent dominates peak
  const q = (p: number) => {
    if (!positiveAmounts.length) return 0;
    const idx = Math.min(
      positiveAmounts.length - 1,
      Math.max(0, Math.floor(p * (positiveAmounts.length - 1)))
    );
    return positiveAmounts[idx];
  };
  const t1 = q(0.25);
  const t2 = q(0.55);
  const t3 = q(0.82);

  const levelColor = (amt: number, covered: boolean): string => {
    if (!covered) return "none";
    if (amt <= 0) return "#EFE4D1";
    if (amt <= t1) return "#E6C99E";
    if (amt <= t2) return "#D6A169";
    if (amt <= t3) return "#BE7D4B";
    return "#8E5231";
  };

  const jan1 = new Date(Date.UTC(year, 0, 1));
  const startOffset = (jan1.getUTCDay() + 6) % 7; // 0 = Mon .. 6 = Sun
  const totalCols = Math.ceil((startOffset + totalDays) / 7);

  const cell = 6.2;
  const gap = 1.4;
  const step = cell + gap;
  const leftPad = 18;
  const topPad = 18;
  const width = Math.ceil(leftPad + totalCols * step + 4);
  const height = Math.ceil(topPad + 7 * step + 20);

  const monthStarts: Array<{ col: number; label: string }> = [];
  let prevMonth = -1;
  const rects: string[] = [];

  for (let i = 0; i < totalDays; i++) {
    const dt = new Date(Date.UTC(year, 0, 1 + i));
    const mo = dt.getUTCMonth() + 1;
    const da = dt.getUTCDate();
    const dateStr = isoDate(year, mo, da);
    const slot = startOffset + i;
    const col = Math.floor(slot / 7);
    const row = slot % 7;

    if (mo !== prevMonth) {
      prevMonth = mo;
      // Avoid cramming labels too tightly
      const label = isZh() ? `${mo}` : ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"][mo - 1];
      monthStarts.push({ col, label });
    }

    const covered = dateStr <= m.endDate;
    const amt = dailyMap.get(dateStr) || 0;
    const x = +(leftPad + col * step).toFixed(2);
    const y = +(topPad + row * step).toFixed(2);
    const fill = levelColor(amt, covered);

    if (!covered) {
      rects.push(
        `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="1.4" fill="none" stroke="#DFCFB7" stroke-width="0.6" stroke-dasharray="1.5 1.2" opacity="0.75"/>`
      );
    } else {
      const dataAttr = privacyMode ? "" : ` data-d="${esc(dateStr)}"`;
      rects.push(
        `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="1.4" fill="${fill}"${dataAttr}/>`
      );
    }
  }

  const weekdayTicks = isZh()
    ? [
        { row: 0, text: "一" },
        { row: 2, text: "三" },
        { row: 4, text: "五" },
        { row: 6, text: "日" },
      ]
    : [
        { row: 0, text: "M" },
        { row: 2, text: "W" },
        { row: 4, text: "F" },
        { row: 6, text: "S" },
      ];

  const wdSvg = weekdayTicks
    .map(
      (t) =>
        `<text x="11" y="${+(topPad + t.row * step + cell * 0.82).toFixed(2)}" text-anchor="end" font-size="6.8" fill="#88715C" font-family="sans-serif">${t.text}</text>`
    )
    .join("");

  const moSvg = monthStarts
    .map(
      (ms) =>
        `<text x="${+(leftPad + ms.col * step + cell * 0.5).toFixed(2)}" y="11" text-anchor="middle" font-size="7" fill="#88715C" font-family="sans-serif">${esc(ms.label)}</text>`
    )
    .join("");

  // Legend at bottom right
  const legY = +(topPad + 7 * step + 7).toFixed(2);
  const legColors = ["#EFE4D1", "#E6C99E", "#D6A169", "#BE7D4B", "#8E5231"];
  const legXStart = width - 4 - legColors.length * 9 - 26;
  const legendSvg = [
    `<text x="${legXStart - 4}" y="${legY + 5.5}" text-anchor="end" font-size="6.8" fill="#88715C">${bi("少", "Less")}</text>`,
    ...legColors.map(
      (c, i) =>
        `<rect x="${legXStart + i * 9}" y="${legY}" width="6.5" height="6.5" rx="1.4" fill="${c}"/>`
    ),
    `<text x="${legXStart + legColors.length * 9 + 2}" y="${legY + 5.5}" text-anchor="start" font-size="6.8" fill="#88715C">${bi("多", "More")}</text>`,
  ].join("");

  const futureNote =
    m.endDate < `${year}-12-31`
      ? `<rect x="${leftPad}" y="${legY}" width="6.5" height="6.5" rx="1.4" fill="none" stroke="#DFCFB7" stroke-width="0.7" stroke-dasharray="1.5 1.2"/><text x="${leftPad + 10}" y="${legY + 5.5}" font-size="6.8" fill="#88715C">${bi("未到日期", "Upcoming")}</text>`
      : "";

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" style="display:block;overflow:visible" role="img" aria-label="${esc(bi(`${year}年度消费日历`, `${year} spending calendar`))}">${moSvg}${wdSvg}${rects.join("")}${futureNote}${legendSvg}</svg>`;
}

/**
 * Smooth 12-month spending curve with watercolor area fill and peak/low active markers.
 * Uses unique SVG gradient ID (`bcs-jrnl-trend-fill-${year}`).
 */
export function renderMonthlyTrendSvg(
  m: PosterMetrics,
  money: MoneyFormatter,
  privacyMode: boolean
): string {
  const width = 420;
  const height = 162;
  const padL = 22;
  const padR = 22;
  const padT = 28;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const baseY = padT + plotH;

  const series = m.monthly.map((x) => finite(x.expense));
  const maxVal = Math.max(...series, 0);
  const ceiling = maxVal > 0 ? maxVal * 1.16 : 1;

  const pts = series.map((val, idx) => ({
    month: idx + 1,
    val,
    x: padL + (plotW * idx) / 11,
    y: maxVal > 0 ? baseY - (val / ceiling) * plotH : baseY,
  }));

  // Smooth cubic bezier path using midpoint tangents
  const buildSmoothPath = (points: typeof pts): string => {
    if (!points.length) return "";
    let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const cx = (p0.x + p1.x) / 2;
      d += ` C ${cx.toFixed(1)} ${p0.y.toFixed(1)}, ${cx.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    return d;
  };

  const linePath = buildSmoothPath(pts);
  const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${baseY.toFixed(1)} L ${pts[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`;

  const gradId = `bcs-jrnl-trend-fill-${m.year}`;
  const defs = `<defs><linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#BC684B" stop-opacity="0.28"/><stop offset="100%" stop-color="#F8F1E3" stop-opacity="0.02"/></linearGradient></defs>`;

  // Subtle horizontal guides
  const guides = [0, 0.5, 1]
    .map((f) => {
      const y = (baseY - f * plotH).toFixed(1);
      return `<line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="#DFCFB7" stroke-width="0.9" stroke-dasharray="${f === 0 ? "none" : "3 4"}"/>`;
    })
    .join("");

  const activePts = pts.filter((p) => p.val > 0);
  const peakPt = activePts.length ? activePts.reduce((a, b) => (b.val > a.val ? b : a)) : null;
  const lowPt =
    activePts.length > 1
      ? activePts.reduce((a, b) => (b.val < a.val ? b : a))
      : null;

  const dots = pts
    .map((p) => {
      const isPeak = peakPt && p.month === peakPt.month;
      const isLow = lowPt && p.month === lowPt.month;
      if (isPeak) {
        return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5" fill="#FFF9EF" stroke="#BC684B" stroke-width="2.2"/>`;
      }
      if (isLow) {
        return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="#FFF9EF" stroke="#829074" stroke-width="2"/>`;
      }
      if (p.val > 0) {
        return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.6" fill="#A56B42"/>`;
      }
      return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2" fill="#DFCFB7"/>`;
    })
    .join("");

  const labels = pts
    .map((p) => {
      const moText = isZh() ? `${p.month}月` : ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"][p.month - 1];
      return `<text x="${p.x.toFixed(1)}" y="${(baseY + 18).toFixed(1)}" text-anchor="middle" font-size="10.5" fill="#88715C">${esc(moText)}</text>`;
    })
    .join("");

  const callouts: string[] = [];
  if (peakPt) {
    const anchor = peakPt.month <= 2 ? "start" : peakPt.month >= 11 ? "end" : "middle";
    const text = privacyMode
      ? bi(`最高 ${peakPt.month}月`, `Peak M${peakPt.month}`)
      : `${money(peakPt.val)}`;
    callouts.push(
      `<text x="${peakPt.x.toFixed(1)}" y="${Math.max(12, peakPt.y - 11).toFixed(1)}" text-anchor="${anchor}" font-size="10" font-weight="600" fill="#BC684B">${esc(text)}</text>`
    );
  }
  if (lowPt) {
    const anchor = lowPt.month <= 2 ? "start" : lowPt.month >= 11 ? "end" : "middle";
    const text = privacyMode
      ? bi(`最低 ${lowPt.month}月`, `Low M${lowPt.month}`)
      : `${money(lowPt.val)}`;
    const yOff = lowPt.y > baseY - 20 ? -11 : 17;
    callouts.push(
      `<text x="${lowPt.x.toFixed(1)}" y="${Math.max(12, lowPt.y + yOff).toFixed(1)}" text-anchor="${anchor}" font-size="9.5" fill="#69795A">${esc(text)}</text>`
    );
  }

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" style="display:block" role="img" aria-label="${esc(bi("十二个月消费趋势", "12-month spending trend"))}">${defs}${guides}<path d="${areaPath}" fill="url(#${gradId})"/><path d="${linePath}" fill="none" stroke="#BC684B" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>${dots}${callouts.join("")}${labels}</svg>`;
}

/**
 * Soft organic circular ring surrounding the growth/savings jar illustration.
 * Clamps the visual arc to [0, 1] while keeping negative/over-range percentages accurate in text.
 */
export function renderSavingsRingSvg(
  savingsRate: number,
  hasIncome: boolean,
  year: number
): string {
  const size = 216;
  const cx = size / 2;
  const cy = size / 2;
  const r = 98;
  const strokeColor = !hasIncome
    ? "#DFCFB7"
    : savingsRate >= 0
      ? "#829074"
      : "#BC684B";
  const visualRatio = hasIncome ? clamp01(savingsRate) : 0;
  const dash = `${(visualRatio * 100).toFixed(2)} 100`;
  const gradId = `bcs-jrnl-ring-bg-${year}`;

  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" style="display:block" aria-hidden="true">
    <defs>
      <radialGradient id="${gradId}" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#FFF9EF" stop-opacity="0.92"/>
        <stop offset="72%" stop-color="#F5E7CE" stop-opacity="0.52"/>
        <stop offset="100%" stop-color="#F8F1E3" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <circle cx="${cx}" cy="${cy}" r="${r + 8}" fill="url(#${gradId})"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#DFCFB7" stroke-width="2.2" stroke-dasharray="3 4" opacity="0.85"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${strokeColor}" stroke-width="5.2" stroke-linecap="round" pathLength="100" stroke-dasharray="${dash}" transform="rotate(-90 ${cx} ${cy})" opacity="0.82"/>
  </svg>`;
}
