import type { LedgerData, Transaction } from "../types";
import { bi, isZh, fallbackCurrency } from "../i18n";

export type PosterStyleId = "editorial" | "wrapped" | "receipt" | "bento";

export interface PosterRenderOptions {
  privacyMode: boolean;
  exportMode?: boolean;
}

export interface PosterStyleMeta {
  id: PosterStyleId;
  name: string;
  subtitle: string;
  badge: string;
  previewColors: [string, string, string];
  description: string;
}

export interface PosterDailyPoint {
  date: string;
  month: number;
  day: number;
  weekday: number; // 0 = Mon .. 6 = Sun
  amount: number;
  count: number;
}

export interface PosterBrandStat {
  name: string;
  emoji: string;
  amount: number;
  count: number;
  avgPerTx: number;
  freqDays: number;
  topStore?: string;
  topStoreCount?: number;
  topStoreAmount?: number;
  thursdayCount?: number;
  maxTx?: { date: string; amount: number };
}

export interface PosterMetrics {
  ledgerName: string;
  year: number;
  currency: string;
  startDate: string;
  endDate: string;
  daysCovered: number;
  totalExpense: number;
  totalIncome: number;
  netSavings: number;
  savingsRate: number; // 0..1 ratio
  interestIncome: number;
  txCount: number;
  activeDays: number;
  avgPerDay: number;
  avgPerActiveDay: number;
  avgPerTx: number;
  medianTx: number;
  highSpendThreshold: number;
  highSpendDaysCount: number;
  dailySeries: PosterDailyPoint[];
  concentration: {
    topCount: number;
    topSum: number;
    bottomCount: number;
    bottomSum: number;
    totalTxCount: number;
    medianTx: number;
  };
  weekdayAvg: Array<{
    weekday: number;
    label: string;
    avgAmount: number;
    totalAmount: number;
    dayCount: number;
    txCount: number;
  }>;
  peakWeekday: {
    weekday: number;
    label: string;
    avgAmount: number;
    totalAmount: number;
    dayCount: number;
    txCount: number;
  };
  lowWeekday: {
    weekday: number;
    label: string;
    avgAmount: number;
    totalAmount: number;
    dayCount: number;
    txCount: number;
  };
  peakToLowRatio: number;
  diningCurve: {
    hasSplit: boolean;
    weekendShare: number; // 0..1
    days: Array<{
      weekday: number;
      label: string;
      diningAvg: number;
      groceryAvg: number;
    }>;
  };
  peak3Days: {
    month: number;
    monthLabel: string;
    monthTotal: number;
    shareOfMonth: number; // 0..1
    windowTotal: number;
    windowAvg: number;
    restDayCount: number;
    restDayAvg: number;
    days: Array<{
      date: string;
      label: string;
      weekdayLabel: string;
      amount: number;
    }>;
    monthDaily: Array<{ day: number; amount: number; inPeak: boolean }>;
  };
  monthly: Array<{
    month: number;
    label: string;
    expense: number;
    income: number;
    net: number;
  }>;
  peakMonth: { month: number; label: string; expense: number };
  lowMonth: { month: number; label: string; expense: number };
  peakLowDiff: number;
  peakDrivers: Array<{
    name: string;
    diff: number;
    peakAmount: number;
    lowAmount: number;
  }>;
  top10PctDays: {
    topDayCount: number;
    topSum: number;
    topShare: number; // 0..1
    restDayCount: number;
    restSum: number;
    restAvg: number;
    dailyMask: boolean[];
  };
  categories: Array<{
    account: string;
    name: string;
    amount: number;
    share: number; // 0..1
    count: number;
    avg: number;
  }>;
  brands: PosterBrandStat[];
  spotlightBrand: PosterBrandStat | null;
  topSingleExpenses: Array<{
    date: string;
    payee: string;
    narration: string;
    categoryName: string;
    amount: number;
  }>;
  timeMemory: {
    peakHourRange: string | null;
    peakHourCount: number;
    lateNightCount: number;
    latestTx: {
      date: string;
      time: string;
      payee: string;
      narration: string;
      amount: number;
    } | null;
  };
  persona: {
    title: string;
    tags: string[];
  };
}

