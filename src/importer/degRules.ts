export interface DegRule {
  type?: string;
  txType?: string;
  category?: string;
  peer?: string;
  item?: string;
  method?: string;
  sep?: string;
  time?: string;
  minPrice?: number;
  maxPrice?: number;
  fullMatch?: boolean;
  targetAccount?: string;
  methodAccount?: string;
  pnlAccount?: string;
  commissionAccount?: string;
  ignore?: boolean;
  lineStart?: number;
  lineEnd?: number;
}

export interface DegColumnMappingHints {
  date?: string;
  payee?: string;
  narration?: string;
  amount?: string;
  direction?: string;
  method?: string;
  orderId?: string;
  category?: string;
  status?: string;
}

export interface DegConfig {
  defaultMinusAccount?: string;
  defaultPlusAccount?: string;
  defaultCurrency?: string;
  title?: string;
  provider?: string;
  matchHeaders?: string[];
  matchFilename?: string;
  columnMapping?: DegColumnMappingHints;
  rules: DegRule[];
}

export interface DegMatchContext {
  rawType: string;
  rawCategory: string;
  peer: string;
  item: string;
  method: string;
  amount: number;
  time: string; // "HH:mm" or ""
}

export interface DegMatchResult {
  targetAccount?: string;
  methodAccount?: string;
  pnlAccount?: string;
  commissionAccount?: string;
  ignore: boolean;
  matchedCount: number;
}

function stripYamlComment(line: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      continue;
    }
    if (ch === '"' && !inSingle && (i === 0 || line[i - 1] !== "\\")) {
      inDouble = !inDouble;
      continue;
    }
    if (ch === "#" && !inSingle && !inDouble) {
      if (i === 0 || /\s/.test(line[i - 1])) {
        return line.slice(0, i).trimEnd();
      }
    }
  }
  return line.trimEnd();
}

function unquoteYaml(raw: string): string {
  const s = raw.trim();
  if (
    s.length >= 2 &&
    ((s.startsWith("'") && s.endsWith("'")) ||
      (s.startsWith('"') && s.endsWith('"')))
  ) {
    return s.slice(1, -1);
  }
  return s;
}

function assignRuleField(rule: DegRule, key: string, rawVal: string): void {
  const val = unquoteYaml(rawVal);
  switch (key) {
    case "type":
      rule.type = val;
      break;
    case "txType":
      rule.txType = val;
      break;
    case "category":
      rule.category = val;
      break;
    case "peer":
      rule.peer = val;
      break;
    case "item":
      rule.item = val;
      break;
    case "method":
      rule.method = val;
      break;
    case "sep":
      rule.sep = val;
      break;
    case "time":
      rule.time = val;
      break;
    case "targetAccount":
      rule.targetAccount = val;
      break;
    case "methodAccount":
      rule.methodAccount = val;
      break;
    case "pnlAccount":
      rule.pnlAccount = val;
      break;
    case "commissionAccount":
      rule.commissionAccount = val;
      break;
    case "minPrice": {
      const n = Number(val);
      if (Number.isFinite(n)) rule.minPrice = n;
      break;
    }
    case "maxPrice": {
      const n = Number(val);
      if (Number.isFinite(n)) rule.maxPrice = n;
      break;
    }
    case "fullMatch":
      rule.fullMatch = val.toLowerCase() === "true";
      break;
    case "ignore":
      rule.ignore = val.toLowerCase() === "true";
      break;
  }
}

