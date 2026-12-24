import type { PosterMetrics, PosterRenderOptions, PosterStyleId, PosterStyleMeta } from "./posterAnalytics";
import { bi, getLocale, isZh } from "../i18n";

export function getPosterStyles(): PosterStyleMeta[] {
  return [
    {
      id: "editorial",
      name: bi("纸感叙事", "Editorial Paper"),
      subtitle: bi("美数课风", "Data Journalism"),
      badge: bi("年度特刊", "Special Issue"),
      previewColors: ["#f6f3ee", "#6e8ca0", "#b8563c"],
      description: bi(
        "从每一天的支出，读懂六个消费规律。",
        "Six spending patterns told through daily data."
      ),
    },
    {
      id: "wrapped",
      name: bi("霓虹黑胶", "Neon Vinyl"),
      subtitle: bi("Wrapped 潮流风", "Wrapped Replay"),
      badge: bi("年度回放", "Year Replay"),
      previewColors: ["#0c0e16", "#f5b942", "#ff5f6d"],
      description: bi(
        "重温常去的店和印象深刻的消费瞬间。",
        "Revisit favorite spots and standout moments."
      ),
    },
    {
      id: "receipt",
      name: bi("热敏小票", "Thermal Receipt"),
      subtitle: bi("复古清单风", "Retro Check"),
      badge: bi("年度结账", "Annual Bill"),
      previewColors: ["#faf9f5", "#1f2328", "#bc3934"],
      description: bi(
        "把一年的分类、商户和大额消费印在一张小票上。",
        "Categories, top merchants & big items on one slip."
      ),
    },
    {
      id: "bento",
      name: bi("暖阳手账", "Sunny Bento"),
      subtitle: bi("财富全景风", "Wealth Yearbook"),
      badge: bi("年度盘点", "Year in Review"),
      previewColors: ["#fff7ed", "#ea580c", "#059669"],
      description: bi(
        "一览收支、储蓄与下一年的计划。",
        "Income, savings, and next year at a glance."
      ),
    },
  ];
}

export const POSTER_STYLES: PosterStyleMeta[] = getPosterStyles();

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
const e = escapeHtml;
const finite = (n: number) => (Number.isFinite(n) ? n : 0);
const pct = (n: number) => finite(n * 100).toFixed(1) + "%";
const clamp = (n: number) => Math.min(1, Math.max(0, finite(n)));
const max = (values: number[]) => Math.max(0, ...values.map(finite)) || 1;
const svg = (height: number, content: string, width = 400) =>
  `<svg viewBox="0 0 ${width} ${height}" width="100%" style="display:block">${content}</svg>`;
