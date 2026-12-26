import { App, Modal, Notice } from "obsidian";
import { bi } from "../../i18n";
import { applyModalTheme } from "../themes";

interface BeanSourceModalOptions {
  filePath: string;
  targetLine?: number;
  readFile: (path: string) => Promise<string>;
  saveFile: (path: string, content: string) => Promise<void>;
}

export class BeanSourceModal extends Modal {
  private opts: BeanSourceModalOptions;
  private textareaEl: HTMLTextAreaElement | null = null;
  private originalContent = "";

  constructor(app: App, opts: BeanSourceModalOptions) {
    super(app);
    this.opts = opts;
  }

  async onOpen(): Promise<void> {
    const { contentEl, modalEl } = this;
    modalEl.addClass("bcs-source-modal");
    applyModalTheme(modalEl);
    contentEl.empty();

    const header = contentEl.createDiv({ cls: "bcs-modal-header" });
    header.createEl("h3", { text: this.opts.filePath });
    if (this.opts.targetLine && this.opts.targetLine > 0) {
      header.createSpan({
        text: bi(`第 ${this.opts.targetLine} 行`, `Line ${this.opts.targetLine}`),
        cls: "bcs-badge",
      });
    }

    try {
      this.originalContent = await this.opts.readFile(this.opts.filePath);
    } catch (err) {
      contentEl.createDiv({
        text: bi(`读取文件失败: ${(err as Error).message}`, `Failed to read file: ${(err as Error).message}`),
        cls: "bcs-alert bcs-alert-error",
      });
      return;
    }

    const textarea = contentEl.createEl("textarea", {
      cls: "bcs-modal-editor",
    });
    textarea.spellcheck = false;
    textarea.value = this.originalContent;
    this.textareaEl = textarea;

    // Jump cursor & scroll near targetLine
    if (this.opts.targetLine && this.opts.targetLine > 1) {
      const lines = this.originalContent.split(/\r?\n/);
      let offset = 0;
      for (let i = 0; i < Math.min(this.opts.targetLine - 1, lines.length); i++) {
        offset += lines[i].length + (this.originalContent.includes("\r\n") ? 2 : 1);
      }
      window.setTimeout(() => {
        textarea.focus();
        textarea.setSelectionRange(offset, offset);
        const lineHeight = 19;
        textarea.scrollTop = Math.max(
          0,
          (this.opts.targetLine! - 5) * lineHeight
        );
      }, 30);
    }

    const footer = contentEl.createDiv({ cls: "bcs-modal-footer" });
    const closeBtn = footer.createEl("button", {
      text: bi("关闭", "Close"),
      cls: "bcs-btn",
    });
    closeBtn.addEventListener("click", () => this.close());

    const saveBtn = footer.createEl("button", {
      text: bi("保存修改", "Save"),
      cls: "bcs-btn bcs-btn-primary",
    });
    saveBtn.addEventListener("click", () => {
      void this.saveFile();
    });
  }

  private async saveFile(): Promise<void> {
    if (!this.textareaEl) return;
    try {
      await this.opts.saveFile(this.opts.filePath, this.textareaEl.value);
      new Notice(bi(`已保存 ${this.opts.filePath}`, `Saved ${this.opts.filePath}`));
      this.close();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      new Notice(bi(`保存失败: ${message}`, `Save failed: ${message}`));
    }
  }

  onClose(): void {
    this.contentEl.empty();
    this.textareaEl = null;
  }
}
