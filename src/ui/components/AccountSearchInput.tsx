import React, { useMemo, useState } from "react";
import type { AccountInfo } from "../../types";
import { bi } from "../../i18n";

interface AccountSearchInputProps {
  value: string;
  onChange: (account: string) => void;
  accounts: AccountInfo[];
  accountAliases: Record<string, string>;
  placeholder?: string;
  allowClosed?: boolean;
  disabled?: boolean;
  className?: string;
}

function getLabel(acc: AccountInfo, aliases: Record<string, string>): string {
  return aliases[acc.name] || acc.displayName || acc.name;
}

export const AccountSearchInput: React.FC<AccountSearchInputProps> = ({
  value,
  onChange,
  accounts,
  accountAliases,
  placeholder = bi("搜索账户名或路径…", "Search account name or path…"),
  allowClosed = false,
  disabled = false,
  className = "",
}) => {
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  React.useEffect(() => {
    setQuery(value);
  }, [value]);

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = accounts.filter((a) => {
      if (!allowClosed && a.closeDate && a.name !== value) return false;
      if (!q) return true;
      const label = getLabel(a, accountAliases).toLowerCase();
      return a.name.toLowerCase().includes(q) || label.includes(q);
    });
    return list.slice(0, 40);
  }, [accounts, accountAliases, query, allowClosed, value]);

  const selectAccount = (accountName: string) => {
    setQuery(accountName);
    onChange(accountName);
    setOpen(false);
    setActiveIndex(0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      setOpen(true);
      return;
    }
    if (!open) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(candidates.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && candidates[activeIndex]) {
      e.preventDefault();
      selectAccount(candidates[activeIndex].name);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className={`bcs-combobox ${className}`}>
      <input
        type="text"
        className="bcs-input bcs-combobox-input"
        value={query}
        placeholder={placeholder}
        disabled={disabled}
        onFocus={() => {
          if (disabled) return;
          setOpen(true);
          setActiveIndex(0);
        }}
        onBlur={() => {
          setOpen(false);
          if (query.trim() !== value) {
            onChange(query.trim());
          }
        }}
        onChange={(e) => {
          const next = e.target.value;
          setQuery(next);
          onChange(next);
          setOpen(true);
          setActiveIndex(0);
        }}
        onKeyDown={handleKeyDown}
      />
      {open && candidates.length > 0 && (
        <div className="bcs-combobox-dropdown">
          {candidates.map((acc, idx) => {
            const label = getLabel(acc, accountAliases);
            return (
              <div
                key={acc.name}
                className={`bcs-combobox-item ${
                  idx === activeIndex ? "active" : ""
                }`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  selectAccount(acc.name);
                }}
                onMouseEnter={() => setActiveIndex(idx)}
              >
                <span className="bcs-combobox-label">
                  {label}
                  {acc.closeDate && (
                    <span className="bcs-badge bcs-badge-muted">{bi("已停用", "Closed")}</span>
                  )}
                </span>
                <span className="bcs-combobox-path">{acc.name}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
