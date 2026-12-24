import { TextFileView, WorkspaceLeaf } from "obsidian";
import { EditorState } from "@codemirror/state";
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import { autocompletion } from "@codemirror/autocomplete";
import { searchKeymap } from "@codemirror/search";
import type BeancountStudioPlugin from "../main";
import { beancountEnterIndent, beancountLanguageSupport } from "./beancountHighlight";
import { createBeancountCompletionSource } from "./beancountAutocomplete";
import { formatBeancountCommand } from "./beancountFormat";
import { createBeancountLinter, type BeanDiagnostic } from "./beancountLint";
import { bi } from "../i18n";

export const VIEW_TYPE_BEANCOUNT_FILE = "beancount-studio-file-view";

export class BeancountFileView extends TextFileView {
  private plugin: BeancountStudioPlugin;
  private editorView: EditorView | null = null;
  private isSettingData = false;
  private pathEl: HTMLElement | null = null;
  private lintPillEl: HTMLElement | null = null;

  constructor(leaf: WorkspaceLeaf, plugin: BeancountStudioPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string {
    return VIEW_TYPE_BEANCOUNT_FILE;
  }

  getDisplayText(): string {
    return this.file?.basename ?? "Beancount File";
  }

  getIcon(): string {
    return "file-spreadsheet";
  }

  async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass("bcs-file-view");

    // Toolbar
    const toolbar = this.contentEl.createDiv({ cls: "bcs-file-toolbar" });
    const left = toolbar.createDiv({ cls: "bcs-file-toolbar-left" });
    this.pathEl = left.createSpan({
      cls: "bcs-file-path bcs-mono",
      text: this.file?.path ?? "",
    });
    this.lintPillEl = left.createSpan({
      cls: "bcs-lint-pill ok",
      text: bi("✓ 语法正常", "✓ Valid syntax"),
    });

    const right = toolbar.createDiv({ cls: "bcs-file-toolbar-right" });
    const fmtBtn = right.createEl("button", {
      cls: "bcs-btn",
      text: bi("格式化", "Format"),
    });
    fmtBtn.type = "button";
    fmtBtn.title = bi("对齐金额与缩进 (Ctrl+Shift+F)", "Align amounts & indent (Ctrl+Shift+F)");
    fmtBtn.addEventListener("click", () => {
      if (this.editorView) {
        formatBeancountCommand(this.editorView);
      }
    });

    const addBtn = right.createEl("button", {
      cls: "bcs-btn bcs-btn-primary",
      text: bi("+ 记一笔", "+ Add Entry"),
    });
    addBtn.type = "button";
    addBtn.addEventListener("click", () => {
      this.plugin.openQuickEntry();
    });

    const dashBtn = right.createEl("button", {
      cls: "bcs-btn",
      text: bi("打开看板", "Dashboard"),
    });
    dashBtn.type = "button";
    dashBtn.addEventListener("click", () => {
      void this.plugin.activateView();
    });

    const editorHost = this.contentEl.createDiv({ cls: "bcs-file-editor" });

    const state = EditorState.create({
      doc: "",
      extensions: [
        beancountLanguageSupport(),
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        drawSelection(),
        history(),
        autocompletion({
          override: [
            createBeancountCompletionSource(
              () => this.plugin.currentLedger,
              () => this.plugin.settings.accountAliases,
              () => this.plugin.getTemplatesForLedger()
            ),
          ],
          activateOnTyping: true,
        }),
        createBeancountLinter(
          () => this.plugin.currentLedger?.accounts,
          (diags) => this.updateLintPill(diags)
        ),
        keymap.of([
          { key: "Ctrl-Shift-f", run: formatBeancountCommand },
          { key: "Cmd-Shift-f", run: formatBeancountCommand },
          { key: "Enter", run: beancountEnterIndent },
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
          indentWithTab,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !this.isSettingData) {
            this.requestSave();
          }
        }),
        EditorView.theme({
          "&": { height: "100%" },
          ".cm-scroller": {
            overflow: "auto",
            fontFamily: "var(--font-monospace)",
            fontSize: "var(--font-text-size)",
          },
          ".cm-content": {
            padding: "12px 14px",
            caretColor: "var(--text-normal)",
          },
          "&.cm-focused": { outline: "none" },
        }),
      ],
    });

    this.editorView = new EditorView({
      state,
      parent: editorHost,
    });
  }

  private updateLintPill(diags: BeanDiagnostic[]): void {
    if (!this.lintPillEl) return;
    const errors = diags.filter((d) => d.severity === "error").length;
    const warns = diags.filter((d) => d.severity === "warning").length;
    this.lintPillEl.removeClass("ok", "warn", "error");
    if (errors > 0) {
      this.lintPillEl.addClass("error");
      this.lintPillEl.setText(
        bi(
          `${errors} 个错误${warns > 0 ? ` · ${warns} 警告` : ""}`,
          `${errors} error${errors > 1 ? "s" : ""}${warns > 0 ? ` · ${warns} warning${warns > 1 ? "s" : ""}` : ""}`
        )
      );
    } else if (warns > 0) {
      this.lintPillEl.addClass("warn");
      this.lintPillEl.setText(
        bi(
          `${warns} 处警告`,
          `${warns} warning${warns > 1 ? "s" : ""}`
        )
      );
    } else {
      this.lintPillEl.addClass("ok");
      this.lintPillEl.setText(bi("✓ 语法正常", "✓ Valid syntax"));
    }
  }

  getViewData(): string {
    if (!this.editorView) return "";
    if (this.plugin.settings.formatOnSave) {
      this.isSettingData = true;
      try {
        formatBeancountCommand(this.editorView);
      } finally {
        this.isSettingData = false;
      }
    }
    return this.editorView.state.doc.toString();
  }

  setViewData(data: string, _clear: boolean): void {
    if (this.pathEl) {
      this.pathEl.setText(this.file?.path ?? "");
    }
    if (!this.editorView) return;
    const current = this.editorView.state.doc.toString();
    if (current === data) return;

    this.isSettingData = true;
    try {
      this.editorView.dispatch({
        changes: { from: 0, to: current.length, insert: data },
      });
    } finally {
      this.isSettingData = false;
    }
  }

  clear(): void {
    if (!this.editorView) return;
    this.isSettingData = true;
    try {
      this.editorView.dispatch({
        changes: {
          from: 0,
          to: this.editorView.state.doc.length,
          insert: "",
        },
      });
    } finally {
      this.isSettingData = false;
    }
  }

  runFormat(): boolean {
    return this.editorView ? formatBeancountCommand(this.editorView) : false;
  }

  scrollToLine(lineNumber: number): void {
    if (!this.editorView) return;
    const doc = this.editorView.state.doc;
    if (doc.lines === 0) return;
    const clamped = Math.max(1, Math.min(lineNumber, doc.lines));
    const line = doc.line(clamped);
    this.editorView.dispatch({
      selection: { anchor: line.from },
      effects: EditorView.scrollIntoView(line.from, { y: "center" }),
    });
    this.editorView.focus();
  }

  async onClose(): Promise<void> {
    this.editorView?.destroy();
    this.editorView = null;
    this.contentEl.empty();
  }
}
