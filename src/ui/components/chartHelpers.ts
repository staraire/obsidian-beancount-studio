import type { ArcElement, Plugin } from "chart.js/auto";
import type { MonthlyPoint } from "../../analytics/metrics";
import { formatPercent } from "../format";

export type TrendRangeMode = "12m" | "24m" | "yearly" | "all";

export interface TrendSeries {
  labels: string[];
  income: number[];
  expense: number[];
  net: number[];
  isYearly: boolean;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function sliceOrAggregateTrend(
  points: MonthlyPoint[],
  mode: TrendRangeMode,
  anchorMonth?: string
): TrendSeries {
  if (mode === "yearly") {
    const map = new Map<string, { income: number; expense: number; net: number }>();
    for (const pt of points) {
      const year = pt.month.slice(0, 4);
      const cur = map.get(year) ?? { income: 0, expense: 0, net: 0 };
      cur.income += pt.income;
      cur.expense += pt.expense;
      cur.net += pt.net;
      map.set(year, cur);
    }
    const years = Array.from(map.keys()).sort();
    return {
      labels: years,
      income: years.map((y) => round2(map.get(y)!.income)),
      expense: years.map((y) => round2(map.get(y)!.expense)),
      net: years.map((y) => round2(map.get(y)!.net)),
      isYearly: true,
    };
  }

  let sliced: MonthlyPoint[];
  if (mode === "12m" || mode === "24m") {
    const eligible = anchorMonth
      ? points.filter((p) => p.month <= anchorMonth)
      : points;
    const base = eligible.length > 0 ? eligible : points;
    sliced = mode === "12m" ? base.slice(-12) : base.slice(-24);
  } else {
    sliced = points;
  }

  return {
    labels: sliced.map((p) => p.month),
    income: sliced.map((p) => p.income),
    expense: sliced.map((p) => p.expense),
    net: sliced.map((p) => p.net),
    isYearly: false,
  };
}

export interface DoughnutOverlayOptions {
  centerTitle?: string;
  centerValue?: string;
  minSliceShare?: number;
}

export function createDoughnutOverlayPlugin(
  opts: DoughnutOverlayOptions
): Plugin<"doughnut"> {
  return {
    id: "bcsDoughnutOverlay",
    afterDatasetsDraw(chart) {
      const meta = chart.getDatasetMeta(0);
      const dataset = chart.data.datasets[0];
      if (!meta || !dataset || !meta.data.length) return;

      const rawData = dataset.data;
      let total = 0;
      for (let i = 0; i < rawData.length; i++) {
        if (!chart.getDataVisibility(i)) continue;
        const val = Number(rawData[i] ?? 0);
        if (Number.isFinite(val) && val > 0) total += val;
      }
      if (total <= 0) return;

      const minShare = opts.minSliceShare ?? 0.06;
      const ctx = chart.ctx;
      ctx.save();

      const firstArc = meta.data[0] as unknown as ArcElement;
      const firstProps = firstArc.getProps(
        ["x", "y", "innerRadius", "outerRadius", "startAngle", "endAngle"],
        true
      );
      const centerX = firstProps.x;
      const centerY = firstProps.y;
      const innerR = firstProps.innerRadius;
      if (centerX === null || centerY === null) {
        ctx.restore();
        return;
      }

      ctx.font = "bold 11px var(--font-interface, sans-serif)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
      ctx.shadowBlur = 3;

      for (let i = 0; i < meta.data.length; i++) {
        if (!chart.getDataVisibility(i)) continue;
        const val = Number(rawData[i] ?? 0);
        if (!Number.isFinite(val) || val <= 0) continue;
        const share = val / total;
        if (share < minShare) continue;

        const arc = meta.data[i] as unknown as ArcElement;
        const props = arc.getProps(
          ["x", "y", "innerRadius", "outerRadius", "startAngle", "endAngle"],
          true
        );
        if (props.x === null || props.y === null) continue;
        const midAngle = (props.startAngle + props.endAngle) / 2;
        const midRadius = (props.innerRadius + props.outerRadius) / 2;
        const tx = props.x + Math.cos(midAngle) * midRadius;
        const ty = props.y + Math.sin(midAngle) * midRadius;
        ctx.fillText(formatPercent(share), tx, ty);
      }

      ctx.shadowBlur = 0;
      ctx.shadowColor = "transparent";

      if ((opts.centerTitle || opts.centerValue) && innerR >= 36) {
        const styles = getComputedStyle(chart.canvas);
        const textNormal =
          styles.getPropertyValue("--text-normal").trim() || "#e2e8f0";
        const textMuted =
          styles.getPropertyValue("--text-muted").trim() || "#94a3b8";

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        if (opts.centerTitle && opts.centerValue) {
          ctx.font = "11px var(--font-interface, sans-serif)";
          ctx.fillStyle = textMuted;
          ctx.fillText(opts.centerTitle, centerX, centerY - 9);

          const valFontSize = opts.centerValue.length <= 10 ? 13 : 11.5;
          ctx.font = `bold ${valFontSize}px var(--font-interface, sans-serif)`;
          ctx.fillStyle = textNormal;
          ctx.fillText(opts.centerValue, centerX, centerY + 10);
        } else if (opts.centerTitle) {
          ctx.font = "11px var(--font-interface, sans-serif)";
          ctx.fillStyle = textMuted;
          ctx.fillText(opts.centerTitle, centerX, centerY);
        } else if (opts.centerValue) {
          const valFontSize = opts.centerValue.length <= 10 ? 13 : 11.5;
          ctx.font = `bold ${valFontSize}px var(--font-interface, sans-serif)`;
          ctx.fillStyle = textNormal;
          ctx.fillText(opts.centerValue, centerX, centerY);
        }
      }

      ctx.restore();
    },
  };
}
