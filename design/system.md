# qbit-shell terminal design system

Status: **proposed**, derived from the qbitdev tokens for a terminal. Written 2026-11-28 for spec P2/S6 of `qbit-ai/odd/tasks/product-parity.md` (decisions D45, D48, D49). The owner approves it; nothing here is final until then.

Sources read (read-only): `D:/Proyectos/Propios/qbitdev-brand/brand.md`, `qbitdev-brand/tokens.json`, `qbitdev-brand/logo/qbitdev-mark.svg`, `qbitdev-brand/mascot/README.md`, `qbitdev/design/system.md`. Reference for scope only, not for look: gentle-shell's README "Your workspace", "Customize", "Control" and `docs/gentle-shell.md` (MIT). No name, color, glyph set or asset was copied from it.

How to read the **Origin** column: `brand` = a value found in the brand sources; `derived` = computed from brand values for the terminal (blend, darker step for contrast); `proposed` = a role the brand does not define and the owner must accept (warning and error colors).

The terminal has no pixels, fonts or radii. The medium is a grid of cells; every value below is a foreground color, a background color, bold, italic, underline, or one Unicode character. The artboards in `design/tui/` use only these.

## Color, dark (default)

Truecolor first. The 256 column is the fallback when `COLORTERM` is not `truecolor`; the choice was checked for contrast, not only for nearest hue.

| Token | Value | 256 | Usage | Origin | Source |
|---|---|---|---|---|---|
| `--bg` | `#04070D` | 232 | Canvas: transcript, input | brand | qbitdev-brand/tokens.json `color.bg` |
| `--panel` | `#0B121B` | 234 | Rail, band, drawer: a second neutral that groups live data | brand | tokens.json `color.panel` |
| `--raised` | `#101B28` | 235 | Status bar, selected row, key chips | brand | qbitdev-brand/mascot/svg/qbitdev-bot-pide-ok-dark.svg gradient `bp` stop |
| `--line` | `#16222F` | 238 | Rules and card edges that carry no meaning | brand | tokens.json `color.line` |
| `--track` | `#2A3A4D` | 240 | Empty part of a gauge, unfilled progress | derived | blend of `--line` and `--muted` |
| `--text` | `#E8F2FF` | 255 | Primary text, values, the one thing that matters (bold) | brand | tokens.json `color.text` |
| `--muted` | `#8DA2B8` | 109 | Labels, paths, metadata, placeholders | brand | tokens.json `color.textMuted` |
| `--accent` | `#35E0FF` | 81 | The one accent: action, selection, live state, the card that needs you | brand | tokens.json `color.cyan` |
| `--info` | `#2D7FFF` | 33 | Gradient start; info notices. Not used on `--raised` in 256 mode | brand | tokens.json `color.blue` |
| `--ok` | `#3DFF8B` | 84 | Done, success, and the `//` marker of section labels. Never bold | brand | tokens.json `color.green`; brand.md "labels mono, //" |
| `--warn` | `#FFC857` | 221 | Non-default permission mode, no model, risky notices | proposed | none (brand has no warning color) |
| `--err` | `#FF6B6B` | 203 | Failures, stopped runs | proposed | none (brand has no error color) |

Brand `teal #1FB6C9` and `white #FFFFFF` are not used: teal is "rarely used" in the brand and white duplicates `--text`.

## Color, light

Opt-in. Brand rule: no glow, a plain blue emphasis, and the light cyan and green do not reach 3:1 on white, so they are lines only. In text, `--accent` becomes a darker blue and `--ok` a darker green.

