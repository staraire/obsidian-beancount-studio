export type Locale = "en" | "zh";
export type LanguageSetting = "auto" | "en" | "zh";

interface MaybeWindow {
  localStorage?: { getItem(key: string): string | null };
  moment?: { locale?: () => string };
}

export function detectSystemLocale(): Locale {
  try {
    const win = (globalThis as { window?: MaybeWindow }).window;
    const lsLang = win?.localStorage?.getItem("language");
    if (lsLang && lsLang.trim()) {
      return /^zh/i.test(lsLang.trim()) ? "zh" : "en";
    }
    const momentLang = win?.moment?.locale?.();
    if (momentLang && momentLang.trim()) {
      return /^zh/i.test(momentLang.trim()) ? "zh" : "en";
    }
    const navLang = (globalThis as { navigator?: { language?: string } }).navigator?.language;
    if (navLang && navLang.trim()) {
      return /^zh/i.test(navLang.trim()) ? "zh" : "en";
    }
  } catch {
    // Ignore environment access issues (e.g., restricted sandbox or Node.js).
  }
  return "en";
}

export function resolveLocale(
  setting?: LanguageSetting,
  detectedOverride?: string
): Locale {
  if (setting === "zh") return "zh";
  if (setting === "en") return "en";
  if (detectedOverride !== undefined) {
    return /^zh/i.test(detectedOverride.trim()) ? "zh" : "en";
  }
  return detectSystemLocale();
}

let activeLocale: Locale = detectSystemLocale();

export function getLocale(): Locale {
  return activeLocale;
}

export function setLocale(setting?: LanguageSetting): Locale {
  activeLocale = resolveLocale(setting);
  return activeLocale;
}

export function isZh(): boolean {
  return activeLocale === "zh";
}

/** Currency used when a ledger / setting does not specify one: CNY for Chinese UI, USD otherwise. */
export function fallbackCurrency(): string {
  return isZh() ? "CNY" : "USD";
}

export function bi(zh: string, en: string): string {
  return activeLocale === "zh" ? zh : en;
}

export function biFmt(
  zh: string,
  en: string,
  params: Record<string, string | number>
): string {
  const template = activeLocale === "zh" ? zh : en;
  return template.replace(/\{(\w+)\}/g, (match, key) =>
    Object.prototype.hasOwnProperty.call(params, key)
      ? String(params[key])
      : match
  );
}
