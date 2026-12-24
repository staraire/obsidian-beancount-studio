import React, { useEffect, useMemo, useState } from "react";
import type { LedgerData } from "../../types";
import {
  appendDegRuleToYaml,
  buildRuleFileYaml,
  getRuleTemplatePresets,
  parseDegYaml,
  removeDegRuleFromYaml,
  updateDegRuleInYaml,
  type DegConfig,
  type DegRule,
} from "../../importer/degRules";
import { getAccountLabel } from "../../analytics/metrics";
import { AccountSearchInput } from "./AccountSearchInput";
import { bi, fallbackCurrency, isZh } from "../../i18n";

interface ImportRulesManagerProps {
  ledger: LedgerData;
  accountAliases: Record<string, string>;
  ruleFiles: string[];
  onReadRuleFile: (yamlPath: string) => Promise<string>;
  onSaveRuleFile: (yamlPath: string, content: string) => Promise<void>;
  onOpenRuleFile: (yamlPath: string) => void;
  onInitRuleFiles: () => Promise<string[]>;
  onCreateRuleFile: (
    fileName: string,
    content: string
  ) => Promise<{ path: string; files: string[] }>;
}

function ruleBadges(rule: DegRule): Array<{ label: string; ignore?: boolean }> {
  const badges: Array<{ label: string; ignore?: boolean }> = [];
  if (rule.category) badges.push({ label: `${bi("分类", "category")}:${rule.category}` });
  if (rule.peer) badges.push({ label: `${bi("商户", "peer")}:${rule.peer}` });
  if (rule.item) badges.push({ label: `${bi("商品", "item")}:${rule.item}` });
  if (rule.method) badges.push({ label: `${bi("方式", "method")}:${rule.method}` });
  if (rule.txType) badges.push({ label: `${bi("类型", "txType")}:${rule.txType}` });
  if (rule.type) badges.push({ label: `${bi("收支", "type")}:${rule.type}` });
  if (rule.time) badges.push({ label: `${bi("时间", "time")}:${rule.time}` });
  if (rule.minPrice !== undefined || rule.maxPrice !== undefined) {
    badges.push({
      label: `${bi("金额", "price")}:${rule.minPrice ?? 0}~${rule.maxPrice ?? "∞"}`,
    });
  }
  if (rule.ignore) badges.push({ label: bi("忽略", "ignore"), ignore: true });
  return badges;
}