export function parseDegYaml(yamlText: string): DegConfig {
  const config: DegConfig = {
    provider: "generic",
    rules: [],
  };

  let inRules = false;
  let inMatchHeaders = false;
  let inColumnMapping = false;
  let currentRule: DegRule | null = null;

  const flushRule = () => {
    if (currentRule) {
      config.rules.push(currentRule);
      currentRule = null;
    }
  };

  const assignColumnHint = (key: string, val: string) => {
    if (!config.columnMapping) config.columnMapping = {};
    switch (key) {
      case "date":
      case "payee":
      case "narration":
      case "amount":
      case "direction":
      case "method":
      case "orderId":
      case "category":
      case "status":
        if (val) config.columnMapping[key] = val;
        break;
    }
  };

  const lines = yamlText.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const clean = stripYamlComment(rawLine);
    const trimmed = clean.trim();
    if (!trimmed) continue;

    const indent = rawLine.search(/\S/);

    // Top-level keys (indent === 0)
    if (indent === 0) {
      flushRule();
      inRules = false;
      inMatchHeaders = false;
      inColumnMapping = false;

      const colonIdx = trimmed.indexOf(":");
      if (colonIdx === -1) continue;
      const key = trimmed.slice(0, colonIdx).trim();
      const rawAfter = trimmed.slice(colonIdx + 1).trim();
      const val = unquoteYaml(rawAfter);

      if (key === "rules") {
        inRules = true;
      } else if (key === "matchHeaders") {
        if (rawAfter) {
          config.matchHeaders = val
            .split(/[,，]+/)
            .map((s) => s.trim())
            .filter(Boolean);
        } else {
          config.matchHeaders = [];
          inMatchHeaders = true;
        }
      } else if (key === "matchFilename") {
        config.matchFilename = val;
      } else if (key === "provider") {
        config.provider = val || "generic";
      } else if (key === "columnMapping") {
        inColumnMapping = true;
        config.columnMapping = config.columnMapping ?? {};
      } else if (key === "defaultMinusAccount") {
        config.defaultMinusAccount = val;
      } else if (key === "defaultPlusAccount") {
        config.defaultPlusAccount = val;
      } else if (key === "defaultCurrency") {
        config.defaultCurrency = val;
      } else if (key === "title") {
        config.title = val;
      } else if (!rawAfter) {
        // Any top-level provider section (e.g. alipay:, wechat:, cmb:, chase:)
        if (!config.provider || config.provider === "generic") {
          config.provider = key;
        }
      }
      continue;
    }

    if (inMatchHeaders) {
      if (trimmed.startsWith("-")) {
        const item = unquoteYaml(trimmed.slice(1).trim());
        if (item) {
          if (!config.matchHeaders) config.matchHeaders = [];
          config.matchHeaders.push(item);
        }
      }
      continue;
    }

    if (inColumnMapping) {
      const colonIdx = trimmed.indexOf(":");
      if (colonIdx !== -1) {
        const key = trimmed.slice(0, colonIdx).trim();
        const val = unquoteYaml(trimmed.slice(colonIdx + 1).trim());
        assignColumnHint(key, val);
      }
      continue;
    }

    // Nested `rules:` line under provider section
    if (!inRules && trimmed === "rules:") {
      inRules = true;
      continue;
    }

    if (!inRules) continue;

    // Start of a new rule item: `- key: value`
    if (trimmed.startsWith("-")) {
      flushRule();
      currentRule = { lineStart: i, lineEnd: i };
      const afterDash = trimmed.slice(1).trim();
      const colonIdx = afterDash.indexOf(":");
      if (colonIdx !== -1) {
        const key = afterDash.slice(0, colonIdx).trim();
        const val = afterDash.slice(colonIdx + 1).trim();
        assignRuleField(currentRule, key, val);
      }
      continue;
    }

    // Continuation field of current rule
    if (currentRule) {
      currentRule.lineEnd = i;
      const colonIdx = trimmed.indexOf(":");
      if (colonIdx !== -1) {
        const key = trimmed.slice(0, colonIdx).trim();
        const val = trimmed.slice(colonIdx + 1).trim();
        assignRuleField(currentRule, key, val);
      }
    }
  }

  flushRule();
  return config;
}

function parseMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
  return h * 60 + mi;
}

export function matchTimeWindow(hhmm: string, windowSpec: string): boolean {
  const cur = parseMinutes(hhmm);
  if (cur === null) return false;
  const parts = windowSpec.split("-");
  if (parts.length !== 2) return false;
  const start = parseMinutes(parts[0]);
  const end = parseMinutes(parts[1]);
  if (start === null || end === null) return false;
  if (start <= end) {
    return cur >= start && cur <= end;
  }
  // Cross-midnight window, e.g. 23:55-00:10
  return cur >= start || cur <= end;
}

function matchPattern(
  actual: string,
  pattern: string,
  fullMatch: boolean,
  sep?: string
): boolean {
  const act = actual.trim();
  const pat = pattern.trim();

  if (pat === "/") {
    return act === "" || act === "/";
  }

  const candidates = sep
    ? pat
        .split(sep)
        .map((s) => s.trim())
        .filter(Boolean)
    : [pat];

  const actLower = act.toLowerCase();
  return candidates.some((c) => {
    const cLower = c.toLowerCase();
    return fullMatch ? actLower === cLower : actLower.includes(cLower);
  });
}