const WEEKDAY_LABELS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const WEEKDAY_LABELS_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH_LABELS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const getWeekdayLabel = (idx: number) => (isZh() ? WEEKDAY_LABELS[idx] : WEEKDAY_LABELS_EN[idx]) || "";
const getMonthLabel = (m: number) => (isZh() ? `${String(m).padStart(2, "0")} 月` : MONTH_LABELS_EN[m - 1] || `M${m}`);

const BRAND_RULES: Array<{
  name: string;
  enName: string;
  emoji: string;
  keywords: string[];
  preferSpotlight?: boolean;
}> = [
  { name: "肯德基 KFC", enName: "KFC", emoji: "🍗", keywords: ["kfc", "肯德基", "百胜餐饮"], preferSpotlight: true },
  { name: "麦当劳", enName: "McDonald's", emoji: "🍔", keywords: ["麦当劳", "金拱门", "mcdonald"], preferSpotlight: true },
  { name: "瑞幸咖啡", enName: "Luckin Coffee", emoji: "☕", keywords: ["瑞幸", "luckin"], preferSpotlight: true },
  { name: "星巴克", enName: "Starbucks", emoji: "☕", keywords: ["星巴克", "starbucks"], preferSpotlight: true },
  { name: "中石化加油", enName: "Sinopec Fuel", emoji: "⛽", keywords: ["中国石化", "石化", "中石油", "中国石油", "壳牌", "加油站"] },
  { name: "美团", enName: "Meituan", emoji: "🛵", keywords: ["美团"] },
  { name: "淘宝闪购", enName: "Taobao Flash", emoji: "⚡", keywords: ["淘宝闪购"] },
  { name: "淘宝/天猫", enName: "Taobao / Tmall", emoji: "🛍️", keywords: ["淘宝", "天猫"] },
  { name: "铁路 12306", enName: "China Railway 12306", emoji: "🚄", keywords: ["12306", "铁路"] },
  { name: "高德打车", enName: "Ride Hailing", emoji: "🚕", keywords: ["高德打车", "滴滴", "花小猪", "t3出行", "曹操出行"] },
  { name: "盒马", enName: "Freshippo", emoji: "🛒", keywords: ["盒马"] },
  { name: "拼多多", enName: "Pinduoduo", emoji: "📦", keywords: ["拼多多"] },
  { name: "京东", enName: "JD.com", emoji: "📦", keywords: ["京东"] },
  { name: "通行宝 ETC", enName: "Highway ETC", emoji: "🛣️", keywords: ["通行宝", "江苏高速"] },
  { name: "Steam 游戏", enName: "Steam", emoji: "🎮", keywords: ["steam"] },
  { name: "Google/海外", enName: "Google / Cloud", emoji: "🌐", keywords: ["google", "openai", "cursor", "github", "apple"] },
  { name: "山姆/超市", enName: "Supermarket", emoji: "🧺", keywords: ["山姆", "大润发", "永辉", "沃尔玛", "叮咚"] },
  { name: "Amazon", enName: "Amazon", emoji: "📦", keywords: ["amazon", "amzn"] },
  { name: "Walmart", enName: "Walmart", emoji: "🛒", keywords: ["walmart"] },
  { name: "Costco", enName: "Costco", emoji: "🧺", keywords: ["costco"] },
  { name: "Target", enName: "Target", emoji: "🎯", keywords: ["target"] },
  { name: "Whole Foods", enName: "Whole Foods", emoji: "🥬", keywords: ["whole foods"] },
  { name: "Uber", enName: "Uber", emoji: "🚕", keywords: ["uber"] },
  { name: "Netflix", enName: "Netflix", emoji: "🎬", keywords: ["netflix"] },
  { name: "Spotify", enName: "Spotify", emoji: "🎧", keywords: ["spotify"] },
  { name: "Apple", enName: "Apple", emoji: "🍎", keywords: ["apple", "icloud", "app store"] },
  { name: "Subway", enName: "Subway", emoji: "🥪", keywords: ["subway"] },
  { name: "Chipotle", enName: "Chipotle", emoji: "🌯", keywords: ["chipotle"] },
  { name: "Dunkin'", enName: "Dunkin'", emoji: "🍩", keywords: ["dunkin"] },
];