function ruleMatchesSearch(rule: DegRule, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = [
    rule.category,
    rule.peer,
    rule.item,
    rule.method,
    rule.txType,
    rule.type,
    rule.targetAccount,
    rule.methodAccount,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

export const ImportRulesManager: React.FC<ImportRulesManagerProps> = ({
  ledger,
  accountAliases,
  ruleFiles: initialRuleFiles,
  onReadRuleFile,
  onSaveRuleFile,
  onOpenRuleFile,
  onInitRuleFiles,
  onCreateRuleFile,
}) => {
  const [files, setFiles] = useState<string[]>(initialRuleFiles);
  const [selectedFile, setSelectedFile] = useState<string>(
    initialRuleFiles[0] || ""
  );
  const [rawYaml, setRawYaml] = useState("");
  const [degConfig, setDegConfig] = useState<DegConfig | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  // Add payment-method mapping form
  const [newMethodKw, setNewMethodKw] = useState("");
  const [newMethodAcct, setNewMethodAcct] = useState("");

  // Add category/keyword mapping form
  const [newKwField, setNewKwField] = useState<"peer" | "item" | "category">(
    "peer"
  );
  const [newKw, setNewKw] = useState("");
  const [newKwAcct, setNewKwAcct] = useState("");
  const [newKwIgnore, setNewKwIgnore] = useState(false);

  // Create new rule file form
  const presets = useMemo(() => getRuleTemplatePresets(), []);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createPresetId, setCreatePresetId] = useState("custom");
  const [createFileName, setCreateFileName] = useState("custom.yaml");
  const [createPaymentAcct, setCreatePaymentAcct] = useState("");
  const [createExpenseAcct, setCreateExpenseAcct] = useState("");
  const [createError, setCreateError] = useState("");

  const allAccounts = useMemo(
    () =>
      Array.from(ledger.accounts.values())
        .filter((a) => !a.closeDate)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [ledger.accounts]
  );

  const paymentAccounts = useMemo(
    () =>
      allAccounts.filter(
        (a) => a.kind === "Assets" || a.kind === "Liabilities"
      ),
    [allAccounts]
  );

  const targetAccounts = useMemo(
    () =>
      allAccounts.filter((a) => a.kind === "Expenses" || a.kind === "Income"),
    [allAccounts]
  );

  useEffect(() => {
    setFiles(initialRuleFiles);
    if (!initialRuleFiles.includes(selectedFile)) {
      setSelectedFile(initialRuleFiles[0] || "");
    }
  }, [initialRuleFiles]);

  useEffect(() => {
    if (!newMethodAcct && paymentAccounts.length > 0) {
      setNewMethodAcct(paymentAccounts[0].name);
    }
  }, [paymentAccounts, newMethodAcct]);

  useEffect(() => {
    if (!newKwAcct && targetAccounts.length > 0) {
      setNewKwAcct(targetAccounts[0].name);
    }
  }, [targetAccounts, newKwAcct]);

  const loadSelected = async (yamlPath: string) => {
    if (!yamlPath) {
      setRawYaml("");
      setDegConfig(null);
      return;
    }
    setLoading(true);
    try {
      const text = await onReadRuleFile(yamlPath);
      setRawYaml(text);
      setDegConfig(parseDegYaml(text));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSelected(selectedFile);
  }, [selectedFile]);

  const saveYaml = async (nextYaml: string) => {
    if (!selectedFile) return;
    setBusy(true);
    try {
      await onSaveRuleFile(selectedFile, nextYaml);
      setRawYaml(nextYaml);
      setDegConfig(parseDegYaml(nextYaml));
    } finally {
      setBusy(false);
    }
  };

  const handleInit = async () => {
    setBusy(true);
    try {
      const updated = await onInitRuleFiles();
      setFiles(updated);
      if (updated.length > 0) {
        setSelectedFile(updated[0]);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSelectPreset = (id: string) => {
    setCreatePresetId(id);
    setCreateError("");
    const preset = presets.find((p) => p.id === id);
    if (preset) {
      setCreateFileName(preset.fileName);
    }
  };

  const handleCreateRuleFile = async () => {
    const preset = presets.find((p) => p.id === createPresetId) ?? presets[presets.length - 1];
    const targetName = createFileName.trim() || preset.fileName;
    const providerKey = targetName
      .replace(/\.(yaml|yml)$/i, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .toLowerCase() || preset.id;
    const yaml = buildRuleFileYaml({
      provider: providerKey,
      defaultMinusAccount:
        createPaymentAcct.trim() || paymentAccounts[0]?.name || "Assets:Wallet:Digital",
      defaultPlusAccount:
        createExpenseAcct.trim() || targetAccounts[0]?.name || "Expenses:Uncategorized",
      defaultCurrency: ledger.operatingCurrency || fallbackCurrency(),
      title: ledger.config.name || "MY_LEDGER",
      matchHeaders: preset.matchHeaders,
      matchFilename: preset.matchFilename || undefined,
      rules: preset.sampleRules,
    });
    setBusy(true);
    setCreateError("");
    try {
      const res = await onCreateRuleFile(targetName, yaml);
      setFiles(res.files);
      setSelectedFile(res.path);
      setShowCreateForm(false);
    } catch (err) {
      setCreateError((err as Error).message || String(err));
    } finally {
      setBusy(false);
    }
  };

  const renderCreateCard = () =>
    showCreateForm ? (
      <div className="bcs-card" style={{ marginBottom: 12 }}>
        <div className="bcs-card-header">
          <h3>{bi("新建导入规则文件", "Create New Import Rule File")}</h3>
        </div>
        <div className="bcs-inline-form">
          <div className="bcs-form-row">
            <label>
              {bi("平台预设", "Platform preset")}
              <select
                className="bcs-select"
                value={createPresetId}
                onChange={(e) => handleSelectPreset(e.target.value)}
              >
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {isZh() ? p.labelZh : p.labelEn}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {bi("文件名", "File name")}
              <input
                className="bcs-input"
                type="text"
                value={createFileName}
                placeholder="e.g. cmb.yaml"
                onChange={(e) => setCreateFileName(e.target.value)}
              />
            </label>
          </div>
          <div className="bcs-form-row">
            <label>
              {bi("默认支付账户", "Default payment account")}
              <AccountSearchInput
                value={createPaymentAcct || paymentAccounts[0]?.name || ""}
                onChange={setCreatePaymentAcct}
                accounts={paymentAccounts}
                accountAliases={accountAliases}
                placeholder="Assets:Bank:..."
              />
            </label>
            <label>
              {bi("默认分类账户", "Default expense account")}
              <AccountSearchInput
                value={createExpenseAcct || targetAccounts[0]?.name || ""}
                onChange={setCreateExpenseAcct}
                accounts={targetAccounts}
                accountAliases={accountAliases}
                placeholder="Expenses:Uncategorized"
              />
            </label>
          </div>
          {createError && (
            <div className="bcs-validation-error">{createError}</div>
          )}
          <div className="bcs-btn-group">
            <button
              type="button"
              className="bcs-btn bcs-btn-primary"
              disabled={busy || !createFileName.trim()}
              onClick={() => void handleCreateRuleFile()}
            >
              {bi("创建规则文件", "Create Rule File")}
            </button>
            <button
              type="button"
              className="bcs-btn"
              onClick={() => {
                setShowCreateForm(false);
                setCreateError("");
              }}
            >
              {bi("取消", "Cancel")}
            </button>
          </div>
        </div>
      </div>
    ) : null;

  const handleAddMethodRule = async () => {
    const kw = newMethodKw.trim();
    if (!kw || !newMethodAcct.trim() || !selectedFile) return;
    const next = appendDegRuleToYaml(rawYaml, {
      method: kw,
      fullMatch: false,
      methodAccount: newMethodAcct.trim(),
    });
    await saveYaml(next);
    setNewMethodKw("");
  };

  const handleAddCategoryRule = async () => {
    const normalized = newKw.trim().replace(/，/g, ",");
    if (!normalized || !selectedFile) return;
    if (!newKwIgnore && !newKwAcct.trim()) return;

    const rule: DegRule = {
      [newKwField]: normalized,
    };
    if (normalized.includes(",")) {
      rule.sep = ",";
    }
    if (newKwIgnore) {
      rule.ignore = true;
    } else {
      rule.targetAccount = newKwAcct.trim();
    }
    const next = appendDegRuleToYaml(rawYaml, rule);
    await saveYaml(next);
    setNewKw("");
    setNewKwIgnore(false);
  };

  const handleUpdateRuleAccount = async (
    ruleIndex: number,
    patch: Partial<DegRule>
  ) => {
    if (!degConfig) return;
    const existing = degConfig.rules[ruleIndex];
    if (!existing) return;
    const next = updateDegRuleInYaml(rawYaml, ruleIndex, {
      ...existing,
      ...patch,
    });
    await saveYaml(next);
  };

  const handleRemoveRule = async (ruleIndex: number) => {
    const next = removeDegRuleFromYaml(rawYaml, ruleIndex);
    await saveYaml(next);
  };

  const indexedRules = useMemo(
    () =>
      (degConfig?.rules || []).map((rule, index) => ({ rule, index })),
    [degConfig]
  );

  const methodRules = useMemo(
    () =>
      indexedRules.filter(
        ({ rule }) =>
          (Boolean(rule.methodAccount) ||
            (Boolean(rule.method) && rule.ignore === true)) &&
          ruleMatchesSearch(rule, search)
      ),
    [indexedRules, search]
  );

  const categoryRules = useMemo(
    () =>
      indexedRules.filter(
        ({ rule }) =>
          (Boolean(rule.targetAccount) || rule.ignore === true) &&
          !(
            rule.method &&
            !rule.category &&
            !rule.peer &&
            !rule.item &&
            !rule.targetAccount &&
            rule.ignore
          ) &&
          ruleMatchesSearch(rule, search)
      ),
    [indexedRules, search]
  );

  if (files.length === 0) {
    return (
      <div className="bcs-rules-manager">
        {renderCreateCard()}
        <div className="bcs-card">
          <div className="bcs-empty">
            <div style={{ marginBottom: 10 }}>
              {bi("当前账本尚未找到导入映射规则文件（", "No import rule files found (")}
              <code>imports/rules/*.yaml</code>
              {bi("）", ")")}
            </div>
            <div className="bcs-btn-group" style={{ justifyContent: "center" }}>
              <button
                type="button"
                className="bcs-btn bcs-btn-primary"
                disabled={busy}
                onClick={() => void handleInit()}
              >
                {bi("一键初始化 imports/rules/", "Initialize imports/rules/")}
              </button>
              <button
                type="button"
                className="bcs-btn"
                disabled={busy}
                onClick={() => setShowCreateForm((v) => !v)}
              >
                {bi("+ 新建规则文件", "+ New Rule File")}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bcs-rules-manager">
      <div className="bcs-rules-toolbar">
        <select
          className="bcs-select"
          value={selectedFile}
          onChange={(e) => setSelectedFile(e.target.value)}
        >
          {files.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
        <input
          className="bcs-input bcs-rules-search"
          type="text"
          placeholder={bi("按关键词 / 账户筛选规则…", "Filter rules by keyword or account…")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button
          type="button"
          className="bcs-btn bcs-btn-primary"
          disabled={busy}
          onClick={() => setShowCreateForm((v) => !v)}
        >
          {bi("+ 新建规则文件", "+ New Rule File")}
        </button>
        <button
          type="button"
          className="bcs-btn"
          disabled={loading || busy}
          onClick={() => void loadSelected(selectedFile)}
        >
          {bi("刷新", "Refresh")}
        </button>
        <button
          type="button"
          className="bcs-btn-link"
          onClick={() => onOpenRuleFile(selectedFile)}
        >
          {bi("打开 YAML 原文", "Open YAML")}
        </button>
      </div>
      {renderCreateCard()}

      {loading ? (
        <div className="bcs-empty">{bi("正在读取规则文件…", "Loading rule file…")}</div>
      ) : (
        <>
          <div className="bcs-card">
            <div className="bcs-card-header">
              <h3>
                {bi(
                  `支付方式 → 账户映射（${methodRules.length} 条）`,
                  `Payment Method → Account (${methodRules.length})`
                )}
              </h3>
            </div>
            <div className="bcs-rule-add">
              <input
                className="bcs-input"
                placeholder={bi(
                  "如 招商银行储蓄卡(3967) / 支付宝小荷包(...)",
                  "e.g. Visa(1234) / PayPal"
                )}
                value={newMethodKw}
                onChange={(e) => setNewMethodKw(e.target.value)}
              />
              <AccountSearchInput
                value={newMethodAcct}
                onChange={setNewMethodAcct}
                accounts={paymentAccounts}
                accountAliases={accountAliases}
              />
              <button
                type="button"
                className="bcs-btn bcs-btn-primary"
                disabled={busy || !newMethodKw.trim() || !newMethodAcct.trim()}
                onClick={() => void handleAddMethodRule()}
              >
                {bi("+ 添加", "+ Add")}
              </button>
            </div>
            <div className="bcs-rule-list">
              {methodRules.map(({ rule, index }) => (
                <div key={index} className="bcs-rules-item">
                  <div className="bcs-cond-badges">
                    {ruleBadges(rule).map((b, biIdx) => (
                      <span
                        key={biIdx}
                        className={`bcs-cond-badge ${b.ignore ? "bcs-cond-badge-ignore" : ""}`}
                      >
                        {b.label}
                      </span>
                    ))}
                  </div>
                  {rule.ignore ? (
                    <span className="bcs-muted">
                      {bi("导入时自动跳过（ignore: true）", "Skipped on import (ignore: true)")}
                    </span>
                  ) : (
                    <select
                      className="bcs-select"
                      value={rule.methodAccount || ""}
                      disabled={busy}
                      onChange={(e) => {
                        if (e.target.value) {
                          void handleUpdateRuleAccount(index, {
                            methodAccount: e.target.value,
                          });
                        }
                      }}
                    >
                      {paymentAccounts.map((a) => (
                        <option key={a.name} value={a.name}>
                          {getAccountLabel(a.name, ledger.accounts, accountAliases)} ({a.name})
                        </option>
                      ))}
                      {rule.methodAccount &&
                        !paymentAccounts.some(
                          (a) => a.name === rule.methodAccount
                        ) && (
                          <option value={rule.methodAccount}>
                            {rule.methodAccount} {bi("（未开户）", "(unopened)")}
                          </option>
                        )}
                    </select>
                  )}
                  <button
                    type="button"
                    className="bcs-btn-link bcs-danger-link"
                    disabled={busy}
                    onClick={() => void handleRemoveRule(index)}
                  >
                    {bi("删除", "Delete")}
                  </button>
                </div>
              ))}
              {methodRules.length === 0 && (
                <div className="bcs-muted">{bi("暂无匹配的支付方式映射规则", "No matching payment method rules")}</div>
              )}
            </div>
          </div>

          <div className="bcs-card">
            <div className="bcs-card-header">
              <h3>
                {bi(
                  `消费分类 / 关键词 → 科目映射（${categoryRules.length} 条）`,
                  `Category / Keyword → Account (${categoryRules.length})`
                )}
              </h3>
            </div>
            <div className="bcs-rule-add">
              <select
                className="bcs-select"
                value={newKwField}
                onChange={(e) =>
                  setNewKwField(e.target.value as "peer" | "item" | "category")
                }
              >
                <option value="peer">{bi("商户 (peer)", "Payee (peer)")}</option>
                <option value="item">{bi("商品说明 (item)", "Item (item)")}</option>
                <option value="category">{bi("原始分类 (category)", "Category (category)")}</option>
              </select>
              <input
                className="bcs-input"
                placeholder={bi(
                  "支持逗号分隔多关键词，如 瑞幸,星巴克",
                  "Comma-separated keywords, e.g. Starbucks,Coffee"
                )}
                value={newKw}
                onChange={(e) => setNewKw(e.target.value)}
              />
              <AccountSearchInput
                value={newKwAcct}
                onChange={setNewKwAcct}
                accounts={targetAccounts}
                accountAliases={accountAliases}
                disabled={newKwIgnore}
              />
              <label className="bcs-inline-check">
                <input
                  type="checkbox"
                  checked={newKwIgnore}
                  onChange={(e) => setNewKwIgnore(e.target.checked)}
                />
                {bi("忽略", "Ignore")}
              </label>
              <button
                type="button"
                className="bcs-btn bcs-btn-primary"
                disabled={
                  busy ||
                  !newKw.trim() ||
                  (!newKwIgnore && !newKwAcct.trim())
                }
                onClick={() => void handleAddCategoryRule()}
              >
                {bi("+ 添加", "+ Add")}
              </button>
            </div>
            <div className="bcs-rule-list">
              {categoryRules.map(({ rule, index }) => (
                <div key={index} className="bcs-rules-item">
                  <div className="bcs-cond-badges">
                    {ruleBadges(rule).map((b, biIdx) => (
                      <span
                        key={biIdx}
                        className={`bcs-cond-badge ${b.ignore ? "bcs-cond-badge-ignore" : ""}`}
                      >
                        {b.label}
                      </span>
                    ))}
                  </div>
                  {rule.ignore ? (
                    <span className="bcs-muted">
                      {bi("导入时自动跳过（ignore: true）", "Skipped on import (ignore: true)")}
                    </span>
                  ) : (
                    <select
                      className="bcs-select"
                      value={rule.targetAccount || ""}
                      disabled={busy}
                      onChange={(e) => {
                        if (e.target.value) {
                          void handleUpdateRuleAccount(index, {
                            targetAccount: e.target.value,
                          });
                        }
                      }}
                    >
                      {targetAccounts.map((a) => (
                        <option key={a.name} value={a.name}>
                          {getAccountLabel(a.name, ledger.accounts, accountAliases)} ({a.name})
                        </option>
                      ))}
                      {rule.targetAccount &&
                        !targetAccounts.some(
                          (a) => a.name === rule.targetAccount
                        ) && (
                          <option value={rule.targetAccount}>
                            {rule.targetAccount} {bi("（未开户）", "(unopened)")}
                          </option>
                        )}
                    </select>
                  )}
                  <button
                    type="button"
                    className="bcs-btn-link bcs-danger-link"
                    disabled={busy}
                    onClick={() => void handleRemoveRule(index)}
                  >
                    {bi("删除", "Delete")}
                  </button>
                </div>
              ))}
              {categoryRules.length === 0 && (
                <div className="bcs-muted">{bi("暂无匹配的分类/关键词规则", "No matching category/keyword rules")}</div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
