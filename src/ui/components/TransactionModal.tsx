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

export type TransactionModalTab = "tx" | "balance" | "note";

interface TransactionModalOptions {
  ledger: LedgerData;
  accountAliases: Record<string, string>;
  templates: TransactionTemplate[];
  editTx?: Transaction;
  initialTab?: TransactionModalTab;
  onSaveTransaction: (draft: TransactionDraft) => Promise<void>;
  onUpdateTransaction: (tx: Transaction, draft: TransactionDraft) => Promise<void>;
  onDeleteTransaction: (tx: Transaction) => Promise<void>;
  onSaveBalance: (draft: BalanceAssertionDraft) => Promise<void>;
  onSaveNote: (draft: NoteDirectiveDraft) => Promise<void>;
  onSaveTemplate: (tpl: TransactionTemplate) => Promise<void>;
  onDeleteTemplate: (templateId: string) => Promise<void>;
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
  initialTab = "tx",
  onSaveTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
  onSaveBalance,
  onSaveNote,
  onSaveTemplate,
  onDeleteTemplate,
  onClose,
}) => {
  const isEdit = Boolean(editTx);
  const defaultCurrency = ledger.operatingCurrency || "CNY";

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
  const [showSaveTpl, setShowSaveTpl] = useState(false);
  const [tplName, setTplName] = useState("");
  const [showPreview, setShowPreview] = useState(true);

  // Transaction state
  const [txDate, setTxDate] = useState(editTx?.date || todayStr());
  const [txFlag, setTxFlag] = useState<"*" | "!">(
    editTx?.flag === "!" ? "!" : "*"
  );
  const [payee, setPayee] = useState(editTx?.payee || "");
  const [narration, setNarration] = useState(editTx?.narration || "");
  const [tags, setTags] = useState<string[]>(editTx ? [...editTx.tags] : []);
  const [links, setLinks] = useState<string[]>(editTx ? [...editTx.links] : []);
  const [postings, setPostings] = useState<PostingDraft[]>(() => {
    if (editTx && editTx.postings.length > 0) {
      return editTx.postings.map((p) => ({
        account: p.account,
        amount: p.amount !== null ? String(p.amount) : "",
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
    new Notice(`已套用模板「${tpl.name}」`);
  };

  const handleSaveCurrentAsTemplate = async () => {
    const name = tplName.trim();
    if (!name) {
      new Notice("请输入模板名称");
      return;
    }
    const tpl: TransactionTemplate = {
      id: `tpl-${Date.now()}`,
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
    setTplName("");
    setShowSaveTpl(false);
  };

  const handleDeleteTpl = async (id: string) => {
    await onDeleteTemplate(id);
    setTemplates((prev) => prev.filter((t) => t.id !== id));
  };

  const handleSubmit = async () => {
    if (busy) return;
    if (tab === "tx") {
      if (!validation.valid) {
        new Notice(validation.errors[0] || "交易数据有误");
        return;
      }
      if (!payee.trim() && !narration.trim()) {
        new Notice("请填写商户或备注");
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
        new Notice(`写入失败: ${(err as Error).message}`);
      } finally {
        setBusy(false);
      }
      return;
    }

    if (tab === "balance") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(balDate.trim())) {
        new Notice("日期格式必须为 YYYY-MM-DD");
        return;
      }
      if (!balAccount.trim()) {
        new Notice("请选择账户");
        return;
      }
      const amt = Number(balAmount.trim());
      if (balAmount.trim() === "" || !Number.isFinite(amt)) {
        new Notice("请输入有效的断言金额");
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
        new Notice(`写入失败: ${(err as Error).message}`);
      } finally {
        setBusy(false);
      }
      return;
    }

    if (tab === "note") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(noteDate.trim())) {
        new Notice("日期格式必须为 YYYY-MM-DD");
        return;
      }
      if (!noteAccount.trim()) {
        new Notice("请选择账户");
        return;
      }
      if (!noteComment.trim()) {
        new Notice("请填写备注内容");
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
        new Notice(`写入失败: ${(err as Error).message}`);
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
      new Notice(`删除失败: ${(err as Error).message}`);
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
        <h3>{isEdit ? "编辑交易" : "快速录入"}</h3>
        {isEdit && editTx && (
          <span className="bcs-badge bcs-mono">
            {editTx.filePath}:L{editTx.startLine}-{editTx.endLine}
          </span>
        )}
      </div>

      {!isEdit && (
        <div className="bcs-modal-tabs">
          <button
            type="button"
            className={`bcs-modal-tab ${tab === "tx" ? "active" : ""}`}
            onClick={() => setTab("tx")}
          >
            交易 (Transaction)
          </button>
          <button
            type="button"
            className={`bcs-modal-tab ${tab === "balance" ? "active" : ""}`}
            onClick={() => setTab("balance")}
          >
            余额断言 (Balance)
          </button>
          <button
            type="button"
            className={`bcs-modal-tab ${tab === "note" ? "active" : ""}`}
            onClick={() => setTab("note")}
          >
            备注 (Note)
          </button>
        </div>
      )}

      {tab === "tx" && (
        <div className="bcs-tx-form">
          {!isEdit && (
            <div className="bcs-template-bar">
              <div className="bcs-template-chips">
                <span className="bcs-muted">模板：</span>
                {templates.length === 0 && (
                  <span className="bcs-muted" style={{ fontSize: 12 }}>
                    暂无模板
                  </span>
                )}
                {templates.map((tpl) => (
                  <span key={tpl.id} className="bcs-tpl-chip">
                    <button
                      type="button"
                      className="bcs-tpl-apply"
                      onClick={() => applyTemplate(tpl)}
                    >
                      {tpl.name}
                    </button>
                    <button
                      type="button"
                      className="bcs-tpl-del"
                      title="删除模板"
                      onClick={() => void handleDeleteTpl(tpl.id)}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              {showSaveTpl ? (
                <div className="bcs-inline-edit">
                  <input
                    className="bcs-input bcs-input-inline"
                    type="text"
                    placeholder="模板名称…"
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
                    确定
                  </button>
                  <button
                    type="button"
                    className="bcs-btn"
                    onClick={() => {
                      setShowSaveTpl(false);
                      setTplName("");
                    }}
                  >
                    取消
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="bcs-btn"
                  onClick={() => setShowSaveTpl(true)}
                >
                  存为模板
                </button>
              )}
            </div>
          )}

          <div className="bcs-tx-grid-header">
            <label>
              日期
              <input
                className="bcs-input"
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
              />
            </label>
            <label>
              状态
              <select
                className="bcs-select"
                value={txFlag}
                onChange={(e) =>
                  setTxFlag(e.target.value === "!" ? "!" : "*")
                }
              >
                <option value="*">已确认 (*)</option>
                <option value="!">待核对 (!)</option>
              </select>
            </label>
            <label>
              商户 / 收款方
              <input
                className="bcs-input"
                type="text"
                list="bcs-payee-list"
                placeholder="例如：Coffee Shop"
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
              备注 / 说明
              <input
                className="bcs-input"
                type="text"
                placeholder="例如：Lunch"
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
              />
            </label>
          </div>

          <div className="bcs-tx-grid-2">
            <label>
              标签 (#tag)
              <TagLinkInput
                prefix="#"
                values={tags}
                suggestions={tagSuggestions}
                onChange={setTags}
                placeholder="输入标签后回车…"
              />
            </label>
            <label>
              链接 (^link)
              <TagLinkInput
                prefix="^"
                values={links}
                suggestions={linkSuggestions}
                onChange={setLinks}
                placeholder="输入链接后回车…"
              />
            </label>
          </div>

          <div className="bcs-posting-section">
            <div className="bcs-posting-head">
              <strong>分录 (Postings)</strong>
              <div className="bcs-btn-group">
                <button
                  type="button"
                  className="bcs-btn"
                  onClick={handleAutoBalance}
                >
                  自动补齐差额
                </button>
                <button
                  type="button"
                  className="bcs-btn"
                  onClick={handleNegateAll}
                >
                  金额取反
                </button>
                <button
                  type="button"
                  className="bcs-btn"
                  onClick={handleAddPosting}
                >
                  + 添加分录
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
                    placeholder="搜索账户…"
                    allowClosed={isEdit}
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    className="bcs-input bcs-posting-amt"
                    placeholder="留空自动平衡"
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
                    placeholder="行注释（可选）"
                    value={p.comment || ""}
                    onChange={(e) =>
                      updatePostingField(idx, { comment: e.target.value })
                    }
                  />
                  <button
                    type="button"
                    className="bcs-btn bcs-posting-remove"
                    disabled={postings.length <= 2}
                    title="移除此分录"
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
                    自动补齐：第 {validation.elidedIndex + 1} 行将由 Beancount 自动平衡
                    {balanceResiduals.length > 0 &&
                      ` (${balanceResiduals
                        .map(
                          ([c, sum]) => `${(-sum).toFixed(2)} ${c}`
                        )
                        .join(", ")})`}
                  </span>
                ) : (
                  <span>借贷已平衡</span>
                )
              ) : (
                <span>{validation.errors.join("；")}</span>
              )}
            </div>
          </div>

          <div className="bcs-preview-wrap">
            <button
              type="button"
              className="bcs-btn-link"
              onClick={() => setShowPreview((v) => !v)}
            >
              {showPreview ? "隐藏 .bean 预览" : "显示 .bean 预览"}
            </button>
            {showPreview && <pre className="bcs-preview-pre">{txPreview}</pre>}
          </div>
        </div>
      )}

      {tab === "balance" && (
        <div className="bcs-tx-form">
          <div className="bcs-tx-grid-2">
            <label>
              日期
              <input
                className="bcs-input"
                type="date"
                value={balDate}
                onChange={(e) => setBalDate(e.target.value)}
              />
            </label>
            <label>
              账户
              <AccountSearchInput
                value={balAccount}
                onChange={setBalAccount}
                accounts={allAccounts}
                accountAliases={accountAliases}
                placeholder="选择要断言余额的账户…"
              />
            </label>
            <label>
              断言余额
              <input
                className="bcs-input"
                type="text"
                inputMode="decimal"
                placeholder="例如：1234.56"
                value={balAmount}
                onChange={(e) => setBalAmount(e.target.value)}
              />
            </label>
            <label>
              币种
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
              同时生成 pad 来源账户（可选）
              <AccountSearchInput
                value={balPadSource}
                onChange={setBalPadSource}
                accounts={allAccounts}
                accountAliases={accountAliases}
                placeholder="留空则仅写入 balance；如 Equity:Opening-Balances"
              />
            </label>
            <label>
              行尾注释（可选）
              <input
                className="bcs-input"
                type="text"
                placeholder="例如：月末对账"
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
              日期
              <input
                className="bcs-input"
                type="date"
                value={noteDate}
                onChange={(e) => setNoteDate(e.target.value)}
              />
            </label>
            <label>
              账户
              <AccountSearchInput
                value={noteAccount}
                onChange={setNoteAccount}
                accounts={allAccounts}
                accountAliases={accountAliases}
                placeholder="选择关联账户…"
              />
            </label>
          </div>
          <label className="bcs-tx-full">
            备注内容
            <textarea
              className="bcs-input"
              rows={3}
              placeholder="例如：更换银行卡尾号或调整额度…"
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
              {confirmDelete ? "确认删除此交易？" : "删除交易"}
            </button>
          )}
        </div>
        <div className="bcs-btn-group">
          <span className="bcs-muted" style={{ fontSize: 11.5 }}>
            Ctrl+Enter 提交
          </span>
          <button type="button" className="bcs-btn" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="bcs-btn bcs-btn-primary"
            disabled={busy || (tab === "tx" && !validation.valid)}
            onClick={() => void handleSubmit()}
          >
            {busy
              ? "写入中…"
              : isEdit
                ? "保存修改"
                : tab === "tx"
                  ? "写入 .bean"
                  : tab === "balance"
                    ? "写入余额断言"
                    : "写入备注"}
          </button>
        </div>
      </div>
    </div>
  );
};
