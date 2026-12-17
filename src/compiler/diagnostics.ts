export type Severity = 'error' | 'warning';

/** One problem found while compiling a story, tied to a place in a source file. */
export interface Diagnostic {
  readonly severity: Severity;
  /** Rule that produced it, e.g. `unknown-target`. Stable; tests match on it. */
  readonly code: string;
  readonly file: string;
  /** 1-based line in `file`; 0 when the problem belongs to the file as a whole. */
  readonly line: number;
  readonly message: string;
}

export function formatDiagnostic(diagnostic: Diagnostic): string {
  const place = diagnostic.line > 0 ? `${diagnostic.file}:${diagnostic.line}` : diagnostic.file;
  return `${place}: ${diagnostic.severity}: ${diagnostic.message} [${diagnostic.code}]`;
}

/** Collects diagnostics for one compile run. */
export class Diagnostics {
  readonly #items: Diagnostic[] = [];

  error(code: string, file: string, line: number, message: string): void {
    this.#items.push({ severity: 'error', code, file, line, message });
  }

  warning(code: string, file: string, line: number, message: string): void {
    this.#items.push({ severity: 'warning', code, file, line, message });
  }

  add(diagnostics: readonly Diagnostic[]): void {
    this.#items.push(...diagnostics);
  }

  /** Sorted by file, then line, errors before warnings on the same line. */
  list(): Diagnostic[] {
    return [...this.#items].sort(
      (a, b) =>
        a.file.localeCompare(b.file) || a.line - b.line || a.severity.localeCompare(b.severity) || a.code.localeCompare(b.code),
    );
  }

  get errorCount(): number {
    return this.#items.filter((item) => item.severity === 'error').length;
  }
}