const dot = (x: number, y: number, r: number, color: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;
const rect = (x: number, y: number, w: number, h: number, color: string, r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}" rx="${r}"/>`;
const tick = (x: number, y: number, label: string, color = "currentColor", anchor = "middle") =>
  `<text x="${x}" y="${y}" fill="${color}" text-anchor="${anchor}" font-size="13">${e(label)}</text>`;

function columns(values: number[], labels: string[], color: (i: number) => string, neon = false) {
  const step = 400 / (values.length || 1);
  const ceiling = max(values);
  return svg(
    166,
    values
      .map((v, i) => {
        const h = 130 * clamp(v / ceiling);
        const x = step * (i + 0.5);
        const w = step * 0.66;
        return (
          rect(x - w / 2, 6, w, 130, neon ? "#ffffff10" : "#00000008", neon ? 8 : 0) +
          rect(x - w / 2, 136 - h, w, h, color(i), neon ? 8 : 0) +
          (labels[i] ? tick(x, 157, labels[i]) : "")
        );
      })
      .join("")
  );
}

function curves(a: number[], b: number[], labels: string[], colors: string[], area = false) {
  const ceiling = max([...a, ...b]);
  const x = (i: number) => 20 + (360 * i) / Math.max(1, labels.length - 1);
  return svg(
    180,
    [10, 55, 100, 145].map((y) => rect(20, y, 360, 1, "#87959c40")).join("") +
      [a, b]
        .map((series, j) => {
          const points = series.map((v, i) => [x(i), 145 - 135 * clamp(v / ceiling)]);
          if (!points.length) return "";
          const path = "M" + points.join(" L");
          return (
            (area ? `<path d="${path} V145 H20 Z" fill="${colors[j]}" opacity=".1"/>` : "") +
            `<path d="${path}" stroke="${colors[j]}" stroke-width="3" fill="none" stroke-linejoin="round"/>` +
            points.map(([px, py]) => dot(px, py, 3.5, colors[j])).join("")
          );
        })
        .join("") +
      labels.map((l, i) => tick(x(i), 169, l)).join("")
  );
}

function matrix(count: number, hot: (i: number) => boolean, cols: number) {
  if (!count) return "";
  const step = 400 / cols;
  return svg(
    Math.ceil(count / cols) * step,
    Array.from({ length: count }, (_, i) =>
      dot(((i % cols) + 0.5) * step, (Math.floor(i / cols) + 0.5) * step, step * 0.34, hot(i) ? "#b8563c" : "#6e8ca0")
    ).join("")
  );
}

type Money = (value: number) => string;
const row = (left: string, right: string) => `<div class="row"><span>${left}</span><b>${right}</b></div>`;
const tags = (m: PosterMetrics) => m.persona.tags.map((t) => `<span class="pill"># ${e(t)}</span>`).join(" ");
const emptyText = () => `<p>${bi("暂无记录", "No records")}</p>`;

function editorial(m: PosterMetrics, money: Money) {
  const { dailySeries: days, concentration: c, peakWeekday: p, lowWeekday: l, diningCurve: d, peak3Days: w, monthly: months, top10PctDays: t } = m;
  const red = "#b8563c", blue = "#6e8ca0", gold = "#c58f55";
  const ceiling = max(days.map((v) => v.amount));
  const sun = svg(
    400,
    days
      .map((v, i) => {
        const h = 10 + 74 * Math.sqrt(clamp(v.amount / ceiling));
        return `<path transform="rotate(${(360 * i) / days.length} 200 200)" d="M200 87 v-${h}" stroke="${v.amount >= m.highSpendThreshold ? red : v.amount > 0 ? blue : "#ddd7cd"}" stroke-width="1.6"/>`;
      })
      .join("") + dot(200, 200, 108, "white")
  );
  const section = (name: string, caption: string, title: string, body: string) =>
    `<section>${row(name, caption)}<h2>${title}</h2>${body}</section>`;
  const n = c.bottomCount + c.topCount;
  const cols = Math.max(20, Math.ceil(Math.sqrt(n * 2)));
  const drivers = m.peakDrivers.slice(0, 3);
  const total = money(m.totalExpense);
  const html = `${row(bi(`${m.year} · 年度消费报告`, `${m.year} · ANNUAL REPORT`), e(m.startDate) + " — " + e(m.endDate))}
    <h1>${bi("这一年，钱都去哪了？", "Where did the money go?")}</h1>
    <div class="sun">${sun}<div>${bi("全年总支出", "Total Spent")}<strong style="font-size:${Math.max(12, Math.min(28, 300 / total.length))}px">${total}</strong>${bi(`${m.year} / ${m.daysCovered} 天`, `${m.year} / ${m.daysCovered} days`)}</div></div>
    <center>${bi("从正上方顺时针，每天一线", "Clockwise from top, one ray per day")}&emsp;<em>${bi(`高支出 ≥ ${money(m.highSpendThreshold)} · ${m.highSpendDaysCount} 天`, `Peak ≥ ${money(m.highSpendThreshold)} · ${m.highSpendDaysCount} days`)}</em></center>
    ${section(
      bi("01 / 消费集中度", "01 / CONCENTRATION"),
      "THE BIG N",
      n
        ? bi(`<em>${c.topCount} 笔</em>，抵得上另外 ${c.bottomCount} 笔。`, `<em>${c.topCount} txns</em> matched the other ${c.bottomCount}.`)
        : bi("这一年还没有消费记录。", "No expenses recorded yet."),
      matrix(n, (i) => i >= c.bottomCount, cols) +
        row(bi("每点一笔 · 蓝为小额，红为大额", "One dot per txn · blue small, red large"), bi("单笔中位数 ", "Median ") + money(c.medianTx))
    )}
    ${section(
      bi("02 / 一周节奏", "02 / WEEKLY RHYTHM"),
      "7 DAYS",
      m.peakToLowRatio > 0
        ? bi(`过一个${e(p.label)}，够过 <em>${m.peakToLowRatio}</em> 个${e(l.label)}。`, `One ${e(p.label)} equals <em>${m.peakToLowRatio}</em> ${e(l.label)}s.`)
        : m.txCount
          ? bi(`${e(p.label)}花得最多，日均 ${money(p.avgAmount)}。`, `${e(p.label)} leads at ${money(p.avgAmount)}/day.`)
          : bi("七天的支出都为零。", "Zero spending across all weekdays."),
      columns(m.weekdayAvg.map((v) => v.avgAmount), m.weekdayAvg.map((v) => v.label), (i) => (i === p.weekday ? red : i === l.weekday ? gold : blue)) +
        row(bi("日均最高 ", "Peak avg ") + money(p.avgAmount), bi("最低 ", "Low ") + money(l.avgAmount))
    )}
    ${section(
      bi("03 / 饮食曲线", "03 / FOOD CURVE"),
      "FRI — SUN",
      bi(`周五到周日，占外出用餐支出的 <em>${pct(d.weekendShare)}</em>。`, `Fri–Sun accounted for <em>${pct(d.weekendShare)}</em> of dining out.`),
      row(bi("<em>● 外出用餐</em>", "<em>● Dining</em>"), bi("● 买菜 · 按星期看日均支出", "● Grocery · daily average")) +
        curves(d.days.map((v) => v.diningAvg), d.days.map((v) => v.groceryAvg), d.days.map((v) => v.label), [red, blue])
    )}
    ${section(
      bi("04 / 三天高潮", "04 / PEAK 3 DAYS"),
      e(w.monthLabel),
      w.monthTotal
        ? bi(`短短三天，花掉当月的 <em>${pct(w.shareOfMonth)}</em>。`, `Three days drove <em>${pct(w.shareOfMonth)}</em> of the month.`)
        : bi("还没有连续三天的消费可比较。", "Not enough data for a 3-day peak."),
      columns(w.monthDaily.map((v) => v.amount), w.monthDaily.map((v) => (v.day === 1 || v.day % 5 === 0 ? String(v.day) : "")), (i) => (w.monthDaily[i].inPeak ? red : blue)) +
        `<div class="three">${w.days.map((v) => `<div>${e(v.label)} ${e(v.weekdayLabel)}<br><em>${money(v.amount)}</em></div>`).join("")}</div>`
    )}
    ${section(
      bi("05 / 消费起伏", "05 / MONTHLY SWING"),
      "LOW → HIGH",
      bi(`${e(m.lowMonth.label)}与${e(m.peakMonth.label)}，相差 <em>${money(m.peakLowDiff)}</em>。`, `${e(m.lowMonth.label)} to ${e(m.peakMonth.label)}: a <em>${money(m.peakLowDiff)}</em> gap.`),
      svg(
        288,
        months
          .map(
            (v, i) =>
              tick(0, i * 24 + 17, v.label, "currentColor", "start") +
              rect(44, i * 24 + 5, 240 * clamp(v.expense / (m.peakMonth.expense || 1)), 14, v.month === m.peakMonth.month ? red : v.month === m.lowMonth.month ? gold : blue) +
              tick(400, i * 24 + 17, money(v.expense), "currentColor", "end")
          )
          .join("")
      ) + drivers.map((v) => row(e(v.name), (v.diff > 0 ? "+" : "") + money(v.diff))).join("")
    )}
    ${section(
      bi("06 / 10% 定律", "06 / TOP 10% DAYS"),
      `${t.topDayCount} / ${m.daysCovered}`,
      bi(`花得最多的那一成日子，贡献了 <em>${pct(t.topShare)}</em> 的支出。`, `The priciest 10% of days drove <em>${pct(t.topShare)}</em> of spending.`),
      matrix(t.dailyMask.length, (i) => t.dailyMask[i], 25) +
        row(bi("每点一天 · 红色为高消费日", "One dot per day · red = top 10%"), `${m.year} / ${bi("完", "END")}`)
    )}`;
  return {
    html,
    height: 2580 + (Math.ceil(n / cols) * 400) / cols + drivers.length * 22,
    css: `
    main{padding:28px 30px;background:radial-gradient(circle at 90% 6%,#f8ebe0,transparent 22%),#f6f3ee;color:#354853}
    h1,h2,strong{font-family:"Songti SC","STSong","Noto Serif SC",Georgia,serif}
    h1{text-align:center;font-size:35px;margin:25px 0 8px}
    .sun{position:relative}.sun div{position:absolute;inset:0;margin:auto;width:194px;height:fit-content;text-align:center}
    strong{display:block;margin:6px 0}em{font-style:normal;color:#b8563c}
    section{margin-top:26px;border-top:1px solid #aeb7b8;padding-top:16px}
    section:nth-of-type(even){background:#edf2f4;margin-inline:-30px;padding:16px 30px 22px}
    section .row{color:#577487}h2{font-size:23px;line-height:1.4;margin:12px 0}
    section svg{margin:10px 0}center{font-size:12px}`,
  };
}

function wrapped(m: PosterMetrics, money: Money) {
  const { spotlightBrand: s, timeMemory: { latestTx: late }, peakWeekday: p } = m;
  const biggest = m.topSingleExpenses[0];
  const brands = m.brands.slice(0, 10);
  const cats = m.categories.slice(0, 6);
  const html = `${row("BEANCOUNT&emsp;/&emsp;REPLAY", m.year + "&emsp;● LIVE")}
    <h1>${bi(`认真生活了<br><strong>${m.activeDays}</strong> 天`, `You lived actively<br><strong>${m.activeDays}</strong> days`)}</h1>
    <article>${bi("年度总支出", "Annual Total")} <span class="pill">${bi("储蓄率", "Savings")} ${pct(m.savingsRate)}</span>
    <h3>${money(m.totalExpense)}</h3>
    <div class="three"><div>${bi("总消费笔数", "Transactions")}<br><b>${m.txCount}</b></div><div>${bi("日均", "Daily Avg")}<br><b>${money(m.avgPerDay)}</b></div><div>${bi("笔均", "Per Txn")}<br><b>${money(m.avgPerTx)}</b></div></div></article>
    <article class="spot">★&emsp;SPOTLIGHT BRAND
    ${
      s
        ? `<h3>${e(s.emoji)} ${e(s.name)}</h3>
      ${s.count} ${bi("笔", "visits")} · ${money(s.amount)}${s.thursdayCount ? ` · ${bi(`周四打卡 ${s.thursdayCount} 次`, `${s.thursdayCount} Thu visits`)}` : ""}
      ${s.topStore ? `<div>${bi("最常去", "Top Spot")} ▸ ${e(s.topStore)}</div>` : ""}
      ${s.maxTx ? `<div>${bi("最高单笔", "Max Order")} ▸ ${e(s.maxTx.date)}&emsp;${money(s.maxTx.amount)}</div>` : ""}`
        : `<h3>${bi("本年度自由探索", "Free Explorer")}</h3>${bi("还没有常驻品牌。", "No standout repeat brand yet.")}`
    }
    </article>
    <h2>01&emsp;BRAND FOOTPRINTS</h2>
    <div class="grid">${brands.map((v) => `<article><b>${e(v.emoji)} ${e(v.name)}</b><div>${money(v.amount)} · ${v.count}${bi(" 笔", "x")}</div>${bi(`平均每 ${v.freqDays} 天一次`, `Every ${v.freqDays}d avg`)}</article>`).join("") || emptyText()}</div>
    <h2>02&emsp;MONTHLY RHYTHM</h2>
    ${row(bi("消费音量 / 月", "Spend Volume / Mo"), m.totalExpense ? `${e(m.peakMonth.label)} ${bi("达到峰值", "peaked at")}&emsp;${money(m.peakMonth.expense)}` : bi("全年静音", "Silent year"))}
    ${columns(m.monthly.map((v) => v.expense), m.monthly.map((v) => String(v.month)), (i) => (m.monthly[i].month === m.peakMonth.month ? "#f5b942" : "#38bdf8"), true)}
    <h2>03&emsp;SPENDING DNA</h2>
    ${cats.map((v, i) => row(e(v.name), money(v.amount) + " / " + pct(v.share)) + `<div class="track"><div style="width:${100 * clamp(v.share)}%;background:${["#ff5f6d", "#f5b942", "#38bdf8"][i % 3]}"></div></div>`).join("") || emptyText()}
    <h2>04&emsp;MEMORIES</h2>
    ${biggest ? `<article>${bi("最贵的一次", "Biggest Spend")}&emsp;/&emsp;${e(biggest.date)}${row(e(biggest.payee || biggest.categoryName), money(biggest.amount))}</article>` : ""}
    <article>${m.txCount ? row(p.weekday >= 5 ? bi("周末派", "Weekend Spender") : bi("工作日派", "Weekday Spender"), `${e(p.label)} ${bi("日均最高", "peak avg")} ${money(p.avgAmount)}`) : bi("还在等待第一笔消费", "Waiting for your first transaction")}</article>
    ${late ? `<article>${bi("最晚的一笔", "Latest Purchase")}&emsp;/&emsp;${e(late.date)}&emsp;${e(late.time)}${row(e(late.payee || late.narration), money(late.amount))}</article>` : ""}
    <footer><h3>${e(m.persona.title)}</h3>${tags(m)}<strong>${m.year}</strong></footer>`;
  return {
    html,
    height: 1470 + (!brands.length ? 48 : 0) + (!cats.length ? 48 : 0) + Math.ceil(brands.length / 2) * 99 + cats.length * 44 + (late ? 90 : 0) + (biggest ? 90 : 0),
    css: `
    main{padding:30px 24px;background:radial-gradient(ellipse 330px 400px at 100% 0,#f5b94238,transparent),radial-gradient(ellipse 360px 500px at 0 42%,#ff5f6d22,transparent),radial-gradient(ellipse 340px 460px at 95% 85%,#38bdf822,transparent),#0c0e16;color:#f4f5ff}
    h1{font-size:40px;line-height:1.08;margin:32px 0;letter-spacing:-2px;position:relative;isolation:isolate}
    h1:after{content:"";position:absolute;z-index:-1;right:0;top:-8px;width:156px;height:156px;border-radius:50%;background:radial-gradient(circle,#111 4%,#ff5f6d 5% 26%,transparent 27%),repeating-radial-gradient(#141523 0 3px,#474452 4px 5px)}
    strong{font-size:88px;color:#f5b942;letter-spacing:-4px}h2{font-size:18px;letter-spacing:2px;color:#38bdf8;margin:34px 0 15px}
    h3{font-size:30px;margin:6px 0}article{background:#ffffff0d;border:1px solid #ffffff24;border-radius:16px;padding:16px;margin:10px 0}
    .spot{background:linear-gradient(115deg,#890e32,#d23339 75%,#f5b942);color:#fff1ba}
    .grid article{margin:0;padding:13px;color:#c4c7d8}.grid b{color:white;font-size:16px}
    .pill{color:#f5b942;background:#f5b94220}.track{background:#ffffff18;margin:4px 0 14px}.track div{height:6px}
    footer{margin-top:32px;text-align:center;border-top:1px solid #ffffff40;padding-top:20px}footer strong{display:block;line-height:1.2}`,
  };
}

function receipt(m: PosterMetrics, money: Money, exportMode: boolean) {
  const paper = "#faf9f5";
  const edge = svg(8, `<path fill="${paper}" d="M0 8${"l8 -8 8 8".repeat(25)}Z"/>`);
  const seed = m.year + "-" + m.txCount;
  const bits = Array.from(seed, (c) => c.charCodeAt(0).toString(2).padStart(8, "0")).join("");
  let x = 0;
  const code = Array.from(bits, (bit) => {
    const w = bit === "1" ? 3 : 1;
    const bar = rect(x, 0, w, 32, "#1f2328");
    x += w + 1;
    return bar;
  }).join("");
  const shops = m.brands.slice(0, 8), big = m.topSingleExpenses.slice(0, 5);
  const table = (items: { name: string; count: number; amount: number }[]) =>
    `<table><thead><tr><th>${bi("名称", "ITEM")}</th><th>${bi("笔数×均价", "QTY×AVG")}</th><th>${bi("小计", "SUBTOTAL")}</th></tr></thead><tbody>${items.map((v) => `<tr><td>${e(v.name)}</td><td>${v.count}×${money(v.amount / (v.count || 1))}</td><td>${money(v.amount)}</td></tr>`).join("")}</tbody></table>${items.length ? "" : emptyText()}`;
  const brand = m.spotlightBrand;
  const equivalent =
    brand && brand.avgPerTx > 0
      ? bi(
          `按${e(brand.name)}的笔均消费折算，全年支出相当于 ${Math.floor(m.totalExpense / brand.avgPerTx)} 次光顾。`,
          `At ${e(brand.name)}'s avg order, your yearly spend equals ${Math.floor(m.totalExpense / brand.avgPerTx)} visits.`
        )
      : big.length && m.avgPerDay > 0
        ? bi(
            `最大一笔相当于平时 ${(big[0].amount / m.avgPerDay).toFixed(1)} 天的开销。`,
            `Your largest purchase equals ${(big[0].amount / m.avgPerDay).toFixed(1)} days of average spending.`
          )
        : bi("暂没有可换算的支出。", "No comparable spending yet.");
  const html = `${edge}<section>
    <h1>${e(m.ledgerName)} · ANNUAL RECEIPT</h1>
    ${row("POS#" + m.year, e(m.startDate) + " — " + e(m.endDate))}
    ${row("CASHIER", "BEANCOUNT STUDIO")}
    <h2>${bi("类别汇总", "CATEGORIES")}</h2>${table(m.categories)}
    <h2>${bi("常去商户 TOP 8", "TOP 8 MERCHANTS")}</h2>${table(shops)}
    <h2>${bi("大额消费 TOP 5", "TOP 5 EXPENSES")}</h2>${big.map((v) => row(e(v.date) + " " + e(v.categoryName), money(v.amount))).join("") || emptyText()}
    <h2>${bi("年度等价换算", "EQUIVALENT")}</h2>${equivalent}
    <h2>${bi("收支结算", "SUMMARY")}</h2>${row(bi("总收入", "INCOME"), money(m.totalIncome))}${row(bi("总支出", "EXPENSE"), money(m.totalExpense))}
    ${row(bi("净结余", "NET"), money(m.netSavings))}${row(bi("储蓄率", "SAVINGS RATE"), pct(m.savingsRate))}
    <footer><div>${svg(32, code, x)}${seed}</div><strong>PAID · ${m.year}</strong></footer>
    </section>${edge}`;
  return {
    html,
    height: 735 + (!m.categories.length ? 48 : 0) + (m.categories.length + shops.length) * 26 + big.length * 22 + (!shops.length ? 45 : 0) + (!big.length ? 45 : 0),
    css: `
    body{background:${exportMode ? "transparent" : "#dce1e6"}}
    main{color:#1f2328;font-family:"JetBrains Mono","Cascadia Mono","SFMono-Regular",Consolas,monospace}
    main>svg:last-child{transform:rotate(180deg)}section{padding:20px 22px;background:${paper}}
    h1{text-align:center;font-size:19px;margin:0 0 14px}h2{border-top:1px dashed;padding-top:12px;font-size:15px;margin:15px 0 7px}
    table{width:100%;border-collapse:collapse;font-size:12px}th,td{text-align:right;padding:3px 0}td:first-child,th:first-child{text-align:left;width:34%}
    footer{display:flex;justify-content:space-between;align-items:center;border-top:1px dashed;margin-top:16px;padding:24px 0 12px;text-align:center}
    footer div{width:52%;letter-spacing:3px}strong{color:#bc3934;border:3px double;padding:6px 9px;transform:rotate(-13deg);font-size:17px}`,
  };
}

function ring(parts: { share: number; color: string }[], label: string) {
  let offset = 0;
  const arcs = parts
    .map((v) => {
      const length = 100 * clamp(v.share);
      const arc = `<circle cx="80" cy="80" r="65" fill="none" stroke="${v.color}" stroke-width="19" pathLength="100" stroke-dasharray="${length} 100" stroke-dashoffset="-${offset}" transform="rotate(-90 80 80)"/>`;
      offset += length;
      return arc;
    })
    .join("");
  return svg(160, dot(80, 80, 74.5, "#f2eee9") + dot(80, 80, 55.5, "white") + arcs + tick(80, 85, label), 160);
}

function bento(m: PosterMetrics, money: Money) {
  const colors = ["#ea580c", "#059669", "#0284c7", "#e9ab32", "#9573ce", "#f78980", "#a3afbd"];
  const parts = m.categories.slice(0, 6).map(({ name, share }) => ({ name, share }));
  const rest = m.categories.slice(6);
  if (rest.length) parts.push({ name: bi("其他", "Other"), share: rest.reduce((sum, v) => sum + v.share, 0) });
  const day = m.dailySeries.reduce<PosterMetrics["dailySeries"][number] | undefined>((a, b) => (!a || b.amount > a.amount ? b : a), undefined);
  const tile = (title: string, value: string, note: string) => `<article>${title}<strong>${value}</strong>${note}</article>`;
  const html = `<header>${row(bi("☀&emsp;财富手账", "☀&emsp;WEALTH YEARBOOK"), m.year + " / YEARBOOK")}</header>
    <section class="split"><div>${bi("全年净结余", "Annual Net Savings")}<strong>${money(m.netSavings)}</strong>
    <span class="pill">${bi("收入", "Income")} ${money(m.totalIncome)}</span> <span class="pill">${bi("支出", "Expense")} ${money(m.totalExpense)}</span></div>
    <div>${ring([{ share: m.savingsRate, color: "#059669" }], pct(m.savingsRate))}${bi("储蓄率", "Savings Rate")}</div></section>
    <div class="grid">
    ${tile(bi("最省月", "Leanest Month"), m.totalExpense ? e(m.lowMonth.label) : "—", bi("支出 ", "Spent ") + money(m.lowMonth.expense))}
    ${tile(bi("最壕单日", "Biggest Day"), money(day?.amount || 0), day?.amount ? e(day.date) : bi("暂无支出", "No spend"))}
    ${tile(bi("日均 vs 笔均", "Daily vs Per Txn"), money(m.avgPerDay), bi("每笔 ", "Per txn ") + money(m.avgPerTx))}
    ${tile(bi("理财利息收入", "Passive Interest"), money(m.interestIncome), bi("全年累计", "Full year"))}
    </div>
    <section><h2>${bi("支出构成", "Spending Mix")}</h2><div class="split"><div>${ring(parts.map((v, i) => ({ ...v, color: colors[i] })), bi(`${m.categories.length} 类`, `${m.categories.length} cats`))}</div>
    <div>${parts.map((v, i) => row(`<i style="color:${colors[i]}">●</i> ${e(v.name)}`, pct(v.share))).join("") || emptyText()}</div></div></section>
    <section><h2>${bi("月度收支", "Monthly Flow")}</h2><b>${bi("● 收入", "● Income")}</b>&emsp;<em>${bi("● 支出", "● Expense")}</em>
    ${curves(m.monthly.map((v) => v.income), m.monthly.map((v) => v.expense), m.monthly.map((v) => String(v.month)), ["#059669", "#f27358"], true)}</section>
    <section><h2>${bi("年度关键词 & 明年展望", "Keywords & Next Year")}</h2><strong>${e(m.persona.title)}</strong>${tags(m)}
    <p>${
      parts.length
        ? bi(
            `${e(parts[0].name)}占全年支出的 ${pct(parts[0].share)}。明年可以先为这一类设定月预算。`,
            `${e(parts[0].name)} took ${pct(parts[0].share)} of spending. Consider setting a monthly budget for it next year.`
          )
        : bi("明年从记下第一笔日常开销开始。", "Start next year by logging your first everyday expense.")
    }
    ${
      m.totalIncome
        ? bi(
            `今年有 ${m.monthly.filter((v) => v.net > 0).length} 个月收大于支，明年每月月底再来看看结余。`,
            `${m.monthly.filter((v) => v.net > 0).length} months ended with a positive balance this year.`
          )
        : ""
    }</p></section>`;
  return {
    html,
    height: 1240 + Math.max(0, parts.length - 5) * 26,
    css: `
    main{padding:22px;background:linear-gradient(150deg,#fff7ed,#ffedd5);color:#543b2d}
    header{color:#ea580c;font-weight:bold;font-size:17px;margin:0 6px 16px}
    article,section{background:white;border-radius:20px;padding:18px;box-shadow:0 5px 15px #9a471012}
    section,.grid{margin-bottom:14px}section:last-child{margin:0}
    .split{display:grid;grid-template-columns:42% 1fr;gap:16px;align-items:center}
    section.split{grid-template-columns:1fr 126px}section.split>div:last-child{text-align:center}section.split text{font-size:16px}
    strong{display:block;font-size:21px;margin:4px 0;color:#ea580c}
    section.split strong{font-size:26px}article:nth-child(odd) strong{color:#0284c7}
    b,article:last-child strong{color:#059669}em{font-style:normal;color:#ea580c}
    .pill{background:#fff1e6;color:#ba4608;margin:3px 0}.pill:first-of-type{background:#daf9ec;color:#047553}
    h2{margin:0 0 10px;font-size:18px}.split .row{line-height:2}p{margin-bottom:0}`,
  };
}

export function renderAnnualPosterHtml(
  styleId: PosterStyleId,
  metrics: PosterMetrics,
  options: PosterRenderOptions
): { html: string; width: number; estimatedHeight: number } {
  const width = { editorial: 460, wrapped: 460, receipt: 400, bento: 480 }[styleId];
  const currency = metrics.currency;
  const symbol = currency === "CNY" || currency === "JPY" ? "¥" : currency === "USD" ? "$" : e(currency) + " ";
  const format = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money: Money = (value) => symbol + (options.privacyMode ? "**,***.**" : format.format(finite(value)));
  const poster = { editorial, wrapped, receipt, bento }[styleId](metrics, money, !!options.exportMode);
  const htmlLang = isZh() ? "zh-CN" : "en";
  const fontStack = getLocale() === "zh"
    ? `"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif`
    : `"Segoe UI",-apple-system,BlinkMacSystemFont,Roboto,"Helvetica Neue",sans-serif`;
  const html = `<!doctype html><html lang="${htmlLang}"><head><meta charset="utf-8"><meta name="viewport" content="width=${width}"><style>
    *{box-sizing:border-box}body{margin:0;padding:0;font:13px/1.6 ${fontStack};font-variant-numeric:tabular-nums;overflow-wrap:anywhere}${options.exportMode ? `html,body{overflow:hidden;width:${width}px;}` : ""}
    main{width:${width}px;margin:${options.exportMode ? "0" : "16px auto"};box-shadow:${options.exportMode ? "none" : "0 8px 26px #14223120"}}
    .row{display:flex;justify-content:space-between;gap:8px}.row b{text-align:right}
    .grid,.three{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
    .three{grid-template-columns:repeat(3,minmax(0,1fr));text-align:center}
    .pill{display:inline-block;padding:3px 9px;border-radius:20px;font-size:12px}
    ${poster.css}
    @media print{*{print-color-adjust:exact;-webkit-print-color-adjust:exact}main{margin:0;box-shadow:none}@page{margin:0}}
    </style></head><body><main>${poster.html}</main></body></html>`;
  return { html, width, estimatedHeight: Math.ceil(poster.height) + (options.exportMode ? 0 : 32) };
}
