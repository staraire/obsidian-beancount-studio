import React, { useEffect, useMemo, useState } from "react";
import type { AccountInfo, AccountKind, LedgerData } from "../../types";
import {
  resolveAccountFilePath,
  type NewAccountDraft,
  type OpeningBalanceDraft,
} from "../../writer/accountWriter";
import { formatMoney } from "../format";
import { ImportRulesManager } from "../components/ImportRulesManager";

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

const KIND_TABS: Array<{ id: SubView; label: string }> = [
  { id: "Assets", label: "资产 (Assets)" },
  { id: "Liabilities", label: "负债 (Liabilities)" },
  { id: "Expenses", label: "支出 (Expenses)" },
  { id: "Income", label: "收入 (Income)" },
  { id: "Equity", label: "权益 (Equity)" },
  { id: "Opening", label: "期初余额" },
  { id: "ImportRules", label: "导入映射规则" },
];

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
              可视化管理
            </button>
            <button
              className={`bcs-seg-btn ${mode === "raw" ? "active" : ""}`}
              onClick={() => setMode("raw")}
            >
              源码直编 (.bean)
            </button>
          </div>
          {mode === "visual" && subView !== "Opening" && subView !== "ImportRules" && (
            <button
              className="bcs-btn bcs-btn-primary"
              onClick={() => setShowAddForm((v) => !v)}
            >
              {showAddForm ? "收起表单" : `+ 新建 ${subView} 账户`}
            </button>
          )}
          {mode === "visual" && subView === "Opening" && (
            <button
              className="bcs-btn bcs-btn-primary"
              onClick={() => setShowOpeningForm((v) => !v)}
            >
              {showOpeningForm ? "收起表单" : "+ 添加期初余额"}
            </button>
          )}
        </div>

        {mode === "visual" ? (
          <>
            <div className="bcs-subtabs">
              {KIND_TABS.map((t) => (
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
                    账户名 ({subView}:...)
                    <input
                      className="bcs-input"
                      placeholder="例如 Bank:Checking 或 Food"
                      value={newAcctSuffix}
                      onChange={(e) => setNewAcctSuffix(e.target.value)}
                    />
                  </label>
                  <label>
                    显示名称（中文备注）
                    <input
                      className="bcs-input"
                      placeholder="例如 活期储蓄卡"
                      value={newDisplayName}
                      onChange={(e) => setNewDisplayName(e.target.value)}
                    />
                  </label>
                  <label>
                    币种（可选）
                    <input
                      className="bcs-input bcs-input-sm"
                      placeholder={ledger.operatingCurrency}
                      value={newCurrency}
                      onChange={(e) => setNewCurrency(e.target.value)}
                    />
                  </label>
                  <label>
                    开户日期
                    <input
                      className="bcs-input bcs-input-sm"
                      type="date"
                      value={newOpenDate}
                      onChange={(e) => setNewOpenDate(e.target.value)}
                    />
                  </label>
                </div>
                <div className="bcs-form-footer">
                  <span className="bcs-hint">写入目标：{targetAccountFile}</span>
                  <button
                    className="bcs-btn bcs-btn-primary"
                    disabled={busy || !newAcctSuffix.trim()}
                    onClick={() => void handleCreateAccount()}
                  >
                    确认新建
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
                        账户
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
                        余额日期
                        <input
                          className="bcs-input bcs-input-sm"
                          type="date"
                          value={opDate}
                          onChange={(e) => setOpDate(e.target.value)}
                        />
                      </label>
                      <label>
                        期初金额
                        <input
                          className="bcs-input bcs-input-sm"
                          type="number"
                          placeholder="10000.00"
                          value={opAmount}
                          onChange={(e) => setOpAmount(e.target.value)}
                        />
                      </label>
                      <label>
                        币种
                        <input
                          className="bcs-input bcs-input-sm"
                          value={opCurrency}
                          onChange={(e) => setOpCurrency(e.target.value)}
                        />
                      </label>
                      <label>
                        平账权益账户
                        <input
                          className="bcs-input"
                          value={opEquity}
                          onChange={(e) => setOpEquity(e.target.value)}
                        />
                      </label>
                      <label>
                        备注（可选）
                        <input
                          className="bcs-input"
                          placeholder="期初余额说明"
                          value={opComment}
                          onChange={(e) => setOpComment(e.target.value)}
                        />
                      </label>
                    </div>
                    <div className="bcs-form-footer">
                      <span className="bcs-hint">
                        会自动在前一天生成 pad 指令，并写入 accounts/accounts.bean
                      </span>
                      <button
                        className="bcs-btn bcs-btn-primary"
                        disabled={busy || !opAmount}
                        onClick={() => void handleAddOpening()}
                      >
                        写入期初余额
                      </button>
                    </div>
                  </div>
                )}

                <div className="bcs-table-wrap">
                  <table className="bcs-table">
                    <thead>
                      <tr>
                        <th>日期</th>
                        <th>账户</th>
                        <th className="num">断言余额</th>
                        <th>源文件</th>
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
                              编辑源码
                            </button>
                          </td>
                        </tr>
                      ))}
                      {openingBalancesList.length === 0 && (
                        <tr>
                          <td colSpan={5} className="bcs-empty-cell">
                            暂无 accounts/ 期初余额断言，点击右上角添加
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
                      <th>Beancount 账户</th>
                      <th>显示名称（可直接编辑写回）</th>
                      <th>币种</th>
                      <th>状态</th>
                      <th>操作</th>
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
                              开户 {acc.openDate}
                              {hasAlias && (
                                <span className="bcs-badge bcs-badge-muted">
                                  设置别名: {accountAliases[acc.name]}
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
                                  保存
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
                                已停用 {acc.closeDate}
                              </span>
                            ) : (
                              <span className="bcs-badge bcs-badge-green">
                                启用中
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
                                  重新启用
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
                                  停用
                                </button>
                              )}
                              <button
                                className="bcs-btn-link"
                                onClick={() =>
                                  onOpenBeanFile(acc.filePath, acc.lineNumber)
                                }
                              >
                                源码
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {accountList.length === 0 && (
                      <tr>
                        <td colSpan={5} className="bcs-empty-cell">
                          该类别暂无账户，点击右上角新建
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
                    未保存
                  </span>
                )}
              </span>
              <div className="bcs-btn-group">
                <button
                  className="bcs-btn"
                  disabled={!rawDirty || busy}
                  onClick={() => setRawContent(rawOriginal)}
                >
                  还原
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
                  保存并刷新
                </button>
              </div>
            </div>

            <textarea
              className="bcs-code-editor"
              spellCheck={false}
              disabled={rawLoading}
              value={rawLoading ? "读取中…" : rawContent}
              onChange={(e) => setRawContent(e.target.value)}
            />
          </div>
        )}
      </div>
    </div>
  );
};
