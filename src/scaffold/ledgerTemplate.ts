import { dirname, joinPath, normalizePath } from "../parser/beancountParser";
import { isZh, fallbackCurrency } from "../i18n";

export type ScaffoldMode = "empty" | "demo";
export type ScaffoldPeriod = "monthly" | "yearly" | "single";

export interface ScaffoldAdapter {
  exists: (path: string) => Promise<boolean>;
  isDirEmpty: (dirPath: string) => Promise<boolean>;
  mkdir: (dirPath: string) => Promise<void>;
  write: (filePath: string, content: string) => Promise<void>;
}

export interface ScaffoldOptions {
  title?: string;
  currency?: string;
  year?: string;
  month?: string;
  mode?: ScaffoldMode;
  period?: ScaffoldPeriod;
}


const SCAFFOLD_REGEX_EN: Array<[RegExp, string]> = [
  [/(\d+)月工资/g, "Month $1 salary"],
  [/(\d+)月基金收益/g, "Month $1 fund gains"],
  [/(\d+)月房租与物业/g, "Month $1 rent & utilities"],
];

const SCAFFOLD_TEXT_EN: Record<string, string> = {
  "示例账本 (Demo Ledger) — 100% 虚构全年数据，用于功能演示": "Demo ledger — 100% fictional full-year data for feature demos",
  "初始化账户余额（取消注释或通过插件「账户管理 → 期初余额」添加）": "Opening balances (uncomment, or add via the plugin: Accounts → Opening balance)",
  "显示名优先级: 插件设置别名 > name 元数据 > 行尾 ; 注释 > 末级英文名": "Display name priority: plugin alias > name metadata > trailing ; comment > last account segment",
  "命名建议: Assets:<类别>:<地区/机构>:<账户后缀>": "Naming tip: Assets:<Type>:<Region/Institution>:<Suffix>",
  "命名建议: Liabilities:<类别>:<机构>:<账户后缀>": "Naming tip: Liabilities:<Type>:<Institution>:<Suffix>",
  "命名建议: Expenses:<一级分类> 或 Expenses:<一级分类>:<二级分类>": "Naming tip: Expenses:<Category> or Expenses:<Category>:<Subcategory>",
  "命名建议: Income:<来源>:<子类>": "Naming tip: Income:<Source>:<Subtype>",
  "无线降噪耳机（大额提醒示例）": "Noise-cancelling headphones (large expense alert example)",
  "待分类消费（审核队列示例）": "Uncategorized purchase (review queue example)",
  "小额消费 FIXME 待确认明细": "Small purchase FIXME pending details",
  "年度意外险（12期均摊）": "Annual accident insurance (12-month amortization)",
  "期初余额（示例数据）": "Opening balances (sample data)",
  "活期储蓄卡期初余额": "checking card opening balance",
  "定期存单期初余额": "time deposit opening balance",
  "电子钱包期初余额": "wallet opening balance",
  "基金期初余额": "fund opening balance",
  "机械键盘与显示器支架": "Mechanical keyboard & monitor stand",
  "五一短途旅行住宿": "Short trip hotel (May Day)",
  "国庆机票与酒店": "Flights & hotel (National Day)",
  "影音娱乐与订阅": "Movies & subscriptions",
  "生鲜与日用品": "Groceries & daily goods",
  "示例月度账单": "Sample monthly bills",
  "年度体检补项": "Annual checkup add-ons",
  "季度存款利息": "Quarterly deposit interest",
  "示例定期存单": "Sample time deposit",
  "示例储蓄卡": "Sample debit card",
  "示例信用卡": "Sample credit card",
  "期初余额示例": "sample opening balance",
  "储蓄卡示例": "sample debit card",
  "定期存单示例": "sample time deposit",
  "咖啡与早餐": "Coffee & breakfast",
  "账户总入口文件": "Account entry file",
  "保险均摊账户": "insurance amortization",
  "月度账单": "Monthly bills",
  "活期储蓄卡": "Checking debit card",
  "定期存单": "Time deposit",
  "餐饮美食": "Food & dining",
  "餐饮消费": "Dining out",
  "地铁通勤": "Metro commute",
  "春节聚餐": "Lunar New Year dinner",
  "钱包充值": "Wallet top-up",
  "年终奖金": "Year-end bonus",
  "常规药房": "Pharmacy",
  "资产账户": "accounts",
  "负债账户": "accounts",
  "权益账户": "accounts",
  "支出账户": "accounts",
  "收入账户": "accounts",
  "交通出行": "Transport",
  "日用百货": "Daily goods",
  "居住物业": "Housing",
  "娱乐消费": "Entertainment",
  "医疗保健": "Healthcare",
  "保险支出": "Insurance",
  "未分类支出": "Uncategorized",
  "数码产品": "Digital gadgets",
  "旅行度假": "Travel",
  "工资收入": "Salary",
  "存款利息": "Deposit interest",
  "投资收益": "Investment gains",
  "其他收入": "Other income",
  "指数基金": "Index fund",
  "基金投资": "Fund investment",
  "电子钱包": "Digital wallet",
  "开户平账": "opening balance offset",
  "餐饮": "Food & dining",
  '"工资"': '"Salary"',
  '"说明"': '"Description"',
};

