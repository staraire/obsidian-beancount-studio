import { isZh, fallbackCurrency } from "../i18n";

export function formatMoney(amount: number, currency = fallbackCurrency()): string {
  const symbol =
    currency === "CNY"
      ? "¥"
      : currency === "USD"
        ? "$"
        : currency === "EUR"
          ? "€"
          : `${currency} `;
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString(isZh() ? "zh-CN" : "en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

export function formatShortMoney(amount: number, currency = fallbackCurrency()): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  const symbol =
    currency === "CNY"
      ? "¥"
      : currency === "USD"
        ? "$"
        : currency === "EUR"
          ? "€"
          : `${currency} `;
  if (isZh() && currency === "CNY" && abs >= 10000) {
    return `${sign}${symbol}${(abs / 10000).toFixed(2)}万`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${symbol}${(abs / 1_000_000).toFixed(2)}M`;
  }
  if (abs >= 1000) {
    return `${sign}${symbol}${(abs / 1000).toFixed(1)}k`;
  }
  return `${sign}${symbol}${abs.toFixed(0)}`;
}

export function formatPercent(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

export const CHART_PALETTE = [
  "#3b82f6",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#06b6d4",
  "#ec4899",
  "#84cc16",
  "#f97316",
  "#6366f1",
  "#14b8a6",
  "#a855f7",
  "#64748b",
];