function matchType(actualType: string, ruleType: string): boolean {
  const act = actualType.trim();
  const r = ruleType.trim();
  if (r === "/") {
    return act === "" || act === "/" || act === "不计收支";
  }
  if (r === "其他") {
    return act === "其他" || act === "不计收支" || act === "/" || act === "";
  }
  return act.toLowerCase().includes(r.toLowerCase());
}

export function applyDegRules(
  ctx: DegMatchContext,
  rules: DegRule[]
): DegMatchResult {
  const result: DegMatchResult = {
    ignore: false,
    matchedCount: 0,
  };

  for (const rule of rules) {
    const fullMatch = rule.fullMatch === true;

    if (rule.type !== undefined && !matchType(ctx.rawType, rule.type)) {
      continue;
    }
    if (
      rule.txType !== undefined &&
      !matchPattern(ctx.rawCategory, rule.txType, fullMatch, rule.sep)
    ) {
      continue;
    }
    if (
      rule.category !== undefined &&
      !matchPattern(ctx.rawCategory, rule.category, fullMatch, rule.sep)
    ) {
      continue;
    }
    if (
      rule.peer !== undefined &&
      !matchPattern(ctx.peer, rule.peer, fullMatch, rule.sep)
    ) {
      continue;
    }
    if (
      rule.item !== undefined &&
      !matchPattern(ctx.item, rule.item, fullMatch, rule.sep)
    ) {
      continue;
    }
    if (
      rule.method !== undefined &&
      !matchPattern(ctx.method, rule.method, fullMatch, rule.sep)
    ) {
      continue;
    }
    if (rule.minPrice !== undefined && ctx.amount < rule.minPrice) {
      continue;
    }
    if (rule.maxPrice !== undefined && ctx.amount > rule.maxPrice) {
      continue;
    }
    if (rule.time !== undefined && !matchTimeWindow(ctx.time, rule.time)) {
      continue;
    }

    // Rule matched — last-match-wins per DEG convention
    result.matchedCount += 1;
    if (rule.targetAccount) result.targetAccount = rule.targetAccount;
    if (rule.methodAccount) result.methodAccount = rule.methodAccount;
    if (rule.pnlAccount) result.pnlAccount = rule.pnlAccount;
    if (rule.commissionAccount) result.commissionAccount = rule.commissionAccount;
    if (rule.ignore !== undefined) {
      result.ignore = rule.ignore;
    } else if (rule.targetAccount) {
      // A later specific rule targeting an account overrides an earlier broad ignore: true
      result.ignore = false;
    }
  }

  return result;
}

export function formatDegRuleBlock(
  rule: DegRule,
  indent = "    ",
  eol = "\n"
): string {
  const fields: string[] = [];

  if (rule.type !== undefined) fields.push(`type: ${rule.type}`);
  if (rule.txType !== undefined) fields.push(`txType: ${rule.txType}`);
  if (rule.category !== undefined) fields.push(`category: ${rule.category}`);
  if (rule.peer !== undefined) fields.push(`peer: ${rule.peer}`);
  if (rule.item !== undefined) fields.push(`item: ${rule.item}`);
  if (rule.method !== undefined) fields.push(`method: ${rule.method}`);
  if (rule.sep !== undefined) fields.push(`sep: '${rule.sep}'`);
  if (rule.time !== undefined) fields.push(`time: ${rule.time}`);
  if (rule.minPrice !== undefined) fields.push(`minPrice: ${rule.minPrice}`);
  if (rule.maxPrice !== undefined) fields.push(`maxPrice: ${rule.maxPrice}`);
  if (rule.fullMatch !== undefined) fields.push(`fullMatch: ${rule.fullMatch}`);
  if (rule.targetAccount) fields.push(`targetAccount: ${rule.targetAccount}`);
  if (rule.methodAccount) fields.push(`methodAccount: ${rule.methodAccount}`);
  if (rule.pnlAccount) fields.push(`pnlAccount: ${rule.pnlAccount}`);
  if (rule.commissionAccount) {
    fields.push(`commissionAccount: ${rule.commissionAccount}`);
  }
  if (rule.ignore !== undefined) fields.push(`ignore: ${rule.ignore}`);

  if (fields.length === 0) return "";
  return [
    `${indent}- ${fields[0]}`,
    ...fields.slice(1).map((f) => `${indent}  ${f}`),
  ].join(eol);
}

