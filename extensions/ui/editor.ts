// The editor shell (unit d1, docs/build/phase6/unit-d-status.md): Pi's own editor with its top border replaced by the rule row, its bottom border
// removed, a `›` prompt, and the per-state placeholder drawn over the empty first row (never as editor text, so getText() stays empty). The border
// hooks `renderTopBorder` and `renderBottomBorder` mark where the borders are; if a Pi render does not call them (guard G4) the editor says so once
// and passes Pi's lines through untouched, and the chrome falls back to the rule row as a widget. Later units (history i1, Vim i2) register in the one
// hook list: `onKey` in registration order, stopping at the first that consumes the key; `decorate` over the finished lines.
import { CustomEditor } from "@earendil-works/pi-coding-agent";
import { CURSOR_MARKER, renderFakeCursor, type TUI } from "@earendil-works/pi-tui";
import type { InputLayout } from "./rule-row.ts";

const TOP = "\u0000qbit-top", BOTTOM = "\u0000qbit-bottom";
export interface Hook { onKey?(data: string, editor: QbitEditor): boolean; decorate?(lines: string[]): string[] }
export interface EditorView { rule(width: number): string; layout(width: number): InputLayout }
type Theme = ConstructorParameters<typeof CustomEditor>[1];
type Keys = ConstructorParameters<typeof CustomEditor>[2];

export class QbitEditor extends CustomEditor {
  private view: EditorView;
  private onDrift?: () => void;
  private drifted = false;
  private hooks: Hook[] = [];

  constructor(tui: TUI, theme: Theme, keybindings: Keys, view: EditorView, onDrift?: () => void) {
    super(tui, theme, keybindings);
    this.view = view;
    this.onDrift = onDrift;
  }

  addHook(hook: Hook): void { this.hooks.push(hook); }

  handleInput(data: string): void {
    for (const hook of this.hooks) if (hook.onKey?.(data, this)) return;
    super.handleInput(data);
  }

  protected renderTopBorder(width: number, hiddenLineCount: number): string { return this.drifted ? super.renderTopBorder(width, hiddenLineCount) : TOP; }
  protected renderBottomBorder(width: number, hiddenLineCount: number): string { return this.drifted ? super.renderBottomBorder(width, hiddenLineCount) : BOTTOM; }

  render(width: number): string[] {
    if (this.drifted) return super.render(width);
    const layout = this.view.layout(width), inner = Math.max(1, width - layout.cells - layout.tailCells);
    const raw = super.render(inner), bottom = raw.indexOf(BOTTOM);
    if (raw[0] !== TOP || bottom < 2) {
      this.drifted = true; // guard G4: Pi no longer renders borders where 1.6.0 does
      this.onDrift?.();
      return super.render(width);
    }
    const rows = [...raw.slice(1, bottom), ...raw.slice(bottom + 1)].map((line, n) => `${n === 0 ? layout.prefix : layout.blank}${line}${layout.tail}`);
    if (this.getText() === "" && bottom === 2) rows[0] = layout.prefix + this.placeholder(raw[1], layout, inner) + layout.tail;
    let lines = [this.view.rule(width), ...rows];
    for (const hook of this.hooks) if (hook.decorate) lines = hook.decorate(lines);
    return lines;
  }

  /** The hint over the empty first row: the cursor sits on its first character, as Pi's does on a space. */
  private placeholder(line: string, layout: InputLayout, inner: number): string {
    const chars = [...layout.placeholder].slice(0, inner), first = chars.shift() ?? " ";
    return (line.includes(CURSOR_MARKER) ? CURSOR_MARKER : "") + layout.dim(renderFakeCursor(first) + chars.join("")) + " ".repeat(Math.max(0, inner - 1 - chars.length));
  }
}