| Token | Value | 256 | Usage | Origin | Source |
|---|---|---|---|---|---|
| `--bg` | `#F4F8FC` | 255 | Canvas | brand | tokens.json `light.bg` |
| `--panel` | `#E9F0F7` | 254 | Rail, band, drawer | brand | qbitdev/design/system.md `--qb-bg-alt` (light) |
| `--raised` | `#FFFFFF` | 231 | Status bar, selected row, key chips | brand | tokens.json `light.panel` |
| `--line` | `#D6E0EA` | 252 | Rules, card edges without meaning | brand | tokens.json `light.line` |
| `--track` | `#B8C6D4` | 250 | Empty part of a gauge | derived | blend of `--line` and `--muted` |
| `--text` | `#0B1521` | 233 | Primary text | brand | tokens.json `light.text` |
| `--muted` | `#4F6275` | 60 | Labels, paths, metadata | brand | tokens.json `light.textMuted` |
| `--accent` | `#1A62D1` | 26 | The one accent (text and fills) | derived | brand light blue `#1F6FEB` (4.34:1 on `--bg`, short of 4.5) one step darker |
| `--info` | `#1A62D1` | 26 | Info notices; same as accent in light | derived | as above |
| `--ok` | `#0B7A45` | 22 | Done, success, `//` marker | derived | brand light green `#17B36A` (2.56:1) darkened |
| `--warn` | `#8A5A00` | 94 | Warnings | proposed | none |
| `--err` | `#C62828` | 124 | Failures | proposed | none |

Lines and gradients in light may still use the brand light cyan `#0FA6C7` and green `#17B36A` because they carry no information on their own.

## Gradient

| Token | Value | Usage | Source |
|---|---|---|---|
| `--gradient` | `#2D7FFF` → `#35E0FF` → `#3DFF8B`, always in this order | The one accent element of a screen (wordmark, live rule, progress fill) | qbitdev-brand/brand.md |
| `--gradient-steps` | 24 | Interpolated per cell, left to right, in truecolor | derived |
| `--gradient-256` | `33` → `81` → `84` | 256-color fallback: three bands, no interpolation | derived |
| `--gradient-16` | `cyan` | 16-color fallback: bright cyan, no gradient | derived |
| `--gradient-light` | `#1A62D1` → `#0A6F8A` → `#0B7A45` | Light theme text-safe stops (all 4.5:1 or more on `--bg`) | derived |

The brand's diagonal 135° becomes horizontal: a cell has no diagonal. The gradient never carries information alone; the number or word beside it does.

## The one accent per screen

The web rule is "one element with a strong glow per screen". A terminal cannot glow, so the rule becomes:

- Exactly **one** element per screen is in the strong accent: the gradient (text or `━` line), or `--accent` bold on a card edge. It is whatever the user should look at first: the wordmark when idle, the live rule or progress bar while the agent works, the approval card when the agent waits, nothing when it failed (red is a state, not the accent).
- Everything else may use `--accent` **plain** (not bold, no gradient) for keys, the input prompt, the spinner glyph and selection marks. Plain accent is small and never a block.
- Never put the gradient on text under 4 cells wide or on body text.

## Contrast

Measured with the WCAG 2.x formula on the exact values above.

| Pair | Dark | Light | Minimum |
|---|---|---|---|
| `--text` on `--bg` / `--panel` / `--raised` | 17.8 / 16.6 / 15.4 | 17.2 / 16.0 / 18.4 | 4.5 |
| `--muted` on `--bg` / `--panel` / `--raised` | 7.7 / 7.2 / 6.6 | 5.9 / 5.5 / 6.3 | 4.5 |
| `--accent` on `--bg` / `--panel` / `--raised` | 12.7 / 11.9 / 11.0 | 5.3 / 4.9 / 5.7 | 4.5 |
| `--ok` on `--bg` / `--panel` / `--raised` | 15.2 / 14.2 / 13.1 | 5.1 / 4.7 / 5.4 | 4.5 |
| `--warn` on `--bg` / `--panel` / `--raised` | 13.1 / 12.2 / 11.3 | 5.6 / 5.2 / 5.9 | 4.5 |
| `--err` on `--bg` / `--panel` / `--raised` | 7.3 / 6.8 / 6.3 | 5.3 / 4.9 / 5.6 | 4.5 |
| `--info` on `--bg` / `--panel` | 5.4 / 5.0 | 5.3 / 4.9 | 4.5 (decoration and notices only on `--raised`: 4.6 dark) |
| `--bg` text on `--accent` fill (primary key chip) | 12.7 | white-ish `--bg` on 5.3 | 4.5 |
| 256-color picks, all text roles on their panels | 4.8 or more (`--info` 33 on 236 is 3.7, so it is never placed there) | 4.5 or more | 4.5 |
| `--line` / `--track` against surfaces | 1.2 to 1.7 | 1.2 to 1.7 | none: decoration only |

