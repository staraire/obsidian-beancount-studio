import type { PosterMetrics } from "./posterAnalytics";
import { JOURNAL_ASSETS, type JournalAssetKey } from "./posterJournalAssets";
import {
  buildJournalMemories,
  buildSavingsCopy,
  buildSeasons,
  formatJournalDateRange,
  isPartialYear,
  matchCategoryMeta,
  type MoneyFormatter,
} from "./posterJournalCopy";
import {
  renderMonthlyTrendSvg,
  renderSavingsRingSvg,
  renderYearHeatmapSvg,
} from "./posterJournalCharts";
import { bi, isZh } from "../i18n";

const finite = (n: number) => (Number.isFinite(n) ? n : 0);
const clamp01 = (n: number) => Math.min(1, Math.max(0, finite(n)));
const fmtPct = (n: number) => `${finite(n * 100).toFixed(1)}%`;

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function imgTag(
  key: JournalAssetKey,
  alt: string,
  cls = "",
  extraStyle = ""
): string {
  const asset = JOURNAL_ASSETS[key];
  const clsAttr = cls ? ` class="${cls}"` : "";
  const styleAttr = extraStyle ? ` style="${extraStyle}"` : "";
  return `<img src="${asset.src}" width="${asset.width}" height="${asset.height}" alt="${esc(alt)}"${clsAttr}${styleAttr} decoding="sync"/>`;
}

function postmarkSvg(year: number, topLabel: string, bottomLabel: string, size = 76): string {
  const uid = `bcs-jrnl-stamp-${year}-${topLabel.replace(/[^a-zA-Z0-9]/g, "")}`;
  return `<svg class="jrnl-stamp" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">
    <defs>
      <path id="${uid}-t" d="M 18,50 A 32,32 0 1,1 82,50"/>
      <path id="${uid}-b" d="M 82,50 A 32,32 0 1,1 18,50"/>
    </defs>
    <circle cx="50" cy="50" r="46" fill="none" stroke="#A56B42" stroke-width="1.3" opacity="0.52"/>
    <circle cx="50" cy="50" r="41" fill="none" stroke="#A56B42" stroke-width="0.7" stroke-dasharray="2.5 2.5" opacity="0.45"/>
    <line x1="17" y1="39" x2="83" y2="39" stroke="#A56B42" stroke-width="0.65" opacity="0.42"/>
    <line x1="17" y1="61" x2="83" y2="61" stroke="#A56B42" stroke-width="0.65" opacity="0.42"/>
    <text x="50" y="54.5" text-anchor="middle" font-size="16" font-weight="600" letter-spacing="1.2" fill="#A56B42" opacity="0.78" font-family="Georgia,serif">${year}</text>
    <text font-size="7.2" letter-spacing="1.8" fill="#88715C" opacity="0.78"><textPath href="#${uid}-t" startOffset="50%" text-anchor="middle">${esc(topLabel)}</textPath></text>
    <text font-size="6.8" letter-spacing="1.4" fill="#88715C" opacity="0.72"><textPath href="#${uid}-b" startOffset="50%" text-anchor="middle">${esc(bottomLabel)}</textPath></text>
  </svg>`;
}

function dividerSvg(): string {
  return `<div class="jrnl-divider" aria-hidden="true">
    <svg viewBox="0 0 360 16" width="100%" height="16" style="display:block">
      <line x1="0" y1="8" x2="162" y2="8" stroke="#DFCFB7" stroke-width="1.1" stroke-dasharray="4 5"/>
      <path d="M180 3.5 L184.5 8 L180 12.5 L175.5 8 Z" fill="#D6A04F" opacity="0.72"/>
      <circle cx="169" cy="8" r="1.4" fill="#C9B294"/>
      <circle cx="191" cy="8" r="1.4" fill="#C9B294"/>
      <line x1="198" y1="8" x2="360" y2="8" stroke="#DFCFB7" stroke-width="1.1" stroke-dasharray="4 5"/>
    </svg>
  </div>`;
}

export interface JournalPosterOptions {
  exportMode: boolean;
  privacyMode: boolean;
}