export function appendDegRuleToYaml(yamlText: string, rule: DegRule): string {
  const eol = yamlText.includes("\r\n") ? "\r\n" : "\n";
  const block = formatDegRuleBlock(rule, "    ", eol);
  if (!block) return yamlText;

  const trimmedEnd = yamlText.replace(/(\r?\n)*$/, "");
  return `${trimmedEnd}${eol}${eol}${block}${eol}`;
}

export function updateDegRuleInYaml(
  yamlText: string,
  ruleIndex: number,
  updated: DegRule
): string {
  const eol = yamlText.includes("\r\n") ? "\r\n" : "\n";
  const parsed = parseDegYaml(yamlText);
  const target = parsed.rules[ruleIndex];
  if (!target || target.lineStart === undefined || target.lineEnd === undefined) {
    return yamlText;
  }

  const lines = yamlText.split(/\r?\n/);
  const firstLine = lines[target.lineStart] ?? "";
  const leading = /^(\s*)/.exec(firstLine)?.[1] ?? "    ";
  const block = formatDegRuleBlock(updated, leading, eol);
  if (!block) return yamlText;

  lines.splice(
    target.lineStart,
    target.lineEnd - target.lineStart + 1,
    ...block.split(eol)
  );
  return lines.join(eol);
}

export function removeDegRuleFromYaml(
  yamlText: string,
  ruleIndex: number
): string {
  const eol = yamlText.includes("\r?\n") ? "\r\n" : "\n";
  const parsed = parseDegYaml(yamlText);
  const target = parsed.rules[ruleIndex];
  if (!target || target.lineStart === undefined || target.lineEnd === undefined) {
    return yamlText;
  }

  const lines = yamlText.split(/\r?\n/);
  lines.splice(target.lineStart, target.lineEnd - target.lineStart + 1);

  const idx = target.lineStart;
  if (
    idx > 0 &&
    idx < lines.length &&
    lines[idx - 1].trim() === "" &&
    lines[idx].trim() === ""
  ) {
    lines.splice(idx, 1);
  }
  return lines.join(eol);
}

export interface RuleTemplatePreset {
  id: string;
  fileName: string;
  labelZh: string;
  labelEn: string;
  matchHeaders: string[];
  matchFilename: string;
  sampleRules: DegRule[];
}