Rules that follow:

1. Informational text is 4.5:1 or more. Text in `--line` or `--track` does not exist.
2. `--line` and `--track` are decoration. A border that carries meaning (the card that needs you, an error) uses a state color, not `--line`.
3. Never encode state by color alone: every state color is paired with a glyph and a word (`◆ waiting for your OK`, `✗ stopped`).
4. Never put `--muted` text on a colored fill. Text on `--accent` is `--bg`, bold.
5. In `NO_COLOR` mode the same glyphs and words still say the state; bold and underline replace color.

## Typography

| Role | Terminal expression | Used for |
|---|---|---|
| Title | `--text`, bold | The thing that matters in a block: the command to approve, the current task |
| Body | `--text`, regular | Agent prose, values |
| Label | `--muted`, regular | Field names, paths, timestamps, hints, placeholders |
| Section marker | `// ` in `--ok` + name in `--muted` bold | Headers of rail and band sections (`// tasks`) |
| Code, path, command | `--text` regular; the directory part may fall to `--muted` | Anything the user could copy |

- The typeface is the user's terminal font. The brand's mono is **JetBrains Mono** (400/500, OFL); it is the recommended one, with Cascadia Mono and Consolas as acceptable fallbacks. Outfit and Inter are not used: the terminal cannot change family or size.
- Hierarchy is made with weight (two: regular and bold), color role (text, muted, state) and alignment in columns, never with size, ALL CAPS body text, letter spacing or blank rows.
- Italic only for placeholders that are not typed text; underline only for links and as the `NO_COLOR` fallback of selection.
- The wordmark is `qbit-shell` in lowercase with the gradient across the ten cells. Brand voice words (`with your OK`, `a tu medida`) appear only in the banner tagline.
- Language: UI strings are English by default; a Spanish (voseo) string table is an owner decision.

## Spacing and layout (in cells)

| Token | Value | Usage |
|---|---|---|
| `--pad` | 2 columns (1 below 60 columns) | Left and right inset of the transcript and of the input |
| `--gap` | 1 blank row between groups, none inside a group | Rhythm: tight inside, one gap between |
| `--rail-width` | 40 columns | Right rail (direction 01) |
| `--measure` | 100 columns | Reading width of a centered column (directions 02 and 03) |
| `--card-max` | 96 columns | Widest notice card |
| `--bp-wide` | 140 columns | At or above: rails and side panels are allowed |
| `--bp-narrow` | 100 columns | Below: no side panel; live facts fold into one summary row |
| `--bp-phone` | 60 columns | Below: shorter labels, no bit0 sprite (the name stays) |
| `--chrome-rows` | 3 | Rule row, input row, status row. Everything else is content |

Truncate with `…`, never wrap, in fixed regions (rail, band, status). Wrap only prose and card bodies. No line may exceed its region: an overflowing line is a bug.

## Glyphs

One geometric family. Each role has one glyph everywhere; emoji and double-width characters are not used in chrome (they break the grid).

| Role | Glyph | Color |
|---|---|---|
| Done | `✓` | `--ok` |
| Running, live | `◐` | `--accent` |
| Pending, queued | `○` | `--muted` |
| Needs you (waiting for OK) | `◆` | `--accent` |
| Failed, stopped | `✗` | `--err` |
| Warning | `!` | `--warn` |
| Prompt, input | `›` | `--accent` bold when live, `--muted` when blocked |
| Selected row | `▸` | `--accent` bold |
| Brand mark in chrome | `⬢` | `--muted` |
| Separators | `│` between segments, `·` inside a segment | `--line`, `--muted` |
| Gauge | `━` filled, `─` empty | `--text`, `--track` |
| Live rule / progress | `━` | gradient |
| File change | `M` modified, `A` added, `+n` green, `−n` red | `--warn` bold, `--ok` bold |
| Ellipsis | `…` | as the cut text |