export function renderJournalPoster(
  m: PosterMetrics,
  money: MoneyFormatter,
  options: JournalPosterOptions
): { html: string; height: number; css: string } {
  const { privacyMode, exportMode } = options;
  const partial = isPartialYear(m);
  const dateRange = formatJournalDateRange(m);

  // Build top categories (max 5-6) + accurate "Other" remainder
  const MAX_CATS = 6;
  const positiveCats = m.categories.filter((c) => c.amount > 0);
  const visibleCats = positiveCats.slice(0, MAX_CATS).map((c) => ({
    account: c.account,
    name: c.name,
    amount: c.amount,
    share: c.share,
    meta: matchCategoryMeta(c.account, c.name),
  }));
  const restCats = positiveCats.slice(MAX_CATS);
  const shownSum = visibleCats.reduce((s, c) => s + c.amount, 0);
  const otherAmount = Math.max(0, Math.round((m.totalExpense - shownSum + Number.EPSILON) * 100) / 100);
  if (restCats.length > 0 && otherAmount > 0.01) {
    visibleCats.push({
      account: "Expenses:Other",
      name: bi("其他", "Other"),
      amount: otherAmount,
      share: m.totalExpense > 0 ? otherAmount / m.totalExpense : 0,
      meta: {
        assetKey: null,
        caption: bi("其余的日常点滴", "The rest of everyday life"),
      },
    });
  }

  // Seasons
  const seasons = buildSeasons(m);
  const activeMonths = m.monthly.filter((x) => x.expense > 0);
  const hasMonthlyPeak = activeMonths.length > 0;
  const hasMonthlyLow = activeMonths.length > 1;
  const peakMonth = hasMonthlyPeak
    ? activeMonths.reduce((a, b) => (b.expense > a.expense ? b : a))
    : null;
  const lowMonth = hasMonthlyLow
    ? activeMonths.reduce((a, b) => (b.expense < a.expense ? b : a))
    : null;

  // Savings
  const hasIncome = m.totalIncome > 0;
  const savingsCopy = buildSavingsCopy(m);
  const savingsRateText = hasIncome ? fmtPct(m.savingsRate) : "—";

  // Memories
  const memories = buildJournalMemories(m, money, privacyMode);

  // Dynamic hero font sizing so huge amounts or privacy masks never overflow
  const totalExpStr = money(m.totalExpense);
  const expFontSize = Math.max(22, Math.min(36, Math.floor(420 / Math.max(8, totalExpStr.length * 0.72))));
  const netStr = money(m.netSavings);
  const netFontSize = Math.max(22, Math.min(34, Math.floor(400 / Math.max(8, netStr.length * 0.72))));

  const catHtml = visibleCats.length
    ? visibleCats
        .map((c, idx) => {
          const barColors = ["#BC684B", "#D6A04F", "#829074", "#A56B42", "#81969A", "#C48A6A", "#B8A58C"];
          const barColor = barColors[idx % barColors.length];
          const iconEl = c.meta.assetKey
            ? imgTag(c.meta.assetKey, c.name, "jrnl-cat-img")
            : `<span class="jrnl-cat-dot" style="background:${barColor}" aria-hidden="true"></span>`;
          return `<div class="jrnl-cat-row">
            <div class="jrnl-cat-icon">${iconEl}</div>
            <div class="jrnl-cat-body">
              <div class="jrnl-cat-top">
                <span class="jrnl-cat-name">${esc(c.name)}</span>
                <span class="jrnl-cat-amt">${money(c.amount)}</span>
              </div>
              <div class="jrnl-cat-meta">
                <span class="jrnl-cat-cap">${esc(c.meta.caption)}</span>
                <span class="jrnl-cat-pct">${fmtPct(c.share)}</span>
              </div>
              <div class="jrnl-cat-track"><div class="jrnl-cat-fill" style="width:${(clamp01(c.share) * 100).toFixed(1)}%;background:${barColor}"></div></div>
            </div>
          </div>`;
        })
        .join("")
    : `<p class="jrnl-empty">${bi("这一年还没有支出记录。", "No expenses recorded for this period yet.")}</p>`;

  const seasonHtml = seasons
    .map((s, idx) => {
      const reverse = idx % 2 === 1;
      const netBadge =
        s.hasData && hasIncome
          ? `<div class="jrnl-season-sub">${bi("收入", "In")} <span class="jrnl-sage">${money(s.income)}</span> · ${bi("结余", "Net")} <span class="${s.net >= 0 ? "jrnl-caramel" : "jrnl-terra"}">${money(s.net)}</span></div>`
          : "";
      return `<div class="jrnl-season ${reverse ? "is-rev" : ""}">
        <div class="jrnl-season-art">
          ${imgTag(s.id, s.name, "jrnl-season-img")}
        </div>
        <div class="jrnl-season-copy">
          <div class="jrnl-season-en">${esc(s.enName)}</div>
          <div class="jrnl-season-title"><span>${esc(s.name)}</span><small>${esc(s.rangeLabel)}</small></div>
          <div class="jrnl-season-amt">${s.hasData ? money(s.expense) : bi("暂无记录", "No data")}</div>
          ${netBadge}
          <p class="jrnl-season-poem">${s.caption}</p>
        </div>
      </div>`;
    })
    .join("");

  const memoryHtml = memories
    .map((item) => {
      const hasArt = Boolean(item.assetKey);
      return `<div class="jrnl-memory ${hasArt ? "has-art" : ""}">
        <div class="jrnl-memory-copy">
          <div class="jrnl-memory-mark" aria-hidden="true">✦</div>
          <div>
            <h3>${esc(item.title)}</h3>
            <p>${esc(item.body)}</p>
          </div>
        </div>
        ${item.assetKey ? `<div class="jrnl-memory-art">${imgTag(item.assetKey, item.title, "jrnl-memory-img")}</div>` : ""}
      </div>`;
    })
    .join("");

  const trendNoteHtml = peakMonth
    ? `<div class="jrnl-trend-notes">
        <div class="jrnl-trend-note">
          <span class="jrnl-dot jrnl-dot-terra"></span>
          <span>${bi("支出最高", "Peak")}: <b>${esc(peakMonth.label)}</b> · ${money(peakMonth.expense)}</span>
        </div>
        ${
          lowMonth
            ? `<div class="jrnl-trend-note">
                <span class="jrnl-dot jrnl-dot-sage"></span>
                <span>${bi("最低活跃月", "Lowest active")}: <b>${esc(lowMonth.label)}</b> · ${money(lowMonth.expense)}</span>
              </div>`
            : ""
        }
      </div>`
    : `<p class="jrnl-empty">${bi("暂无月度支出数据。", "No monthly spending data yet.")}</p>`;

  const coverLead = isZh()
    ? partial
      ? `原来，<br>生活可以被写成文本。<br><span class="jrnl-lead-sub">这些认真记录下来的日子，<br>正在慢慢汇成你的这一年。</span>`
      : `原来，<br>生活可以被写成文本。<br><span class="jrnl-lead-sub">那些认真记录下来的日子，<br>终于在这里，汇成了一整年。</span>`
    : partial
      ? `Life, written in plain text.<br><span class="jrnl-lead-sub">Every entry along the way<br>is quietly becoming your year.</span>`
      : `Life, written in plain text.<br><span class="jrnl-lead-sub">All those carefully recorded days<br>have come together into one year.</span>`;

  const letterBody = isZh()
    ? partial
      ? `<p>这一年走到了这里，<br>有所得，也有所花。</p>
         <p>有些数字留在了账本里，<br>有些日子留在了记忆里。</p>
         <p>那些平凡的清晨，<br>那些匆忙的傍晚，<br>那些值得被记住的小事，</p>
         <p>一点一点，<br>拼成了走过的这些日子。</p>
         <p class="jrnl-letter-close">谢谢自己，认真地走过了这段时光。<br>愿接下来的每一天，<br>依然有值得记录的小事。</p>`
      : `<p>这一年，<br>有所得，也有所花。</p>
         <p>有些数字留在了账本里，<br>有些日子留在了记忆里。</p>
         <p>那些平凡的清晨，<br>那些匆忙的傍晚，<br>那些值得被记住的小事，</p>
         <p>一点一点，<br>拼成了这一年的生活。</p>
         <p class="jrnl-letter-close">谢谢自己，认真地生活了一年。<br>愿下一年，<br>依然有值得记录的小事。</p>`
    : partial
      ? `<p>So far this year,<br>there were gains, and there were moments spent.</p>
         <p>Some numbers stayed inside the ledger;<br>some days stayed inside memory.</p>
         <p>Quiet mornings,<br>hurried evenings,<br>little things worth keeping—</p>
         <p>piece by piece,<br>they shaped the days walked so far.</p>
         <p class="jrnl-letter-close">Thank you for living them thoughtfully.<br>May the days ahead hold many more<br>little moments worth writing down.</p>`
      : `<p>This year,<br>there were gains, and there were moments spent.</p>
         <p>Some numbers stayed inside the ledger;<br>some days stayed inside memory.</p>
         <p>Quiet mornings,<br>hurried evenings,<br>little things worth keeping—</p>
         <p>piece by piece,<br>they shaped the story of this year.</p>
         <p class="jrnl-letter-close">Thank you for living this year so wholeheartedly.<br>May the next one bring just as many<br>little moments worth writing down.</p>`;

  const html = `
  <div class="jrnl-paper-layer" aria-hidden="true"></div>

  <!-- Chapter 1: Cover -->
  <header class="jrnl-cover">
    <div class="jrnl-cover-art">
      ${imgTag("cover", bi("岁月手账封面水彩插画", "Watercolor cover illustration of a sunlit desk journal"), "jrnl-cover-img")}
      <div class="jrnl-cover-fade" aria-hidden="true"></div>
    </div>
    <div class="jrnl-ginkgo-accent" aria-hidden="true">
      ${imgTag("ginkgo", "", "jrnl-ginkgo-img")}
    </div>
    <div class="jrnl-cover-stamp">
      ${postmarkSvg(m.year, "JOURNAL", "MOMENTS", 74)}
    </div>
    <div class="jrnl-cover-text">
      <div class="jrnl-year">${m.year}</div>
      <h1 class="jrnl-title">${bi("岁月手账", "A Year in Little Moments")}</h1>
      <div class="jrnl-subtitle">${isZh() ? "A YEAR IN LITTLE MOMENTS" : "PERSONAL FINANCIAL JOURNAL"}</div>
      <div class="jrnl-short-rule" aria-hidden="true"></div>
      <p class="jrnl-lead">${coverLead}</p>
      <div class="jrnl-date-range">${esc(dateRange)}</div>
    </div>
  </header>

  ${dividerSvg()}

  <!-- Chapter 2: The Little Days -->
  <section class="jrnl-sec jrnl-days">
    <div class="jrnl-kicker">01 / THE LITTLE DAYS</div>
    <h2 class="jrnl-h2">${bi("那些认真生活的日子", "The Days You Kept")}</h2>
    <p class="jrnl-prose">${bi("这一年，你的账本里留下了", "Across this page, your ledger holds")}</p>
    <div class="jrnl-hero-stat">
      <span class="jrnl-hero-num">${m.txCount}</span>
      <span class="jrnl-hero-unit">${bi("笔消费记录", m.txCount === 1 ? "expense entry" : "expense entries")}</span>
    </div>
    <p class="jrnl-prose-sub">${
      m.activeDays > 0
        ? bi(
            `在 <b>${m.activeDays}</b> 个有消费记录的日子里，藏着生活的点点滴滴。`,
            `Spread across <b>${m.activeDays}</b> active days filled with small everyday traces.`
          )
        : bi("这一年还在等待第一笔日常记录。", "Waiting for your very first everyday entry.")
    }</p>
    <div class="jrnl-heatmap-wrap">
      <div class="jrnl-washi jrnl-washi-left" aria-hidden="true"></div>
      <div class="jrnl-heatmap-cap">
        <span>${bi(`${m.year} 年度记录日历`, `${m.year} Activity Calendar`)}</span>
        <span>${m.activeDays} / ${m.daysCovered} ${bi("天", "days")}</span>
      </div>
      ${renderYearHeatmapSvg(m, privacyMode)}
    </div>
    <div class="jrnl-days-footer">
      <p class="jrnl-closing-note">${bi("再平凡的一天，<br>也值得被好好记录。", "Even the quietest day<br>deserves to be remembered.")}</p>
      <div class="jrnl-pen-accent" aria-hidden="true">
        ${imgTag("pen", "", "jrnl-pen-img")}
      </div>
    </div>
  </section>

  ${dividerSvg()}

  <!-- Chapter 3: Where It Went -->
  <section class="jrnl-sec jrnl-cats">
    <div class="jrnl-kicker">02 / WHERE IT WENT</div>
    <h2 class="jrnl-h2">${bi("钱都变成了什么？", "Where Did It All Go?")}</h2>
    <p class="jrnl-prose">${partial ? bi("截至目前，你一共花了", "So far this year, you spent") : bi("这一年，你一共花了", "Over the year, you spent")}</p>
    <div class="jrnl-money-hero jrnl-terra" style="font-size:${expFontSize}px">${totalExpStr}</div>
    <p class="jrnl-prose-sub">${bi(
      "有些钱，变成了每天的三餐。有些钱，变成了回家的路。<br>还有一些，变成了生活里的小小期待。",
      "Some went into daily meals, some into getting home,<br>and some into the small joys you looked forward to."
    )}</p>
    <div class="jrnl-cat-list">
      ${catHtml}
    </div>
  </section>

  ${dividerSvg()}

  <!-- Chapter 4: Four Seasons & 12-Month Trend -->
  <section class="jrnl-sec jrnl-seasons">
    <div class="jrnl-kicker">03 / FOUR SEASONS</div>
    <h2 class="jrnl-h2">${bi("春夏秋冬，<br>生活有自己的节奏。", "Through the Seasons,<br>Life Finds Its Rhythm.")}</h2>
    <div class="jrnl-season-list">
      ${seasonHtml}
    </div>
    <div class="jrnl-trend-block">
      <div class="jrnl-trend-head">
        <span>${bi("十二个月消费起伏", "Monthly Spending Rhythm")}</span>
        <span class="jrnl-trend-unit">${esc(m.currency)}</span>
      </div>
      ${renderMonthlyTrendSvg(m, money, privacyMode)}
      ${trendNoteHtml}
    </div>
  </section>

  ${dividerSvg()}

  <!-- Chapter 5: For Tomorrow -->
  <section class="jrnl-sec jrnl-savings">
    <div class="jrnl-kicker">04 / FOR TOMORROW</div>
    <h2 class="jrnl-h2">${bi("留给未来的自己", "Saved for Tomorrow")}</h2>
    <p class="jrnl-prose-sub jrnl-center">${esc(savingsCopy.headline)}</p>
    <div class="jrnl-growth-stage">
      ${renderSavingsRingSvg(m.savingsRate, hasIncome, m.year)}
      <div class="jrnl-growth-art">
        ${imgTag("growth", bi("储蓄罐与成长绿植", "Young plant growing from a glass jar of coins"), "jrnl-growth-img")}
      </div>
    </div>
    <div class="jrnl-savings-hero">
      <div class="jrnl-money-hero ${m.netSavings >= 0 ? "jrnl-caramel" : "jrnl-terra"}" style="font-size:${netFontSize}px">${netStr}</div>
      <div class="jrnl-savings-label">${bi("年度结余", "Annual Net Balance")}</div>
    </div>
    <div class="jrnl-summary-strip">
      <div class="jrnl-summary-item">
        <span class="jrnl-sum-lbl">${bi("全年收入", "Income")}</span>
        <span class="jrnl-sum-val jrnl-sage">${money(m.totalIncome)}</span>
      </div>
      <div class="jrnl-summary-sep" aria-hidden="true"></div>
      <div class="jrnl-summary-item">
        <span class="jrnl-sum-lbl">${bi("全年支出", "Expense")}</span>
        <span class="jrnl-sum-val jrnl-terra">${money(m.totalExpense)}</span>
      </div>
      <div class="jrnl-summary-sep" aria-hidden="true"></div>
      <div class="jrnl-summary-item">
        <span class="jrnl-sum-lbl">${bi("储蓄率", "Savings Rate")}</span>
        <span class="jrnl-sum-val jrnl-caramel">${esc(savingsRateText)}</span>
      </div>
    </div>
    <p class="jrnl-savings-foot">${esc(savingsCopy.sub)}</p>
  </section>

  ${dividerSvg()}

  <!-- Chapter 6: Little Memories -->
  <section class="jrnl-sec jrnl-memories">
    <div class="jrnl-kicker">05 / LITTLE MEMORIES</div>
    <h2 class="jrnl-h2">${bi("那些藏在账本里的小事", "Quiet Footnotes in Your Ledger")}</h2>
    <div class="jrnl-memory-list">
      ${memoryHtml}
    </div>
  </section>

  <!-- Chapter 7: Letter & Closing -->
  <footer class="jrnl-ending">
    <div class="jrnl-letter">
      <div class="jrnl-washi jrnl-washi-top" aria-hidden="true"></div>
      <div class="jrnl-letter-title">${partial ? bi("写给这一段时光的自己", "A Note to Myself") : bi("写给这一年的自己", "A Letter to This Year")}</div>
      <div class="jrnl-letter-rule" aria-hidden="true"></div>
      <div class="jrnl-letter-body">
        ${letterBody}
      </div>
      <div class="jrnl-letter-date">${esc(dateRange)}</div>
    </div>
    <div class="jrnl-ending-art">
      <div class="jrnl-ending-fade" aria-hidden="true"></div>
      ${imgTag("ending", bi("合上的手账与黄昏窗台", "Closed ribbon-tied journal beside a sunset window"), "jrnl-ending-img")}
    </div>
    <div class="jrnl-colophon">
      <div class="jrnl-colophon-brand">
        <div class="jrnl-brand-name">Beancount Studio</div>
        <div class="jrnl-brand-tag">Your life, written in plain text.</div>
      </div>
      ${postmarkSvg(m.year, "ARCHIVED", "BEANCOUNT", 58)}
    </div>
  </footer>
  `;

  // Estimate height closely to actual layout height (~5160px ZH / ~5240px EN for 6 cats, 4 memories)
  const estHeight =
    655 + // cover
    540 + // chapter 2 days + heatmap + pen + dividers
    340 + visibleCats.length * 70 + // chapter 3 categories
    1090 + // chapter 4 four seasons + trend chart
    620 + // chapter 5 savings + growth ring
    130 + memories.length * 112 + // chapter 6 memories
    960 + // chapter 7 letter + ending art + colophon
    (isZh() ? 0 : 80);

  const paperUrl = JOURNAL_ASSETS.paper.src;
  const css = `
    body {
      background: ${exportMode ? "transparent" : "#E9DFCE"};
      color: #493426;
    }
    main {
      position: relative;
      overflow: hidden;
      background-color: #F8F1E3;
      color: #493426;
      font-family: "Microsoft YaHei","PingFang SC","Noto Sans CJK SC",system-ui,sans-serif;
    }
    .jrnl-paper-layer {
      position: absolute;
      inset: 0;
      pointer-events: none;
      background-image:
        radial-gradient(ellipse 420px 360px at 12% 24%, rgba(255,249,239,0.55), transparent 72%),
        radial-gradient(ellipse 380px 340px at 88% 58%, rgba(245,231,206,0.45), transparent 72%),
        url("${paperUrl}");
      background-repeat: no-repeat, no-repeat, repeat;
      background-size: auto, auto, 320px 320px;
      opacity: 0.72;
      z-index: 0;
    }
    header, section, footer, .jrnl-divider {
      position: relative;
      z-index: 1;
    }
    .jrnl-serif, .jrnl-title, .jrnl-h2,
    .jrnl-season-title span, .jrnl-letter-title,
    .jrnl-brand-name {
      font-family: "Source Han Serif SC","Noto Serif CJK SC","Songti SC","STSong","SimSun",Georgia,serif;
    }
    .jrnl-year, .jrnl-hero-num, .jrnl-money-hero {
      font-family: Georgia,"Times New Roman","Source Han Serif SC","Noto Serif CJK SC","Songti SC",serif;
      font-variant-numeric: tabular-nums;
    }
    .jrnl-divider {
      padding: 6px 54px;
    }
    .jrnl-kicker {
      font-size: 10.5px;
      letter-spacing: 2.2px;
      color: #A56B42;
      font-weight: 600;
      margin-bottom: 6px;
    }
    .jrnl-h2 {
      font-size: 24px;
      line-height: 1.32;
      font-weight: 600;
      color: #493426;
      margin: 0 0 12px;
      letter-spacing: 0.4px;
    }
    .jrnl-prose {
      font-size: 14.5px;
      color: #6B5340;
      margin: 0;
      line-height: 1.75;
    }
    .jrnl-prose-sub {
      font-size: 13.5px;
      color: #88715C;
      margin: 6px 0 0;
      line-height: 1.7;
    }
    .jrnl-prose-sub b {
      color: #493426;
      font-weight: 600;
    }
    .jrnl-center { text-align: center; }
    .jrnl-empty {
      font-size: 13px;
      color: #88715C;
      text-align: center;
      padding: 18px 0;
      font-style: italic;
    }
    .jrnl-sage { color: #69795A; }
    .jrnl-terra { color: #BC684B; }
    .jrnl-caramel { color: #A56B42; }

    /* Washi tape accents */
    .jrnl-washi {
      position: absolute;
      height: 15px;
      background: linear-gradient(90deg, rgba(223,207,183,0.58), rgba(240,227,204,0.72), rgba(223,207,183,0.52));
      border-left: 1px dashed rgba(165,107,66,0.28);
      border-right: 1px dashed rgba(165,107,66,0.28);
      pointer-events: none;
    }
    .jrnl-washi-left {
      width: 68px;
      top: -8px;
      left: 18px;
      transform: rotate(-3deg);
    }
    .jrnl-washi-top {
      width: 82px;
      top: -8px;
      left: 50%;
      margin-left: -41px;
      transform: rotate(-1.5deg);
    }

    /* Chapter 1: Cover */
    .jrnl-cover {
      position: relative;
      padding-bottom: 24px;
    }
    .jrnl-cover-art {
      position: relative;
      width: 100%;
      line-height: 0;
      overflow: hidden;
    }
    .jrnl-cover-img {
      width: 100%;
      height: auto;
      display: block;
    }
    .jrnl-cover-fade {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 92px;
      background: linear-gradient(to bottom, rgba(248,241,227,0) 0%, rgba(248,241,227,0.72) 60%, #F8F1E3 100%);
      pointer-events: none;
    }
    .jrnl-ginkgo-accent {
      position: absolute;
      top: 296px;
      left: -18px;
      width: 112px;
      opacity: 0.72;
      pointer-events: none;
      transform: scaleX(-1) rotate(-14deg);
      z-index: 3;
    }
    .jrnl-ginkgo-img {
      width: 100%;
      height: auto;
      display: block;
    }
    .jrnl-cover-stamp {
      position: absolute;
      top: 292px;
      right: 26px;
      transform: rotate(-11deg);
      pointer-events: none;
      z-index: 3;
    }
    .jrnl-cover-text {
      position: relative;
      padding: 0 34px;
      margin-top: -40px;
      text-align: center;
      z-index: 2;
    }
    .jrnl-year {
      font-size: 62px;
      line-height: 1;
      font-weight: 500;
      color: #A56B42;
      letter-spacing: 3px;
      margin-bottom: 8px;
      text-shadow: 0 1px 0 rgba(255,249,239,0.9);
    }
    .jrnl-title {
      font-size: 36px;
      line-height: 1.2;
      font-weight: 600;
      color: #493426;
      letter-spacing: 5px;
      margin: 0 0 6px;
    }
    .jrnl-subtitle {
      font-size: 11px;
      letter-spacing: 2.8px;
      color: #88715C;
      margin-bottom: 18px;
    }
    .jrnl-short-rule {
      width: 44px;
      height: 1.5px;
      background: #D6A04F;
      margin: 0 auto 18px;
      opacity: 0.7;
    }
    .jrnl-lead {
      font-family: "Source Han Serif SC","Noto Serif CJK SC","Songti SC","STSong",Georgia,serif;
      font-size: 16.5px;
      line-height: 1.85;
      color: #493426;
      margin: 0 0 18px;
    }
    .jrnl-lead-sub {
      display: inline-block;
      margin-top: 8px;
      font-size: 13.5px;
      color: #88715C;
      line-height: 1.75;
    }
    .jrnl-date-range {
      display: inline-block;
      font-size: 11.5px;
      letter-spacing: 2px;
      color: #88715C;
      border-top: 1px solid #DFCFB7;
      border-bottom: 1px solid #DFCFB7;
      padding: 5px 14px;
      margin-top: 4px;
    }

    /* Sections */
    .jrnl-sec {
      padding: 26px 32px;
    }

    /* Chapter 2: Days & Heatmap */
    .jrnl-hero-stat {
      display: flex;
      align-items: baseline;
      gap: 10px;
      margin: 6px 0 4px;
    }
    .jrnl-hero-num {
      font-size: 40px;
      line-height: 1.1;
      font-weight: 600;
      color: #493426;
    }
    .jrnl-hero-unit {
      font-size: 14px;
      color: #88715C;
    }
    .jrnl-heatmap-wrap {
      position: relative;
      margin-top: 22px;
      padding: 16px 12px 12px;
      background: rgba(255,249,239,0.72);
      border: 1px solid #E5D6BF;
      border-radius: 6px;
    }
    .jrnl-heatmap-cap {
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      color: #88715C;
      margin-bottom: 8px;
      padding: 0 2px;
    }
    .jrnl-days-footer {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      margin-top: 16px;
      gap: 10px;
    }
    .jrnl-closing-note {
      font-family: "Source Han Serif SC","Noto Serif CJK SC","Songti SC",Georgia,serif;
      font-size: 14px;
      line-height: 1.8;
      color: #6B5340;
      margin: 0 0 8px;
      padding-left: 10px;
      border-left: 2px solid #D6A04F;
    }
    .jrnl-pen-accent {
      width: 142px;
      flex-shrink: 0;
      margin-right: -18px;
      margin-bottom: -14px;
      opacity: 0.94;
    }
    .jrnl-pen-img {
      width: 100%;
      height: auto;
      display: block;
    }

    /* Chapter 3: Categories */
    .jrnl-money-hero {
      font-weight: 600;
      line-height: 1.15;
      margin: 8px 0 6px;
      letter-spacing: -0.3px;
    }
    .jrnl-cat-list {
      margin-top: 22px;
    }
    .jrnl-cat-row {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 12px 0;
      border-bottom: 1px dashed #DFCFB7;
    }
    .jrnl-cat-row:last-child {
      border-bottom: none;
    }
    .jrnl-cat-icon {
      width: 48px;
      height: 48px;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .jrnl-cat-img {
      max-width: 48px;
      max-height: 48px;
      width: auto;
      height: auto;
      display: block;
      object-fit: contain;
    }
    .jrnl-cat-dot {
      width: 16px;
      height: 16px;
      border-radius: 50%;
      opacity: 0.78;
      box-shadow: 0 0 0 5px rgba(223,207,183,0.45);
    }
    .jrnl-cat-body {
      flex: 1;
      min-width: 0;
    }
    .jrnl-cat-top {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 10px;
    }
    .jrnl-cat-name {
      font-size: 14.5px;
      font-weight: 600;
      color: #493426;
      overflow-wrap: anywhere;
    }
    .jrnl-cat-amt {
      font-size: 14.5px;
      font-weight: 600;
      color: #493426;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .jrnl-cat-meta {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
      margin: 2px 0 6px;
    }
    .jrnl-cat-cap {
      font-size: 11.5px;
      color: #88715C;
    }
    .jrnl-cat-pct {
      font-size: 11.5px;
      color: #A56B42;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .jrnl-cat-track {
      width: 100%;
      height: 4.5px;
      background: #EDE0CB;
      border-radius: 99px;
      overflow: hidden;
    }
    .jrnl-cat-fill {
      height: 100%;
      border-radius: 99px;
      opacity: 0.88;
    }

    /* Chapter 4: Four Seasons */
    .jrnl-season-list {
      margin-top: 18px;
      display: flex;
      flex-direction: column;
      gap: 22px;
    }
    .jrnl-season {
      display: grid;
      grid-template-columns: 52% 1fr;
      gap: 14px;
      align-items: center;
    }
    .jrnl-season.is-rev {
      grid-template-columns: 1fr 52%;
    }
    .jrnl-season.is-rev .jrnl-season-art {
      order: 2;
    }
    .jrnl-season.is-rev .jrnl-season-copy {
      order: 1;
      text-align: right;
    }
    .jrnl-season-art {
      position: relative;
      line-height: 0;
    }
    .jrnl-season-img {
      width: 100%;
      height: auto;
      display: block;
      border-radius: 6px;
      -webkit-mask-image: radial-gradient(ellipse 95% 92% at 50% 50%, #000 68%, transparent 100%);
      mask-image: radial-gradient(ellipse 95% 92% at 50% 50%, #000 68%, transparent 100%);
    }
    .jrnl-season-en {
      font-size: 9.5px;
      letter-spacing: 2px;
      color: #A56B42;
      opacity: 0.85;
      margin-bottom: 2px;
    }
    .jrnl-season-title {
      display: flex;
      align-items: baseline;
      gap: 8px;
      margin-bottom: 4px;
    }
    .jrnl-season.is-rev .jrnl-season-title {
      justify-content: flex-end;
    }
    .jrnl-season-title span {
      font-size: 23px;
      font-weight: 600;
      color: #493426;
      line-height: 1.1;
    }
    .jrnl-season-title small {
      font-size: 10.5px;
      color: #88715C;
    }
    .jrnl-season-amt {
      font-size: 15.5px;
      font-weight: 600;
      color: #BC684B;
      line-height: 1.3;
    }
    .jrnl-season-sub {
      font-size: 10.5px;
      color: #88715C;
      margin-top: 2px;
      line-height: 1.4;
    }
    .jrnl-season-poem {
      font-size: 12px;
      color: #6B5340;
      line-height: 1.65;
      margin: 7px 0 0;
    }
    .jrnl-trend-block {
      margin-top: 28px;
      padding-top: 18px;
      border-top: 1px dashed #DFCFB7;
    }
    .jrnl-trend-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      font-size: 12.5px;
      font-weight: 600;
      color: #493426;
      margin-bottom: 6px;
    }
    .jrnl-trend-unit {
      font-size: 11px;
      font-weight: 400;
      color: #88715C;
    }
    .jrnl-trend-notes {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 10px 18px;
      margin-top: 6px;
      font-size: 11.5px;
      color: #6B5340;
    }
    .jrnl-trend-note {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .jrnl-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      display: inline-block;
    }
    .jrnl-dot-terra { background: #BC684B; }
    .jrnl-dot-sage { background: #829074; }

    /* Chapter 5: Savings */
    .jrnl-savings {
      text-align: center;
    }
    .jrnl-growth-stage {
      position: relative;
      width: 216px;
      height: 216px;
      margin: 18px auto 6px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .jrnl-growth-stage > svg {
      position: absolute;
      inset: 0;
    }
    .jrnl-growth-art {
      position: relative;
      z-index: 2;
      width: 138px;
      height: 158px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .jrnl-growth-img {
      max-width: 100%;
      max-height: 100%;
      width: auto;
      height: auto;
      display: block;
      object-fit: contain;
    }
    .jrnl-savings-hero {
      margin-top: 2px;
    }
    .jrnl-savings-label {
      font-size: 12px;
      letter-spacing: 1.5px;
      color: #88715C;
      margin-top: 2px;
    }
    .jrnl-summary-strip {
      display: flex;
      align-items: stretch;
      justify-content: space-between;
      margin: 22px 0 16px;
      padding: 14px 8px;
      border-top: 1px solid #DFCFB7;
      border-bottom: 1px solid #DFCFB7;
    }
    .jrnl-summary-item {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      min-width: 0;
    }
    .jrnl-summary-sep {
      width: 1px;
      background: #DFCFB7;
      margin: 2px 4px;
    }
    .jrnl-sum-lbl {
      font-size: 11px;
      color: #88715C;
    }
    .jrnl-sum-val {
      font-size: 13.5px;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .jrnl-savings-foot {
      font-size: 12.5px;
      color: #88715C;
      margin: 0;
      line-height: 1.65;
    }

    /* Chapter 6: Little Memories */
    .jrnl-memory-list {
      margin-top: 16px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .jrnl-memory {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      padding: 14px 16px;
      background: rgba(255,249,239,0.58);
      border-left: 2.5px solid #D6A04F;
      border-radius: 0 6px 6px 0;
    }
    .jrnl-memory-copy {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      flex: 1;
      min-width: 0;
    }
    .jrnl-memory-mark {
      color: #D6A04F;
      font-size: 13px;
      line-height: 1.5;
      flex-shrink: 0;
    }
    .jrnl-memory h3 {
      font-family: "Source Han Serif SC","Noto Serif CJK SC","Songti SC",Georgia,serif;
      font-size: 15px;
      font-weight: 600;
      color: #493426;
      margin: 0 0 4px;
    }
    .jrnl-memory p {
      font-size: 12.8px;
      color: #6B5340;
      line-height: 1.68;
      margin: 0;
    }
    .jrnl-memory-art {
      width: 68px;
      flex-shrink: 0;
      line-height: 0;
    }
    .jrnl-memory-img {
      width: 100%;
      height: auto;
      display: block;
    }

    /* Chapter 7: Letter & Ending */
    .jrnl-ending {
      margin-top: 12px;
      padding-top: 12px;
    }
    .jrnl-letter {
      position: relative;
      z-index: 3;
      margin: 0 32px 6px;
      padding: 30px 26px 26px;
      background: rgba(255,249,239,0.82);
      border: 1px solid #E5D6BF;
      border-radius: 4px;
      text-align: center;
    }
    .jrnl-letter-title {
      font-size: 19px;
      font-weight: 600;
      color: #493426;
      letter-spacing: 2px;
      margin-bottom: 10px;
    }
    .jrnl-letter-rule {
      width: 34px;
      height: 1px;
      background: #C9B294;
      margin: 0 auto 16px;
    }
    .jrnl-letter-body {
      font-family: "Source Han Serif SC","Noto Serif CJK SC","Songti SC",Georgia,serif;
      font-size: 14px;
      line-height: 2;
      color: #5C4434;
    }
    .jrnl-letter-body p {
      margin: 0 0 12px;
    }
    .jrnl-letter-close {
      color: #493426;
      margin-top: 14px !important;
      margin-bottom: 0 !important;
    }
    .jrnl-letter-date {
      font-size: 10.5px;
      letter-spacing: 1.8px;
      color: #88715C;
      margin-top: 18px;
    }
    .jrnl-ending-art {
      position: relative;
      width: 100%;
      margin-top: 4px;
      line-height: 0;
      overflow: hidden;
    }
    .jrnl-ending-fade {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      height: 76px;
      background: linear-gradient(to bottom, #F8F1E3 0%, rgba(248,241,227,0.68) 45%, rgba(248,241,227,0) 100%);
      pointer-events: none;
      z-index: 2;
    }
    .jrnl-ending-img {
      width: 100%;
      height: auto;
      display: block;
    }
    .jrnl-colophon {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 18px 32px 24px;
      background: #F5E7CE;
      border-top: 1px solid #DFCFB7;
    }
    .jrnl-brand-name {
      font-size: 16px;
      font-weight: 600;
      color: #493426;
      letter-spacing: 0.8px;
    }
    .jrnl-brand-tag {
      font-size: 11px;
      color: #88715C;
      letter-spacing: 0.4px;
      margin-top: 2px;
    }
  `;

  return { html, height: estHeight, css };
}
