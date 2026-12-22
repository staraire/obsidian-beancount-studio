import type { Extension } from "@codemirror/state";
import { lintGutter, linter, type Diagnostic } from "@codemirror/lint";
import type { AccountInfo } from "../types";
import { lintBeancountDocument, type BeanDiagnostic } from "./beancountLintCore";

export { lintBeancountDocument, type BeanDiagnostic } from "./beancountLintCore";

export function createBeancountLinter(
  getAccounts: () => Map<string, AccountInfo> | undefined,
  onDiagnostics?: (diags: BeanDiagnostic[]) => void
): Extension {
  const ext = linter(
    (view): Diagnostic[] => {
      const text = view.state.doc.toString();
      const rawDiags = lintBeancountDocument(text, getAccounts());
      onDiagnostics?.(rawDiags);

      const doc = view.state.doc;
      return rawDiags
        .filter((d) => d.line >= 1 && d.line <= doc.lines)
        .map((d) => {
          const line = doc.line(d.line);
          const from = Math.min(line.from + d.fromCol, line.to);
          const to = Math.min(Math.max(line.from + d.toCol, from), line.to);
          return {
            from,
            to,
            severity: d.severity,
            message: d.message,
          };
        });
    },
    { delay: 350 }
  );

  return [ext, lintGutter()];
}
