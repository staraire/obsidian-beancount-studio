import type { PosterMetrics } from "./posterAnalytics";
import { bi, isZh } from "../i18n";

export type MoneyFormatter = (value: number) => string;

export type JournalObjectAssetKey =
  | "food"
  | "coffee"
  | "home"
  | "travel"
  | "book"
  | "flower"
  | "camera";

export interface CategoryVisualMeta {
  assetKey: JournalObjectAssetKey | null;
  caption: string;
}

export interface JournalMemoryItem {
  title: string;
  body: string;
  assetKey?: JournalObjectAssetKey;
}

export interface SeasonSummary {
  id: "spring" | "summer" | "autumn" | "winter";
  name: string;
  enName: string;
  months: number[];
  rangeLabel: string;
  expense: number;
  income: number;
  net: number;
  hasData: boolean;
  caption: string;
}

export function isPartialYear(m: PosterMetrics): boolean {
  const yearEnd = `${m.year}-12-31`;
  const now = new Date();
  return m.year === now.getFullYear() && m.endDate < yearEnd;
}

export function formatJournalDateRange(m: PosterMetrics): string {
  const s = m.startDate.replace(/-/g, ".");
  const e = m.endDate.replace(/-/g, ".");
  return `${s} — ${e}`;
}

export function matchCategoryMeta(account: string, name: string): CategoryVisualMeta {
  const hay = `${account} ${name}`.toLowerCase();

  if (
    hay.includes("coffee") ||
    hay.includes("cafe") ||
    hay.includes("espresso") ||
    hay.includes("latte") ||
    hay.includes("咖啡") ||
    hay.includes("饮品")
  ) {
    return {
      assetKey: "coffee",
      caption: bi("一杯咖啡的时光", "Quiet moments over coffee"),
    };
  }

  if (
    hay.includes("food") ||
    hay.includes("dining") ||
    hay.includes("catering") ||
    hay.includes("grocery") ||
    hay.includes("meal") ||
    hay.includes("restaurant") ||
    hay.includes("餐饮") ||
    hay.includes("饮食") ||
    hay.includes("吃饭") ||
    hay.includes("外卖") ||
    hay.includes("买菜") ||
    hay.includes("水果") ||
    hay.includes("食堂")
  ) {
    return {
      assetKey: "food",
      caption: bi("好好吃饭的日子", "Warm meals along the way"),
    };
  }

  if (
    hay.includes("rent") ||
    hay.includes("housing") ||
    hay.includes("home") ||
    hay.includes("utilities") ||
    hay.includes("房租") ||
    hay.includes("住房") ||
    hay.includes("居住") ||
    hay.includes("水电") ||
    hay.includes("家居")
  ) {
    return {
      assetKey: "home",
      caption: bi("属于自己的生活空间", "A cozy corner to call home"),
    };
  }

  if (
    hay.includes("travel") ||
    hay.includes("rail") ||
    hay.includes("metro") ||
    hay.includes("train") ||
    hay.includes("flight") ||
    hay.includes("transport") ||
    hay.includes("transit") ||
    hay.includes("commute") ||
    hay.includes("car") ||
    hay.includes("fuel") ||
    hay.includes("旅行") ||
    hay.includes("旅游") ||
    hay.includes("交通") ||
    hay.includes("出行") ||
    hay.includes("车票") ||
    hay.includes("地铁") ||
    hay.includes("高铁") ||
    hay.includes("打车") ||
    hay.includes("养车")
  ) {
    return {
      assetKey: "travel",
      caption: bi("去看更远的风景", "Roads taken and places seen"),
    };
  }

  if (
    hay.includes("book") ||
    hay.includes("study") ||
    hay.includes("education") ||
    hay.includes("learning") ||
    hay.includes("course") ||
    hay.includes("学习") ||
    hay.includes("书籍") ||
    hay.includes("图书") ||
    hay.includes("阅读") ||
    hay.includes("教育")
  ) {
    return {
      assetKey: "book",
      caption: bi("写给未来的礼物", "Pages turned for tomorrow"),
    };
  }

  if (
    hay.includes("gift") ||
    hay.includes("flower") ||
    hay.includes("present") ||
    hay.includes("charity") ||
    hay.includes("礼物") ||
    hay.includes("心意") ||
    hay.includes("鲜花") ||
    hay.includes("人情")
  ) {
    return {
      assetKey: "flower",
      caption: bi("惦记一个人的心意", "Little tokens for someone dear"),
    };
  }

  if (
    hay.includes("entertain") ||
    hay.includes("photo") ||
    hay.includes("camera") ||
    hay.includes("movie") ||
    hay.includes("game") ||
    hay.includes("hobby") ||
    hay.includes("leisure") ||
    hay.includes("娱乐") ||
    hay.includes("摄影") ||
    hay.includes("电影") ||
    hay.includes("游戏") ||
    hay.includes("兴趣")
  ) {
    return {
      assetKey: "camera",
      caption: bi("留给自己的快乐", "Snapshots kept just for joy"),
    };
  }

  return {
    assetKey: null,
    caption: bi("生活里的日常开销", "Everyday life along the way"),
  };
}