const SCAFFOLD_TEXT_EN_KEYS = Object.keys(SCAFFOLD_TEXT_EN).sort(
  (a, b) => b.length - a.length
);

export function localizeScaffoldText(content: string): string {
  if (isZh()) return content;
  let out = content;
  for (const [re, rep] of SCAFFOLD_REGEX_EN) out = out.replace(re, rep);
  for (const key of SCAFFOLD_TEXT_EN_KEYS) {
    out = out.split(key).join(SCAFFOLD_TEXT_EN[key]);
  }
  return out;
}

function localizeScaffoldFiles(files: Record<string, string>): Record<string, string> {
  if (isZh()) return files;
  const result: Record<string, string> = {};
  for (const [path, content] of Object.entries(files)) {
    // Import rule files contain Chinese CSV column values that must stay verbatim.
    result[path] = path.startsWith("imports/rules/")
      ? content
      : localizeScaffoldText(content);
  }
  return result;
}
export function getEntryFilePatternForPeriod(period: ScaffoldPeriod): string {
  if (period === "yearly") return "bills/{YYYY}.bean";
  if (period === "single") return "";
  return "bills/{YYYY}/{YYYY}{MM}.bean";
}

export interface ScaffoldResult {
  created: boolean;
  reason?: "main-exists" | "vault-root-not-allowed" | "dir-not-empty";
  mainFile: string;
  createdFiles: string[];
}

export function normalizeMainFilePath(input: string): string {
  const cleaned = normalizePath(input.trim().replace(/^\/+|\/+$/g, ""));
  if (!cleaned) return "";
  const lower = cleaned.toLowerCase();
  if (lower.endsWith(".bean") || lower.endsWith(".beancount")) {
    return cleaned;
  }
  return normalizePath(`${cleaned}/main.bean`);
}

function getDefaultYearMonth(): { year: string; month: string } {
  const now = new Date();
  return {
    year: String(now.getFullYear()),
    month: String(now.getMonth() + 1).padStart(2, "0"),
  };
}

