import { Setting } from "obsidian";
import type { AccountInfo } from "../../types";
import { bi } from "../../i18n";

export interface AccountPickerSettingOptions {
  label: string;
  accounts: AccountInfo[];
  accountAliases?: Record<string, string>;
  initialValue: string;
  placeholder?: string;
  onChange: (account: string) => void;
}

function getAccountDisplay(
  acc: AccountInfo,
  aliases: Record<string, string>
): string {
  return aliases[acc.name] || acc.displayName || acc.name;
}

/**
 * Mounts a searchable account combobox inside an Obsidian Setting row,
 * reusing `.bcs-combobox*` styles.
 */
export function addAccountPickerSetting(
  container: HTMLElement,
  opts: AccountPickerSettingOptions
): void {
  const aliases = opts.accountAliases ?? {};
  const setting = new Setting(container).setName(opts.label);
  const wrap = setting.controlEl.createDiv({
    cls: "bcs-combobox bcs-modal-combobox",
  });
  const input = wrap.createEl("input", {
    type: "text",
    cls: "bcs-input bcs-combobox-input",
    value: opts.initialValue,
    placeholder:
      opts.placeholder ?? bi("搜索账户名或路径…", "Search account name or path…"),
  });

  const dropdown = wrap.createDiv({ cls: "bcs-combobox-dropdown" });
  dropdown.hide();

  let candidates: AccountInfo[] = [];
  let activeIndex = 0;
  let isOpen = false;

  const closeDropdown = () => {
    isOpen = false;
    dropdown.hide();
  };

  const selectAccount = (name: string) => {
    input.value = name;
    opts.onChange(name);
    closeDropdown();
  };

  const renderDropdown = () => {
    dropdown.empty();
    const q = input.value.trim().toLowerCase();
    candidates = opts.accounts
      .filter((a) => {
        if (a.closeDate && a.name !== input.value) return false;
        if (!q) return true;
        const label = getAccountDisplay(a, aliases).toLowerCase();
        return a.name.toLowerCase().includes(q) || label.includes(q);
      })
      .slice(0, 40);

    if (candidates.length === 0) {
      dropdown.createDiv({
        cls: "bcs-combobox-empty",
        text: bi("未找到匹配账户", "No matching accounts"),
      });
      return;
    }

    if (activeIndex >= candidates.length) {
      activeIndex = 0;
    }

    candidates.forEach((acc, idx) => {
      const item = dropdown.createDiv({
        cls: `bcs-combobox-item${idx === activeIndex ? " active" : ""}`,
      });
      item.createSpan({
        cls: "bcs-combobox-label",
        text: getAccountDisplay(acc, aliases),
      });
      item.createSpan({
        cls: "bcs-combobox-path bcs-mono",
        text: acc.name,
      });
      item.addEventListener("mousedown", (e) => {
        e.preventDefault();
        selectAccount(acc.name);
      });
      item.addEventListener("mouseenter", () => {
        activeIndex = idx;
      });
    });
  };

  const openDropdown = () => {
    isOpen = true;
    activeIndex = 0;
    renderDropdown();
    dropdown.show();
  };

  input.addEventListener("focus", () => {
    openDropdown();
  });

  input.addEventListener("input", () => {
    opts.onChange(input.value.trim());
    activeIndex = 0;
    if (!isOpen) {
      openDropdown();
    } else {
      renderDropdown();
    }
  });

  input.addEventListener("keydown", (e) => {
    if (!isOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      openDropdown();
      return;
    }
    if (!isOpen) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      activeIndex = Math.min(candidates.length - 1, activeIndex + 1);
      renderDropdown();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      activeIndex = Math.max(0, activeIndex - 1);
      renderDropdown();
    } else if (e.key === "Enter" && candidates[activeIndex]) {
      e.preventDefault();
      selectAccount(candidates[activeIndex].name);
    } else if (e.key === "Escape") {
      closeDropdown();
    }
  });

  input.addEventListener("blur", () => {
    window.setTimeout(() => closeDropdown(), 120);
  });
}
