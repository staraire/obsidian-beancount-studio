import React, { useMemo, useState } from "react";
import { App, TFolder } from "obsidian";
import { bi } from "../../i18n";

interface FolderPathInputProps {
  app: App;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  defaultSubfolder?: string;
  invalid?: boolean;
}

interface FolderCandidate {
  path: string;
  isEmpty: boolean;
}

export const FolderPathInput: React.FC<FolderPathInputProps> = ({
  app,
  value,
  onChange,
  placeholder = bi("输入或选择目录，如 Finances/Ledger", "Enter or select folder, e.g. Finances/Ledger"),
  defaultSubfolder = "Ledger",
  invalid = false,
}) => {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const allFolders = useMemo<FolderCandidate[]>(() => {
    const result: FolderCandidate[] = [];
    for (const f of app.vault.getAllLoadedFiles()) {
      if (!(f instanceof TFolder)) continue;
      if (!f.path || f.path === "/") continue;
      if (f.path.split("/").some((seg) => seg.startsWith("."))) continue;
      result.push({
        path: f.path,
        isEmpty: f.children.length === 0,
      });
    }
    return result.sort((a, b) => a.path.localeCompare(b.path));
  }, [app]);

  const candidates = useMemo(() => {
    const q = value.trim().replace(/\\/g, "/").toLowerCase();
    if (!q) return allFolders.slice(0, 30);
    const parentPrefix = q.includes("/") ? q.slice(0, q.lastIndexOf("/")) : "";
    return allFolders
      .filter((f) => {
        const p = f.path.toLowerCase();
        return p.includes(q) || (parentPrefix && p === parentPrefix);
      })
      .slice(0, 30);
  }, [allFolders, value]);

  const selectFolder = (item: FolderCandidate) => {
    if (item.isEmpty) {
      onChange(item.path);
    } else {
      onChange(defaultSubfolder ? `${item.path}/${defaultSubfolder}` : `${item.path}/`);
    }
    setOpen(false);
    setActiveIndex(0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      setOpen(true);
      return;
    }
    if (!open || candidates.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(candidates.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && candidates[activeIndex]) {
      e.preventDefault();
      selectFolder(candidates[activeIndex]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className="bcs-combobox">
      <input
        type="text"
        className={`bcs-input bcs-combobox-input ${invalid ? "is-invalid" : ""}`}
        value={value}
        placeholder={placeholder}
        onFocus={() => {
          setOpen(true);
          setActiveIndex(0);
        }}
        onBlur={() => {
          setOpen(false);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActiveIndex(0);
        }}
        onKeyDown={handleKeyDown}
      />
      {open && candidates.length > 0 && (
        <div className="bcs-combobox-dropdown bcs-folder-dropdown">
          {candidates.map((item, idx) => (
            <div
              key={item.path}
              className={`bcs-combobox-item bcs-folder-item ${
                idx === activeIndex ? "active" : ""
              }`}
              onMouseDown={(e) => {
                e.preventDefault();
                selectFolder(item);
              }}
              onMouseEnter={() => setActiveIndex(idx)}
            >
              <span className="bcs-folder-item-path" title={item.path}>📁 {item.path}</span>
              <span className="bcs-folder-item-tag">
                {item.isEmpty ? bi("空目录", "Empty") : bi("作为父目录", "Parent folder")}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
