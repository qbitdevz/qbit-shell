// The layout host (unit b1, docs/build/phase6/unit-b-rail.md; decisions S7.2, guard G1 of 00-plan.md section 4). Pi's fullscreen root is
// VStack[ transcript ScrollView, dock VStack ] (chat-viewport.js). With 140 columns or more and the rail on, the host reads that root from the TUI's private
// `layoutRoot` field, takes its two entries, and installs VStack[ HStack[ transcript, rail ], dock ] with the public `setLayoutRoot`: the transcript keeps the
// width left over, the rail takes 40 cells, the dock (rule, input and status rows) stays full width, and the original entries keep their own sizing and mouse
// handling. Anything else (another Pi, another shape, regular mode, a thrown error) leaves or restores Pi's root; a shape or version failure is final for
// the session and says why, and the fold row and the panel serve at every width. The technique (check the TUI's mode, columns and root identity on every render, and
// install a stack that holds a fixed-width rail entry beside the scroll view) is adapted from gentle-shell's lib/shell-sidebar-layout.ts, read in part (MIT, see
// THIRD_PARTY_NOTICES.md); the code is written new and nothing is pasted. Its dock rewrapping, banner and header placements are not used.
import { VERSION } from "@earendil-works/pi-coding-agent";
import { HStack, VStack, type Component } from "@earendil-works/pi-tui";
import { RAIL_WIDTH } from "./rail.ts";

export const PINNED_PI = "1.6.0";
export const RAIL_COLUMNS = 140;
/** `Symbol.for("@earendil-works/pi-tui/layout-node")`: a global symbol, so it is the same one Pi's components use. */
export const LAYOUT_NODE = Symbol.for("@earendil-works/pi-tui/layout-node");

type Node = { type: string; entries: readonly { component: Component; basis?: number | "auto"; grow?: number; shrink?: number; minSize?: number }[] };
const nodeOf = (c: unknown): Node | undefined => { const f = (c as Record<symbol, unknown> | null | undefined)?.[LAYOUT_NODE]; return typeof f === "function" ? (f.call(c) as Node | undefined) : undefined; };

/** The parts of Pi's TUI the host touches: `layoutRoot` is TypeScript-private in Pi 1.6.0 and is read by name. */
export interface HostTui { mode: string; terminal: { columns: number; rows: number }; layoutRoot?: unknown; setLayoutRoot?(root: unknown): void; requestRender?(): void }
export type HostStatus = { state: "on" } | { state: "off"; reason: "setting" | "mode" | "columns" } | { state: "unavailable"; reason: string };

/** Guard G1: the root has the shape the host re-hosts. Returns the reason it does not, or the two entries. */
function shapeOf(root: unknown): { error: string } | { scroll: Node["entries"][number]; dock: Node["entries"][number] } {
  const top = nodeOf(root);
  if (!top) return { error: "the layout root has no layout node" };
  if (top.type !== "vstack" || top.entries.length !== 2) return { error: "the layout root does not have two entries in a vertical stack" };
  const [scroll, dock] = top.entries;
  if (nodeOf(scroll.component)?.type !== "scroll") return { error: "the first entry is not a scroll view" };
  if (nodeOf(dock.component)?.type !== "vstack") return { error: "the second entry (the dock) is not a vertical stack" };
  return { scroll, dock };
}

export function createRailHost({ rail, piVersion = VERSION, onChange = () => {} }: { rail: Component; piVersion?: string; onChange?: (mounted: boolean) => void }) {
  let ours: Component | undefined, original: unknown, mounted = false, failed: string | undefined, status: HostStatus = { state: "off", reason: "setting" };
  const set = (m: boolean): void => { if (m !== mounted) { mounted = m; onChange(m); } };
  const fail = (reason: string): void => { failed = reason; status = { state: "unavailable", reason }; set(false); };

  function unmount(tui: HostTui): void {
    if (tui.layoutRoot === ours && ours) { try { tui.setLayoutRoot?.(original); } catch { /* the original is the best we can offer */ } }
    ours = undefined; set(false);
  }

  /** Called at session start and on every render: mount when the rail is wanted and fits, restore Pi's root when it is not. */
  function sync(tui: HostTui, enabled: boolean): void {
    if (failed) return;
    try {
      const wanted = enabled && tui.mode === "fullscreen" && tui.terminal.columns >= RAIL_COLUMNS;
      if (!wanted) {
        if (ours) unmount(tui);
        set(false);
        status = { state: "off", reason: !enabled ? "setting" : tui.mode !== "fullscreen" ? "mode" : "columns" };
        return;
      }
      if (ours && tui.layoutRoot === ours) { status = { state: "on" }; return; } // still ours: nothing to do, the whole check is two comparisons
      if (piVersion !== PINNED_PI) return fail(`Pi ${piVersion} is not the pinned ${PINNED_PI}`);
      if (typeof tui.setLayoutRoot !== "function") return fail("the TUI has no setLayoutRoot");
      const root = tui.layoutRoot, shape = shapeOf(root);
      if ("error" in shape) return fail(shape.error);
      // Pi's own root (first mount, or put back by a switch between regular and fullscreen): build ours from the entries it has now
      original = root;
      const region = { component: new HStack([{ ...shape.scroll }, { component: rail, basis: RAIL_WIDTH, grow: 0, shrink: 0, minSize: RAIL_WIDTH }]), basis: shape.scroll.basis, grow: shape.scroll.grow, shrink: shape.scroll.shrink, minSize: shape.scroll.minSize };
      ours = new VStack([region as never, { ...shape.dock } as never]);
      tui.setLayoutRoot(ours);
      status = { state: "on" };
      set(true);
    } catch (error) {
      const had = ours;
      try { if (had) tui.setLayoutRoot?.(original); } catch { /* nothing more to do */ } // setting the root Pi already has is a no-op
      ours = undefined;
      fail((error as Error)?.message ?? String(error));
    }
  }
  return { sync, status: (): HostStatus => status, mounted: () => mounted, ours: () => ours };
}
