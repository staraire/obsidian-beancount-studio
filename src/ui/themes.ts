import type { DashboardThemeId } from "../types";
import { bi } from "../i18n";
import { CHART_PALETTE } from "./format";

export interface DashboardThemePalette {
  income: string;
  incomeFill: string;
  expense: string;
  expenseFill: string;
  net: string;
  netFill: string;
  other: string;
  series: string[];
}

export interface DashboardThemeMeta {
  id: DashboardThemeId;
  name: () => string;
  desc: () => string;
  swatches: [string, string, string];
  palette: DashboardThemePalette;
}

export const DEFAULT_DASHBOARD_THEME: DashboardThemeId = "obsidian";

export const DASHBOARD_THEMES: DashboardThemeMeta[] = [
  {
    id: "obsidian",
    name: () => bi("跟随 Obsidian", "Follow Obsidian"),
    desc: () =>
      bi(
        "原生融入当前 Obsidian 主题与明暗模式",
        "Matches your current Obsidian theme and mode"
      ),
    swatches: ["#7c3aed", "#10b981", "#3b82f6"],
    palette: {
      income: "#10b981",
      incomeFill: "rgba(16, 185, 129, 0.72)",
      expense: "#ef4444",
      expenseFill: "rgba(239, 68, 68, 0.72)",
      net: "#3b82f6",
      netFill: "rgba(59, 130, 246, 0.14)",
      other: "#94a3b8",
      series: CHART_PALETTE,
    },
  },
  {
    id: "journal",
    name: () => bi("岁时手账", "Watercolor Journal"),
    desc: () =>
      bi(
        "温润纸感与陶土鼠尾草，呼应水彩手账海报",
        "Warm paper, terracotta & sage tones"
      ),
    swatches: ["#FAF5EC", "#C26D4A", "#4F8A6B"],
    palette: {
      income: "#4F8A6B",
      incomeFill: "rgba(79, 138, 107, 0.76)",
      expense: "#C85A4A",
      expenseFill: "rgba(200, 90, 74, 0.76)",
      net: "#C26D4A",
      netFill: "rgba(194, 109, 74, 0.16)",
      other: "#A69888",
      series: [
        "#C26D4A",
        "#4F8A6B",
        "#D99B52",
        "#C85A4A",
        "#7C6FA6",
        "#4F8A9B",
        "#C87D8C",
        "#8CA35A",
        "#D47A53",
        "#6B7FA6",
        "#58998B",
        "#A67C9B",
        "#9A8F82",
      ],
    },
  },
  {
    id: "matcha",
    name: () => bi("森林青岚", "Matcha Botanical"),
    desc: () =>
      bi(
        "清雅抹茶绿与柔和暖橘，缓解记账焦虑",
        "Calm botanical greens & soft persimmon"
      ),
    swatches: ["#F4F7F3", "#3F7D58", "#D99B43"],
    palette: {
      income: "#2F855A",
      incomeFill: "rgba(47, 133, 90, 0.76)",
      expense: "#D96B43",
      expenseFill: "rgba(217, 107, 67, 0.76)",
      net: "#3F7D58",
      netFill: "rgba(63, 125, 88, 0.16)",
      other: "#8C9E92",
      series: [
        "#3F7D58",
        "#6BBF8A",
        "#D99B43",
        "#D96B43",
        "#4F8A9B",
        "#88A85B",
        "#C97A7E",
        "#5A9E8F",
        "#B5835A",
        "#6D83A6",
        "#7FB069",
        "#9B7EA6",
        "#8C9E92",
      ],
    },
  },
  {
    id: "editorial",
    name: () => bi("财经报刊", "Financial Editorial"),
    desc: () =>
      bi(
        "低饱和墨水蓝与冷静报刊配色，理性克制",
        "Crisp newsprint & ink navy palette"
      ),
    swatches: ["#F7F5F0", "#2B4C7E", "#1F7A63"],
    palette: {
      income: "#1F7A63",
      incomeFill: "rgba(31, 122, 99, 0.76)",
      expense: "#B83B3B",
      expenseFill: "rgba(184, 59, 59, 0.76)",
      net: "#2B4C7E",
      netFill: "rgba(43, 76, 126, 0.15)",
      other: "#8A8D93",
      series: [
        "#2B4C7E",
        "#1F7A63",
        "#C68B3C",
        "#B83B3B",
        "#5C5485",
        "#3B7A9E",
        "#A6536C",
        "#6E8B4A",
        "#C46A3C",
        "#486581",
        "#2C8A85",
        "#7C5A85",
        "#8A8D93",
      ],
    },
  },
  {
    id: "stardew",
    name: () => bi("星露谷", "Stardew Valley"),
    desc: () =>
      bi(
        "鹈鹕镇晴空与星空底、像素切角木框与小祝尼魔徽章",
        "Pelican Town sky/night backdrop, pixel wood frames & Junimo badges"
      ),
    swatches: ["#74B9EA", "#D5762B", "#449136"],
    palette: {
      income: "#3A8340",
      incomeFill: "rgba(58, 131, 64, 0.78)",
      expense: "#C84B3B",
      expenseFill: "rgba(200, 75, 59, 0.78)",
      net: "#D48A1F",
      netFill: "rgba(212, 138, 31, 0.18)",
      other: "#9A8268",
      series: [
        "#D48A1F",
        "#3A8340",
        "#2E78A6",
        "#C84B3B",
        "#8A4FA8",
        "#DF742B",
        "#D96B84",
        "#6AA84F",
        "#3A9A8C",
        "#7366BD",
        "#E5A924",
        "#A63A50",
        "#9A8268",
      ],
    },
  },
  {
    id: "nightfall",
    name: () => bi("夜航", "Nightfall"),
    desc: () =>
      bi(
        "深蓝夜航与薄荷琥珀语义，含导入弹窗暗色体验",
        "Deep indigo nightfall with mint & amber cues"
      ),
    swatches: ["#0D101E", "#B4A2FF", "#59E8C0"],
    palette: {
      income: "#59E8C0",
      incomeFill: "rgba(89, 232, 192, 0.78)",
      expense: "#FB7185",
      expenseFill: "rgba(251, 113, 133, 0.78)",
      net: "#B4A2FF",
      netFill: "rgba(180, 162, 255, 0.18)",
      other: "#A8B4CD",
      series: [
        "#B4A2FF",
        "#59E8C0",
        "#FFCA78",
        "#FB7185",
        "#60A5FA",
        "#F472B6",
        "#818CF8",
        "#2DD4BF",
        "#FB923C",
        "#C084FC",
        "#4ADE80",
        "#F87171",
        "#A8B4CD",
      ],
    },
  },
];

