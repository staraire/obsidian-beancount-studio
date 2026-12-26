import React, { useMemo, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { App, Modal, Notice } from "obsidian";
import type {
  DashboardThemeId,
  ImportAccountMapRule,
  ImportCategoryRule,
  LedgerData,
  TransactionDraft,
} from "../../types";
import {
  applyColumnMappingHints,
  buildImportPreview,
  decodeCsvBytes,
  detectCsvPresetAndHeader,
  importRowToTransactionDraft,
  parseCsvRows,
  type CsvColumnMapping,
  type CsvDetectionResult,
  type ImportPreviewRow,
} from "../../importer/csvImporter";
import {
  applyDegRules,
  buildRuleFileYaml,
  matchBestRuleFile,
  parseDegYaml,
  type DegColumnMappingHints,
  type DegConfig,
  type DegRule,
} from "../../importer/degRules";
import { getAccountLabel } from "../../analytics/metrics";
import { formatMoney } from "../format";
import { AccountSearchInput } from "./AccountSearchInput";
import { applyModalTheme } from "../themes";
import { bi, fallbackCurrency } from "../../i18n";

interface ImportCsvModalOptions {
  dashboardTheme?: DashboardThemeId;
  ledger: LedgerData;
  accountAliases: Record<string, string>;
  vaultCsvFiles: string[];
  ledgerRuleFiles: string[];
  categoryRules: ImportCategoryRule[];
  accountMaps: ImportAccountMapRule[];
  onSaveRules: (
    categoryRules: ImportCategoryRule[],
    accountMaps: ImportAccountMapRule[]
  ) => Promise<void>;
  onAppendRuleToYaml: (yamlPath: string, rule: DegRule) => Promise<void>;
  onUpdateRuleInYaml: (
    yamlPath: string,
    ruleIndex: number,
    rule: DegRule
  ) => Promise<void>;
  onRemoveRuleFromYaml: (yamlPath: string, ruleIndex: number) => Promise<void>;
  onOpenRuleFile: (yamlPath: string) => void;
  onInitRuleFiles: () => Promise<string[]>;
  onCreateRuleFile: (
    fileName: string,
    content: string
  ) => Promise<{ path: string; files: string[] }>;
  onImport: (drafts: TransactionDraft[]) => Promise<void>;
}

export class ImportCsvModal extends Modal {
  private opts: ImportCsvModalOptions;
  private root: Root | null = null;

  constructor(app: App, opts: ImportCsvModalOptions) {
    super(app);
    this.opts = opts;
  }

  private blockBackdropClick = (e: Event): void => {
    if ((e.target as HTMLElement | null)?.classList?.contains("modal-bg")) {
      e.stopPropagation();
      e.stopImmediatePropagation();
      e.preventDefault();
    }
  };

  onOpen(): void {
    const { contentEl, modalEl } = this;
    this.containerEl.addEventListener("click", this.blockBackdropClick, true);
    this.containerEl.addEventListener("mousedown", this.blockBackdropClick, true);
    modalEl.addClass("bcs-import-modal");
    applyModalTheme(modalEl, this.opts.dashboardTheme);
    contentEl.empty();

    this.root = createRoot(contentEl);
    this.root.render(
      React.createElement(ImportCsvContent, {
        ...this.opts,
        app: this.app,
        onClose: () => this.close(),
      })
    );
  }

  onClose(): void {
    this.containerEl.removeEventListener("click", this.blockBackdropClick, true);
    this.containerEl.removeEventListener("mousedown", this.blockBackdropClick, true);
    if (this.root) {
      this.root.unmount();
      this.root = null;
    }
    this.contentEl.empty();
  }
}

interface ContentProps extends ImportCsvModalOptions {
  app: App;
  onClose: () => void;
}

function getPresetLabel(preset: CsvDetectionResult["preset"]): string {
  switch (preset) {
    case "wechat":
      return bi("微信支付账单", "WeChat Pay CSV");
    case "alipay":
      return bi("支付宝账单", "Alipay CSV");
    default:
      return bi("自定义 CSV", "Custom CSV");
  }
}

const ImportCsvContent: React.FC<ContentProps> = ({
  app,
  ledger,
  accountAliases,
  vaultCsvFiles,
  ledgerRuleFiles,
  categoryRules: initialCatRules,
  accountMaps: initialAccMaps,
  onSaveRules,
  onAppendRuleToYaml,
  onUpdateRuleInYaml,
  onRemoveRuleFromYaml,
  onOpenRuleFile,
  onInitRuleFiles,
  onCreateRuleFile,
  onImport,
  onClose,
}) => {
  const ccy = ledger.operatingCurrency || fallbackCurrency();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const allAccounts = useMemo(
    () =>
      Array.from(ledger.accounts.values())
        .filter((a) => !a.closeDate)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [ledger.accounts]
  );

  const expenseAccounts = useMemo(
    () => allAccounts.filter((a) => a.kind === "Expenses"),
    [allAccounts]
  );
  const incomeAccounts = useMemo(
    () => allAccounts.filter((a) => a.kind === "Income"),
    [allAccounts]
  );
  const paymentAccounts = useMemo(
    () =>
      allAccounts.filter(
        (a) => a.kind === "Assets" || a.kind === "Liabilities"
      ),
    [allAccounts]
  );

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [inspectedRowIndex, setInspectedRowIndex] = useState<number | null>(null);
  const [fileName, setFileName] = useState("");
  const [detection, setDetection] = useState<CsvDetectionResult | null>(null);
  const [mapping, setMapping] = useState<CsvColumnMapping | null>(null);
  const [dragging, setDragging] = useState(false);

  const [defaultPayment, setDefaultPayment] = useState(
    ledger.config.defaultFromAccount ||
      paymentAccounts[0]?.name ||
      "Assets:Wallet:Digital"
  );
  const [defaultExpense, setDefaultExpense] = useState(
    expenseAccounts.find((a) => /uncategorized|unknown|fixme/i.test(a.name))
      ?.name ||
      expenseAccounts[0]?.name ||
      "Expenses:Uncategorized"
  );
  const [defaultIncome, setDefaultIncome] = useState(
    incomeAccounts[0]?.name || "Income:Other"
  );

  const [catRules, setCatRules] = useState<ImportCategoryRule[]>(initialCatRules);
  const [accMaps, setAccMaps] = useState<ImportAccountMapRule[]>(initialAccMaps);
  const [ruleFiles, setRuleFiles] = useState<string[]>(ledgerRuleFiles);
  const [selectedRuleFile, setSelectedRuleFile] = useState<string>("");
  const [degConfig, setDegConfig] = useState<DegConfig | undefined>(undefined);
  const [ruleMatchStatus, setRuleMatchStatus] = useState<
    "auto-headers" | "auto-preset" | "auto-filename" | "manual" | "none"
  >("none");
  const [showNewRuleForm, setShowNewRuleForm] = useState(false);
  const [newRuleFileName, setNewRuleFileName] = useState("");
  const [rememberHeaders, setRememberHeaders] = useState(true);
  const [newKwField, setNewKwField] = useState<"peer" | "item">("peer");
  const [newKw, setNewKw] = useState("");
  const [newKwAcct, setNewKwAcct] = useState(
    expenseAccounts[0]?.name || "Expenses:Food"
  );

  const [previewRows, setPreviewRows] = useState<ImportPreviewRow[]>([]);
  const [filterMode, setFilterMode] = useState<
    "all" | "selected" | "dup" | "uncat"
  >("all");
  const [busy, setBusy] = useState(false);

  const computePreviewRows = (
    activeDeg: DegConfig | undefined,
    activePayment: string,
    activeExpense: string,
    activeMapping?: CsvColumnMapping | null,
    activeDetection?: CsvDetectionResult | null
  ): ImportPreviewRow[] => {
    const det = activeDetection ?? detection;
    const map = activeMapping ?? mapping;
    if (!det || !map) return [];
    return buildImportPreview(det.dataRows, map, {
      currency: ccy,
      defaultPaymentAccount: activePayment,
      defaultExpenseAccount: activeExpense,
      defaultIncomeAccount: defaultIncome,
      categoryRules: catRules,
      accountMaps: accMaps,
      existingTransactions: ledger.rawTransactions,
      degConfig: activeDeg,
    });
  };

  const suggestRuleFileName = (csvName: string, preset: string): string => {
    if (preset && preset !== "custom") return `${preset}.yaml`;
    const base = (csvName.replace(/\\/g, "/").split("/").pop() ?? "custom")
      .replace(/\.[^.]+$/, "")
      .replace(/[_\-\s]*\d{4,}[_\-\d]*$/g, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .toLowerCase();
    return `${base || "custom"}.yaml`;
  };

  const getRuleMatchLabel = (): string => {
    const shortName = selectedRuleFile.split("/").pop() || "";
    if (ruleMatchStatus === "auto-headers") {
      return bi(`表头自动匹配：${shortName}`, `Matched by headers: ${shortName}`);
    }
    if (ruleMatchStatus === "auto-preset") {
      return bi(`预设自动匹配：${shortName}`, `Matched by preset: ${shortName}`);
    }
    if (ruleMatchStatus === "auto-filename") {
      return bi(`文件名自动匹配：${shortName}`, `Matched by filename: ${shortName}`);
    }
    if (ruleMatchStatus === "manual" && shortName) {
      return bi(`已选规则：${shortName}`, `Selected: ${shortName}`);
    }
    return bi("未匹配到规则，可手动选择或新建", "No rule matched — select or create one");
  };

  const loadRuleFile = async (
    yamlPath: string,
    opts?: {
      status?: "auto-headers" | "auto-preset" | "auto-filename" | "manual" | "none";
      detOverride?: CsvDetectionResult;
      silent?: boolean;
      recomputePreview?: boolean;
    }
  ) => {
    setSelectedRuleFile(yamlPath);
    if (!yamlPath) {
      setDegConfig(undefined);
      setRuleMatchStatus(opts?.status ?? "none");
      if (opts?.recomputePreview) {
        setPreviewRows(computePreviewRows(undefined, defaultPayment, defaultExpense));
      }
      return;
    }
    try {
      const content = await app.vault.adapter.read(yamlPath);
      const parsed = parseDegYaml(content);
      setDegConfig(parsed);
      setRuleMatchStatus(opts?.status ?? "manual");
      const nextPayment = parsed.defaultMinusAccount || defaultPayment;
      const nextExpense = parsed.defaultPlusAccount || defaultExpense;
      if (parsed.defaultMinusAccount) {
        setDefaultPayment(parsed.defaultMinusAccount);
      }
      if (parsed.defaultPlusAccount) {
        setDefaultExpense(parsed.defaultPlusAccount);
      }
      const detForHint = opts?.detOverride ?? detection;
      const nextMapping =
        detForHint && parsed.columnMapping
          ? applyColumnMappingHints(
              detForHint.headers,
              opts?.detOverride ? opts.detOverride.mapping : (mapping ?? detForHint.mapping),
              parsed.columnMapping
            )
          : undefined;
      if (nextMapping) {
        setMapping(nextMapping);
      }
      if (opts?.recomputePreview) {
        setPreviewRows(
          computePreviewRows(parsed, nextPayment, nextExpense, nextMapping, detForHint)
        );
      }
      if (!opts?.silent) {
        new Notice(bi(`已加载规则文件（${parsed.rules.length} 条规则）`, `Loaded rule file (${parsed.rules.length} rules)`));
      }
    } catch (err) {
      setDegConfig(undefined);
      setRuleMatchStatus("none");
      new Notice(bi(`读取规则文件失败: ${(err as Error).message}`, `Failed to read rule file: ${(err as Error).message}`));
    }
  };

  const autoMatchRuleFiles = async (
    availableFiles: string[],
    csvName: string,
    det: CsvDetectionResult
  ) => {
    if (availableFiles.length === 0) {
      setSelectedRuleFile("");
      setDegConfig(undefined);
      setRuleMatchStatus("none");
      return;
    }
    const candidates: Array<{ path: string; config: DegConfig }> = [];
    for (const p of availableFiles) {
      try {
        const text = await app.vault.adapter.read(p);
        candidates.push({ path: p, config: parseDegYaml(text) });
      } catch {
        // Ignore unreadable rule file
      }
    }
    const match = matchBestRuleFile(candidates, {
      fileName: csvName,
      headers: det.headers,
      detectedPreset: det.preset,
    });
    if (match) {
      const status: "auto-headers" | "auto-preset" | "auto-filename" =
        match.reason === "headers"
          ? "auto-headers"
          : match.reason === "preset"
            ? "auto-preset"
            : "auto-filename";
      await loadRuleFile(match.path, {
        status,
        detOverride: det,
        silent: true,
      });
    } else {
      setSelectedRuleFile("");
      setDegConfig(undefined);
      setRuleMatchStatus("none");
    }
  };

  const loadCsvText = (name: string, text: string) => {
    const rows = parseCsvRows(text);
    if (rows.length < 2) {
      new Notice(bi("CSV 文件内容为空或格式不正确", "CSV file is empty or invalid"));
      return;
    }
    const det = detectCsvPresetAndHeader(rows);
    setFileName(name);
    setDetection(det);
    setMapping(det.mapping);
    setNewRuleFileName(suggestRuleFileName(name, det.preset));
    new Notice(
      bi(
        `已识别为「${getPresetLabel(det.preset)}」，共 ${det.dataRows.length} 行数据`,
        `Detected "${getPresetLabel(det.preset)}" (${det.dataRows.length} rows)`
      )
    );

    void autoMatchRuleFiles(ruleFiles, name, det);
  };

  const handleInitRuleFiles = async () => {
    try {
      const updated = await onInitRuleFiles();
      setRuleFiles(updated);
      if (updated.length > 0 && detection) {
        await autoMatchRuleFiles(updated, fileName, detection);
      }
    } catch (err) {
      new Notice(bi(`初始化规则文件失败: ${(err as Error).message}`, `Failed to initialize rule files: ${(err as Error).message}`));
    }
  };

  const handleCreateRuleFromCsv = async () => {
    if (!detection || !mapping) return;
    const rawName = newRuleFileName.trim() || suggestRuleFileName(fileName, detection.preset);
    const providerKey = rawName
      .replace(/\.(yaml|yml)$/i, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .toLowerCase() || "custom";
    const colHints: DegColumnMappingHints = {};
    const headerAt = (idx: number) =>
      idx >= 0 && idx < detection.headers.length ? detection.headers[idx].trim() : "";
    if (rememberHeaders) {
      if (headerAt(mapping.dateCol)) colHints.date = headerAt(mapping.dateCol);
      if (headerAt(mapping.payeeCol)) colHints.payee = headerAt(mapping.payeeCol);
      if (headerAt(mapping.narrationCol)) colHints.narration = headerAt(mapping.narrationCol);
      if (headerAt(mapping.amountCol)) colHints.amount = headerAt(mapping.amountCol);
      if (headerAt(mapping.directionCol)) colHints.direction = headerAt(mapping.directionCol);
      if (headerAt(mapping.methodCol)) colHints.method = headerAt(mapping.methodCol);
      if (headerAt(mapping.orderIdCol)) colHints.orderId = headerAt(mapping.orderIdCol);
      if (headerAt(mapping.categoryCol)) colHints.category = headerAt(mapping.categoryCol);
      if (headerAt(mapping.statusCol)) colHints.status = headerAt(mapping.statusCol);
    }
    const distinctiveHeaders = rememberHeaders
      ? detection.headers.map((h) => h.trim()).filter(Boolean).slice(0, 4)
      : [];
    const content = buildRuleFileYaml({
      provider: providerKey,
      defaultMinusAccount: defaultPayment,
      defaultPlusAccount: defaultExpense,
      defaultCurrency: ccy,
      title: ledger.config.name || "MY_LEDGER",
      matchHeaders: distinctiveHeaders,
      matchFilename: providerKey !== "custom" ? providerKey : undefined,
      columnMapping: rememberHeaders ? colHints : undefined,
      rules: [],
    });
    try {
      const created = await onCreateRuleFile(rawName, content);
      setRuleFiles(created.files);
      setShowNewRuleForm(false);
      await loadRuleFile(created.path, { status: "manual", silent: true });
    } catch (err) {
      new Notice(bi(`创建规则文件失败: ${(err as Error).message}`, `Failed to create rule file: ${(err as Error).message}`));
    }
  };

  const handleLocalFile = async (file: File) => {
    const buf = await file.arrayBuffer();
    const text = decodeCsvBytes(buf);
    loadCsvText(file.name, text);
  };

  const handleVaultCsv = async (vaultPath: string) => {
    try {
      const buf = await app.vault.adapter.readBinary(vaultPath);
      const text = decodeCsvBytes(buf);
      loadCsvText(vaultPath, text);
    } catch (err) {
      new Notice(bi(`读取失败: ${(err as Error).message}`, `Read failed: ${(err as Error).message}`));
    }
  };

  const detectedMethods = useMemo(() => {
    if (!detection || !mapping || mapping.methodCol < 0) return [];
    const set = new Set<string>();
    for (const r of detection.dataRows) {
      const val = (r[mapping.methodCol] ?? "").trim();
      if (val && val !== "/" && val !== "-") set.add(val);
    }
    return Array.from(set).sort().slice(0, 20);
  }, [detection, mapping]);

  const detectedCategories = useMemo(() => {
    if (!detection || !mapping || mapping.categoryCol < 0) return [];
    const set = new Set<string>();
    for (const r of detection.dataRows) {
      const val = (r[mapping.categoryCol] ?? "").trim();
      if (val && val !== "/" && val !== "-") set.add(val);
    }
    return Array.from(set).sort().slice(0, 30);
  }, [detection, mapping]);

  const setCategoryMapping = async (category: string, value: string) => {
    if (!value) return;
    if (selectedRuleFile) {
      const existingIdx = degConfig
        ? degConfig.rules.findIndex(
            (r) =>
              r.category === category &&
              !r.peer &&
              !r.item &&
              !r.method &&
              !r.type
          )
        : -1;
      const existingRule =
        existingIdx >= 0 && degConfig ? degConfig.rules[existingIdx] : undefined;
      const newRule: DegRule =
        value === "__IGNORE__"
          ? {
              ...(existingRule?.minPrice !== undefined
                ? { minPrice: existingRule.minPrice }
                : {}),
              ...(existingRule?.maxPrice !== undefined
                ? { maxPrice: existingRule.maxPrice }
                : {}),
              category,
              ignore: true,
            }
          : {
              ...(existingRule?.minPrice !== undefined
                ? { minPrice: existingRule.minPrice }
                : {}),
              ...(existingRule?.maxPrice !== undefined
                ? { maxPrice: existingRule.maxPrice }
                : {}),
              category,
              targetAccount: value,
            };
      if (existingIdx >= 0) {
        await onUpdateRuleInYaml(selectedRuleFile, existingIdx, newRule);
      } else {
        await onAppendRuleToYaml(selectedRuleFile, newRule);
      }
      await loadRuleFile(selectedRuleFile);
      return;
    }
    if (value === "__IGNORE__") return;
    const next = [...catRules];
    const idx = next.findIndex((r) => r.keyword === category);
    if (idx !== -1) {
      next[idx] = { ...next[idx], account: value };
    } else {
      next.push({
        id: `cat-${Date.now()}-${Math.random()}`,
        keyword: category,
        account: value,
        direction: "any",
      });
    }
    setCatRules(next);
    await onSaveRules(next, accMaps);
  };

  const setMethodAccount = async (methodKeyword: string, account: string) => {
    if (selectedRuleFile) {
      const existingIdx = degConfig
        ? degConfig.rules.findIndex(
            (r) =>
              r.method === methodKeyword &&
              !r.category &&
              !r.peer &&
              !r.item &&
              !r.type
          )
        : -1;
      const newRule: DegRule =
        account === "__IGNORE__"
          ? { method: methodKeyword, fullMatch: false, ignore: true }
          : { method: methodKeyword, fullMatch: false, methodAccount: account };
      if (existingIdx >= 0) {
        await onUpdateRuleInYaml(selectedRuleFile, existingIdx, newRule);
      } else {
        await onAppendRuleToYaml(selectedRuleFile, newRule);
      }
      await loadRuleFile(selectedRuleFile);
      return;
    }
    if (account === "__IGNORE__") return;
    const next = [...accMaps];
    const idx = next.findIndex((r) => r.methodKeyword === methodKeyword);
    if (idx !== -1) {
      next[idx] = { ...next[idx], account };
    } else {
      next.push({ id: `map-${Date.now()}-${Math.random()}`, methodKeyword, account });
    }
    setAccMaps(next);
    await onSaveRules(catRules, next);
  };

  const addCategoryRule = async () => {
    const kw = newKw.trim().replace(/，/g, ",");
    if (!kw || !newKwAcct.trim()) return;
    if (selectedRuleFile) {
      const rule: DegRule = {
        [newKwField]: kw,
        targetAccount: newKwAcct.trim(),
      };
      if (kw.includes(",")) {
        rule.sep = ",";
      }
      await onAppendRuleToYaml(selectedRuleFile, rule);
      setNewKw("");
      await loadRuleFile(selectedRuleFile);
      return;
    }
    const next: ImportCategoryRule[] = [
      ...catRules,
      { id: `rule-${Date.now()}`, keyword: kw, account: newKwAcct.trim(), direction: "any" },
    ];
    setCatRules(next);
    setNewKw("");
    await onSaveRules(next, accMaps);
  };

  const removeYamlRule = async (ruleIndex: number) => {
    if (!selectedRuleFile) return;
    await onRemoveRuleFromYaml(selectedRuleFile, ruleIndex);
    await loadRuleFile(selectedRuleFile);
  };

  const removeCategoryRule = async (id: string) => {
    const next = catRules.filter((r) => r.id !== id);
    setCatRules(next);
    await onSaveRules(next, accMaps);
  };

  const goToPreview = () => {
    if (!detection || !mapping) return;
    if (mapping.dateCol < 0 || mapping.amountCol < 0) {
      new Notice(bi("请至少指定「日期」和「金额」列", "Please map at least Date and Amount columns"));
      return;
    }
    setPreviewRows(computePreviewRows(degConfig, defaultPayment, defaultExpense));
    setStep(3);
  };

  const updateRow = (rowIndex: number, patch: Partial<ImportPreviewRow>) => {
    setPreviewRows((prev) =>
      prev.map((r) => (r.rowIndex === rowIndex ? { ...r, ...patch } : r))
    );
  };

  const selectedCount = previewRows.filter((r) => r.selected).length;
  const dupCount = previewRows.filter((r) => r.duplicateReason).length;
  const skipCount = previewRows.filter((r) => r.skipReason).length;

  const visibleRows = useMemo(() => {
    if (filterMode === "selected") return previewRows.filter((r) => r.selected);
    if (filterMode === "dup") return previewRows.filter((r) => r.duplicateReason);
    if (filterMode === "uncat") return previewRows.filter((r) => r.needsCategory);
    return previewRows;
  }, [previewRows, filterMode]);

  const handleConfirmImport = async () => {
    const selected = previewRows.filter((r) => r.selected);
    if (selected.length === 0) {
      new Notice(bi("请至少勾选 1 笔交易", "Please select at least 1 transaction"));
      return;
    }
    setBusy(true);
    try {
      const drafts = selected.map((r) => importRowToTransactionDraft(r, ccy));
      await onImport(drafts);
      onClose();
    } catch (err) {
      new Notice(bi(`导入失败: ${(err as Error).message}`, `Import failed: ${(err as Error).message}`));
    } finally {
      setBusy(false);
    }
  };

  const colOptions = (detection?.headers ?? []).map((h, idx) => (
    <option key={idx} value={idx}>
      {idx + 1}. {h || bi("(空)", "(empty)")}
    </option>
  ));

  return (
    <div className="bcs-onboard-inner">
      <div className="bcs-onboard-header">
        <h2>{bi("导入账单 CSV（微信 / 支付宝 / 银行）", "Import CSV Statements")}</h2>
        <p className="bcs-onboard-sub">
          {bi(
            "纯本地解析 · 自动识别 UTF-8 / GBK 编码 · 智能去重后批量写入 .bean",
            "Local parsing · Auto UTF-8 / GBK detection · Smart deduplication"
          )}
        </p>
      </div>

      <div className="bcs-modal-tabs">
        <span className={`bcs-modal-tab ${step === 1 ? "active" : ""}`}>
          {bi("1 选择文件", "1 Select file")}
        </span>
        <span className={`bcs-modal-tab ${step === 2 ? "active" : ""}`}>
          {bi("2 映射与规则", "2 Mapping & rules")}
        </span>
        <span className={`bcs-modal-tab ${step === 3 ? "active" : ""}`}>
          {bi("3 预览与导入", "3 Preview & import")}
        </span>
      </div>

      {step === 1 && (
        <div className="bcs-onboard-body">
          <div
            role="button"
            tabIndex={0}
            className={`bcs-dropzone ${dragging ? "dragging" : ""}`}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void handleLocalFile(f);
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt"
              style={{ display: "none" }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleLocalFile(f);
              }}
            />
            <div className="bcs-dropzone-icon">📄</div>
            <div className="bcs-dropzone-title">
              {bi("点击选择或拖拽 CSV 账单文件到此处", "Click to select or drop a CSV statement here")}
            </div>
            <div className="bcs-muted">
              {bi("支持微信支付、支付宝导出的 CSV 以及通用银行对账单", "Supports WeChat Pay, Alipay, and generic bank CSVs")}
            </div>
          </div>

          {detection && (
            <div className="bcs-tree-card">
              <div className="bcs-tree-header">
                <strong>{bi("已加载：", "Loaded: ")}{fileName}</strong>
                <span className="bcs-tree-badge">
                  {getPresetLabel(detection.preset)}
                </span>
              </div>
              <div className="bcs-muted">
                {bi(
                  `共识别 ${detection.dataRows.length} 行数据 · 表头位于第 ${detection.headerRowIndex + 1} 行 · 列：`,
                  `${detection.dataRows.length} rows · Header at row ${detection.headerRowIndex + 1} · Columns: `
                )}
                {detection.headers.slice(0, 6).join(" / ")}
                {detection.headers.length > 6 ? " …" : ""}
              </div>
              <div className="bcs-rule-row" style={{ marginTop: 8 }}>
                <span className="bcs-badge bcs-badge-muted">
                  {getRuleMatchLabel()}
                </span>
                {ruleFiles.length > 0 && (
                  <select
                    className="bcs-select"
                    value={selectedRuleFile}
                    onChange={(e) =>
                      void loadRuleFile(e.target.value, {
                        status: e.target.value ? "manual" : "none",
                      })
                    }
                  >
                    <option value="">{bi("（不使用 YAML 规则）", "(No YAML rule file)")}</option>
                    {ruleFiles.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          )}

          {vaultCsvFiles.length > 0 && (
            <div className="bcs-tree-card">
              <div className="bcs-tree-header">
                <strong>{bi("当前账本目录下的 CSV 文件", "CSV files in current ledger")}</strong>
                <span className="bcs-muted">{bi(`${vaultCsvFiles.length} 个`, `${vaultCsvFiles.length} files`)}</span>
              </div>
              <div className="bcs-vault-file-list">
                {vaultCsvFiles.slice(0, 20).map((f) => (
                  <button
                    key={f}
                    type="button"
                    className={`bcs-vault-file-item ${
                      fileName === f ? "selected" : ""
                    }`}
                    onClick={() => void handleVaultCsv(f)}
                  >
                    <span className="bcs-mono">{f}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {step === 2 && detection && mapping && (
        <div className="bcs-onboard-body">
          <div className="bcs-card">
            <div className="bcs-card-header">
              <h3>{bi("当前账本规则文件 (double-entry-generator YAML)", "Rule file (double-entry-generator YAML)")}</h3>
              <div className="bcs-btn-group">
                <button
                  type="button"
                  className="bcs-btn"
                  onClick={() => {
                    setNewRuleFileName(
                      newRuleFileName || suggestRuleFileName(fileName, detection.preset)
                    );
                    setShowNewRuleForm((v) => !v);
                  }}
                >
                  {bi("+ 新建规则", "+ New Rule")}
                </button>
                {selectedRuleFile && (
                  <button
                    type="button"
                    className="bcs-btn-link"
                    onClick={() => onOpenRuleFile(selectedRuleFile)}
                  >
                    {bi("打开规则文件", "Open YAML")}
                  </button>
                )}
              </div>
            </div>
            {showNewRuleForm && (
              <div className="bcs-inline-form" style={{ marginBottom: 10 }}>
                <div className="bcs-form-row">
                  <label>
                    {bi("规则文件名", "Rule file name")}
                    <input
                      className="bcs-input"
                      type="text"
                      value={newRuleFileName}
                      placeholder="e.g. cmb.yaml"
                      onChange={(e) => setNewRuleFileName(e.target.value)}
                    />
                  </label>
                  <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <input
                      type="checkbox"
                      checked={rememberHeaders}
                      onChange={(e) => setRememberHeaders(e.target.checked)}
                    />
                    {bi("记住当前 CSV 表头与列映射（下次自动识别）", "Save CSV headers & column mapping for auto-match")}
                  </label>
                </div>
                <div className="bcs-btn-group">
                  <button
                    type="button"
                    className="bcs-btn bcs-btn-primary"
                    onClick={() => void handleCreateRuleFromCsv()}
                  >
                    {bi("创建并使用", "Create & Use")}
                  </button>
                  <button
                    type="button"
                    className="bcs-btn"
                    onClick={() => setShowNewRuleForm(false)}
                  >
                    {bi("取消", "Cancel")}
                  </button>
                </div>
              </div>
            )}
            {ruleFiles.length > 0 ? (
              <div className="bcs-rule-row">
                <select
                  className="bcs-select"
                  value={selectedRuleFile}
                  onChange={(e) =>
                    void loadRuleFile(e.target.value, {
                      status: e.target.value ? "manual" : "none",
                    })
                  }
                >
                  <option value="">{bi("（不使用 YAML 规则文件）", "(No YAML rule file)")}</option>
                  {ruleFiles.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <span className="bcs-muted">
                  {degConfig
                    ? `${getRuleMatchLabel()} · ${bi(
                        `已加载 ${degConfig.rules.length} 条规则`,
                        `${degConfig.rules.length} rules`
                      )}`
                    : getRuleMatchLabel()}
                </span>
              </div>
            ) : (
              <div className="bcs-rule-row">
                <span className="bcs-muted">{bi("当前账本尚未找到 YAML 规则文件", "No YAML rule files found in this ledger")}</span>
                <button
                  type="button"
                  className="bcs-btn"
                  onClick={() => void handleInitRuleFiles()}
                >
                  {bi("一键初始化 imports/rules/", "Initialize imports/rules/")}
                </button>
              </div>
            )}
          </div>

          <div className="bcs-card">
            <div className="bcs-card-header">
              <h3>{bi(`列映射（${getPresetLabel(detection.preset)}）`, `Column Mapping (${getPresetLabel(detection.preset)})`)}</h3>
            </div>
            <div className="bcs-mapping-grid">
              {(
                [
                  ["dateCol", bi("日期 *", "Date *")],
                  ["amountCol", bi("金额 *", "Amount *")],
                  ["payeeCol", bi("商户 / 对方", "Payee")],
                  ["narrationCol", bi("说明 / 商品", "Narration / Item")],
                  ["directionCol", bi("收 / 支", "Direction")],
                  ["methodCol", bi("支付方式", "Payment method")],
                  ["orderIdCol", bi("交易单号", "Order ID")],
                  ["categoryCol", bi("原始分类", "Category")],
                ] as Array<[keyof CsvColumnMapping, string]>
              ).map(([key, label]) => (
                <label key={key}>
                  {label}
                  <select
                    className="bcs-select"
                    value={mapping[key]}
                    onChange={(e) =>
                      setMapping({ ...mapping, [key]: Number(e.target.value) })
                    }
                  >
                    <option value={-1}>{bi("（不使用）", "(Unused)")}</option>
                    {colOptions}
                  </select>
                </label>
              ))}
            </div>
          </div>

          <div className="bcs-card">
            <div className="bcs-card-header">
              <h3>{bi("默认回退账户", "Default Fallback Accounts")}</h3>
            </div>
            <div className="bcs-mapping-grid">
              <label>
                {bi("默认支付账户", "Default payment account")}
                <AccountSearchInput
                  value={defaultPayment}
                  onChange={setDefaultPayment}
                  accounts={paymentAccounts}
                  accountAliases={accountAliases}
                />
              </label>
              <label>
                {bi("默认支出分类", "Default expense account")}
                <AccountSearchInput
                  value={defaultExpense}
                  onChange={setDefaultExpense}
                  accounts={expenseAccounts}
                  accountAliases={accountAliases}
                />
              </label>
              <label>
                {bi("默认收入分类", "Default income account")}
                <AccountSearchInput
                  value={defaultIncome}
                  onChange={setDefaultIncome}
                  accounts={incomeAccounts}
                  accountAliases={accountAliases}
                />
              </label>
            </div>
          </div>

          {detectedMethods.length > 0 && (
            <div className="bcs-card">
              <div className="bcs-card-header">
                <h3>{bi("支付方式 → 账户映射（自动保存）", "Payment Method → Account (auto-saved)")}</h3>
              </div>
              <div className="bcs-rule-list">
                {detectedMethods.map((method) => {
                  const degMatch = degConfig
                    ? applyDegRules(
                        {
                          rawType: "",
                          rawCategory: "",
                          peer: "",
                          item: "",
                          method,
                          amount: 0,
                          time: "",
                        },
                        degConfig.rules
                      )
                    : null;
                  const matchedAcct = degMatch?.ignore
                    ? "__IGNORE__"
                    : degMatch?.methodAccount ||
                      accMaps.find((r) =>
                        method.toLowerCase().includes(r.methodKeyword.toLowerCase())
                      )?.account ||
                      "";
                  return (
                    <div key={method} className="bcs-rule-row">
                      <span className="bcs-mono">{method}</span>
                      <select
                        className="bcs-select"
                        value={matchedAcct}
                        onChange={(e) => {
                          if (e.target.value) {
                            void setMethodAccount(method, e.target.value);
                          }
                        }}
                      >
                        <option value="">{bi("（使用默认支付账户）", "(Use default payment)")}</option>
                        <option value="__IGNORE__">{bi("（忽略此支付方式）", "(Ignore this method)")}</option>
                        {paymentAccounts.map((a) => (
                          <option key={a.name} value={a.name}>
                            {getAccountLabel(a.name, ledger.accounts, accountAliases)} ({a.name})
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {detectedCategories.length > 0 && (
            <div className="bcs-card">
              <div className="bcs-card-header">
                <h3>{bi("消费分类 → 科目映射（自动保存）", "Category → Account (auto-saved)")}</h3>
              </div>
              <div className="bcs-rule-list">
                {detectedCategories.map((category) => {
                  const degMatch = degConfig
                    ? applyDegRules(
                        {
                          rawType: "支出",
                          rawCategory: category,
                          peer: "",
                          item: "",
                          method: "",
                          amount: 1,
                          time: "",
                        },
                        degConfig.rules
                      )
                    : null;
                  const matchedValue = degMatch?.ignore
                    ? "__IGNORE__"
                    : degMatch?.targetAccount ||
                      catRules.find((r) =>
                        category.toLowerCase().includes(r.keyword.toLowerCase())
                      )?.account ||
                      "";
                  return (
                    <div key={category} className="bcs-rule-row">
                      <span className="bcs-mono">{category}</span>
                      <select
                        className="bcs-select"
                        value={matchedValue}
                        onChange={(e) => {
                          if (e.target.value) {
                            void setCategoryMapping(category, e.target.value);
                          }
                        }}
                      >
                        <option value="">{bi("（使用默认支出分类）", "(Use default expense)")}</option>
                        <option value="__IGNORE__">{bi("（忽略此分类）", "(Ignore this category)")}</option>
                        {allAccounts
                          .filter(
                            (a) => a.kind === "Expenses" || a.kind === "Income"
                          )
                          .map((a) => (
                            <option key={a.name} value={a.name}>
                              {getAccountLabel(
                                a.name,
                                ledger.accounts,
                                accountAliases
                              )}{" "}
                              ({a.name})
                            </option>
                          ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="bcs-card">
            <div className="bcs-card-header">
              <h3>{bi("补充商户 / 商品关键词规则（可选）", "Extra Keyword Rules (optional)")}</h3>
            </div>
            <div className="bcs-rule-add">
              {selectedRuleFile && (
                <select
                  className="bcs-select"
                  value={newKwField}
                  onChange={(e) =>
                    setNewKwField(e.target.value as "peer" | "item")
                  }
                >
                  <option value="peer">{bi("商户 (peer)", "Payee (peer)")}</option>
                  <option value="item">{bi("商品 (item)", "Item (item)")}</option>
                </select>
              )}
              <input
                className="bcs-input"
                placeholder={bi("关键词，支持逗号分隔如 瑞幸,星巴克", "Comma-separated keywords, e.g. Starbucks,Coffee")}
                value={newKw}
                onChange={(e) => setNewKw(e.target.value)}
              />
              <select
                className="bcs-select"
                value={newKwAcct}
                onChange={(e) => setNewKwAcct(e.target.value)}
              >
                {allAccounts
                  .filter((a) => a.kind === "Expenses" || a.kind === "Income")
                  .map((a) => (
                    <option key={a.name} value={a.name}>
                      {getAccountLabel(a.name, ledger.accounts, accountAliases)} ({a.name})
                    </option>
                  ))}
              </select>
              <button
                type="button"
                className="bcs-btn"
                onClick={() => void addCategoryRule()}
              >
                {bi("+ 添加", "+ Add")}
              </button>
            </div>
            {selectedRuleFile && degConfig ? (
              <div className="bcs-rule-chips">
                {degConfig.rules
                  .map((rule, idx) => ({ rule, idx }))
                  .filter(
                    ({ rule }) =>
                      Boolean(rule.peer || rule.item) &&
                      (Boolean(rule.targetAccount) || rule.ignore)
                  )
                  .map(({ rule, idx }) => {
                    const labelParts: string[] = [];
                    if (rule.peer) labelParts.push(`${bi("商户", "peer")}:${rule.peer}`);
                    if (rule.item) labelParts.push(`${bi("商品", "item")}:${rule.item}`);
                    if (rule.type) labelParts.push(`${bi("收支", "type")}:${rule.type}`);
                    const targetLabel = rule.ignore
                      ? bi("忽略", "ignore")
                      : getAccountLabel(
                          rule.targetAccount || "",
                          ledger.accounts,
                          accountAliases
                        );
                    return (
                      <span key={idx} className="bcs-tpl-chip">
                        <span className="bcs-tpl-apply">
                          {labelParts.join(" · ") || bi("规则", "rule")} → {targetLabel}
                        </span>
                        <button
                          type="button"
                          className="bcs-tpl-del"
                          onClick={() => void removeYamlRule(idx)}
                        >
                          ×
                        </button>
                      </span>
                    );
                  })}
              </div>
            ) : (
              catRules.length > 0 && (
                <div className="bcs-rule-chips">
                  {catRules.map((r) => (
                    <span key={r.id} className="bcs-tpl-chip">
                      <span className="bcs-tpl-apply">
                        {r.keyword} →{" "}
                        {getAccountLabel(r.account, ledger.accounts, accountAliases)}
                      </span>
                      <button
                        type="button"
                        className="bcs-tpl-del"
                        onClick={() => void removeCategoryRule(r.id)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )
            )}
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="bcs-onboard-body">
          {ruleFiles.length > 0 && (
            <div className="bcs-rule-row" style={{ marginBottom: 8 }}>
              <span className="bcs-muted">{bi("切换规则实时重算：", "Switch rule (re-evaluates):")}</span>
              <select
                className="bcs-select"
                value={selectedRuleFile}
                onChange={(e) =>
                  void loadRuleFile(e.target.value, {
                    status: e.target.value ? "manual" : "none",
                    silent: true,
                    recomputePreview: true,
                  })
                }
              >
                <option value="">{bi("（不使用 YAML 规则）", "(No YAML rule file)")}</option>
                {ruleFiles.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="bcs-import-summary">
            <div className="bcs-btn-group">
              <button
                type="button"
                className={`bcs-chip-btn ${filterMode === "all" ? "active" : ""}`}
                onClick={() => setFilterMode("all")}
              >
                {bi("全部", "All")} ({previewRows.length})
              </button>
              <button
                type="button"
                className={`bcs-chip-btn ${filterMode === "selected" ? "active" : ""}`}
                onClick={() => setFilterMode("selected")}
              >
                {bi("已选", "Selected")} ({selectedCount})
              </button>
              <button
                type="button"
                className={`bcs-chip-btn ${filterMode === "dup" ? "active" : ""}`}
                onClick={() => setFilterMode("dup")}
              >
                {bi("重复", "Duplicates")} ({dupCount})
              </button>
              <button
                type="button"
                className={`bcs-chip-btn ${filterMode === "uncat" ? "active" : ""}`}
                onClick={() => setFilterMode("uncat")}
              >
                {bi("未匹配规则", "Unmatched")}
              </button>
            </div>
            <div className="bcs-btn-group">
              <button
                type="button"
                className="bcs-btn-link"
                onClick={() =>
                  setPreviewRows((prev) =>
                    prev.map((r) => ({
                      ...r,
                      selected: !r.duplicateReason && !r.skipReason,
                    }))
                  )
                }
              >
                {bi("全选有效项", "Select valid")}
              </button>
              <button
                type="button"
                className="bcs-btn-link"
                onClick={() =>
                  setPreviewRows((prev) =>
                    prev.map((r) => ({ ...r, selected: false }))
                  )
                }
              >
                {bi("清空勾选", "Clear")}
              </button>
            </div>
          </div>

          <div className="bcs-table-wrap bcs-import-table-scroll">
            <table className="bcs-table bcs-mobile-card-table bcs-import-table">
              <thead>
                <tr>
                  <th style={{ width: 32 }} />
                  <th>{bi("日期", "Date")}</th>
                  <th>{bi("商户 / 说明", "Payee / Narration")}</th>
                  <th>{bi("分类账户", "Category")}</th>
                  <th>{bi("支付账户", "Account")}</th>
                  <th className="num">{bi("金额", "Amount")}</th>
                  <th>{bi("状态", "Status")}</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.slice(0, 200).map((row) => {
                  const rowCls = [
                    "bcs-import-row",
                    row.selected ? "is-selected" : "bcs-muted",
                    row.duplicateReason ? "is-duplicate" : "",
                    !row.duplicateReason && row.skipReason ? "is-skipped" : "",
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return (
                  <tr
                    key={row.rowIndex}
                    className={rowCls}
                  >
                    <td>
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) =>
                          updateRow(row.rowIndex, { selected: e.target.checked })
                        }
                      />
                    </td>
                    <td className="bcs-mono">{row.date}</td>
                    <td className="bcs-ellipsis" title={`${row.payee} ${row.narration}`}>
                      <div>{row.payee || row.narration || bi("（无标题）", "(Untitled)")}</div>
                      {row.payee && row.narration && (
                        <div className="bcs-tx-sub">{row.narration}</div>
                      )}
                    </td>
                    <td>
                      <select
                        className="bcs-select-inline"
                        value={row.targetAccount}
                        onChange={(e) =>
                          updateRow(row.rowIndex, {
                            targetAccount: e.target.value,
                            needsCategory: false,
                          })
                        }
                      >
                        {(row.direction === "income"
                          ? [
                              { label: bi("收入 (Income)", "Income"), list: incomeAccounts },
                              { label: bi("支出 (Expenses)", "Expenses"), list: expenseAccounts },
                              { label: bi("资产/负债 (转账)", "Assets/Liabilities"), list: paymentAccounts },
                            ]
                          : row.direction === "transfer"
                            ? [
                                { label: bi("资产/负债 (转账)", "Assets/Liabilities"), list: paymentAccounts },
                                { label: bi("支出 (Expenses)", "Expenses"), list: expenseAccounts },
                                { label: bi("收入 (Income)", "Income"), list: incomeAccounts },
                              ]
                            : [
                                { label: bi("支出 (Expenses)", "Expenses"), list: expenseAccounts },
                                { label: bi("收入 (Income)", "Income"), list: incomeAccounts },
                                { label: bi("资产/负债 (转账)", "Assets/Liabilities"), list: paymentAccounts },
                              ]
                        ).map((grp) => (
                          <optgroup key={grp.label} label={grp.label}>
                            {grp.list.map((a) => (
                              <option key={a.name} value={a.name}>
                                {getAccountLabel(
                                  a.name,
                                  ledger.accounts,
                                  accountAliases
                                )}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                        {row.targetAccount &&
                          !allAccounts.some((a) => a.name === row.targetAccount) && (
                            <option value={row.targetAccount}>
                              {row.targetAccount}
                            </option>
                          )}
                      </select>
                    </td>
                    <td>
                      <select
                        className="bcs-select-inline"
                        value={row.paymentAccount}
                        onChange={(e) =>
                          updateRow(row.rowIndex, {
                            paymentAccount: e.target.value,
                          })
                        }
                      >
                        {paymentAccounts.map((a) => (
                          <option key={a.name} value={a.name}>
                            {getAccountLabel(a.name, ledger.accounts, accountAliases)}
                          </option>
                        ))}
                        {row.paymentAccount &&
                          !paymentAccounts.some(
                            (a) => a.name === row.paymentAccount
                          ) && (
                            <option value={row.paymentAccount}>
                              {getAccountLabel(
                                row.paymentAccount,
                                ledger.accounts,
                                accountAliases
                              )}
                            </option>
                          )}
                      </select>
                    </td>
                    <td
                      className={`num bcs-mono ${
                        row.direction === "income" || row.direction === "refund"
                          ? "bcs-pos"
                          : "bcs-neg"
                      }`}
                    >
                      {row.direction === "income" || row.direction === "refund"
                        ? "+"
                        : "-"}
                      {formatMoney(row.rawAmount, ccy)}
                    </td>
                    <td>
                      {row.duplicateReason ? (
                        <button
                          type="button"
                          className="bcs-badge bcs-badge-warn bcs-badge-btn"
                          title={row.duplicateReason}
                          aria-expanded={inspectedRowIndex === row.rowIndex}
                          onClick={() =>
                            setInspectedRowIndex((prev) =>
                              prev === row.rowIndex ? null : row.rowIndex
                            )
                          }
                          onFocus={() => setInspectedRowIndex(row.rowIndex)}
                        >
                          {bi("疑似重复", "Duplicate")}
                        </button>
                      ) : row.skipReason ? (
                        <span
                          className="bcs-badge bcs-badge-muted"
                          title={row.skipReason}
                        >
                          {row.skipReason.includes("原单已关闭") ||
                          row.skipReason.includes("Original order closed")
                            ? bi("原单已关闭", "Order closed")
                            : row.skipReason.startsWith("状态:") ||
                                row.skipReason.startsWith("Status:")
                              ? bi("已关闭", "Closed")
                              : row.skipReason.includes("ignore") ||
                                  row.skipReason.includes("Ignored")
                                ? bi("规则忽略", "Ignored")
                                : bi("不计收支", "Transfer")}
                        </span>
                      ) : row.direction === "refund" ? (
                        <span className="bcs-badge bcs-badge-green">{bi("退款冲减", "Refund")}</span>
                      ) : row.direction === "transfer" &&
                        !row.targetAccount.startsWith("Expenses:") ? (
                        <span className="bcs-badge bcs-badge-green">{bi("内部转账", "Transfer")}</span>
                      ) : (
                        <span className="bcs-badge bcs-badge-green">{bi("可导入", "Ready")}</span>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {(() => {
            const activeDupRow =
              visibleRows.find(
                (r) => r.rowIndex === inspectedRowIndex && r.duplicateReason
              ) ?? visibleRows.find((r) => r.duplicateReason);
            if (!activeDupRow?.duplicateReason) return null;
            return (
              <div
                className="bcs-import-reason-bar"
                role="status"
                aria-live="polite"
              >
                <span className="bcs-import-reason-label">
                  {bi("疑似重复原因", "Duplicate reason")}
                </span>
                <span className="bcs-import-reason-meta">
                  {activeDupRow.date} ·{" "}
                  {activeDupRow.payee ||
                    activeDupRow.narration ||
                    bi("（无标题）", "(Untitled)")}
                </span>
                <span className="bcs-import-reason-text">
                  {activeDupRow.duplicateReason}
                </span>
              </div>
            );
          })()}
          {skipCount > 0 && (
            <div className="bcs-muted" style={{ fontSize: 11.5 }}>
              {bi(
                `提示：已自动取消勾选 ${dupCount} 条重复项和 ${skipCount} 条关闭/转账项，如需导入可手动勾选。`,
                `Tip: Auto-unchecked ${dupCount} duplicate(s) and ${skipCount} closed/transfer row(s). Check any row manually to include it.`
              )}
            </div>
          )}
        </div>
      )}

      <div className="bcs-modal-footer bcs-modal-footer-split">
        <div>
          {step > 1 && (
            <button
              type="button"
              className="bcs-btn"
              disabled={busy}
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
            >
              {bi("← 上一步", "← Back")}
            </button>
          )}
        </div>
        <div className="bcs-btn-group">
          <button
            type="button"
            className="bcs-btn"
            disabled={busy}
            onClick={onClose}
          >
            {bi("取消", "Cancel")}
          </button>
          {step === 1 && (
            <button
              type="button"
              className="bcs-btn bcs-btn-primary"
              disabled={!detection}
              onClick={() => setStep(2)}
            >
              {bi("下一步 →", "Next →")}
            </button>
          )}
          {step === 2 && (
            <button
              type="button"
              className="bcs-btn bcs-btn-primary"
              onClick={goToPreview}
            >
              {bi("预览与去重 →", "Preview →")}
            </button>
          )}
          {step === 3 && (
            <button
              type="button"
              className="bcs-btn bcs-btn-primary"
              disabled={busy || selectedCount === 0}
              onClick={() => void handleConfirmImport()}
            >
              {busy
                ? bi("写入中…", "Importing…")
                : bi(`导入选中的 ${selectedCount} 笔交易`, `Import ${selectedCount} transaction(s)`)}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