export function buildSeasons(m: PosterMetrics): SeasonSummary[] {
  const specs: Array<{
    id: SeasonSummary["id"];
    name: string;
    enName: string;
    months: number[];
    rangeLabel: string;
    caption: string;
  }> = [
    {
      id: "spring",
      name: bi("春", "Spring"),
      enName: "SPRING",
      months: [3, 4, 5],
      rangeLabel: bi("3月 · 4月 · 5月", "Mar · Apr · May"),
      caption: bi(
        "风吹过花枝，<br>日子慢慢展开。",
        "Breezes brush the blossoms<br>as days quietly unfold."
      ),
    },
    {
      id: "summer",
      name: bi("夏", "Summer"),
      enName: "SUMMER",
      months: [6, 7, 8],
      rangeLabel: bi("6月 · 7月 · 8月", "Jun · Jul · Aug"),
      caption: bi(
        "阳光落在海面，<br>也落在这一年的账页上。",
        "Sunlight dances on the sea<br>and across these pages."
      ),
    },
    {
      id: "autumn",
      name: bi("秋", "Autumn"),
      enName: "AUTUMN",
      months: [9, 10, 11],
      rangeLabel: bi("9月 · 10月 · 11月", "Sep · Oct · Nov"),
      caption: bi(
        "金黄的树叶，<br>替时间留下了书签。",
        "Golden ginkgo leaves<br>keep time like soft bookmarks."
      ),
    },
    {
      id: "winter",
      name: bi("冬", "Winter"),
      enName: "WINTER",
      months: [12, 1, 2],
      rangeLabel: bi("12月 · 1月 · 2月", "Dec · Jan · Feb"),
      caption: bi(
        "忙碌了一年，<br>也该给自己一盏暖灯。",
        "After a long year,<br>keep a warm lamp waiting."
      ),
    },
  ];

  const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const maxMonthCovered = Number(m.endDate.slice(5, 7)) || 12;

  return specs.map((sp) => {
    const items = m.monthly.filter((x) => sp.months.includes(x.month));
    const expense = round2(items.reduce((s, x) => s + x.expense, 0));
    const income = round2(items.reduce((s, x) => s + x.income, 0));
    const net = round2(income - expense);
    const hasMonthInRange = sp.months.some((mo) => mo <= maxMonthCovered);
    const hasData = hasMonthInRange && (expense > 0 || income > 0);
    return {
      ...sp,
      expense,
      income,
      net,
      hasData,
    };
  });
}

export function buildSavingsCopy(m: PosterMetrics): { headline: string; sub: string } {
  const partial = isPartialYear(m);
  if (m.totalIncome <= 0 && m.totalExpense <= 0) {
    return {
      headline: bi("空白的一页，等待第一笔记录。", "A blank page waiting for its first entry."),
      sub: bi(
        "无论大小，每一次记录都会成为未来的线索。",
        "Every small note becomes a memory worth keeping."
      ),
    };
  }
  if (m.totalIncome <= 0) {
    return {
      headline: bi(
        "这一页只记录了支出，还没有记下收入。",
        "Only expenses are recorded on this page so far."
      ),
      sub: bi(
        "随时补上收入账户，就能看见更完整的年度结余。",
        "Add income accounts anytime to see the full balance."
      ),
    };
  }
  if (m.totalExpense <= 0) {
    return {
      headline: bi(
        "这一年只留下了收入的足迹。",
        "Only income entries are recorded for this period."
      ),
      sub: bi(
        "认真积累的每一笔，都为以后的日子留出了空间。",
        "Every entry set aside leaves room for tomorrow."
      ),
    };
  }
  if (m.netSavings > 0) {
    return {
      headline: partial
        ? bi(
            "认真生活的同时，你也为接下来的日子留下了一份准备。",
            "While living fully, you have kept something aside for the days ahead."
          )
        : bi(
            "认真生活的同时，你也为未来留下了一份准备。",
            "While living fully, you also left a quiet gift for tomorrow."
          ),
      sub: bi(
        "不必急着抵达哪里，每一点积累都在温柔地支撑你。",
        "No need to rush; every bit saved gently supports what comes next."
      ),
    };
  }
  if (m.netSavings < 0) {
    return {
      headline: bi(
        "有些年份用来积累，有些年份用来经历。",
        "Some years are for saving; some years are for living through."
      ),
      sub: bi(
        "谢谢自己，认真走过了这一年。",
        "Thank you for walking faithfully through this year."
      ),
    };
  }
  return {
    headline: bi("收支刚好持平，生活稳稳地走在轨道上。", "Income and spending balanced right on the mark."),
    sub: bi(
      "把每一分都花在了需要的当下，也是一种从容。",
      "Meeting each day as it comes has its own quiet grace."
    ),
  };
}