const THEME_ID_SET = new Set<string>(DASHBOARD_THEMES.map((t) => t.id));
let activeDashboardTheme: DashboardThemeId = DEFAULT_DASHBOARD_THEME;

export function normalizeDashboardTheme(value?: string): DashboardThemeId {
  if (value === "vinyl") return "nightfall";
  if (value && THEME_ID_SET.has(value)) {
    return value as DashboardThemeId;
  }
  return DEFAULT_DASHBOARD_THEME;
}

export function setActiveDashboardTheme(value?: string): DashboardThemeId {
  activeDashboardTheme = normalizeDashboardTheme(value);
  return activeDashboardTheme;
}

export function getActiveDashboardTheme(): DashboardThemeId {
  return activeDashboardTheme;
}

export function applyModalTheme(
  modalEl: HTMLElement,
  themeId?: string
): DashboardThemeId {
  const resolved = normalizeDashboardTheme(themeId ?? activeDashboardTheme);
  modalEl.classList.add("bcs-themed-modal");
  modalEl.setAttribute("data-bcs-theme", resolved);
  return resolved;
}

export function getDashboardTheme(id?: string): DashboardThemeMeta {
  const normalized = normalizeDashboardTheme(id);
  return (
    DASHBOARD_THEMES.find((t) => t.id === normalized) ?? DASHBOARD_THEMES[0]
  );
}