function sanitizeTitleCurrency(options?: ScaffoldOptions): {
  title: string;
  currency: string;
  year: string;
  month: string;
} {
  const defaults = getDefaultYearMonth();
  const title = (options?.title?.trim() || "MY_LEDGER").replace(/"/g, '\\"');
  const currency =
    (options?.currency?.trim().toUpperCase() || fallbackCurrency()).replace(
      /[^A-Z0-9.\-_]/g,
      ""
    ) || fallbackCurrency();
  const year = options?.year || defaults.year;
  const month = (options?.month || defaults.month).padStart(2, "0");
  return { title, currency, year, month };
}

export function getStarterLedgerFiles(
  options?: ScaffoldOptions
): Record<string, string> {
  const { title, currency, year, month } = sanitizeTitleCurrency(options);
  const period: ScaffoldPeriod = options?.period ?? "monthly";
  const ym = `${year}${month}`;
  const openDate = `${year}-01-01`;

  const starterTxLines = [
    `; ${year}-${month} 月度账单`,
    "",
    `; ${year}-${month}-10 * "Employer" "工资"`,
    `; \tAssets:Bank:DemoBank:C0001 +0.00 ${currency}`,
    "; \tIncome:Salary",
    "",
    `; ${year}-${month}-14 * "Merchant" "说明"`,
    `; \tExpenses:Food 0.00 ${currency}`,
    `; \tAssets:Wallet:Digital -0.00 ${currency}`,
    "",
    "; === Reconciliation ===",
    "",
  ];

  const mainLines = [
    "; Beancount Studio Starter Ledger",
    `option "title" "${title}"`,
    `option "operating_currency" "${currency}"`,
    "",
    'include "accounts/accounts.bean"',
    "",
  ];
  if (period === "monthly") {
    mainLines.push(`include "bills/${year}/${year}.bean"`, "");
  } else if (period === "yearly") {
    mainLines.push(`include "bills/${year}.bean"`, "");
  } else {
    mainLines.push(...starterTxLines);
  }

  const files: Record<string, string> = {
    "main.bean": mainLines.join("\n"),

    "accounts/accounts.bean": [
      "; 账户总入口文件",
      'include "assets.bean"',
      'include "liabilities.bean"',
      'include "equity.bean"',
      'include "expenses.bean"',
      'include "income.bean"',
      "",
      "; 初始化账户余额（取消注释或通过插件「账户管理 → 期初余额」添加）",
      `; ${openDate} pad Assets:Bank:DemoBank:C0001 Equity:Opening-Balances`,
      `; ${year}-01-02 balance Assets:Bank:DemoBank:C0001 +0.00 ${currency} ; 期初余额示例`,
      "",
    ].join("\n"),

    "accounts/assets.bean": [
      "; Assets 资产账户",
      "; 命名建议: Assets:<类别>:<地区/机构>:<账户后缀>",
      "; 显示名优先级: 插件设置别名 > name 元数据 > 行尾 ; 注释 > 末级英文名",
      "",
      `${openDate} open Assets:Bank:DemoBank:C0001 ${currency} ; 储蓄卡示例`,
      '  name: "示例储蓄卡"',
      "",
      `${openDate} open Assets:Bank:DemoBank:D${year.slice(-2)}01 ${currency} ; 定期存单示例`,
      '  name: "示例定期存单"',
      "",
      `${openDate} open Assets:Wallet:Digital ${currency} ; 电子钱包`,
      "",
      `${openDate} open Assets:Invest:Fund ${currency} ; 基金投资`,
      "",
    ].join("\n"),

    "accounts/liabilities.bean": [
      "; Liabilities 负债账户",
      "; 命名建议: Liabilities:<类别>:<机构>:<账户后缀>",
      "",
      `${openDate} open Liabilities:CreditCard:DemoBank:C8888 ${currency} ; 示例信用卡`,
      "",
    ].join("\n"),

    "accounts/equity.bean": [
      "; Equity 权益账户",
      "",
      `${openDate} open Equity:Opening-Balances ; 开户平账`,
      `${openDate} open Equity:Amortization:Insurance ; 保险均摊账户`,
      "",
    ].join("\n"),

    "accounts/expenses.bean": [
      "; Expenses 支出账户",
      "; 命名建议: Expenses:<一级分类> 或 Expenses:<一级分类>:<二级分类>",
      "",
      `${openDate} open Expenses:Food ; 餐饮`,
      `${openDate} open Expenses:Transport ; 交通出行`,
      `${openDate} open Expenses:DailyGoods ; 日用百货`,
      `${openDate} open Expenses:Housing ; 居住物业`,
      `${openDate} open Expenses:Entertainment ; 娱乐消费`,
      `${openDate} open Expenses:HealthCare ; 医疗保健`,
      `${openDate} open Expenses:Insurance ; 保险支出`,
      `${openDate} open Expenses:Uncategorized ; 未分类支出`,
      "",
    ].join("\n"),

    "accounts/income.bean": [
      "; Income 收入账户",
      "; 命名建议: Income:<来源>:<子类>",
      "",
      `${openDate} open Income:Salary ; 工资收入`,
      `${openDate} open Income:Interest ; 存款利息`,
      `${openDate} open Income:Invest:PnL ; 投资收益`,
      `${openDate} open Income:Other ; 其他收入`,
      "",
    ].join("\n"),
  };

  if (period === "monthly") {
    files[`bills/${year}/${year}.bean`] = `include "${ym}.bean"\n`;
    files[`bills/${year}/${ym}.bean`] = starterTxLines.join("\n");
  } else if (period === "yearly") {
    files[`bills/${year}.bean`] = starterTxLines.join("\n");
  }

  Object.assign(files, getStarterRuleFiles(currency, title));
  return localizeScaffoldFiles(files);
}

export function getStarterRuleFiles(
  currency: string,
  title: string
): Record<string, string> {
  if (!isZh()) {
    return {
      "imports/rules/custom.yaml": [
        `defaultMinusAccount: Assets:Wallet:Digital`,
        `defaultPlusAccount: Expenses:Uncategorized`,
        `defaultCurrency: ${currency}`,
        `title: ${title || "MY_LEDGER"}`,
        "custom:",
        "  rules:",
        "    - type: Income",
        "      targetAccount: Income:Salary",
        "      methodAccount: Assets:Bank:DemoBank:Checking",
        "    - item: Coffee",
        "      targetAccount: Expenses:Food",
        "    - item: Grocery",
        "      targetAccount: Expenses:DailyGoods",
        "    - item: Supermarket",
        "      targetAccount: Expenses:DailyGoods",
        "    - item: Uber",
        "      targetAccount: Expenses:Transport",
        "    - item: Metro",
        "      targetAccount: Expenses:Transport",
        "",
      ].join("\n"),
    };
  }
  return {
    "imports/rules/alipay.yaml": [
      `defaultMinusAccount: Assets:Wallet:Digital`,
      `defaultPlusAccount: Expenses:Uncategorized`,
      `defaultCurrency: ${currency}`,
      `title: ${title || "MY_LEDGER"}`,
      'matchHeaders: "交易时间, 商品说明, 收/付款方式"',
      'matchFilename: "alipay|支付宝"',
      "alipay:",
      "  rules:",
      "    - type: 收入",
      "      targetAccount: Income:Other",
      "      methodAccount: Assets:Wallet:Digital",
      "    - category: 餐饮美食",
      "      targetAccount: Expenses:Food",
      "    - category: 交通出行",
      "      targetAccount: Expenses:Transport",
      "    - category: 日用百货",
      "      targetAccount: Expenses:DailyGoods",
      "    - category: 医疗健康",
      "      targetAccount: Expenses:HealthCare",
      "    - category: 投资理财",
      "      ignore: true",
      "",
    ].join("\n"),
    "imports/rules/wechat.yaml": [
      `defaultMinusAccount: Assets:Wallet:Digital`,
      `defaultPlusAccount: Expenses:Uncategorized`,
      `defaultCurrency: ${currency}`,
      `title: ${title || "MY_LEDGER"}`,
      'matchHeaders: "交易时间, 交易对方, 金额(元)"',
      'matchFilename: "wechat|微信"',
      "wechat:",
      "  rules:",
      "    - type: 收入",
      "      targetAccount: Income:Other",
      "      methodAccount: Assets:Wallet:Digital",
      "    - method: 零钱",
      "      methodAccount: Assets:Wallet:Digital",
      "",
    ].join("\n"),
  };
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function getDemoLedgerFiles(
  options?: Omit<ScaffoldOptions, "month" | "mode">
): Record<string, string> {
  const { title, currency, year } = sanitizeTitleCurrency(options);
  const period: ScaffoldPeriod = options?.period ?? "monthly";
  const openDate = `${year}-01-01`;
  const initBalDate = `${year}-01-02`;
  const yy = year.slice(-2);

  const files: Record<string, string> = {
    "main.bean": [
      "; 示例账本 (Demo Ledger) — 100% 虚构全年数据，用于功能演示",
      `option "title" "${title || "DEMO_LEDGER"}"`,
      `option "operating_currency" "${currency}"`,
      "",
      'include "accounts/accounts.bean"',
      ...(period === "monthly"
        ? [`include "bills/${year}/${year}.bean"`]
        : period === "yearly"
          ? [`include "bills/${year}.bean"`]
          : []),
      "",
    ].join("\n"),

    "accounts/accounts.bean": [
      "; 账户总入口文件",
      'include "assets.bean"',
      'include "liabilities.bean"',
      'include "equity.bean"',
      'include "expenses.bean"',
      'include "income.bean"',
      "",
      "; 期初余额（示例数据）",
      `${openDate} pad Assets:Bank:DemoBank:Checking Equity:Opening-Balances`,
      `${initBalDate} balance Assets:Bank:DemoBank:Checking +18500.00 ${currency} ; 活期储蓄卡期初余额`,
      "",
      `${openDate} pad Assets:Bank:DemoBank:Deposit${yy} Equity:Opening-Balances`,
      `${initBalDate} balance Assets:Bank:DemoBank:Deposit${yy} +100000.00 ${currency} ; 定期存单期初余额`,
      "",
      `${openDate} pad Assets:Wallet:Digital Equity:Opening-Balances`,
      `${initBalDate} balance Assets:Wallet:Digital +3200.00 ${currency} ; 电子钱包期初余额`,
      "",
      `${openDate} pad Assets:Invest:Fund Equity:Opening-Balances`,
      `${initBalDate} balance Assets:Invest:Fund +25000.00 ${currency} ; 基金期初余额`,
      "",
    ].join("\n"),

    "accounts/assets.bean": [
      "; Assets 资产账户",
      "",
      `${openDate} open Assets:Bank:DemoBank:Checking ${currency} ; 活期储蓄卡`,
      '  name: "示例储蓄卡"',
      "",
      `${openDate} open Assets:Bank:DemoBank:Deposit${yy} ${currency} ; 定期存单`,
      '  name: "示例定期存单"',
      "",
      `${openDate} open Assets:Wallet:Digital ${currency} ; 电子钱包`,
      "",
      `${openDate} open Assets:Invest:Fund ${currency} ; 指数基金`,
      "",
    ].join("\n"),

    "accounts/liabilities.bean": [
      "; Liabilities 负债账户",
      "",
      `${openDate} open Liabilities:CreditCard:DemoBank:C8888 ${currency} ; 示例信用卡`,
      "",
    ].join("\n"),

    "accounts/equity.bean": [
      "; Equity 权益账户",
      "",
      `${openDate} open Equity:Opening-Balances ; 开户平账`,
      `${openDate} open Equity:Amortization:Insurance ; 保险均摊账户`,
      "",
    ].join("\n"),

    "accounts/expenses.bean": [
      "; Expenses 支出账户",
      "",
      `${openDate} open Expenses:Food ; 餐饮美食`,
      `${openDate} open Expenses:Transport ; 交通出行`,
      `${openDate} open Expenses:DailyGoods ; 日用百货`,
      `${openDate} open Expenses:Housing ; 居住物业`,
      `${openDate} open Expenses:Entertainment ; 娱乐消费`,
      `${openDate} open Expenses:HealthCare ; 医疗保健`,
      `${openDate} open Expenses:Digital ; 数码产品`,
      `${openDate} open Expenses:Travel ; 旅行度假`,
      `${openDate} open Expenses:Insurance ; 保险支出`,
      `${openDate} open Expenses:Uncategorized ; 未分类支出`,
      "",
    ].join("\n"),

    "accounts/income.bean": [
      "; Income 收入账户",
      "",
      `${openDate} open Income:Salary ; 工资收入`,
      `${openDate} open Income:Interest ; 存款利息`,
      `${openDate} open Income:Invest:PnL ; 投资收益`,
      `${openDate} open Income:Other ; 其他收入`,
      "",
    ].join("\n"),
  };

  const monthIncludes: string[] = [];
  const combinedLines: string[] = [];
  // Deterministic monthly variations across 12 months
  const fundPnL = [210.5, -180.2, 340.8, 195.4, 260.0, 412.6, 150.3, 288.9, -95.5, 420.3, 315.8, 512.4];
  const foodSpend = [285, 620, 240, 265, 310, 290, 275, 305, 255, 298, 376, 312];
  const dailySpend = [195.4, 342.0, 168.5, 210.2, 188.0, 275.6, 192.3, 224.8, 179.0, 246.8, 189.4, 312.5];
  const commuteSpend = [54, 38, 62, 58, 44, 60, 64, 56, 61, 52, 48, 55];
  const entSpend = [68, 220, 98, 118, 150, 88, 136, 128, 78, 118, 68, 168];
  const walletTopUp = [2000, 2600, 1800, 2000, 2400, 2200, 2000, 2100, 1900, 2000, 2000, 2500];

  let checkingBal = 18500.0;

  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, "0");
    const ym = `${year}${mm}`;
    const lastDay = String(new Date(Number(year), m, 0).getDate()).padStart(2, "0");
    const balCheckDate = m === 12 ? `${year}-12-22` : `${year}-${mm}-${lastDay}`;

    monthIncludes.push(`include "${ym}.bean"`);

    const lines: string[] = [`; ${year}-${mm} 示例月度账单`, ""];

    // Monthly salary
    lines.push(`${year}-${mm}-10 * "Demo Employer" "${m}月工资"`);
    lines.push(`\tAssets:Bank:DemoBank:Checking +15000.00 ${currency}`);
    lines.push("\tIncome:Salary");
    lines.push("");
    checkingBal = round2(checkingBal + 15000.0);

    // Year-end bonus in December
    if (m === 12) {
      lines.push(`${year}-12-16 * "Demo Employer" "年终奖金"`);
      lines.push(`\tAssets:Bank:DemoBank:Checking +20000.00 ${currency}`);
      lines.push("\tIncome:Salary");
      lines.push("");
      checkingBal = round2(checkingBal + 20000.0);
    }

    // Quarterly deposit interest
    if (m === 3 || m === 6 || m === 9 || m === 12) {
      const interest = m === 12 ? 215.5 : 185.0;
      lines.push(`${year}-${mm}-15 * "Demo Bank" "季度存款利息"`);
      lines.push(`\tAssets:Bank:DemoBank:Checking +${interest.toFixed(2)} ${currency}`);
      lines.push("\tIncome:Interest");
      lines.push("");
      checkingBal = round2(checkingBal + interest);
    }

    // Fund PnL (can be positive or negative)
    const pnl = fundPnL[m - 1];
    const pnlSign = pnl >= 0 ? "+" : "";
    lines.push(`${year}-${mm}-20 * "Fund Platform" "${m}月基金收益"`);
    lines.push(`\tAssets:Invest:Fund ${pnlSign}${pnl.toFixed(2)} ${currency}`);
    lines.push("\tIncome:Invest:PnL");
    lines.push("");

    // Transfers
    const topUp = walletTopUp[m - 1];
    lines.push(`${year}-${mm}-11 * "钱包充值"`);
    lines.push(`\tAssets:Wallet:Digital +${topUp.toFixed(2)} ${currency}`);
    lines.push(`\tAssets:Bank:DemoBank:Checking -${topUp.toFixed(2)} ${currency}`);
    lines.push("");
    checkingBal = round2(checkingBal - topUp);

    // Monthly expenses
    lines.push(`${year}-${mm}-05 * "Demo Property" "${m}月房租与物业"`);
    lines.push(`\tExpenses:Housing 3500.00 ${currency}`);
    lines.push(`\tAssets:Bank:DemoBank:Checking -3500.00 ${currency}`);
    lines.push("");
    checkingBal = round2(checkingBal - 3500.0);

    // Annual insurance amortized across 01..12 of this exact year (no spillover!)
    if (m === 1) {
      lines.push(`${year}-01-08 * "Demo Insurer" "年度意外险（12期均摊）"`);
      lines.push(`\tAssets:Bank:DemoBank:Checking -1200.00 ${currency}`);
      lines.push("\tExpenses:Insurance");
      lines.push(`\t\tamortize: "1 Year @${year}-01-08 /Monthly"`);
      lines.push("");
      checkingBal = round2(checkingBal - 1200.0);
    }

    lines.push(`${year}-${mm}-08 * "Morning Cafe" "咖啡与早餐" #dining`);
    lines.push(`\tExpenses:Food ${(foodSpend[m - 1] * 0.25).toFixed(2)} ${currency}`);
    lines.push(`\tAssets:Wallet:Digital -${(foodSpend[m - 1] * 0.25).toFixed(2)} ${currency}`);
    lines.push("");

    lines.push(`${year}-${mm}-14 * "City Bistro" "${m === 2 ? "春节聚餐" : "餐饮消费"}" #dining`);
    lines.push(`\tExpenses:Food ${(foodSpend[m - 1] * 0.75).toFixed(2)} ${currency}`);
    lines.push(`\tLiabilities:CreditCard:DemoBank:C8888 -${(foodSpend[m - 1] * 0.75).toFixed(2)} ${currency}`);
    lines.push("");

    lines.push(`${year}-${mm}-15 * "Metro" "地铁通勤" #commute`);
    lines.push(`\tExpenses:Transport ${commuteSpend[m - 1].toFixed(2)} ${currency}`);
    lines.push(`\tLiabilities:CreditCard:DemoBank:C8888 -${commuteSpend[m - 1].toFixed(2)} ${currency}`);
    lines.push("");

    lines.push(`${year}-${mm}-18 * "Fresh Market" "生鲜与日用品"`);
    lines.push(`\tExpenses:DailyGoods ${dailySpend[m - 1].toFixed(2)} ${currency}`);
    lines.push(`\tAssets:Wallet:Digital -${dailySpend[m - 1].toFixed(2)} ${currency}`);
    lines.push("");

    lines.push(`${year}-${mm}-19 * "Cinema" "影音娱乐与订阅"`);
    lines.push(`\tExpenses:Entertainment ${entSpend[m - 1].toFixed(2)} ${currency}`);
    lines.push(`\tLiabilities:CreditCard:DemoBank:C8888 -${entSpend[m - 1].toFixed(2)} ${currency}`);
    lines.push("");

    // Seasonal highlights
    if (m === 5) {
      lines.push(`${year}-05-03 * "Demo Hotel" "五一短途旅行住宿" #travel`);
      lines.push(`\tExpenses:Travel 1480.00 ${currency}`);
      lines.push(`\tLiabilities:CreditCard:DemoBank:C8888 -1480.00 ${currency}`);
      lines.push("");
    }
    if (m === 6) {
      lines.push(`${year}-06-18 * "Demo Store" "机械键盘与显示器支架"`);
      lines.push(`\tExpenses:Digital 1299.00 ${currency}`);
      lines.push(`\tLiabilities:CreditCard:DemoBank:C8888 -1299.00 ${currency}`);
      lines.push("");
    }
    if (m === 10) {
      lines.push(`${year}-10-04 * "Demo Airlines" "国庆机票与酒店" #travel`);
      lines.push(`\tExpenses:Travel 2680.00 ${currency}`);
      lines.push(`\tLiabilities:CreditCard:DemoBank:C8888 -2680.00 ${currency}`);
      lines.push("");
    }
    if (m === 11) {
      lines.push(`${year}-11-11 * "Demo Electronics" "无线降噪耳机（大额提醒示例）"`);
      lines.push(`\tExpenses:Digital 2999.00 ${currency}`);
      lines.push(`\tLiabilities:CreditCard:DemoBank:C8888 -2999.00 ${currency}`);
      lines.push("");
    }
    if (m === 4 || m === 9 || m === 12) {
      const medAmt = m === 12 ? 260.0 : 95.5;
      lines.push(`${year}-${mm}-17 * "Demo Clinic" "${m === 12 ? "年度体检补项" : "常规药房"}"`);
      lines.push(`\tExpenses:HealthCare ${medAmt.toFixed(2)} ${currency}`);
      lines.push(`\tAssets:Wallet:Digital -${medAmt.toFixed(2)} ${currency}`);
      lines.push("");
    }

    // Two review items in December
    if (m === 12) {
      lines.push(`${year}-12-19 ! "Unknown Shop" "待分类消费（审核队列示例）"`);
      lines.push(`\tExpenses:Uncategorized 76.50 ${currency}`);
      lines.push(`\tAssets:Wallet:Digital -76.50 ${currency}`);
      lines.push("");

      lines.push(`${year}-12-21 * "Corner Store" "小额消费 FIXME 待确认明细"`);
      lines.push(`\tExpenses:Uncategorized 35.00 ${currency}`);
      lines.push(`\tAssets:Wallet:Digital -35.00 ${currency}`);
      lines.push("");
    }

    // Reconciliation (exact balance matches, so omit pad to avoid Fava "Unused Pad entry")
    lines.push("; === Reconciliation ===");
    lines.push(`${balCheckDate} balance Assets:Bank:DemoBank:Checking ${checkingBal.toFixed(2)} ${currency}`);
    lines.push("");

    if (period === "monthly") {
      files[`bills/${year}/${ym}.bean`] = lines.join("\n");
    } else {
      combinedLines.push(...lines);
    }
  }

  if (period === "monthly") {
    files[`bills/${year}/${year}.bean`] = `${monthIncludes.join("\n")}\n`;
  } else if (period === "yearly") {
    files[`bills/${year}.bean`] = combinedLines.join("\n");
  } else {
    files["main.bean"] = `${files["main.bean"]}\n${combinedLines.join("\n")}`;
  }
  Object.assign(files, getStarterRuleFiles(currency, title));
  return localizeScaffoldFiles(files);
}

