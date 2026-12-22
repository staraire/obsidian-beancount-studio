import React, { useMemo, useState } from "react";

interface TagLinkInputProps {
  prefix: "#" | "^";
  values: string[];
  suggestions: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
}

function cleanToken(raw: string, prefix: "#" | "^"): string {
  const re = prefix === "#" ? /^#+/ : /^\^+/;
  return raw.trim().replace(re, "").replace(/\s+/g, "-");
}

export const TagLinkInput: React.FC<TagLinkInputProps> = ({
  prefix,
  values,
  suggestions,
  onChange,
  placeholder,
}) => {
  const [input, setInput] = useState("");
  const [open, setOpen] = useState(false);

  const addToken = (raw: string) => {
    const token = cleanToken(raw, prefix);
    if (!token) return;
    if (!values.includes(token)) {
      onChange([...values, token]);
    }
    setInput("");
  };

  const removeToken = (token: string) => {
    onChange(values.filter((v) => v !== token));
  };

  const filteredSuggestions = useMemo(() => {
    const q = cleanToken(input, prefix).toLowerCase();
    return suggestions
      .filter((s) => !values.includes(s))
      .filter((s) => !q || s.toLowerCase().includes(q))
      .slice(0, 12);
  }, [input, prefix, suggestions, values]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === "," || e.key === " ") {
      e.preventDefault();
      addToken(input);
    } else if (e.key === "Backspace" && !input && values.length > 0) {
      onChange(values.slice(0, -1));
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className="bcs-chip-input-wrap">
      <div className="bcs-chip-input">
        {values.map((v) => (
          <span key={v} className="bcs-chip bcs-chip-removable">
            {prefix}
            {v}
            <button
              type="button"
              className="bcs-chip-x"
              onClick={() => removeToken(v)}
            >
              ×
            </button>
          </span>
        ))}
        <input
          type="text"
          className="bcs-chip-text"
          value={input}
          placeholder={values.length === 0 ? placeholder : ""}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            setOpen(false);
            if (input.trim()) addToken(input);
          }}
          onChange={(e) => {
            setInput(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
        />
      </div>
      {open && filteredSuggestions.length > 0 && (
        <div className="bcs-combobox-dropdown">
          {filteredSuggestions.map((s) => (
            <div
              key={s}
              className="bcs-combobox-item"
              onMouseDown={(e) => {
                e.preventDefault();
                addToken(s);
              }}
            >
              <span>
                {prefix}
                {s}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
