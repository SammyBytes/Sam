/** Line-oriented output buffer used by the formatter. */
export class Writer {
  private lines: string[] = [];
  private current = "";
  private level = 0;

  /** Increases the indentation used when a line starts. */
  indent(): void {
    this.level += 1;
  }

  /** Decreases the indentation used when a line starts. */
  dedent(): void {
    if (this.level > 0) this.level -= 1;
  }

  /** Whether the current line already contains non-whitespace text. */
  hasContent(): boolean {
    return this.current.trim().length > 0;
  }

  /** Appends text, prefixing the current indentation when starting a line. */
  write(text: string): void {
    if (text.length === 0) return;
    if (this.current.length === 0) this.current = "  ".repeat(this.level);
    this.current += text;
  }

  /** Ensures exactly one space separates the current line from more text. */
  space(): void {
    if (this.current.length > 0 && !this.current.endsWith(" ")) {
      this.current += " ";
    }
  }

  /** Ends the current line, dropping trailing whitespace. */
  newline(): void {
    if (this.current.length === 0) return;
    this.lines.push(this.current.replace(/[ \t]+$/, ""));
    this.current = "";
  }

  /** Ends the current line and leaves one empty line after it. */
  blankLine(): void {
    this.newline();
    if (this.lines.length > 0 && this.lines[this.lines.length - 1] !== "") {
      this.lines.push("");
    }
  }

  /** Returns the formatted document with a trailing newline. */
  finish(): string {
    this.newline();
    while (this.lines.length > 0 && this.lines[this.lines.length - 1] === "") {
      this.lines.pop();
    }

    return this.lines.length === 0 ? "" : `${this.lines.join("\n")}\n`;
  }
}
