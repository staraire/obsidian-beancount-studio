export type AccountKind =
  | "Assets"
  | "Liabilities"
  | "Equity"
  | "Income"
  | "Expenses"
  | "Other";

export interface LedgerConfig {
  id: string;
  name: string;
  mainFile: string; // vault-relative path, e.g. "ledger/main.bean"
  entryFilePattern?: string; // relative to mainFile dir, supports {YYYY}, {MM}, {DD}
  insertBeforeMarker?: string; // optional comment marker to insert new entries before
  defaultFromAccount?: string; // optional preferred source account for quick entry
  defaultToAccount?: string; // optional preferred destination account for quick entry
  enableFavaDashboards?: boolean; // optional per-ledger fava-dashboards integration (off by default)
}

export type DashboardThemeId =
  | "obsidian"
  | "journal"
  | "matcha"
  | "editorial"
  | "stardew"
  | "nightfall";

export interface PluginSettings {
  language?: "auto" | "en" | "zh";
  dashboardTheme?: DashboardThemeId;
  ledgers: LedgerConfig[];
  activeLedgerId: string;
  defaultCurrency: string;
  expenseGroupDepth: number; // 0 = full leaf account, 2 = Expenses:Cat, 3 = Expenses:Cat:Sub
  balanceGroupDepth: number; // 2 = Assets:Bank, 3 = Assets:Bank:Checking
  uncategorizedAccounts: string[];
  reviewKeywords: string[];
  accountAliases: Record<string, string>;
  anomalyThreshold: number;
  anomalyMultiplier: number;
  autoRefresh: boolean;
  formatOnSave?: boolean;
  favaCommand: string;
  favaPort: number;
  templates: TransactionTemplate[];
  scheduledTransactions?: ScheduledTransaction[];
  onboardingCompleted?: boolean;
  importCategoryRules: ImportCategoryRule[];
  importAccountMaps: ImportAccountMapRule[];
}

export interface AccountInfo {
  name: string;
  kind: AccountKind;
  openDate: string;
  closeDate?: string;
  currencies: string[];
  displayName: string;
  meta: Record<string, string>;
  filePath: string;
  lineNumber: number;
}

export interface Posting {
  account: string;
  amount: number | null; // null when elided in raw file
  currency: string | null;
  comment?: string;
  meta: Record<string, string>;
  lineNumber: number; // 1-based line number in filePath (0 if synthetic)
  isSynthetic?: boolean;
}

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD
  flag: string; // "*" | "!" | "P"
  payee: string;
  narration: string;
  tags: string[];
  links: string[];
  meta: Record<string, string>;
  postings: Posting[];
  filePath: string; // vault-relative path
  startLine: number; // 1-based
  endLine: number; // 1-based inclusive
  isSynthetic?: boolean;
  syntheticType?: "pad" | "amortize";
  sourceTxId?: string;
}

export interface PadDirective {
  date: string;
  account: string;
  sourceAccount: string;
  filePath: string;
  lineNumber: number;
}

export interface BalanceDirective {
  date: string;
  account: string;
  amount: number;
  currency: string;
  filePath: string;
  lineNumber: number;
}

export interface ParseError {
  filePath: string;
  lineNumber: number;
  message: string;
}

export interface RawLedger {
  options: Record<string, string[]>;
  plugins: string[];
  accounts: Map<string, AccountInfo>;
  transactions: Transaction[];
  pads: PadDirective[];
  balances: BalanceDirective[];
  includedFiles: string[];
  errors: ParseError[];
}

export interface BalanceCheckResult {
  date: string;
  account: string;
  currency: string;
  asserted: number;
  actual: number;
  diff: number;
  ok: boolean;
  padded: boolean;
  filePath: string;
  lineNumber: number;
}

export interface LedgerData {
  config: LedgerConfig;
  operatingCurrency: string;
  currencies: string[];
  options: Record<string, string[]>;
  plugins: string[];
  accounts: Map<string, AccountInfo>;
  transactions: Transaction[]; // includes original + synthetic entries
  rawTransactions: Transaction[];
  pads: PadDirective[];
  balances: BalanceDirective[];
  balanceChecks: BalanceCheckResult[];
  includedFiles: string[];
  errors: ParseError[];
  availableYears: number[];
  availableMonths: string[]; // "YYYY-MM" sorted descending
  latestDate: string;
  parsedAt: number;
}

export interface ReviewItem {
  id: string;
  tx: Transaction;
  postingIndex: number;
  posting: Posting;
  reasons: Array<"uncategorized" | "fixme" | "flagged" | "undefined-account">;
}

export interface NewTransactionDraft {
  date: string;
  flag: "*" | "!";
  payee: string;
  narration: string;
  amount: number;
  currency: string;
  fromAccount: string;
  toAccount: string;
  categoryNote?: string;
}

export interface PostingDraft {
  account: string;
  amount: string; // "" for elided (auto-balance)
  currency: string;
  comment?: string;
}

export interface TransactionDraft {
  date: string;
  flag: "*" | "!";
  payee: string;
  narration: string;
  tags: string[];
  links: string[];
  meta?: Record<string, string>;
  postings: PostingDraft[];
}

export interface BalanceAssertionDraft {
  date: string;
  account: string;
  amount: number;
  currency: string;
  padSourceAccount?: string;
  comment?: string;
}

export interface NoteDirectiveDraft {
  date: string;
  account: string;
  comment: string;
}

export interface TransactionTemplate {
  id: string;
  ledgerId?: string;
  name: string;
  flag: "*" | "!";
  payee: string;
  narration: string;
  tags: string[];
  links: string[];
  postings: PostingDraft[];
}

export type RecurringFrequency =
  | "daily"
  | "weekly"
  | "monthly"
  | "quarterly"
  | "yearly";

export interface ScheduledTransaction {
  id: string;
  ledgerId?: string;
  name: string;
  frequency: RecurringFrequency;
  nextDueDate: string; // YYYY-MM-DD
  endDate?: string; // optional YYYY-MM-DD
  enabled: boolean;
  flag: "*" | "!";
  payee: string;
  narration: string;
  amount: number;
  currency: string;
  fromAccount: string;
  toAccount: string;
  tags?: string[];
  lastPostedDate?: string;
}

export interface ImportCategoryRule {
  id: string;
  keyword: string;
  account: string;
  direction?: "expense" | "income" | "any";
}

export interface ImportAccountMapRule {
  id: string;
  methodKeyword: string;
  account: string;
}

export interface PostingAccountUpdate {
  tx: Transaction;
  postingIndex: number;
  newAccount: string;
}

export interface UndoEntry {
  filePath: string;
  previousContent: string;
}