export function getRuleTemplatePresets(): RuleTemplatePreset[] {
  return [
    {
      id: "alipay",
      fileName: "alipay.yaml",
      labelZh: "支付宝账单 (Alipay)",
      labelEn: "Alipay CSV",
      matchHeaders: ["交易时间", "商品说明", "收/付款方式"],
      matchFilename: "alipay|支付宝",
      sampleRules: [
        { type: "收入", targetAccount: "Income:Other", methodAccount: "Assets:Wallet:Digital" },
        { category: "餐饮美食", targetAccount: "Expenses:Food" },
        { category: "交通出行", targetAccount: "Expenses:Transport" },
        { category: "日用百货", targetAccount: "Expenses:DailyGoods" },
        { category: "投资理财", ignore: true },
      ],
    },
    {
      id: "wechat",
      fileName: "wechat.yaml",
      labelZh: "微信支付账单 (WeChat Pay)",
      labelEn: "WeChat Pay CSV",
      matchHeaders: ["交易时间", "交易对方", "金额(元)"],
      matchFilename: "wechat|微信",
      sampleRules: [
        { type: "收入", targetAccount: "Income:Other", methodAccount: "Assets:Wallet:Digital" },
        { method: "零钱", methodAccount: "Assets:Wallet:Digital" },
      ],
    },
    {
      id: "cmb",
      fileName: "cmb.yaml",
      labelZh: "招商银行 (CMB)",
      labelEn: "China Merchants Bank (CMB)",
      matchHeaders: ["交易日期", "交易金额", "联机余额"],
      matchFilename: "cmb|招商|招行",
      sampleRules: [{ type: "收入", targetAccount: "Income:Salary" }],
    },
    {
      id: "icbc",
      fileName: "icbc.yaml",
      labelZh: "工商银行 (ICBC)",
      labelEn: "ICBC",
      matchHeaders: ["交易日期", "摘要", "交易场所"],
      matchFilename: "icbc|工商|工行",
      sampleRules: [{ type: "收入", targetAccount: "Income:Salary" }],
    },
    {
      id: "ccb",
      fileName: "ccb.yaml",
      labelZh: "建设银行 (CCB)",
      labelEn: "CCB",
      matchHeaders: ["记账日", "交易日期", "发生额"],
      matchFilename: "ccb|建设|建行",
      sampleRules: [{ type: "收入", targetAccount: "Income:Salary" }],
    },
    {
      id: "boc",
      fileName: "boc.yaml",
      labelZh: "中国银行 (BOC)",
      labelEn: "Bank of China (BOC)",
      matchHeaders: ["交易日期", "业务摘要", "对方账户名"],
      matchFilename: "boc|中国银行|中行",
      sampleRules: [{ type: "收入", targetAccount: "Income:Salary" }],
    },
    {
      id: "jd",
      fileName: "jd.yaml",
      labelZh: "京东金融 (JD)",
      labelEn: "JD Finance",
      matchHeaders: ["交易时间", "商户名称", "交易说明"],
      matchFilename: "jd|京东",
      sampleRules: [{ category: "数码电器", targetAccount: "Expenses:Digital" }],
    },
    {
      id: "chase",
      fileName: "chase.yaml",
      labelZh: "Chase 银行 / 信用卡",
      labelEn: "Chase Bank / Credit Card",
      matchHeaders: ["Transaction Date", "Post Date", "Description", "Amount"],
      matchFilename: "chase",
      sampleRules: [
        { category: "Food & Drink", targetAccount: "Expenses:Food" },
        { category: "Groceries", targetAccount: "Expenses:DailyGoods" },
        { category: "Travel", targetAccount: "Expenses:Travel" },
      ],
    },
    {
      id: "amex",
      fileName: "amex.yaml",
      labelZh: "American Express (Amex)",
      labelEn: "American Express (Amex)",
      matchHeaders: ["Date", "Description", "Amount"],
      matchFilename: "amex|american.?express",
      sampleRules: [
        { peer: "Uber", targetAccount: "Expenses:Transport" },
        { peer: "Starbucks", targetAccount: "Expenses:Food" },
      ],
    },
    {
      id: "paypal",
      fileName: "paypal.yaml",
      labelZh: "PayPal",
      labelEn: "PayPal",
      matchHeaders: ["Date", "Name", "Gross", "Currency"],
      matchFilename: "paypal",
      sampleRules: [{ type: "Payment", targetAccount: "Expenses:Uncategorized" }],
    },
    {
      id: "apple_card",
      fileName: "apple_card.yaml",
      labelZh: "Apple Card",
      labelEn: "Apple Card",
      matchHeaders: ["Transaction Date", "Clearing Date", "Merchant", "Amount (USD)"],
      matchFilename: "apple.?card",
      sampleRules: [
        { category: "Grocery", targetAccount: "Expenses:DailyGoods" },
        { category: "Restaurants", targetAccount: "Expenses:Food" },
      ],
    },
    {
      id: "wise",
      fileName: "wise.yaml",
      labelZh: "Wise",
      labelEn: "Wise",
      matchHeaders: ["TransferWise ID", "Date", "Amount", "Currency"],
      matchFilename: "wise|transferwise",
      sampleRules: [],
    },
    {
      id: "custom",
      fileName: "custom.yaml",
      labelZh: "自定义平台（空白模板）",
      labelEn: "Custom Platform (Blank)",
      matchHeaders: [],
      matchFilename: "",
      sampleRules: [],
    },
  ];
}

export interface BuildRuleFileOptions {
  provider: string;
  defaultMinusAccount: string;
  defaultPlusAccount: string;
  defaultCurrency: string;
  title?: string;
  matchHeaders?: string[];
  matchFilename?: string;
  columnMapping?: DegColumnMappingHints;
  rules?: DegRule[];
}

