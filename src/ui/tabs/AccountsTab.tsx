import React, { useEffect, useMemo, useState } from "react";
import type { AccountInfo, AccountKind, LedgerData } from "../../types";
import {
  resolveAccountFilePath,
  type NewAccountDraft,
  type OpeningBalanceDraft,
} from "../../writer/accountWriter";
import { formatMoney } from "../format";
import { ImportRulesManager } from "../components/ImportRulesManager";
import { bi } from "../../i18n";

type SubView =
  | "Assets"
  | "Liabilities"
  | "Expenses"
  | "Income"
  | "Equity"
  | "Opening"
  | "ImportRules";

interface AccountsTabProps {
  ledger: LedgerData;
  accountAliases: Record<string, string>;
  ledgerRuleFiles: string[];
  onAddAccount: (draft: NewAccountDraft, targetFile: string) => Promise<void>;
  onUpdateAccountName: (account: AccountInfo, newName: string) => Promise<void>;
  onCloseAccount: (account: AccountInfo, closeDate: string) => Promise<void>;
  onReopenAccount: (account: AccountInfo) => Promise<void>;
  onAddOpeningBalance: (draft: OpeningBalanceDraft) => Promise<void>;
  onReadBeanFile: (filePath: string) => Promise<string>;
  onSaveBeanFile: (filePath: string, content: string) => Promise<void>;
  onOpenBeanFile: (filePath: string, lineNumber?: number) => void;
  onReadRuleFile: (yamlPath: string) => Promise<string>;
  onSaveRuleFile: (yamlPath: string, content: string) => Promise<void>;
  onOpenRuleFile: (yamlPath: string) => void;
  onInitRuleFiles: () => Promise<string[]>;
}

function getKindTabs(): Array<{ id: SubView; label: string }> {
  return [
    { id: "Assets", label: bi("资产 (Assets)", "Assets") },
    { id: "Liabilities", label: bi("负债 (Liabilities)", "Liabilities") },
    { id: "Expenses", label: bi("支出 (Expenses)", "Expenses") },
    { id: "Income", label: bi("收入 (Income)", "Income") },
    { id: "Equity", label: bi("权益 (Equity)", "Equity") },
    { id: "Opening", label: bi("期初余额", "Opening Balances") },
    { id: "ImportRules", label: bi("导入映射规则", "Import Rules") },
  ];
}

function todayStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export const AccountsTab: React.FC<AccountsTabProps> = ({
  ledger,
  accountAliases,
  ledgerRuleFiles,
  onAddAccount,
  onUpdateAccountName,
  onCloseAccount,
  onReopenAccount,
  onAddOpeningBalance,
  onReadBeanFile,
  onSaveBeanFile,
  onOpenBeanFile,
  onReadRuleFile,
  onSaveRuleFile,
  onOpenRuleFile,
  onInitRuleFiles,
}) => {
  const [mode, setMode] = useState<"visual" | "raw">("visual");
  const [subView, setSubView] = useState<SubView>("Assets");
  const [showAddForm, setShowAddForm] = useState(false);
  const [busy, setBusy] = useState(false);

  // Add account form
  const [newAcctSuffix, setNewAcctSuffix] = useState("");
  const [newDisplayName, setNewDisplayName] = useState("");
  const [newCurrency, setNewCurrency] = useState(ledger.operatingCurrency);
  const [newOpenDate, setNewOpenDate] = useState(`${new Date().getFullYear()}-01-01`);

  // Inline display name editing
  const [editingDrafts, setEditingDrafts] = useState<Record<string, string>>({});

  // Opening balance form
  const [showOpeningForm, setShowOpeningForm] = useState(false);
  const [opAccount, setOpAccount] = useState("");
  const [opDate, setOpDate] = useState(`${new Date().getFullYear()}-01-02`);
  const [opAmount, setOpAmount] = useState("");
  const [opCurrency, setOpCurrency] = useState(ledger.operatingCurrency);
  const [opEquity, setOpEquity] = useState("Equity:Opening-Balances");
  const [opComment, setOpComment] = useState("");

  // Raw editor state
  const editableFiles = useMemo(() => {
    const files = ledger.includedFiles.filter(
      (f) => f === ledger.config.mainFile || f.includes("/accounts/")
    );
    return files.length > 0 ? files : [ledger.config.mainFile];
  }, [ledger.includedFiles, ledger.config.mainFile]);

  const [selectedRawFile, setSelectedRawFile] = useState(editableFiles[0] || "");
  const [rawContent, setRawContent] = useState("");
  const [rawOriginal, setRawOriginal] = useState("");
  const [rawLoading, setRawLoading] = useState(false);

  useEffect(() => {
    if (!editableFiles.includes(selectedRawFile) && editableFiles.length > 0) {
      setSelectedRawFile(editableFiles[0]);
    }
  }, [editableFiles, selectedRawFile]);

  useEffect(() => {
    if (mode !== "raw" || !selectedRawFile) return;
    let active = true;
    setRawLoading(true);
    onReadBeanFile(selectedRawFile)
      .then((text) => {
        if (!active) return;
        setRawContent(text);
        setRawOriginal(text);
      })
      .finally(() => {
        if (active) setRawLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mode, selectedRawFile, ledger.parsedAt]);

  const accountList = useMemo(() => {
    if (subView === "Opening" || subView === "ImportRules") return [];
    return Array.from(ledger.accounts.values())
      .filter((a) => a.kind === subView)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [ledger.accounts, subView]);

  const balanceAccountOptions = useMemo(
    () =>
      Array.from(ledger.accounts.values())
        .filter((a) => a.kind === "Assets" || a.kind === "Liabilities")
        .sort((a, b) => a.name.localeCompare(b.name)),
    [ledger.accounts]
  );

  const openingBalancesList = useMemo(
    () =>
      ledger.balances.filter((b) => b.filePath.includes("/accounts/")),
    [ledger.balances]
  );

  const targetAccountFile =
    subView === "Opening" || subView === "ImportRules"
      ? ""
      : resolveAccountFilePath(ledger.config.mainFile, subView as AccountKind);

  const handleCreateAccount = async () => {
    if (subView === "Opening" || subView === "ImportRules") return;
    const raw = newAcctSuffix.trim();
    if (!raw) return;
    const fullAccount = raw.startsWith(`${subView}:`)
      ? raw
      : `${subView}:${raw}`;
    setBusy(true);
    try {
      await onAddAccount(
        {
          openDate: newOpenDate.trim(),
          account: fullAccount,
          currency:
            subView === "Assets" || subView === "Liabilities"
              ? newCurrency.trim() || undefined
              : newCurrency.trim() || undefined,
          displayName: newDisplayName.trim() || undefined,
        },
        targetAccountFile
      );
      setNewAcctSuffix("");
      setNewDisplayName("");
      setShowAddForm(false);
    } finally {
      setBusy(false);
    }
  };

  const handleAddOpening = async () => {
    const acct = opAccount || balanceAccountOptions[0]?.name || "";
    const num = parseFloat(opAmount);
    if (!acct || Number.isNaN(num)) return;
    setBusy(true);
    try {
      await onAddOpeningBalance({
        date: opDate.trim(),
        account: acct,
        amount: num,
        currency: opCurrency.trim() || ledger.operatingCurrency,
        equityAccount: opEquity.trim() || "Equity:Opening-Balances",
        comment: opComment.trim() || undefined,
      });
      setOpAmount("");
      setOpComment("");
      setShowOpeningForm(false);
    } finally {
      setBusy(false);
    }
  };

  const rawDirty = rawContent !== rawOriginal;

  return (
    <div className="bcs-tab-stack">
      <div className="bcs-card">
        <div className="bcs-card-header">
          <div className="bcs-seg">
            <button
              className={`bcs-seg-btn ${mode === "visual" ? "active" : ""}`}
              onClick={() => setMode("visual")}
            >
              {bi("可视化管理", "Visual")}
            </button>
            <button
              className={`bcs-seg-btn ${mode === "raw" ? "active" : ""}`}
              onClick={() => setMode("raw")}
            >
              {bi("源码直编 (.bean)", "Raw (.bean)")}
            </button>
          </div>
          {mode === "visual" && subView !== "Opening" && subView !== "ImportRules" && (
            <button
              className="bcs-btn bcs-btn-primary"
              onClick={() => setShowAddForm((v) => !v)}
            >
              {showAddForm
                ? bi("收起表单", "Hide Form")
                : bi(`+ 新建 ${subView} 账户`, `+ New ${subView}`)}
            </button>
          )}
          {mode === "visual" && subView === "Opening" && (
            <button
              className="bcs-btn bcs-btn-primary"
              onClick={() => setShowOpeningForm((v) => !v)}
            >
              {showOpeningForm
                ? bi("收起表单", "Hide Form")
                : bi("+ 添加期初余额", "+ Add Opening Balance")}
            </button>
          )}
        </div>

        {mode === "visual" ? (
          <>
            <div className="bcs-subtabs">
              {getKindTabs().map((t) => (
                <button
                  key={t.id}
                  className={`bcs-chip-btn ${subView === t.id ? "active" : ""}`}
                  onClick={() => {
                    setSubView(t.id);
                    setShowAddForm(false);
                    setShowOpeningForm(false);
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {subView !== "Opening" && subView !== "ImportRules" && showAddForm && (
              <div className="bcs-inline-form">
                <div className="bcs-form-row">
                  <label>
                    {bi("账户名", "Account")} ({subView}:...)
                    <input
                      className="bcs-input"
                      placeholder={bi("例如 Bank:Checking 或 Food", "e.g. Bank:Checking or Food")}
                      value={newAcctSuffix}
                      onChange={(e) => setNewAcctSuffix(e.target.value)}
                    />
                  </label>
                  <label>
                    {bi("显示名称（中文备注）", "Display Name")}
                    <input
                      className="bcs-input"
                      placeholder={bi("例如 活期储蓄卡", "e.g. Checking Account")}
                      value={newDisplayName}
                      onChange={(e) => setNewDisplayName(e.target.value)}
                    />
                  </label>
                  <label>
                    {bi("币种（可选）", "Currency (optional)")}
                    <input
                      className="bcs-input bcs-input-sm"
                      placeholder={ledger.operatingCurrency}
                      value={newCurrency}
                      onChange={(e) => setNewCurrency(e.target.value)}
                    />
                  </label>
                  <label>
                    {bi("开户日期", "Open Date")}
                    <input
                      className="bcs-input bcs-input-sm"
                      type="date"
                      value={newOpenDate}
                      onChange={(e) => setNewOpenDate(e.target.value)}
                    />
                  </label>
                </div>
                <div className="bcs-form-footer">
                  <span className="bcs-hint">
                    {bi("写入目标：", "Target file: ")}{targetAccountFile}
                  </span>
                  <button
                    className="bcs-btn bcs-btn-primary"
                    disabled={busy || !newAcctSuffix.trim()}
                    onClick={() => void handleCreateAccount()}
                  >
                    {bi("确认新建", "Create")}
                  </button>
                </div>
              </div>
            )}

            {subView === "ImportRules" ? (
              <ImportRulesManager
                ledger={ledger}
                accountAliases={accountAliases}
                ruleFiles={ledgerRuleFiles}
                onReadRuleFile={onReadRuleFile}
                onSaveRuleFile={onSaveRuleFile}
                onOpenRuleFile={onOpenRuleFile}
                onInitRuleFiles={onInitRuleFiles}
              />
            ) : subView === "Opening" ? (
              <>
                {showOpeningForm && (
                  <div className="bcs-inline-form">
                    <div className="bcs-form-row">
                      <label>
                        {bi("账户", "Account")}
                        <select
                          className="bcs-select"
                          value={opAccount || balanceAccountOptions[0]?.name || ""}
                          onChange={(e) => setOpAccount(e.target.value)}
                        >
                          {balanceAccountOptions.map((a) => (
                            <option key={a.name} value={a.name}>
                              {a.displayName} ({a.name})
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        {bi("余额日期", "Date")}
                        <input
                          className="bcs-input bcs-input-sm"
                          type="date"
                          value={opDate}
                          onChange={(e) => setOpDate(e.target.value)}
                        />
                      </label>
                      <label>
                        {bi("期初金额", "Amount")}
                        <input
                          className="bcs-input bcs-input-sm"
                          type="number"
                          placeholder="10000.00"
                          value={opAmount}
                          onChange={(e) => setOpAmount(e.target.value)}
                        />
                      </label>
                      <label>
                        {bi("币种", "Currency")}
                        <input
                          className="bcs-input bcs-input-sm"
                          value={opCurrency}
                          onChange={(e) => setOpCurrency(e.target.value)}
                        />
                      </label>
                      <label>
                        {bi("平账权益账户", "Equity Account")}
                        <input
                          className="bcs-input"
                          value={opEquity}
                          onChange={(e) => setOpEquity(e.target.value)}
                        />
                      </label>
                      <label>
                        {bi("备注（可选）", "Note (optional)")}
                        <input
                          className="bcs-input"
                          placeholder={bi("期初余额说明", "Opening balance note")}
                          value={opComment}
                          onChange={(e) => setOpComment(e.target.value)}
                        />
                      </label>
                    </div>
                    <div className="bcs-form-footer">
                      <span className="bcs-hint">
                        {bi(
                          "会自动在前一天生成 pad 指令，并写入 accounts/accounts.bean",
                          "Automatically inserts a pad directive on the previous day in accounts/accounts.bean"
                        )}
                      </span>
                      <button
                        className="bcs-btn bcs-btn-primary"
                        disabled={busy || !opAmount}
                        onClick={() => void handleAddOpening()}
                      >
                        {bi("写入期初余额", "Save Opening Balance")}
                      </button>
                    </div>
                  </div>
                )}

                <div className="bcs-table-wrap">
                  <table className="bcs-table">
                    <thead>
                      <tr>
                        <th>{bi("日期", "Date")}</th>
                        <th>{bi("账户", "Account")}</th>
                        <th className="num">{bi("断言余额", "Balance")}</th>
                        <th>{bi("源文件", "File")}</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {openingBalancesList.map((b, idx) => (
                        <tr key={`${b.filePath}-${b.lineNumber}-${idx}`}>
                          <td className="bcs-mono">{b.date}</td>
                          <td className="bcs-acct-code">{b.account}</td>
                          <td className="num bcs-mono">
                            {formatMoney(b.amount, b.currency)}
                          </td>
                          <td className="bcs-muted">
                            {b.filePath}:{b.lineNumber}
                          </td>
                          <td>
                            <button
                              className="bcs-btn-link"
                              onClick={() => onOpenBeanFile(b.filePath, b.lineNumber)}
                            >
                              {bi("编辑源码", "Open")}
                            </button>
                          </td>
                        </tr>
                      ))}
                      {openingBalancesList.length === 0 && (
                        <tr>
                          <td colSpan={5} className="bcs-empty-cell">
                            {bi(
                              "暂无 accounts/ 期初余额断言，点击右上角添加",
                              "No opening balance assertions yet. Click above to add one."
                            )}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div className="bcs-table-wrap">
                <table className="bcs-table">
                  <thead>
                    <tr>
                      <th>{bi("Beancount 账户", "Account")}</th>
                      <th>{bi("显示名称（可直接编辑写回）", "Display Name (inline edit)")}</th>
                      <th>{bi("币种", "Currency")}</th>
                      <th>{bi("状态", "Status")}</th>
                      <th>{bi("操作", "Actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accountList.map((acc) => {
                      const draftName =
                        editingDrafts[acc.name] !== undefined
                          ? editingDrafts[acc.name]
                          : acc.displayName;
                      const isDirty = draftName !== acc.displayName;
                      const hasAlias = Boolean(accountAliases[acc.name]);

                      return (
                        <tr key={acc.name}>
                          <td>
                            <div className="bcs-mono">{acc.name}</div>
                            <div className="bcs-acct-code">
                              {bi("开户", "Opened")} {acc.openDate}
                              {hasAlias && (
                                <span className="bcs-badge bcs-badge-muted">
                                  {bi("设置别名", "Alias")}: {accountAliases[acc.name]}
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            <div className="bcs-inline-edit">
                              <input
                                className="bcs-input bcs-input-inline"
                                value={draftName}
                                onChange={(e) =>
                                  setEditingDrafts((prev) => ({
                                    ...prev,
                                    [acc.name]: e.target.value,
                                  }))
                                }
                                onKeyDown={async (e) => {
                                  if (e.key === "Enter" && isDirty) {
                                    setBusy(true);
                                    try {
                                      await onUpdateAccountName(acc, draftName);
                                      setEditingDrafts((prev) => {
                                        const next = { ...prev };
                                        delete next[acc.name];
                                        return next;
                                      });
                                    } finally {
                                      setBusy(false);
                                    }
                                  }
                                }}
                              />
                              {isDirty && (
                                <button
                                  className="bcs-btn bcs-btn-primary"
                                  disabled={busy}
                                  onClick={async () => {
                                    setBusy(true);
                                    try {
                                      await onUpdateAccountName(acc, draftName);
                                      setEditingDrafts((prev) => {
                                        const next = { ...prev };
                                        delete next[acc.name];
                                        return next;
                                      });
                                    } finally {
                                      setBusy(false);
                                    }
                                  }}
                                >
                                  {bi("保存", "Save")}
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="bcs-mono">
                            {acc.currencies.join(", ") || "-"}
                          </td>
                          <td>
                            {acc.closeDate ? (
                              <span className="bcs-badge bcs-badge-muted">
                                {bi(`已停用 ${acc.closeDate}`, `Closed ${acc.closeDate}`)}
                              </span>
                            ) : (
                              <span className="bcs-badge bcs-badge-green">
                                {bi("启用中", "Active")}
                              </span>
                            )}
                          </td>
                          <td>
                            <div className="bcs-btn-group">
                              {acc.closeDate ? (
                                <button
                                  className="bcs-btn-link"
                                  disabled={busy}
                                  onClick={async () => {
                                    setBusy(true);
                                    try {
                                      await onReopenAccount(acc);
                                    } finally {
                                      setBusy(false);
                                    }
                                  }}
                                >
                                  {bi("重新启用", "Reopen")}
                                </button>
                              ) : (
                                <button
                                  className="bcs-btn-link"
                                  disabled={busy}
                                  onClick={async () => {
                                    setBusy(true);
                                    try {
                                      await onCloseAccount(acc, todayStr());
                                    } finally {
                                      setBusy(false);
                                    }
                                  }}
                                >
                                  {bi("停用", "Close")}
                                </button>
                              )}
                              <button
                                className="bcs-btn-link"
                                onClick={() =>
                                  onOpenBeanFile(acc.filePath, acc.lineNumber)
                                }
                              >
                                {bi("源码", "Source")}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {accountList.length === 0 && (
                      <tr>
                        <td colSpan={5} className="bcs-empty-cell">
                          {bi("该类别暂无账户，点击右上角新建", "No accounts yet. Click above to add one.")}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : (
          <div className="bcs-raw-editor-wrap">
            <div className="bcs-subtabs">
              {editableFiles.map((f) => {
                const shortName = f.split("/").pop() || f;
                return (
                  <button
                    key={f}
                    className={`bcs-chip-btn ${
                      selectedRawFile === f ? "active" : ""
                    }`}
                    onClick={() => setSelectedRawFile(f)}
                    title={f}
                  >
                    {shortName}
                  </button>
                );
              })}
            </div>

            <div className="bcs-meta-row">
              <span className="bcs-acct-code">
                {selectedRawFile}
                {rawDirty && (
                  <span className="bcs-badge bcs-badge-warn" style={{ marginLeft: 8 }}>
                    {bi("未保存", "Unsaved")}
                  </span>
                )}
              </span>
              <div className="bcs-btn-group">
                <button
                  className="bcs-btn"
                  disabled={!rawDirty || busy}
                  onClick={() => setRawContent(rawOriginal)}
                >
                  {bi("还原", "Revert")}
                </button>
                <button
                  className="bcs-btn bcs-btn-primary"
                  disabled={!rawDirty || busy || rawLoading}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await onSaveBeanFile(selectedRawFile, rawContent);
                      setRawOriginal(rawContent);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {bi("保存并刷新", "Save & Reload")}
                </button>
              </div>
            </div>

            <textarea
              className="bcs-code-editor"
              spellCheck={false}
              disabled={rawLoading}
              value={rawLoading ? bi("读取中…", "Loading…") : rawContent}
              onChange={(e) => setRawContent(e.target.value)}
            />
          </div>
        )}
      </div>
    </div>
  );
};