export function buildJournalMemories(
  m: PosterMetrics,
  money: MoneyFormatter,
  privacyMode: boolean
): JournalMemoryItem[] {
  const items: JournalMemoryItem[] = [];

  // 1. Coffee transactions (never equate tx count to cups)
  const coffeeCat = m.categories.find((c) => {
    const h = `${c.account} ${c.name}`.toLowerCase();
    return h.includes("coffee") || h.includes("cafe") || h.includes("咖啡");
  });
  const coffeeBrand = m.brands.find((b) => {
    const h = b.name.toLowerCase();
    return h.includes("咖啡") || h.includes("coffee") || h.includes("starbucks") || h.includes("luckin");
  });
  const coffeeCount = coffeeCat?.count ?? coffeeBrand?.count ?? 0;
  const coffeeAmount = coffeeCat?.amount ?? coffeeBrand?.amount ?? 0;
  if (coffeeCount >= 2) {
    const amountLine = privacyMode
      ? ""
      : bi(`，合计 ${money(coffeeAmount)}`, `, totaling ${money(coffeeAmount)}`);
    items.push({
      assetKey: "coffee",
      title: bi(`${coffeeCount} 次咖啡消费`, `${coffeeCount} coffee entries`),
      body: bi(
        `这一年，你记录了 ${coffeeCount} 次咖啡消费${amountLine}。有些日子，是从一杯咖啡开始的。`,
        `This year you logged ${coffeeCount} coffee transactions${amountLine}. Some days softly begin with a warm cup.`
      ),
    });
  }

  // 2. Active months trace
  const activeMonthsCount = m.monthly.filter((x) => x.expense > 0 || x.income > 0).length;
  if (activeMonthsCount >= 2) {
    items.push({
      title:
        activeMonthsCount === 12
          ? bi("十二个月都有痕迹", "Every month remembered")
          : bi(`${activeMonthsCount} 个月的足迹`, `${activeMonthsCount} months recorded`),
      body:
        activeMonthsCount === 12
          ? bi(
              "翻开十二个月的账页，每个月都有生活留下的痕迹。",
              "Turn through all twelve pages — every single month left a trace of everyday life."
            )
          : bi(
              `翻开十二个月的账页，有 ${activeMonthsCount} 个月留下了生活记录。`,
              `Across the twelve pages of the year, ${activeMonthsCount} months hold your recorded moments.`
            ),
    });
  }

  // 3. Positive-net months (only when income exists)
  const positiveMonths = m.monthly.filter((x) => x.net > 0).length;
  if (m.totalIncome > 0 && positiveMonths >= 1) {
    items.push({
      title: bi(`${positiveMonths} 个月收大于支`, `${positiveMonths} surplus months`),
      body: bi(
        `这一年，你有 ${positiveMonths} 个月的收入高于支出。每一点积累，都在悄悄改变未来。`,
        `${positiveMonths} month${positiveMonths === 1 ? "" : "s"} ended with income above spending. Quiet steps slowly shape tomorrow.`
      ),
    });
  }

  // 4. Active days & peak weekday (neutral, factual)
  if (m.activeDays >= 5 && m.peakWeekday.txCount > 0) {
    const weekdayLabel = isZh() ? m.peakWeekday.label : m.peakWeekday.label;
    items.push({
      title: bi(`${m.activeDays} 个有记录的日子`, `${m.activeDays} active days`),
      body: bi(
        `在 ${m.daysCovered} 天的跨度里，有 ${m.activeDays} 天留下了支出记录；${weekdayLabel}的笔数和日均最为醒目。`,
        `Across ${m.daysCovered} days, ${m.activeDays} held spending entries, with ${weekdayLabel} showing the highest daily rhythm.`
      ),
    });
  }

  // 5. Fallback if very sparse data
  if (items.length === 0) {
    if (m.txCount > 0) {
      items.push({
        title: bi("故事刚刚开始", "Just getting started"),
        body: bi(
          `账本里已经留下了 ${m.txCount} 笔记录。每一次落笔，都在替未来的自己保存记忆。`,
          `${m.txCount} entries are already safely noted down — little keepsakes for your future self.`
        ),
      });
    } else {
      items.push({
        title: bi("一页安静的留白", "A quiet blank page"),
        body: bi(
          "还没有足够的记录来拼凑这一年的片段。随时可以从下一笔日常开销开始书写。",
          "There aren't enough entries yet to sketch these moments. Whenever you're ready, begin with the next simple note."
        ),
      });
    }
  }

  return items.slice(0, 4);
}