async function ensureDir(adapter: ScaffoldAdapter, dirPath: string): Promise<void> {
  const norm = normalizePath(dirPath);
  if (!norm) return;
  const segments = norm.split("/");
  let current = "";
  for (const seg of segments) {
    current = current ? `${current}/${seg}` : seg;
    if (!(await adapter.exists(current))) {
      await adapter.mkdir(current);
    }
  }
}

export async function scaffoldLedger(
  adapter: ScaffoldAdapter,
  mainFilePath: string,
  options?: ScaffoldOptions
): Promise<ScaffoldResult> {
  const mainFile = normalizeMainFilePath(mainFilePath);
  const rootDir = dirname(mainFile);

  if (mainFile && (await adapter.exists(mainFile))) {
    return {
      created: false,
      reason: "main-exists",
      mainFile,
      createdFiles: [],
    };
  }

  if (!rootDir) {
    return {
      created: false,
      reason: "vault-root-not-allowed",
      mainFile,
      createdFiles: [],
    };
  }

  if ((await adapter.exists(rootDir)) && !(await adapter.isDirEmpty(rootDir))) {
    return {
      created: false,
      reason: "dir-not-empty",
      mainFile,
      createdFiles: [],
    };
  }

  const defaults = getDefaultYearMonth();
  const year = options?.year || defaults.year;
  const period: ScaffoldPeriod = options?.period ?? "monthly";
  const files =
    options?.mode === "demo"
      ? getDemoLedgerFiles({ ...options, year, period })
      : getStarterLedgerFiles({ ...options, year, period });

  const dirs = [
    rootDir,
    joinPath(rootDir, "accounts"),
    ...(period !== "single" ? [joinPath(rootDir, "bills")] : []),
    ...(period === "monthly" ? [joinPath(rootDir, `bills/${year}`)] : []),
    joinPath(rootDir, "imports/rules"),
    joinPath(rootDir, "imports/csv"),
  ];
  for (const d of dirs) {
    await ensureDir(adapter, d);
  }

  const createdFiles: string[] = [];
  for (const [relPath, content] of Object.entries(files)) {
    const target = joinPath(rootDir, relPath);
    await ensureDir(adapter, dirname(target));
    await adapter.write(target, content);
    createdFiles.push(target);
  }

  return {
    created: true,
    mainFile,
    createdFiles,
  };
}