export function buildRuleFileYaml(opts: BuildRuleFileOptions): string {
  const providerKey =
    (opts.provider || "custom").trim().replace(/[^a-zA-Z0-9_-]/g, "_") ||
    "custom";
  const lines: string[] = [
    `defaultMinusAccount: ${opts.defaultMinusAccount || "Assets:Wallet:Digital"}`,
    `defaultPlusAccount: ${opts.defaultPlusAccount || "Expenses:Uncategorized"}`,
    `defaultCurrency: ${opts.defaultCurrency || "USD"}`,
    `title: ${opts.title || "MY_LEDGER"}`,
  ];

  const headers = (opts.matchHeaders ?? [])
    .map((h) => h.trim())
    .filter(Boolean);
  if (headers.length > 0) {
    lines.push(`matchHeaders: "${headers.join(", ")}"`);
  }
  if (opts.matchFilename && opts.matchFilename.trim()) {
    lines.push(`matchFilename: "${opts.matchFilename.trim()}"`);
  }

  if (opts.columnMapping) {
    const entries = Object.entries(opts.columnMapping).filter(
      ([, v]) => typeof v === "string" && v.trim() !== ""
    );
    if (entries.length > 0) {
      lines.push("columnMapping:");
      for (const [k, v] of entries) {
        lines.push(`  ${k}: "${(v as string).trim()}"`);
      }
    }
  }

  lines.push(`${providerKey}:`);
  lines.push("  rules:");
  const rules = opts.rules ?? [];
  for (const r of rules) {
    const block = formatDegRuleBlock(r, "    ", "\n");
    if (block) {
      lines.push(block);
    }
  }
  lines.push("");
  return lines.join("\n");
}

export interface RuleFileMatch {
  path: string;
  reason: "headers" | "preset" | "filename";
  score: number;
}

export function matchBestRuleFile(
  candidates: Array<{ path: string; config: DegConfig }>,
  ctx: { fileName: string; headers: string[]; detectedPreset: string }
): RuleFileMatch | null {
  const lowerHeaders = ctx.headers
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  const baseCsvName = ctx.fileName.replace(/\\/g, "/").split("/").pop() ?? "";
  const lowerCsvName = baseCsvName.toLowerCase();

  let best: RuleFileMatch | null = null;
  const consider = (match: RuleFileMatch) => {
    if (!best || match.score > best.score) {
      best = match;
    }
  };

  for (const { path, config } of candidates) {
    const fileBase = (path.replace(/\\/g, "/").split("/").pop() ?? "")
      .replace(/^config_/i, "")
      .replace(/\.(yaml|yml)$/i, "")
      .toLowerCase();

    // 1. matchHeaders (highest priority)
    const mh = (config.matchHeaders ?? [])
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean);
    if (mh.length > 0 && lowerHeaders.length > 0) {
      const matched = mh.filter((token) =>
        lowerHeaders.some((hdr) => hdr.includes(token))
      ).length;
      if (matched >= Math.min(2, mh.length)) {
        consider({ path, reason: "headers", score: 100 + matched * 10 });
        continue;
      }
    }

    // 2. Built-in detectedPreset (wechat / alipay)
    if (ctx.detectedPreset && ctx.detectedPreset !== "custom") {
      const presetLower = ctx.detectedPreset.toLowerCase();
      if (
        (config.provider && config.provider.toLowerCase() === presetLower) ||
        fileBase.includes(presetLower)
      ) {
        consider({ path, reason: "preset", score: 80 });
        continue;
      }
    }

    // 3. Explicit matchFilename pattern
    if (config.matchFilename && config.matchFilename.trim() && lowerCsvName) {
      const parts = config.matchFilename
        .split("|")
        .map((s) => s.trim())
        .filter(Boolean);
      const hit = parts.some((pat) => {
        try {
          return new RegExp(pat, "i").test(lowerCsvName);
        } catch {
          return lowerCsvName.includes(pat.toLowerCase());
        }
      });
      if (hit) {
        consider({ path, reason: "filename", score: 65 });
        continue;
      }
    }

    // 4. Rule file basename matches CSV filename (skip generic "custom")
    if (
      fileBase.length >= 2 &&
      fileBase !== "custom" &&
      fileBase !== "generic" &&
      lowerCsvName &&
      lowerCsvName.includes(fileBase)
    ) {
      consider({ path, reason: "filename", score: 50 });
    }
  }

  return best;
}
