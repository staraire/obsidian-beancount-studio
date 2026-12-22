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
}

export interface DegConfig {
  defaultMinusAccount?: string;
  defaultPlusAccount?: string;
  defaultCurrency?: string;
  title?: string;
  provider?: "alipay" | "wechat" | "generic";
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
  let currentRule: DegRule | null = null;

  const flushRule = () => {
    if (currentRule) {
      config.rules.push(currentRule);
      currentRule = null;
    }
  };

  for (const rawLine of yamlText.split(/\r?\n/)) {
    const clean = stripYamlComment(rawLine);
    const trimmed = clean.trim();
    if (!trimmed) continue;

    const indent = rawLine.search(/\S/);

    // Top-level keys (indent === 0)
    if (indent === 0) {
      flushRule();
      inRules = false;

      const colonIdx = trimmed.indexOf(":");
      if (colonIdx === -1) continue;
      const key = trimmed.slice(0, colonIdx).trim();
      const val = unquoteYaml(trimmed.slice(colonIdx + 1));

      if (key === "alipay") {
        config.provider = "alipay";
      } else if (key === "wechat") {
        config.provider = "wechat";
      } else if (key === "rules") {
        inRules = true;
      } else if (key === "defaultMinusAccount") {
        config.defaultMinusAccount = val;
      } else if (key === "defaultPlusAccount") {
        config.defaultPlusAccount = val;
      } else if (key === "defaultCurrency") {
        config.defaultCurrency = val;
      } else if (key === "title") {
        config.title = val;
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
      currentRule = {};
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
    if (rule.ignore !== undefined) result.ignore = rule.ignore;
  }

  return result;
}

export function appendDegRuleToYaml(yamlText: string, rule: DegRule): string {
  const eol = yamlText.includes("\r\n") ? "\r\n" : "\n";
  const fields: string[] = [];

  if (rule.method !== undefined) fields.push(`method: ${rule.method}`);
  if (rule.peer !== undefined) fields.push(`peer: ${rule.peer}`);
  if (rule.item !== undefined) fields.push(`item: ${rule.item}`);
  if (rule.category !== undefined) fields.push(`category: ${rule.category}`);
  if (rule.type !== undefined) fields.push(`type: ${rule.type}`);
  if (rule.fullMatch !== undefined) fields.push(`fullMatch: ${rule.fullMatch}`);
  if (rule.methodAccount) fields.push(`methodAccount: ${rule.methodAccount}`);
  if (rule.targetAccount) fields.push(`targetAccount: ${rule.targetAccount}`);
  if (rule.ignore !== undefined) fields.push(`ignore: ${rule.ignore}`);

  if (fields.length === 0) return yamlText;

  const block = [
    `    - ${fields[0]}`,
    ...fields.slice(1).map((f) => `      ${f}`),
  ].join(eol);

  const trimmedEnd = yamlText.replace(/(\r?\n)*$/, "");
  return `${trimmedEnd}${eol}${eol}${block}${eol}`;
}
