// The banner (unit d2, docs/build/phase6/unit-d-status.md; design/system.md "Banner"): a three-row hexagon mark with the gradient edge and a bold Q, the wordmark
// `qbit-shell` with the gradient across its ten cells, the version and the tagline in --muted. It is the idle screen's one accent. The mark is drawn from
// `╱ ╲ ▔ ▁ ▕ ▏`; nothing is ported (the plan's port table has no source for it). Under 60 columns of room the tagline takes two rows and the version its own.
import { t } from "../i18n/t.ts";
import { cut, type Look } from "./status-bar.ts";
import { gradient, style } from "./style.ts";

/** One run of the mark: the gradient across `at` of its range when `strong`, else the quiet --muted (another element owns the accent). */
const edge = (text: string, at: [number, number], strong: boolean, look: Look): string => (strong ? gradient(text, { ...look, at }) : style("muted", text, look));
const MARK = (strong: boolean, look: Look): [string, string, string] => [
  ` ${edge("╱▔▔▔▔╲", [1 / 7, 6 / 7], strong, look)} `,
  `${edge("▕", [6 / 23, 6 / 23], strong, look)}  ${style("text", "Q", { ...look, bold: true })}   ${edge("▏", [17 / 23, 17 / 23], strong, look)}`,
  ` ${edge("╲▁▁▁▁╱", [1 / 7, 6 / 7], strong, look)} `,
];

/** The banner's rows for `room` cells (no margin; the caller indents). `version` is null when the shell's package.json could not be read: no version is shown, none is invented. */
export function bannerLines(room: number, version: string | null, look: Look, strong: boolean): string[] {
  const m = MARK(strong, look), word = strong ? gradient("qbit-shell", { ...look, bold: true }) : style("text", "qbit-shell", { ...look, bold: true });
  const muted = (text: string): string => style("muted", text, look), v = version ? muted(`v${version}`) : "";
  if (room < 60) return [m[0], `${m[1]} ${word}`, `${m[2]}${v ? ` ${v}` : ""}`, `  ${muted(cut(t("tagline.phone1"), room - 2))}`, `  ${muted(cut(t("tagline.phone2"), room - 2))}`];
  return [m[0], `${m[1]}   ${word}${v ? `  ${v}` : ""}`, `${m[2]}   ${muted(cut(t("tagline"), room - 11))}`];
}