const GROCERY_KEYWORDS = [
  "盒马",
  "大润发",
  "永辉",
  "沃尔玛",
  "苏果",
  "叮咚",
  "山姆",
  "超市",
  "菜场",
  "农贸",
  "生鲜",
  "水果",
  "买菜",
  "蔬菜",
  "猪肉",
  "牛肉",
  "鸡蛋",
  "grocery",
  "groceries",
  "supermarket",
  "whole foods",
  "trader joe",
  "costco",
  "walmart",
  "target",
  "aldi",
  "kroger",
  "safeway",
  "fresh market",
];

const DINING_KEYWORDS = [
  "肯德基",
  "kfc",
  "麦当劳",
  "小吃",
  "餐",
  "饭",
  "面",
  "烧烤",
  "烤肉",
  "火锅",
  "奶茶",
  "咖啡",
  "披萨",
  "比萨",
  "汉堡",
  "外卖",
  "食堂",
  "沙县",
  "restaurant",
  "bistro",
  "cafe",
  "coffee",
  "starbucks",
  "mcdonald",
  "burger",
  "pizza",
  "sushi",
  "ramen",
  "bakery",
  "dining",
  "takeout",
  "doordash",
  "ubereats",
  "grubhub",
  "chipotle",
  "subway",
  "dunkin",
];

const INTEREST_KEYWORDS = ["interest", "pnl", "yuebao", "invest", "dividend", "fund"];

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function isoWeekday(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const jsDay = dt.getUTCDay(); // 0=Sun..6=Sat
  return (jsDay + 6) % 7; // 0=Mon..6=Sun
}

