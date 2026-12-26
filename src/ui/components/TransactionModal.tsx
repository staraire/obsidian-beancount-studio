import React, { useMemo, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { App, Modal, Notice } from "obsidian";
import type {
  BalanceAssertionDraft,
  LedgerData,
  NoteDirectiveDraft,
  PostingDraft,
  Transaction,
  TransactionDraft,
  TransactionTemplate,
} from "../../types";
import {
  formatBalanceAssertion,
  formatNoteDirective,
  formatTransactionBlock,
  validateTransactionDraft,
} from "../../writer/beanWriter";
import { AccountSearchInput } from "./AccountSearchInput";
import { TagLinkInput } from "./TagLinkInput";
import { bi, fallbackCurrency } from "../../i18n";
import { applyModalTheme } from "../themes";

export type TransactionModalTab = "tx" | "balance" | "note";

interface TransactionModalOptions {
  ledger: LedgerData;
  accountAliases: Record<string, string>;
  templates: TransactionTemplate[];
  editTx?: Transaction;
  prefillDraft?: TransactionDraft;
  prefillHint?: string;
  initialTab?: TransactionModalTab;
  onSaveTransaction: (draft: TransactionDraft) => Promise<void>;
  onUpdateTransaction: (tx: Transaction, draft: TransactionDraft) => Promise<void>;
  onDeleteTransaction: (tx: Transaction) => Promise<void>;
  onSaveBalance: (draft: BalanceAssertionDraft) => Promise<void>;
  onSaveNote: (draft: NoteDirectiveDraft) => Promise<void>;
  onSaveTemplate: (tpl: TransactionTemplate) => Promise<void>;
  onDeleteTemplate?: (templateId: string) => Promise<void>;
  onOpenSnippets?: () => void;
}

function todayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export class TransactionModal extends Modal {
  private opts: TransactionModalOptions;
  private root: Root | null = null;

  constructor(app: App, opts: TransactionModalOptions) {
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
    modalEl.addClass("bcs-tx-modal");
    applyModalTheme(modalEl);
    contentEl.empty();

    this.root = createRoot(contentEl);
    this.root.render(
      React.createElement(TransactionModalContent, {
        ...this.opts,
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

interface ContentProps extends TransactionModalOptions {
  onClose: () => void;
}

const TransactionModalContent: React.FC<ContentProps> = ({
  ledger,
  accountAliases,
  templates: initialTemplates,
  editTx,
  prefillDraft,
  prefillHint,
  initialTab = "tx",
  onSaveTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
  onSaveBalance,
  onSaveNote,
  onSaveTemplate,
  onOpenSnippets,
  onClose,
}) => {
  const isEdit = Boolean(editTx);
  const defaultCurrency = ledger.operatingCurrency || fallbackCurrency();

  const allAccounts = useMemo(
    () =>
      Array.from(ledger.accounts.values()).sort((a, b) =>
        a.name.localeCompare(b.name)
      ),
    [ledger.accounts]
  );

  const currencies = useMemo(() => {
    const set = new Set<string>([defaultCurrency, ...ledger.currencies]);
    return Array.from(set).filter(Boolean).sort();
  }, [defaultCurrency, ledger.currencies]);

  const { payeeSuggestions, tagSuggestions, linkSuggestions } = useMemo(() => {
    const payees = new Set<string>();
    const tags = new Set<string>();
    const links = new Set<string>();
    for (const tx of ledger.rawTransactions) {
      if (tx.payee.trim()) payees.add(tx.payee.trim());
      for (const t of tx.tags) tags.add(t);
      for (const l of tx.links) links.add(l);
    }
    return {
      payeeSuggestions: Array.from(payees).sort(),
      tagSuggestions: Array.from(tags).sort(),
      linkSuggestions: Array.from(links).sort(),
    };
  }, [ledger.rawTransactions]);

  const defaultFrom = useMemo(() => {
    const openAccs = allAccounts.filter(
      (a) =>
        !a.closeDate &&
        (a.kind === "Assets" || a.kind === "Liabilities" || a.kind === "Income")
    );
    if (
      ledger.config.defaultFromAccount &&
      openAccs.some((a) => a.name === ledger.config.defaultFromAccount)
    ) {
      return ledger.config.defaultFromAccount;
    }
    return openAccs[0]?.name || "Assets:Cash";
  }, [allAccounts, ledger.config.defaultFromAccount]);

  const defaultTo = useMemo(() => {
    const openAccs = allAccounts.filter(
      (a) =>
        !a.closeDate &&
        (a.kind === "Expenses" || a.kind === "Assets" || a.kind === "Liabilities")
    );
    if (
      ledger.config.defaultToAccount &&
      openAccs.some((a) => a.name === ledger.config.defaultToAccount)
    ) {
      return ledger.config.defaultToAccount;
    }
    return (
      openAccs.find((a) => a.kind === "Expenses")?.name ||
      openAccs[0]?.name ||
      "Expenses:Uncategorized"
    );
  }, [allAccounts, ledger.config.defaultToAccount]);

  const [tab, setTab] = useState<TransactionModalTab>(isEdit ? "tx" : initialTab);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [templates, setTemplates] = useState<TransactionTemplate[]>(initialTemplates);
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const [moreTplOpen, setMoreTplOpen] = useState(false);
  const [showSaveTpl, setShowSaveTpl] = useState(false);
  const [tplName, setTplName] = useState("");
  const [showPreview, setShowPreview] = useState(true);

  // Transaction state
  const [txDate, setTxDate] = useState(
    editTx?.date || prefillDraft?.date || todayStr()
  );
  const [txFlag, setTxFlag] = useState<"*" | "!">(
    editTx
      ? editTx.flag === "!"
        ? "!"
        : "*"
      : prefillDraft?.flag === "!"
        ? "!"
        : "*"
  );
  const [payee, setPayee] = useState(editTx?.payee ?? prefillDraft?.payee ?? "");
  const [narration, setNarration] = useState(
    editTx?.narration ?? prefillDraft?.narration ?? ""
  );
  const [tags, setTags] = useState<string[]>(
    editTx ? [...editTx.tags] : prefillDraft ? [...prefillDraft.tags] : []
  );
  const [links, setLinks] = useState<string[]>(
    editTx ? [...editTx.links] : prefillDraft ? [...prefillDraft.links] : []
  );
  const [postings, setPostings] = useState<PostingDraft[]>(() => {
    if (editTx && editTx.postings.length > 0) {
      return editTx.postings.map((p) => ({
        account: p.account,
        amount: p.amount !== null ? String(p.amount) : "",
        currency: p.currency || defaultCurrency,
        comment: p.comment || "",
      }));
    }
    if (prefillDraft && prefillDraft.postings.length > 0) {
      return prefillDraft.postings.map((p) => ({
        account: p.account,
        amount: p.amount ?? "",
        currency: p.currency || defaultCurrency,
        comment: p.comment || "",
      }));
    }
    return [
      { account: defaultTo, amount: "", currency: defaultCurrency, comment: "" },
      { account: defaultFrom, amount: "", currency: defaultCurrency, comment: "" },
    ];
  });

  // Balance assertion state
  const [balDate, setBalDate] = useState(todayStr());
  const [balAccount, setBalAccount] = useState(defaultFrom);
  const [balAmount, setBalAmount] = useState("");
  const [balCurrency, setBalCurrency] = useState(defaultCurrency);
  const [balPadSource, setBalPadSource] = useState("");
  const [balComment, setBalComment] = useState("");

  // Note directive state
  const [noteDate, setNoteDate] = useState(todayStr());
  const [noteAccount, setNoteAccount] = useState(defaultFrom);
  const [noteComment, setNoteComment] = useState("");

  const txDraft: TransactionDraft = useMemo(
    () => ({
      date: txDate,
      flag: txFlag,
      payee,
      narration,
      tags,
      links,
      meta: editTx ? { ...editTx.meta } : undefined,
      postings,
    }),
    [txDate, txFlag, payee, narration, tags, links, editTx, postings]
  );

  const validation = useMemo(() => validateTransactionDraft(txDraft), [txDraft]);

  const txPreview = useMemo(
    () => formatTransactionBlock(txDraft, "\n", !isEdit),
    [txDraft, isEdit]
  );

  const balancePreview = useMemo(() => {
    const num = Number(balAmount);
    return formatBalanceAssertion(
      {
        date: balDate || todayStr(),
        account: balAccount || "Assets:Checking",
        amount: Number.isFinite(num) ? num : 0,
        currency: balCurrency || defaultCurrency,
        padSourceAccount: balPadSource.trim() || undefined,
        comment: balComment.trim() || undefined,
      },
      "\n"
    );
  }, [balDate, balAccount, balAmount, balCurrency, balPadSource, balComment, defaultCurrency]);

  const notePreview = useMemo(
    () =>
      formatNoteDirective(
        {
          date: noteDate || todayStr(),
          account: noteAccount || "Assets:Checking",
          comment: noteComment,
        },
        "\n"
      ),
    [noteDate, noteAccount, noteComment]
  );

  const updatePostingField = (
    idx: number,
    patch: Partial<PostingDraft>
  ) => {
    setPostings((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row))
    );
  };

  const handleAddPosting = () => {
    setPostings((prev) => [
      ...prev,
      { account: "", amount: "", currency: defaultCurrency, comment: "" },
    ]);
  };

  const handleRemovePosting = (idx: number) => {
    if (postings.length <= 2) return;
    setPostings((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAutoBalance = () => {
    const targetIdx =
      validation.elidedCount === 1
        ? validation.elidedIndex
        : postings.length - 1;
    const target = postings[targetIdx];
    if (!target) return;

    const ccy = (target.currency || defaultCurrency).toUpperCase();
    let sumOther = 0;
    postings.forEach((p, idx) => {
      if (idx === targetIdx) return;
      if ((p.currency || defaultCurrency).toUpperCase() !== ccy) return;
      const num = Number(p.amount.trim());
      if (p.amount.trim() && Number.isFinite(num)) {
        sumOther += num;
      }
    });
    const needed = -sumOther;
    updatePostingField(targetIdx, {
      amount: Math.abs(needed) < 0.005 ? "0.00" : needed.toFixed(2),
    });
  };

  const handleNegateAll = () => {
    setPostings((prev) =>
      prev.map((p) => {
        const raw = p.amount.trim();
        if (!raw) return p;
        const num = Number(raw);
        if (!Number.isFinite(num)) return p;
        return { ...p, amount: (-num).toFixed(2) };
      })
    );
  };

  const applyTemplate = (tpl: TransactionTemplate) => {
    setTxFlag(tpl.flag);
    setPayee(tpl.payee);
    setNarration(tpl.narration);
    setTags([...tpl.tags]);
    setLinks([...tpl.links]);
    setPostings(tpl.postings.map((p) => ({ ...p })));
    setActiveTemplateId(tpl.id);
    setMoreTplOpen(false);
    new Notice(bi(`已套用模板「${tpl.name}」`, `Applied template "${tpl.name}"`));
  };

  const handleSaveCurrentAsTemplate = async () => {
    const name = tplName.trim();
    if (!name) {
      new Notice(bi("请输入模板名称", "Please enter a template name"));
      return;
    }
    const tpl: TransactionTemplate = {
      id: `tpl-${Date.now()}`,
      ledgerId: ledger.config.id,
      name,
      flag: txFlag,
      payee,
      narration,
      tags: [...tags],
      links: [...links],
      postings: postings.map((p) => ({ ...p })),
    };
    await onSaveTemplate(tpl);
    setTemplates((prev) => [...prev, tpl]);
    setActiveTemplateId(tpl.id);
    setTplName("");
    setShowSaveTpl(false);
  };

  const handleSubmit = async () => {
    if (busy) return;
    if (tab === "tx") {
      if (!validation.valid) {
        new Notice(validation.errors[0] || bi("交易数据有误", "Invalid transaction data"));
        return;
      }
      if (!payee.trim() && !narration.trim()) {
        new Notice(bi("请填写商户或备注", "Please enter a payee or narration"));
        return;
      }
      setBusy(true);
      try {
        if (editTx) {
          await onUpdateTransaction(editTx, txDraft);
        } else {
          await onSaveTransaction(txDraft);
        }
        onClose();
      } catch (err) {
        new Notice(bi(`写入失败: ${(err as Error).message}`, `Save failed: ${(err as Error).message}`));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (tab === "balance") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(balDate.trim())) {
        new Notice(bi("日期格式必须为 YYYY-MM-DD", "Date must be YYYY-MM-DD"));
        return;
      }
      if (!balAccount.trim()) {
        new Notice(bi("请选择账户", "Please select an account"));
        return;
      }
      const amt = Number(balAmount.trim());
      if (balAmount.trim() === "" || !Number.isFinite(amt)) {
        new Notice(bi("请输入有效的断言金额", "Please enter a valid balance amount"));
        return;
      }
      setBusy(true);
      try {
        await onSaveBalance({
          date: balDate.trim(),
          account: balAccount.trim(),
          amount: amt,
          currency: (balCurrency || defaultCurrency).trim().toUpperCase(),
          padSourceAccount: balPadSource.trim() || undefined,
          comment: balComment.trim() || undefined,
        });
        onClose();
      } catch (err) {
        new Notice(bi(`写入失败: ${(err as Error).message}`, `Save failed: ${(err as Error).message}`));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (tab === "note") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(noteDate.trim())) {
        new Notice(bi("日期格式必须为 YYYY-MM-DD", "Date must be YYYY-MM-DD"));
        return;
      }
      if (!noteAccount.trim()) {
        new Notice(bi("请选择账户", "Please select an account"));
        return;
      }
      if (!noteComment.trim()) {
        new Notice(bi("请填写备注内容", "Please enter note text"));
        return;
      }
      setBusy(true);
      try {
        await onSaveNote({
          date: noteDate.trim(),
          account: noteAccount.trim(),
          comment: noteComment.trim(),
        });
        onClose();
      } catch (err) {
        new Notice(bi(`写入失败: ${(err as Error).message}`, `Save failed: ${(err as Error).message}`));
      } finally {
        setBusy(false);
      }
    }
  };

  const handleDelete = async () => {
    if (!editTx) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusy(true);
    try {
      await onDeleteTransaction(editTx);
      onClose();
    } catch (err) {
      new Notice(bi(`删除失败: ${(err as Error).message}`, `Delete failed: ${(err as Error).message}`));
    } finally {
      setBusy(false);
    }
  };

  const handleRootKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      void handleSubmit();
    }
  };

  const balanceResiduals = Object.entries(validation.perCurrencyResiduals);

  return (
    <div className="bcs-tx-modal-inner" onKeyDown={handleRootKeyDown}>
      <div className="bcs-modal-header">
        <h3>{isEdit ? bi("编辑交易", "Edit Transaction") : bi("快速录入", "Quick Entry")}</h3>
        {isEdit && editTx && (
          <span className="bcs-badge bcs-mono">
            {editTx.filePath}:L{editTx.startLine}-{editTx.endLine}
          </span>
        )}
      </div>

      {!isEdit && prefillHint && (
        <div className="bcs-overview-alert info" style={{ marginBottom: 10 }}>
          {prefillHint}
        </div>
      )}

      {!isEdit && (
        <div className="bcs-modal-tabs">
          <button
            type="button"
            className={`bcs-modal-tab ${tab === "tx" ? "active" : ""}`}
            onClick={() => setTab("tx")}
          >
            {bi("交易", "Transaction")}
            <span className="bcs-modal-tab-sub">{bi(" (Transaction)", "")}</span>
          </button>
          <button
            type="button"
            className={`bcs-modal-tab ${tab === "balance" ? "active" : ""}`}
            onClick={() => setTab("balance")}
          >
            {bi("余额断言", "Balance")}
            <span className="bcs-modal-tab-sub">{bi(" (Balance)", "")}</span>
          </button>
          <button
            type="button"
            className={`bcs-modal-tab ${tab === "note" ? "active" : ""}`}
            onClick={() => setTab("note")}
          >
            {bi("备注", "Note")}
            <span className="bcs-modal-tab-sub">{bi(" (Note)", "")}</span>
          </button>
        </div>
      )}

      {tab === "tx" && (
        <div className="bcs-tx-form">
          {!isEdit && (() => {
            const MAX_VISIBLE = 5;
            const visibleTpls = templates.slice(0, MAX_VISIBLE);
            const overflowTpls = templates.slice(MAX_VISIBLE);
            return (
              <div className="bcs-template-bar bcs-template-bar-single">
                <div className="bcs-template-chips bcs-template-chips-single">
                  <span className="bcs-muted bcs-tpl-label">
                    {bi("模板：", "Templates:")}
                  </span>
                  {templates.length === 0 && (
                    <span className="bcs-muted" style={{ fontSize: 12 }}>
                      {bi("暂无模板", "None yet")}
                    </span>
                  )}
                  {visibleTpls.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      className={`bcs-tpl-chip-btn${activeTemplateId === tpl.id ? " active" : ""}`}
                      onClick={() => applyTemplate(tpl)}
                    >
                      {tpl.name}
                    </button>
                  ))}
                  {overflowTpls.length > 0 && (
                    <div className="bcs-tpl-more-wrap">
                      <button
                        type="button"
                        className="bcs-tpl-chip-btn"
                        onClick={() => setMoreTplOpen((v) => !v)}
                      >
                        {bi(
                          `更多 (${overflowTpls.length}) ▾`,
                          `More (${overflowTpls.length}) ▾`
                        )}
                      </button>
                      {moreTplOpen && (
                        <div className="bcs-tpl-dropdown">
                          {overflowTpls.map((tpl) => (
                            <button
                              key={tpl.id}
                              type="button"
                              className={`bcs-tpl-dropdown-item${activeTemplateId === tpl.id ? " active" : ""}`}
                              onClick={() => applyTemplate(tpl)}
                            >
                              <span>{tpl.name}</span>
                            </button>
                          ))}
                          {onOpenSnippets && (
                            <>
                              <div className="bcs-tpl-dropdown-divider" />
                              <button
                                type="button"
                                className="bcs-tpl-dropdown-item bcs-tpl-manage"
                                onClick={() => {
                                  setMoreTplOpen(false);
                                  onClose();
                                  onOpenSnippets();
                                }}
                              >
                                {bi("管理 / 编辑模板…", "Manage / Edit Snippets…")}
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                  {!showSaveTpl && templates.length > 0 && overflowTpls.length === 0 && onOpenSnippets && (
                    <button
                      type="button"
                      className="bcs-btn bcs-tpl-manage-btn"
                      onClick={() => {
                        onClose();
                        onOpenSnippets();
                      }}
                    >
                      {bi("管理", "Manage")}
                    </button>
                  )}
                {showSaveTpl ? (
                  <div className="bcs-inline-edit">
                    <input
                      className="bcs-input bcs-input-inline"
                      type="text"
                      placeholder={bi("模板名称…", "Template name…")}
                      value={tplName}
                      onChange={(e) => setTplName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleSaveCurrentAsTemplate();
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="bcs-btn"
                      onClick={() => void handleSaveCurrentAsTemplate()}
                    >
                      {bi("确定", "Save")}
                    </button>
                    <button
                      type="button"
                      className="bcs-btn"
                      onClick={() => {
                        setShowSaveTpl(false);
                        setTplName("");
                      }}
                    >
                      {bi("取消", "Cancel")}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="bcs-btn"
                    onClick={() => setShowSaveTpl(true)}
                  >
                    {bi("存为模板", "Save as template")}
                  </button>
                )}
              </div>
            );
          })()}

          <div className="bcs-tx-grid-header">
            <label>
              {bi("日期", "Date")}
              <input
                className="bcs-input"
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
              />
            </label>
            <label>
              {bi("状态", "Flag")}
              <select
                className="bcs-select"
                value={txFlag}
                onChange={(e) =>
                  setTxFlag(e.target.value === "!" ? "!" : "*")
                }
              >
                <option value="*">{bi("已确认 (*)", "Cleared (*)")}</option>
                <option value="!">{bi("待核对 (!)", "Pending (!)")}</option>
              </select>
            </label>
            <label>
              {bi("商户 / 收款方", "Payee")}
              <input
                className="bcs-input"
                type="text"
                list="bcs-payee-list"
                placeholder={bi("例如：Coffee Shop", "e.g. Coffee Shop")}
                value={payee}
                onChange={(e) => setPayee(e.target.value)}
              />
              <datalist id="bcs-payee-list">
                {payeeSuggestions.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </label>
            <label>
              {bi("备注 / 说明", "Narration")}
              <input
                className="bcs-input"
                type="text"
                placeholder={bi("例如：Lunch", "e.g. Lunch")}
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
              />
            </label>
          </div>

          <div className="bcs-tx-grid-2">
            <label>
              {bi("标签 (#tag)", "Tags (#tag)")}
              <TagLinkInput
                prefix="#"
                values={tags}
                suggestions={tagSuggestions}
                onChange={setTags}
                placeholder={bi("输入标签后回车…", "Type tag and press Enter…")}
              />
            </label>
            <label>
              {bi("链接 (^link)", "Links (^link)")}
              <TagLinkInput
                prefix="^"
                values={links}
                suggestions={linkSuggestions}
                onChange={setLinks}
                placeholder={bi("输入链接后回车…", "Type link and press Enter…")}
              />
            </label>
          </div>

          <div className="bcs-posting-section">
            <div className="bcs-posting-head">
              <strong>{bi("分录 (Postings)", "Postings")}</strong>
              <div className="bcs-btn-group">
                <button
                  type="button"
                  className="bcs-btn"
                  onClick={handleAutoBalance}
                >
                  {bi("自动补齐差额", "Auto-balance")}
                </button>
                <button
                  type="button"
                  className="bcs-btn"
                  onClick={handleNegateAll}
                >
                  {bi("金额取反", "Flip signs")}
                </button>
                <button
                  type="button"
                  className="bcs-btn"
                  onClick={handleAddPosting}
                >
                  {bi("+ 添加分录", "+ Add posting")}
                </button>
              </div>
            </div>

            <div className="bcs-posting-list">
              {postings.map((p, idx) => (
                <div key={idx} className="bcs-posting-row">
                  <AccountSearchInput
                    className="bcs-posting-acc"
                    value={p.account}
                    onChange={(acc) => updatePostingField(idx, { account: acc })}
                    accounts={allAccounts}
                    accountAliases={accountAliases}
                    placeholder={bi("搜索账户…", "Search account…")}
                    allowClosed={isEdit}
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    className="bcs-input bcs-posting-amt"
                    placeholder={bi("留空自动平衡", "Leave blank to balance")}
                    value={p.amount}
                    onChange={(e) =>
                      updatePostingField(idx, { amount: e.target.value })
                    }
                  />
                  <select
                    className="bcs-select bcs-posting-ccy"
                    value={p.currency}
                    onChange={(e) =>
                      updatePostingField(idx, { currency: e.target.value })
                    }
                  >
                    {currencies.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    className="bcs-input bcs-posting-comment"
                    placeholder={bi("行注释（可选）", "Comment (optional)")}
                    value={p.comment || ""}
                    onChange={(e) =>
                      updatePostingField(idx, { comment: e.target.value })
                    }
                  />
                  <button
                    type="button"
                    className="bcs-btn bcs-posting-remove"
                    disabled={postings.length <= 2}
                    title={bi("移除此分录", "Remove posting")}
                    onClick={() => handleRemovePosting(idx)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>

            <div
              className={`bcs-balance-bar ${
                validation.valid
                  ? validation.elidedCount === 1
                    ? "auto"
                    : "ok"
                  : "warn"
              }`}
            >
              {validation.valid ? (
                validation.elidedCount === 1 ? (
                  <span>
                    {bi(
                      `自动补齐：第 ${validation.elidedIndex + 1} 行将由 Beancount 自动平衡`,
                      `Auto-balance: posting #${validation.elidedIndex + 1} will be calculated`
                    )}
                    {balanceResiduals.length > 0 &&
                      ` (${balanceResiduals
                        .map(
                          ([c, sum]) => `${(-sum).toFixed(2)} ${c}`
                        )
                        .join(", ")})`}
                  </span>
                ) : (
                  <span>{bi("借贷已平衡", "Balanced")}</span>
                )
              ) : (
                <span>{validation.errors.join(bi("；", "; "))}</span>
              )}
            </div>
          </div>

          <div className="bcs-preview-wrap">
            <button
              type="button"
              className="bcs-btn-link"
              onClick={() => setShowPreview((v) => !v)}
            >
              {showPreview ? bi("隐藏 .bean 预览", "Hide .bean preview") : bi("显示 .bean 预览", "Show .bean preview")}
            </button>
            {showPreview && <pre className="bcs-preview-pre">{txPreview}</pre>}
          </div>
        </div>
      )}

      {tab === "balance" && (
        <div className="bcs-tx-form">
          <div className="bcs-tx-grid-2">
            <label>
              {bi("日期", "Date")}
              <input
                className="bcs-input"
                type="date"
                value={balDate}
                onChange={(e) => setBalDate(e.target.value)}
              />
            </label>
            <label>
              {bi("账户", "Account")}
              <AccountSearchInput
                value={balAccount}
                onChange={setBalAccount}
                accounts={allAccounts}
                accountAliases={accountAliases}
                placeholder={bi("选择要断言余额的账户…", "Select account…")}
              />
            </label>
            <label>
              {bi("断言余额", "Asserted balance")}
              <input
                className="bcs-input"
                type="text"
                inputMode="decimal"
                placeholder={bi("例如：1234.56", "e.g. 1234.56")}
                value={balAmount}
                onChange={(e) => setBalAmount(e.target.value)}
              />
            </label>
            <label>
              {bi("币种", "Currency")}
              <select
                className="bcs-select"
                value={balCurrency}
                onChange={(e) => setBalCurrency(e.target.value)}
              >
                {currencies.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {bi("同时生成 pad 来源账户（可选）", "Pad source account (optional)")}
              <AccountSearchInput
                value={balPadSource}
                onChange={setBalPadSource}
                accounts={allAccounts}
                accountAliases={accountAliases}
                placeholder={bi("留空则仅写入 balance；如 Equity:Opening-Balances", "Leave blank for balance only, e.g. Equity:Opening-Balances")}
              />
            </label>
            <label>
              {bi("行尾注释（可选）", "Comment (optional)")}
              <input
                className="bcs-input"
                type="text"
                placeholder={bi("例如：月末对账", "e.g. Month-end check")}
                value={balComment}
                onChange={(e) => setBalComment(e.target.value)}
              />
            </label>
          </div>
          <pre className="bcs-preview-pre">{balancePreview}</pre>
        </div>
      )}

      {tab === "note" && (
        <div className="bcs-tx-form">
          <div className="bcs-tx-grid-2">
            <label>
              {bi("日期", "Date")}
              <input
                className="bcs-input"
                type="date"
                value={noteDate}
                onChange={(e) => setNoteDate(e.target.value)}
              />
            </label>
            <label>
              {bi("账户", "Account")}
              <AccountSearchInput
                value={noteAccount}
                onChange={setNoteAccount}
                accounts={allAccounts}
                accountAliases={accountAliases}
                placeholder={bi("选择关联账户…", "Select account…")}
              />
            </label>
          </div>
          <label className="bcs-tx-full">
            {bi("备注内容", "Note")}
            <textarea
              className="bcs-input"
              rows={3}
              placeholder={bi("例如：更换银行卡尾号或调整额度…", "e.g. Replaced card or updated limit…")}
              value={noteComment}
              onChange={(e) => setNoteComment(e.target.value)}
            />
          </label>
          <pre className="bcs-preview-pre">{notePreview}</pre>
        </div>
      )}

      <div className="bcs-modal-footer bcs-modal-footer-split">
        <div>
          {isEdit && editTx && (
            <button
              type="button"
              className={`bcs-btn ${confirmDelete ? "bcs-btn-danger" : ""}`}
              disabled={busy}
              onClick={() => void handleDelete()}
            >
              {confirmDelete ? bi("确认删除此交易？", "Confirm delete?") : bi("删除交易", "Delete")}
            </button>
          )}
        </div>
        <div className="bcs-btn-group">
          <span className="bcs-muted" style={{ fontSize: 11.5 }}>
            {bi("Ctrl+Enter 提交", "Ctrl+Enter to save")}
          </span>
          <button type="button" className="bcs-btn" onClick={onClose}>
            {bi("取消", "Cancel")}
          </button>
          <button
            type="button"
            className="bcs-btn bcs-btn-primary"
            disabled={busy || (tab === "tx" && !validation.valid)}
            onClick={() => void handleSubmit()}
          >
            {busy
              ? bi("写入中…", "Saving…")
              : isEdit
                ? bi("保存修改", "Save changes")
                : tab === "tx"
                  ? bi("写入 .bean", "Save to .bean")
                  : tab === "balance"
                    ? bi("写入余额断言", "Save balance")
                    : bi("写入备注", "Save note")}
          </button>
        </div>
      </div>
    </div>
  );
};