Box characters: rounded corners `╭ ╮ ╰ ╯` with `─ │` for **notice cards** only (an interactive or single-notice region); plain `─` rules separate panes; no frames inside frames, no card per tiny fact. The brand mark in the banner is built from `╱ ╲ ▔ ▁ ▕ ▏`.

## Components

- **Banner** (idle and no-model only). A 3-row hexagon mark with the gradient edge and a bold `Q`, the wordmark `qbit-shell` with the gradient, version and tagline in `--muted`. It is the screen's accent. It is never shown once a session has content.
- **bit0** (mascot). The same hexagon head, in `--accent`, two bold eyes and a `--ok` antenna node, 4 rows by 8 columns. It appears **only** in the card where the agent asks for the user's OK, at most once per screen, always next to the words `bit0 asks`. Below 60 columns the sprite is dropped and the name stays. The 3D renders in `qbitdev-brand/mascot` are not used in the terminal.
- **Rule row.** One row above the input: state label on the left (glyph + word), hints or the summary on the right. A gradient `━` rule while the agent is live; a plain `─` rule otherwise.
- **Status bar.** One row, `--raised` surface, fixed at the bottom. Left: place (branch, and only a non-default permission mode, in `--warn` bold). Right, most volatile last: model and effort, context gauge, session cost. A fact shown here is not repeated elsewhere on the screen.
- **Section header.** `// name` left, count or total right, one row. Collapsible; empty sections show a muted `none` or `clean`.
- **Tool row.** `glyph  verb  target ........ result`, verb in `--muted`, result right-aligned.
- **Notice card.** Rounded box, title in the kind color, optional right label in `--muted`, body, one row of key chips. Kinds: info (`--accent`), ok (`--ok`), warn (`--warn`), err (`--err`), ask (`--accent`, bold edge, with bit0). Max 96 columns.
- **Key chip.** `' y '` on `--raised` in `--accent` followed by its label in `--muted`. The primary action is a filled chip: `--bg` bold on `--accent`, label bold. One primary per card.
- **Gauge.** `━━━───── 38%`: fill in `--text`, track in `--track`, the number always beside it.

## Motion

No decorative motion. The only moving element is the `◐` glyph of live work, which may step through `◐ ◓ ◑ ◒` at 4 frames per second while something is running, and is static when `QBIT_REDUCE_MOTION` or `prefers-reduced-motion` (in the browser artboards) is set. No typing effects, no springs, no pulses (brand: `forbidden` list in tokens.json). The brand's 14 px enter motion has no terminal equivalent.

## Fallbacks and modes

| Mode | Behavior |
|---|---|
| Truecolor | Values as listed |
| 256-color | The 256 column; gradient in three bands |
| 16-color | Roles map to the terminal's own palette: accent = bright cyan, ok = green, warn = yellow, err = red, muted = bright black, panels become a rule instead of a tint |
| `NO_COLOR` | No color; bold for the title role, underline for selection, glyphs and words carry every state |
| Light | `data-theme=light` values; follows the terminal background when it can be detected, otherwise the user's setting |
| Transparent chrome | `--panel` and `--raised` may be left unpainted so a terminal background image shows; separators then become rules |

## Self-check for every artboard

1. Every color is one of the tokens above; every glyph is in the table.
2. Exactly one strong accent element per screen.
3. bit0 appears only in a card that asks for the user's OK, once.
4. No fact is shown twice on one screen.
5. No line exceeds its region at 150, 80 and 44 columns.
6. Each state has a glyph and a word, not color alone.