function formatDateUtc(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function listCalendarDays(startDate: string, endDate: string): string[] {
  const [sy, sm, sd] = startDate.split("-").map(Number);
  const [ey, em, ed] = endDate.split("-").map(Number);
  const cur = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));
  const out: string[] = [];
  while (cur.getTime() <= end.getTime()) {
    out.push(formatDateUtc(cur));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function groupAccount(account: string, depth: number): string {
  if (depth <= 0) return account;
  const parts = account.split(":");
  return parts.slice(0, Math.min(depth, parts.length)).join(":");
}

function resolveAccountLabel(
  account: string,
  ledger: LedgerData,
  aliases?: Record<string, string>
): string {
  if (aliases && aliases[account]) return aliases[account];
  const info = ledger.accounts.get(account);
  if (info?.displayName && info.displayName !== account) {
    return info.displayName;
  }
  const parts = account.split(":");
  return parts[parts.length - 1] || account;
}

function isPadTransaction(tx: Transaction): boolean {
  return tx.syntheticType === "pad" || /^padding inserted/i.test(tx.narration);
}

function extractTxTime(tx: Transaction): { hour: number; minute: number; label: string } | null {
  const raw = tx.meta?.payTime || tx.meta?.time || "";
  if (!raw) return null;
  const m = raw.match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) return null;
  return {
    hour,
    minute,
    label: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

function matchBrand(payee: string, narration: string): {
  name: string;
  emoji: string;
  preferSpotlight: boolean;
} | null {
  const hay = `${payee} ${narration}`.toLowerCase();
  for (const rule of BRAND_RULES) {
    if (rule.keywords.some((k) => hay.includes(k))) {
      return {
        name: isZh() ? rule.name : rule.enName,
        emoji: rule.emoji,
        preferSpotlight: Boolean(rule.preferSpotlight),
      };
    }
  }
  const fallback = (payee || narration || "").trim();
  if (!fallback) return null;
  return { name: fallback.slice(0, 18), emoji: "🏪", preferSpotlight: false };
}

function computeConcentration(txAmounts: number[]): PosterMetrics["concentration"] {
  const positive = txAmounts.filter((v) => v > 0).sort((a, b) => a - b);
  const totalTxCount = positive.length;
  const med = round2(median(positive));
  if (totalTxCount <= 1) {
    const sum = round2(positive[0] || 0);
    return {
      topCount: totalTxCount,
      topSum: sum,
      bottomCount: 0,
      bottomSum: 0,
      totalTxCount,
      medianTx: med,
    };
  }

  let lo = 0;
  let hi = totalTxCount - 1;
  let bottomSum = 0;
  let topSum = 0;
  while (lo <= hi) {
    if (topSum <= bottomSum) {
      topSum += positive[hi];
      hi--;
    } else {
      bottomSum += positive[lo];
      lo++;
    }
  }
  // lo items from bottom, (totalTxCount - 1 - hi) items from top
  const topCount = totalTxCount - 1 - hi;
  const bottomCount = lo;
  return {
    topCount,
    topSum: round2(topSum),
    bottomCount,
    bottomSum: round2(bottomSum),
    totalTxCount,
    medianTx: med,
  };
}

export function computePosterMetrics(
  ledger: LedgerData,
  year: number,
  accountAliases?: Record<string, string>
): PosterMetrics {
  const currency = ledger.operatingCurrency || fallbackCurrency();
  const yearPrefix = `${year}-`;
  const yearTxs = ledger.transactions.filter(
    (tx) => tx.date.startsWith(yearPrefix) && !isPadTransaction(tx)
  );

  // Determine coverage range
  const startDate = `${year}-01-01`;
  let endDate = `${year}-12-31`;
  const maxTxDate = yearTxs.reduce(
    (mx, tx) => (tx.date > mx ? tx.date : mx),
    ""
  );
  if (maxTxDate && maxTxDate < endDate) {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    endDate =
      year === now.getFullYear() && todayStr >= maxTxDate && todayStr < endDate
        ? todayStr
        : maxTxDate;
  }

  const allDates = listCalendarDays(startDate, endDate);
  const dailyMap = new Map<string, PosterDailyPoint>();
  for (const dt of allDates) {
    dailyMap.set(dt, {
      date: dt,
      month: Number(dt.slice(5, 7)),
      day: Number(dt.slice(8, 10)),
      weekday: isoWeekday(dt),
      amount: 0,
      count: 0,
    });
  }

  let totalExpense = 0;
  let totalIncome = 0;
  let interestIncome = 0;
  let txCount = 0;
  const positiveTxAmounts: number[] = [];

  const monthlyExpense = new Array<number>(12).fill(0);
  const monthlyIncome = new Array<number>(12).fill(0);
  const monthlyCatExpense = Array.from({ length: 12 }, () => new Map<string, number>());

  const catTotals = new Map<string, { account: string; name: string; amount: number; count: number }>();
  const diningByWd = new Array<number>(7).fill(0);
  const groceryByWd = new Array<number>(7).fill(0);
  let diningTotal = 0;
  let groceryTotal = 0;
  let diningWeekendTotal = 0;

  const brandMap = new Map<
    string,
    {
      name: string;
      emoji: string;
      preferSpotlight: boolean;
      amount: number;
      count: number;
      thursdayCount: number;
      stores: Map<string, { count: number; amount: number }>;
      maxTx: { date: string; amount: number } | undefined;
    }
  >();

  const topSingles: PosterMetrics["topSingleExpenses"] = [];
  const hourCounts = new Map<number, number>();
  let lateNightCount = 0;
  let latestTx: PosterMetrics["timeMemory"]["latestTx"] = null;
  let latestRank = -1;

  for (const tx of yearTxs) {
    const ccyMatch = (c: string | null) => !c || c === currency;
    let txExp = 0;
    let txInc = 0;
    let primaryExpAcc = "";

    for (const p of tx.postings) {
      if (p.amount === null || !ccyMatch(p.currency)) continue;
      if (p.account.startsWith("Expenses:")) {
        txExp += p.amount;
        if (!primaryExpAcc) primaryExpAcc = p.account;

        const grp = groupAccount(p.account, 2);
        const grpName = resolveAccountLabel(grp, ledger, accountAliases);
        const prev = catTotals.get(grp) || {
          account: grp,
          name: grpName,
          amount: 0,
          count: 0,
        };
        prev.amount += p.amount;
        if (p.amount > 0) prev.count += 1;
        catTotals.set(grp, prev);

        const mIdx = Number(tx.date.slice(5, 7)) - 1;
        if (mIdx >= 0 && mIdx < 12) {
          const mc = monthlyCatExpense[mIdx];
          mc.set(grpName, (mc.get(grpName) || 0) + p.amount);
        }

        // Dining vs Grocery split
        const textLow = `${tx.payee} ${tx.narration}`.toLowerCase();
        const isGroceryAcc = p.account.includes(":Grocery");
        const isDiningAcc = p.account.includes(":Dining") || p.account.includes(":Drink");
        const isFoodAcc = p.account.startsWith("Expenses:CateringFruits") || p.account.startsWith("Expenses:Food");
        const wd = isoWeekday(tx.date);

        if (isGroceryAcc || (isFoodAcc && !isDiningAcc && GROCERY_KEYWORDS.some((k) => textLow.includes(k)))) {
          groceryByWd[wd] += p.amount;
          groceryTotal += p.amount;
        } else if (isDiningAcc || (isFoodAcc && DINING_KEYWORDS.some((k) => textLow.includes(k))) || isFoodAcc) {
          diningByWd[wd] += p.amount;
          diningTotal += p.amount;
          if (wd >= 4) diningWeekendTotal += p.amount;
        }
      } else if (p.account.startsWith("Income:")) {
        const inc = -p.amount;
        txInc += inc;
        const lowAcc = p.account.toLowerCase();
        if (INTEREST_KEYWORDS.some((k) => lowAcc.includes(k))) {
          interestIncome += inc;
        }
      }
    }

    const mIdx = Number(tx.date.slice(5, 7)) - 1;
    if (mIdx >= 0 && mIdx < 12) {
      monthlyExpense[mIdx] += txExp;
      monthlyIncome[mIdx] += txInc;
    }

    totalExpense += txExp;
    totalIncome += txInc;

    if (txExp > 0.001) {
      txCount += 1;
      positiveTxAmounts.push(txExp);
      const dayPt = dailyMap.get(tx.date);
      if (dayPt) {
        dayPt.amount += txExp;
        dayPt.count += 1;
      }

      topSingles.push({
        date: tx.date,
        payee: tx.payee || tx.narration || bi("未知商户", "Unknown Merchant"),
        narration: tx.narration || "",
        categoryName: primaryExpAcc
          ? resolveAccountLabel(groupAccount(primaryExpAcc, 2), ledger, accountAliases)
          : bi("其他", "Other"),
        amount: round2(txExp),
      });

      const bm = matchBrand(tx.payee, tx.narration);
      if (bm) {
        let entry = brandMap.get(bm.name);
        if (!entry) {
          entry = {
            name: bm.name,
            emoji: bm.emoji,
            preferSpotlight: bm.preferSpotlight,
            amount: 0,
            count: 0,
            thursdayCount: 0,
            stores: new Map(),
            maxTx: undefined,
          };
          brandMap.set(bm.name, entry);
        }
        entry.amount += txExp;
        entry.count += 1;
        if (isoWeekday(tx.date) === 3) {
          entry.thursdayCount += 1;
        }
        const storeName = (tx.payee || "").trim();
        if (storeName) {
          const st = entry.stores.get(storeName) || { count: 0, amount: 0 };
          st.count += 1;
          st.amount += txExp;
          entry.stores.set(storeName, st);
        }
        if (!entry.maxTx || txExp > entry.maxTx.amount) {
          entry.maxTx = { date: tx.date, amount: round2(txExp) };
        }
      }

      const tm = extractTxTime(tx);
      if (tm) {
        hourCounts.set(tm.hour, (hourCounts.get(tm.hour) || 0) + 1);
        if (tm.hour >= 23 || tm.hour < 5) {
          lateNightCount += 1;
          // Rank latest night: 04:59 latest > 00:00 > 23:59 > 23:00
          const rank = (tm.hour < 5 ? 24 + tm.hour : tm.hour) * 60 + tm.minute;
          if (rank > latestRank) {
            latestRank = rank;
            latestTx = {
              date: tx.date,
              time: tm.label,
              payee: tx.payee || bi("未知商户", "Unknown Merchant"),
              narration: tx.narration || "",
              amount: round2(txExp),
            };
          }
        }
      }
    }
  }

  const dailySeries = Array.from(dailyMap.values()).map((d) => ({
    ...d,
    amount: round2(d.amount),
  }));
  const daysCovered = Math.max(1, dailySeries.length);
  const activeDays = dailySeries.filter((d) => d.amount > 0).length;
  totalExpense = round2(totalExpense);
  totalIncome = round2(totalIncome);
  interestIncome = round2(interestIncome);
  const netSavings = round2(totalIncome - totalExpense);
  const savingsRate = totalIncome > 0 ? netSavings / totalIncome : 0;
  const avgPerDay = round2(totalExpense / daysCovered);
  const avgPerActiveDay = activeDays > 0 ? round2(totalExpense / activeDays) : 0;
  const avgPerTx = txCount > 0 ? round2(totalExpense / txCount) : 0;
  const medianTx = round2(median(positiveTxAmounts));

  // Weekday averages
  const wdTotals = new Array<number>(7).fill(0);
  const wdDayCounts = new Array<number>(7).fill(0);
  const wdTxCounts = new Array<number>(7).fill(0);
  for (const d of dailySeries) {
    wdTotals[d.weekday] += d.amount;
    wdDayCounts[d.weekday] += 1;
    wdTxCounts[d.weekday] += d.count;
  }
  const weekdayAvg = (isZh() ? WEEKDAY_LABELS : WEEKDAY_LABELS_EN).map((label, wd) => ({
    weekday: wd,
    label,
    totalAmount: round2(wdTotals[wd]),
    dayCount: wdDayCounts[wd],
    txCount: wdTxCounts[wd],
    avgAmount: wdDayCounts[wd] > 0 ? round2(wdTotals[wd] / wdDayCounts[wd]) : 0,
  }));
  const peakWeekday = weekdayAvg.reduce((a, b) => (b.avgAmount > a.avgAmount ? b : a), weekdayAvg[0]);
  const lowWeekday = weekdayAvg.reduce((a, b) => (b.avgAmount < a.avgAmount ? b : a), weekdayAvg[0]);
  const peakToLowRatio = lowWeekday.avgAmount > 0 ? round2(peakWeekday.avgAmount / lowWeekday.avgAmount) : 0;

  // High spend threshold (>= 500 or 2.5x avgPerDay)
  const highSpendThreshold = Math.max(200, Math.round((avgPerDay * 2.5) / 100) * 100);
  const highSpendDaysCount = dailySeries.filter((d) => d.amount >= highSpendThreshold).length;

  // Dining curve
  const diningCurve = {
    hasSplit: diningTotal > 0 && groceryTotal > 0,
    weekendShare: diningTotal > 0 ? diningWeekendTotal / diningTotal : 0,
    days: (isZh() ? WEEKDAY_LABELS : WEEKDAY_LABELS_EN).map((label, wd) => ({
      weekday: wd,
      label,
      diningAvg: wdDayCounts[wd] > 0 ? round2(diningByWd[wd] / wdDayCounts[wd]) : 0,
      groceryAvg: wdDayCounts[wd] > 0 ? round2(groceryByWd[wd] / wdDayCounts[wd]) : 0,
    })),
  };

  // Peak 3 consecutive days inside a month
  let bestPeak3: {
    month: number;
    shareOfMonth: number;
    startIdx: number;
    windowTotal: number;
    monthDays: PosterDailyPoint[];
  } | null = null;
  for (let m = 1; m <= 12; m++) {
    const mDays = dailySeries.filter((d) => d.month === m);
    if (mDays.length < 5) continue;
    const mTotal = mDays.reduce((s, d) => s + d.amount, 0);
    if (mTotal <= 0) continue;
    for (let i = 0; i <= mDays.length - 3; i++) {
      const wSum = mDays[i].amount + mDays[i + 1].amount + mDays[i + 2].amount;
      const share = wSum / mTotal;
      if (!bestPeak3 || share > bestPeak3.shareOfMonth) {
        bestPeak3 = { month: m, shareOfMonth: share, startIdx: i, windowTotal: wSum, monthDays: mDays };
      }
    }
  }
  const peak3Days: PosterMetrics["peak3Days"] = bestPeak3
    ? (() => {
        const { month, startIdx, windowTotal, monthDays } = bestPeak3;
        const mTotal = round2(monthDays.reduce((s, d) => s + d.amount, 0));
        const restDayCount = Math.max(1, monthDays.length - 3);
        const restSum = mTotal - windowTotal;
        const winDays = monthDays.slice(startIdx, startIdx + 3).map((d) => ({
          date: d.date,
          label: `${String(d.month).padStart(2, "0")}/${String(d.day).padStart(2, "0")}`,
          weekdayLabel: getWeekdayLabel(d.weekday),
          amount: round2(d.amount),
        }));
        return {
          month,
          monthLabel: isZh() ? `${month} 月` : MONTH_LABELS_EN[month - 1] || `M${month}`,
          monthTotal: mTotal,
          shareOfMonth: mTotal > 0 ? windowTotal / mTotal : 0,
          windowTotal: round2(windowTotal),
          windowAvg: round2(windowTotal / 3),
          restDayCount,
          restDayAvg: round2(restSum / restDayCount),
          days: winDays,
          monthDaily: monthDays.map((d, idx) => ({
            day: d.day,
            amount: round2(d.amount),
            inPeak: idx >= startIdx && idx < startIdx + 3,
          })),
        };
      })()
    : {
        month: 1,
        monthLabel: bi("1 月", "Jan"),
        monthTotal: 0,
        shareOfMonth: 0,
        windowTotal: 0,
        windowAvg: 0,
        restDayCount: 0,
        restDayAvg: 0,
        days: [],
        monthDaily: [],
      };

  // Monthly series
  const monthly = monthlyExpense.map((exp, idx) => ({
    month: idx + 1,
    label: getMonthLabel(idx + 1),
    expense: round2(exp),
    income: round2(monthlyIncome[idx]),
    net: round2(monthlyIncome[idx] - exp),
  }));
  const activeMonths = monthly.filter((m) => m.expense > 0);
  const peakMonthObj = (activeMonths.length > 0 ? activeMonths : monthly).reduce((a, b) =>
    b.expense > a.expense ? b : a
  );
  const lowMonthObj = (activeMonths.length > 0 ? activeMonths : monthly).reduce((a, b) =>
    b.expense < a.expense ? b : a
  );
  const peakLowDiff = round2(peakMonthObj.expense - lowMonthObj.expense);

  const pCatMap = monthlyCatExpense[peakMonthObj.month - 1];
  const lCatMap = monthlyCatExpense[lowMonthObj.month - 1];
  const allCatNames = new Set<string>([...pCatMap.keys(), ...lCatMap.keys()]);
  const peakDrivers = Array.from(allCatNames)
    .map((name) => {
      const pa = pCatMap.get(name) || 0;
      const la = lCatMap.get(name) || 0;
      return { name, peakAmount: round2(pa), lowAmount: round2(la), diff: round2(pa - la) };
    })
    .filter((d) => d.diff > 0)
    .sort((a, b) => b.diff - a.diff)
    .slice(0, 3);

  // Top 10% days
  const topDayCount = Math.max(1, Math.round(daysCovered * 0.1));
  const sortedDayIdx = dailySeries
    .map((d, idx) => ({ idx, amount: d.amount }))
    .sort((a, b) => b.amount - a.amount);
  const topSet = new Set(sortedDayIdx.slice(0, topDayCount).map((d) => d.idx));
  const dailyMask = dailySeries.map((_, idx) => topSet.has(idx));
  const topSum = round2(
    sortedDayIdx.slice(0, topDayCount).reduce((s, d) => s + d.amount, 0)
  );
  const restSum = round2(totalExpense - topSum);
  const restDayCount = Math.max(1, daysCovered - topDayCount);
  const top10PctDays = {
    topDayCount,
    topSum,
    topShare: totalExpense > 0 ? topSum / totalExpense : 0,
    restDayCount,
    restSum,
    restAvg: round2(restSum / restDayCount),
    dailyMask,
  };

  // Categories
  const categories = Array.from(catTotals.values())
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 10)
    .map((c) => ({
      account: c.account,
      name: c.name,
      amount: round2(c.amount),
      share: totalExpense > 0 ? c.amount / totalExpense : 0,
      count: c.count,
      avg: c.count > 0 ? round2(c.amount / c.count) : 0,
    }));

  // Brands
  const brands: PosterBrandStat[] = Array.from(brandMap.values())
    .filter((b) => b.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 12)
    .map((b) => {
      let topStore: string | undefined;
      let topStoreCount: number | undefined;
      let topStoreAmount: number | undefined;
      for (const [sn, st] of b.stores.entries()) {
        if (topStoreCount === undefined || st.count > topStoreCount) {
          topStore = sn;
          topStoreCount = st.count;
          topStoreAmount = round2(st.amount);
        }
      }
      return {
        name: b.name,
        emoji: b.emoji,
        amount: round2(b.amount),
        count: b.count,
        avgPerTx: b.count > 0 ? round2(b.amount / b.count) : 0,
        freqDays: b.count > 0 ? round2(daysCovered / b.count) : daysCovered,
        topStore,
        topStoreCount,
        topStoreAmount,
        thursdayCount: b.thursdayCount,
        maxTx: b.maxTx,
      };
    });

  const spotlightBrand =
    brands.find((b) => {
      const rule = BRAND_RULES.find((r) => r.name === b.name || r.enName === b.name);
      return rule?.preferSpotlight && b.count >= 3;
    }) ||
    brands.find((b) => b.count >= 5) ||
    brands[0] ||
    null;

  // Time memory
  let peakHourRange: string | null = null;
  let peakHourCount = 0;
  if (hourCounts.size > 0) {
    let bestH = 0;
    let bestSum = -1;
    for (let h = 0; h <= 21; h++) {
      const s =
        (hourCounts.get(h) || 0) +
        (hourCounts.get(h + 1) || 0) +
        (hourCounts.get(h + 2) || 0);
      if (s > bestSum) {
        bestSum = s;
        bestH = h;
      }
    }
    peakHourRange = `${String(bestH).padStart(2, "0")}:00–${String(bestH + 2).padStart(2, "0")}:59`;
    peakHourCount = bestSum;
  }

  // Dynamic persona
  const tags: string[] = [];
  if (spotlightBrand && spotlightBrand.count >= 5) {
    tags.push(
      bi(
        `${spotlightBrand.name.split(" ")[0]}${spotlightBrand.count}次打卡`,
        `${spotlightBrand.name.split(" ")[0]} x${spotlightBrand.count}`
      )
    );
  }
  tags.push(bi(`${peakWeekday.label}消费王`, `${peakWeekday.label} Peak`));
  if (savingsRate >= 0.5) {
    tags.push(bi(`${(savingsRate * 100).toFixed(1)}%超高储蓄率`, `${(savingsRate * 100).toFixed(1)}% Super Saver`));
  } else if (savingsRate >= 0.25) {
    tags.push(bi(`稳健攒钱${(savingsRate * 100).toFixed(0)}%`, `${(savingsRate * 100).toFixed(0)}% Saved`));
  }
  if (categories[0]) {
    tags.push(bi(`${categories[0].name}主力`, `Top: ${categories[0].name}`));
  }
  if (brands[0] && brands[0].name !== spotlightBrand?.name) {
    tags.push(bi(`${brands[0].name.split(" ")[0]}达人`, `${brands[0].name.split(" ")[0]} Fan`));
  }
  const titlePartA =
    spotlightBrand?.name.includes("KFC") && (spotlightBrand.thursdayCount || 0) >= 5
      ? bi("疯狂星期四信徒", "Crazy Thursday Fan")
      : bi(`${peakWeekday.label}消费节奏家`, `${peakWeekday.label} Spender`);
  const titlePartB =
    savingsRate >= 0.5
      ? bi("精明持家大师", "Master Saver")
      : savingsRate >= 0.2
        ? bi("理性生活玩家", "Balanced Planner")
        : bi("热爱当下派", "Living in the Moment");

  return {
    ledgerName: ledger.config.name || bi("家庭账本", "My Ledger"),
    year,
    currency,
    startDate,
    endDate,
    daysCovered,
    totalExpense,
    totalIncome,
    netSavings,
    savingsRate,
    interestIncome,
    txCount,
    activeDays,
    avgPerDay,
    avgPerActiveDay,
    avgPerTx,
    medianTx,
    highSpendThreshold,
    highSpendDaysCount,
    dailySeries,
    concentration: computeConcentration(positiveTxAmounts),
    weekdayAvg,
    peakWeekday,
    lowWeekday,
    peakToLowRatio,
    diningCurve,
    peak3Days,
    monthly,
    peakMonth: {
      month: peakMonthObj.month,
      label: peakMonthObj.label,
      expense: peakMonthObj.expense,
    },
    lowMonth: {
      month: lowMonthObj.month,
      label: lowMonthObj.label,
      expense: lowMonthObj.expense,
    },
    peakLowDiff,
    peakDrivers,
    top10PctDays,
    categories,
    brands,
    spotlightBrand,
    topSingleExpenses: topSingles.sort((a, b) => b.amount - a.amount).slice(0, 6),
    timeMemory: {
      peakHourRange,
      peakHourCount,
      lateNightCount,
      latestTx,
    },
    persona: {
      title: `「${titlePartA} · ${titlePartB}」`,
      tags: tags.slice(0, 5),
    },
  };
}
