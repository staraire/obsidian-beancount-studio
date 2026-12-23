import React, { useMemo, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { App, Modal, Notice } from "obsidian";
import type {
  ImportAccountMapRule,
  ImportCategoryRule,
  LedgerData,
  TransactionDraft,
} from "../../types";
import {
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
  parseDegYaml,
  type DegConfig,
  type DegRule,
} from "../../importer/degRules";
import { getAccountLabel } from "../../analytics/metrics";
import { formatMoney } from "../format";
import { AccountSearchInput } from "./AccountSearchInput";

interface ImportCsvModalOptions {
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

const PRESET_LABEL: Record<CsvDetectionResult["preset"], string> = {
  wechat: "微信支付账单",
  alipay: "支付宝账单",
  custom: "自定义 CSV",
};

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
  onImport,
  onClose,
}) => {
  const ccy = ledger.operatingCurrency || "CNY";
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

  const loadRuleFile = async (yamlPath: string) => {
    setSelectedRuleFile(yamlPath);
    if (!yamlPath) {
      setDegConfig(undefined);
      return;
    }
    try {
      const content = await app.vault.adapter.read(yamlPath);
      const parsed = parseDegYaml(content);
      setDegConfig(parsed);
      if (parsed.defaultMinusAccount) {
        setDefaultPayment(parsed.defaultMinusAccount);
      }
      if (parsed.defaultPlusAccount) {
        setDefaultExpense(parsed.defaultPlusAccount);
      }
      new Notice(`已加载规则文件（${parsed.rules.length} 条规则）`);
    } catch (err) {
      setDegConfig(undefined);
      new Notice(`读取规则文件失败: ${(err as Error).message}`);
    }
  };

  const loadCsvText = (name: string, text: string) => {
    const rows = parseCsvRows(text);
    if (rows.length < 2) {
      new Notice("CSV 文件内容为空或格式不正确");
      return;
    }
    const det = detectCsvPresetAndHeader(rows);
    setFileName(name);
    setDetection(det);
    setMapping(det.mapping);
    new Notice(`已识别为「${PRESET_LABEL[det.preset]}」，共 ${det.dataRows.length} 行数据`);

    // Auto-select matching per-ledger YAML rule file
    if (ruleFiles.length > 0) {
      let autoMatch = "";
      if (det.preset === "alipay") {
        autoMatch = ruleFiles.find((p) => /alipay/i.test(p)) || "";
      } else if (det.preset === "wechat") {
        autoMatch = ruleFiles.find((p) => /wechat/i.test(p)) || "";
      }
      if (autoMatch) {
        void loadRuleFile(autoMatch);
      }
    }
  };

  const handleInitRuleFiles = async () => {
    try {
      const updated = await onInitRuleFiles();
      setRuleFiles(updated);
      if (updated.length > 0 && detection) {
        let autoMatch = "";
        if (detection.preset === "alipay") {
          autoMatch = updated.find((p) => /alipay/i.test(p)) || "";
        } else if (detection.preset === "wechat") {
          autoMatch = updated.find((p) => /wechat/i.test(p)) || "";
        }
        if (autoMatch) {
          await loadRuleFile(autoMatch);
        }
      }
    } catch (err) {
      new Notice(`初始化规则文件失败: ${(err as Error).message}`);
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
      new Notice(`读取失败: ${(err as Error).message}`);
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
      new Notice("请至少指定「日期」和「金额」列");
      return;
    }
    const rows = buildImportPreview(detection.dataRows, mapping, {
      currency: ccy,
      defaultPaymentAccount: defaultPayment,
      defaultExpenseAccount: defaultExpense,
      defaultIncomeAccount: defaultIncome,
      categoryRules: catRules,
      accountMaps: accMaps,
      existingTransactions: ledger.rawTransactions,
      degConfig,
    });
    setPreviewRows(rows);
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
      new Notice("请至少勾选 1 笔交易");
      return;
    }
    setBusy(true);
    try {
      const drafts = selected.map((r) => importRowToTransactionDraft(r, ccy));
      await onImport(drafts);
      onClose();
    } catch (err) {
      new Notice(`导入失败: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const colOptions = (detection?.headers ?? []).map((h, idx) => (
    <option key={idx} value={idx}>
      {idx + 1}. {h || "(空)"}
    </option>
  ));

  return (
    <div className="bcs-onboard-inner">
      <div className="bcs-onboard-header">
        <h2>导入账单 CSV（微信 / 支付宝 / 银行）</h2>
        <p className="bcs-onboard-sub">
          纯本地解析 · 自动识别 UTF-8 / GBK 编码 · 智能去重后批量写入 .bean
        </p>
      </div>

      <div className="bcs-modal-tabs">
        <span className={`bcs-modal-tab ${step === 1 ? "active" : ""}`}>
          1 选择文件
        </span>
        <span className={`bcs-modal-tab ${step === 2 ? "active" : ""}`}>
          2 映射与规则
        </span>
        <span className={`bcs-modal-tab ${step === 3 ? "active" : ""}`}>
          3 预览与导入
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
              点击选择或拖拽 CSV 账单文件到此处
            </div>
            <div className="bcs-muted">
              支持微信支付、支付宝导出的 CSV 以及通用银行对账单
            </div>
          </div>

          {detection && (
            <div className="bcs-tree-card">
              <div className="bcs-tree-header">
                <strong>已加载：{fileName}</strong>
                <span className="bcs-tree-badge">
                  {PRESET_LABEL[detection.preset]}
                </span>
              </div>
              <div className="bcs-muted">
                共识别 {detection.dataRows.length} 行数据 · 表头位于第{" "}
                {detection.headerRowIndex + 1} 行 · 列：
                {detection.headers.slice(0, 6).join(" / ")}
                {detection.headers.length > 6 ? " …" : ""}
              </div>
            </div>
          )}

          {vaultCsvFiles.length > 0 && (
            <div className="bcs-tree-card">
              <div className="bcs-tree-header">
                <strong>当前账本目录下的 CSV 文件</strong>
                <span className="bcs-muted">{vaultCsvFiles.length} 个</span>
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
              <h3>当前账本规则文件 (double-entry-generator YAML)</h3>
              {selectedRuleFile && (
                <button
                  type="button"
                  className="bcs-btn-link"
                  onClick={() => onOpenRuleFile(selectedRuleFile)}
                >
                  打开规则文件
                </button>
              )}
            </div>
            {ruleFiles.length > 0 ? (
              <div className="bcs-rule-row">
                <select
                  className="bcs-select"
                  value={selectedRuleFile}
                  onChange={(e) => void loadRuleFile(e.target.value)}
                >
                  <option value="">（不使用 YAML 规则文件）</option>
                  {ruleFiles.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <span className="bcs-muted">
                  {degConfig
                    ? `已加载 ${degConfig.rules.length} 条规则（修改下方映射将自动追加到该文件）`
                    : "未启用 YAML 规则，将使用插件内规则"}
                </span>
              </div>
            ) : (
              <div className="bcs-rule-row">
                <span className="bcs-muted">当前账本尚未找到 YAML 规则文件</span>
                <button
                  type="button"
                  className="bcs-btn"
                  onClick={() => void handleInitRuleFiles()}
                >
                  一键初始化 imports/rules/
                </button>
              </div>
            )}
          </div>

          <div className="bcs-card">
            <div className="bcs-card-header">
              <h3>列映射（{PRESET_LABEL[detection.preset]}）</h3>
            </div>
            <div className="bcs-mapping-grid">
              {(
                [
                  ["dateCol", "日期 *"],
                  ["amountCol", "金额 *"],
                  ["payeeCol", "商户 / 对方"],
                  ["narrationCol", "说明 / 商品"],
                  ["directionCol", "收 / 支"],
                  ["methodCol", "支付方式"],
                  ["orderIdCol", "交易单号"],
                  ["categoryCol", "原始分类"],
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
                    <option value={-1}>（不使用）</option>
                    {colOptions}
                  </select>
                </label>
              ))}
            </div>
          </div>

          <div className="bcs-card">
            <div className="bcs-card-header">
              <h3>默认回退账户</h3>
            </div>
            <div className="bcs-mapping-grid">
              <label>
                默认支付账户
                <AccountSearchInput
                  value={defaultPayment}
                  onChange={setDefaultPayment}
                  accounts={paymentAccounts}
                  accountAliases={accountAliases}
                />
              </label>
              <label>
                默认支出分类
                <AccountSearchInput
                  value={defaultExpense}
                  onChange={setDefaultExpense}
                  accounts={expenseAccounts}
                  accountAliases={accountAliases}
                />
              </label>
              <label>
                默认收入分类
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
                <h3>支付方式 → 账户映射（自动保存）</h3>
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
                        <option value="">（使用默认支付账户）</option>
                        <option value="__IGNORE__">（忽略此支付方式）</option>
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
                <h3>消费分类 → 科目映射（自动保存）</h3>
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
                        <option value="">（使用默认支出分类）</option>
                        <option value="__IGNORE__">（忽略此分类）</option>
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
              <h3>补充商户 / 商品关键词规则（可选）</h3>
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
                  <option value="peer">商户 (peer)</option>
                  <option value="item">商品 (item)</option>
                </select>
              )}
              <input
                className="bcs-input"
                placeholder="关键词，支持逗号分隔如 瑞幸,星巴克"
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
                + 添加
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
                    if (rule.peer) labelParts.push(`商户:${rule.peer}`);
                    if (rule.item) labelParts.push(`商品:${rule.item}`);
                    if (rule.type) labelParts.push(`收支:${rule.type}`);
                    const targetLabel = rule.ignore
                      ? "忽略"
                      : getAccountLabel(
                          rule.targetAccount || "",
                          ledger.accounts,
                          accountAliases
                        );
                    return (
                      <span key={idx} className="bcs-tpl-chip">
                        <span className="bcs-tpl-apply">
                          {labelParts.join(" · ") || "规则"} → {targetLabel}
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
          <div className="bcs-import-summary">
            <div className="bcs-btn-group">
              <button
                type="button"
                className={`bcs-chip-btn ${filterMode === "all" ? "active" : ""}`}
                onClick={() => setFilterMode("all")}
              >
                全部 ({previewRows.length})
              </button>
              <button
                type="button"
                className={`bcs-chip-btn ${filterMode === "selected" ? "active" : ""}`}
                onClick={() => setFilterMode("selected")}
              >
                已选 ({selectedCount})
              </button>
              <button
                type="button"
                className={`bcs-chip-btn ${filterMode === "dup" ? "active" : ""}`}
                onClick={() => setFilterMode("dup")}
              >
                重复 ({dupCount})
              </button>
              <button
                type="button"
                className={`bcs-chip-btn ${filterMode === "uncat" ? "active" : ""}`}
                onClick={() => setFilterMode("uncat")}
              >
                未匹配规则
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
                全选有效项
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
                清空勾选
              </button>
            </div>
          </div>

          <div className="bcs-table-wrap bcs-import-table-scroll">
            <table className="bcs-table">
              <thead>
                <tr>
                  <th style={{ width: 32 }} />
                  <th>日期</th>
                  <th>商户 / 说明</th>
                  <th>分类账户</th>
                  <th>支付账户</th>
                  <th className="num">金额</th>
                  <th>状态</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.slice(0, 200).map((row) => (
                  <tr
                    key={row.rowIndex}
                    className={!row.selected ? "bcs-muted" : ""}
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
                      <div>{row.payee || row.narration || "（无标题）"}</div>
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
                              { label: "收入 (Income)", list: incomeAccounts },
                              { label: "支出 (Expenses)", list: expenseAccounts },
                              { label: "资产/负债 (转账)", list: paymentAccounts },
                            ]
                          : row.direction === "transfer"
                            ? [
                                { label: "资产/负债 (转账)", list: paymentAccounts },
                                { label: "支出 (Expenses)", list: expenseAccounts },
                                { label: "收入 (Income)", list: incomeAccounts },
                              ]
                            : [
                                { label: "支出 (Expenses)", list: expenseAccounts },
                                { label: "收入 (Income)", list: incomeAccounts },
                                { label: "资产/负债 (转账)", list: paymentAccounts },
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
                        <span
                          className="bcs-badge bcs-badge-warn"
                          title={row.duplicateReason}
                        >
                          重复
                        </span>
                      ) : row.skipReason ? (
                        <span
                          className="bcs-badge bcs-badge-muted"
                          title={row.skipReason}
                        >
                          {row.skipReason.includes("原单已关闭")
                            ? "原单已关闭"
                            : row.skipReason.startsWith("状态:")
                              ? "已关闭"
                              : row.skipReason.includes("ignore")
                                ? "规则忽略"
                                : "不计收支"}
                        </span>
                      ) : row.direction === "refund" ? (
                        <span className="bcs-badge bcs-badge-green">退款冲减</span>
                      ) : row.direction === "transfer" &&
                        !row.targetAccount.startsWith("Expenses:") ? (
                        <span className="bcs-badge bcs-badge-green">内部转账</span>
                      ) : (
                        <span className="bcs-badge bcs-badge-green">可导入</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {skipCount > 0 && (
            <div className="bcs-muted" style={{ fontSize: 11.5 }}>
              提示：已自动取消勾选 {dupCount} 条重复项和 {skipCount} 条关闭/转账项，如需导入可手动勾选。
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
              ← 上一步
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
            取消
          </button>
          {step === 1 && (
            <button
              type="button"
              className="bcs-btn bcs-btn-primary"
              disabled={!detection}
              onClick={() => setStep(2)}
            >
              下一步 →
            </button>
          )}
          {step === 2 && (
            <button
              type="button"
              className="bcs-btn bcs-btn-primary"
              onClick={goToPreview}
            >
              预览与去重 →
            </button>
          )}
          {step === 3 && (
            <button
              type="button"
              className="bcs-btn bcs-btn-primary"
              disabled={busy || selectedCount === 0}
              onClick={() => void handleConfirmImport()}
            >
              {busy ? "写入中…" : `导入选中的 ${selectedCount} 笔交易`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
