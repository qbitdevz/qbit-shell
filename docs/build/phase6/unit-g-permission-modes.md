# Unit g: permission modes Normal, Auto and YOLO

Part of `00-plan.md`. Spec chain: P3 ("permission modes"); D45 ("permission modes (Normal, Auto, YOLO)"); the brand promise "agents that ask for your OK" (`design/tui/task-analysis.md`); the instruction of this phase that **destructive actions still ask in every mode**.
Builds on c (the card) and f1 (the command and the palette). Port: gentle-shell `lib/permission-mode-policy.ts` (policy file, schema marker, atomic write), `lib/yolo-session-policy.ts` (the mode state machine), `lib/auto-permission-answers.ts` and `lib/auto-permission-memory.ts` (session memory of answers), read for reference `lib/destructive-command-guard.ts`
and `lib/execution-surface-guard.ts` (what not to duplicate). **Not taken**: `lib/auto-permission-classifier.ts` and `-runtime.ts` (a model judges each action with extra paid calls, S7.9), "SUPER-YOLO", and every system-prompt addition (the model is never told the mode; the harness enforces it).

## Rule

1. **Three modes, one default.** Normal (default): the shell asks before anything that is not read-only. Auto: fixed rules let read-only calls, project-local edits and a short list of local dev commands through; the rest asks. YOLO: the shell asks for nothing except the backstop. Pi itself has no permission system, so the modes are the shell's, applied in a `tool_call` handler.
2. **Destructive actions ask in every mode.** Three layers, none turned off by a mode: qbit-ai's guards (R44 and the others) keep asking exactly as before, because the shell never answers a guard's question for the user; the shell's own backstop (below) asks even in YOLO; and a call the user already confirmed in a guard is not asked a second time by the shell in the same call.
3. **The mode is the user's, never the model's.** Changing it is a command or a palette entry; no tool exists for it; nothing the model writes can change it. The model is not told which mode is active (zero model-facing bytes).
4. **YOLO is for one session.** It is never written to the settings file and never restored: a start with `permissionMode: yolo` in the file (edited by hand) falls back to Normal with one notice. Entering YOLO needs an explicit `y` in a card that says what it removes. Normal and Auto may be saved as the default.
5. **No UI, no extra asks.** With `ctx.hasUI` false (print and JSON modes) the shell's mode layer is inactive and qbit-ai's guards are what they were (a guard that cannot ask blocks, `blocked-no-ui`). The scripted end-to-end test of Phase 1 keeps passing unchanged.
6. **The rules are not a sandbox.** The shell recognizes common executable forms; anything it does not recognize counts as "not known to be safe" and asks (Normal and Auto) or runs (YOLO). This is stated in `/qbit:mode` output and in the README.
7. A mode ask is shown by the card (unit c) with the label `Normal mode asks before {what}` (or `Auto mode asks before {what}`), and its `s` chip only when the call class is rememberable (below).

## Trigger

- `tool_call` for every call of the primary session, in the shell's handler, which runs after qbit-ai's handlers (the launcher passes qbit-ai's package first, unit a2). A call blocked by a qbit-ai guard never reaches it.
- `/qbit:mode [normal|auto|yolo]` and its palette entry; `session_start` (read the default, drop a stored YOLO); `session_shutdown` (forget the session memory); `tool_execution_start` (records pending calls for the card and for guard attribution, unit c).

## Effect

### The decision (`extensions/control/policy.ts`, pure)

`decide({ mode, tool, input, cwd, projectRoot, home, platform, annotations, guardConfirmed, memory }) -> { action: "allow" | "ask" | "deny", reason, class, key?, rememberable }`. Never throws; an unexpected input yields `ask` (Normal, Auto) and `allow`
with a notice counted in the status only for read-only classes. Classes of a call:

| Class | Which calls | Normal | Auto | YOLO |
|---|---|---|---|---|
| `read` | `read`, `grep`, `find`, `ls` (built-ins); any tool whose `annotations.readOnlyHint` is true; qbit-ai's `qbit_ask`, `qbit_declare`, `qbit_remember`, `qbit_recall`, `subagent_status`, `subagent_result`, `subagent_cancel` (its own bookkeeping; the credential guard A12 watches what is remembered); `subagent_run`/`continue` for the read roles (`explore`, `verify`, `review`); a `bash` whose every segment is a recognized read-only command (below) | allow | allow | allow |
| `write-project` | `write`, `edit` on a path inside the project root, not under `.git/`, not a sensitive path | ask (`s` remembers writes in this project) | allow | allow |
| `write-sensitive` | `write`, `edit` on `.env*`, `*.pem`, `*.key`, `id_rsa*`, `.npmrc`, `.netrc`, `*credentials*`, `auth.json`, `settings.json` of the home, CI secrets files | ask (not rememberable) | ask | **ask** (backstop) |
| `write-outside` | `write`, `edit` outside the project root (after resolving `..`, symlinks and, on Windows, case and drive), or inside `.git/` | ask (not rememberable) | ask | **ask** (backstop) |
| `exec-dev` | a `bash` whose segments are all in the dev allowlist: runners (`npm test`, `npm run <test\|lint\|build\|check\|typecheck\|format>`, `pnpm`/`yarn` equivalents, `node --test`, `npx` of nothing, `pytest`, `go test`, `go build`, `cargo test\|check\|build`, `make test`), local git (`git add`, `git commit`, `git stash` without `drop` or `clear`, `git switch`, `git branch <new>`), formatters in check mode | ask (`s` remembers that command prefix, for example `npm test`) | allow | allow |
| `exec-unknown` | any other `bash`: unknown programs, installs, network, redirections, subshells, interpreters with `-c`, PowerShell and cmd forms, anything the parser cannot split | ask (`s` allowed except where noted) | ask | allow |
| `exec-backstop` | `bash` containing `sudo`, `su`, `doas`, `chmod -R`, `chown -R`, `dd`, `mkfs*`, `shutdown`, `reboot`, `kill -9 -1`, a download piped to a shell (`curl ... \| sh`, `wget ... \| bash`, `iex`), `docker system prune`, `docker volume rm`, `kubectl delete`, `terraform destroy`, `terraform apply`, writes to block devices (what qbit-ai's R44 already asks about, such as a push, a recursive delete or a hard reset, is left to R44) | ask (not rememberable) | ask | **ask** |
| `tool-destructive` | any tool with `annotations.destructiveHint` true (MCP tools that declare it) | ask (not rememberable) | ask | **ask** |
| `delegate-write` | `subagent_run` or `continue` with role `worker` | ask once per task unit (`s` remembers the unit) | allow | allow |
| `other` | any other tool, including MCP tools without annotations | ask (`s` remembers the tool name) | ask | allow |

Read-only bash recognition (`extensions/control/shell-parse.ts`): the command is split into segments on `&&`, `||`, `;`, `|` and newlines outside quotes; a segment is read-only only if its program (after leading `VAR=value` assignments and an optional `env`) is in `{ls, dir, cat, head, tail, wc, grep, rg, fd, file, stat, du, df, pwd, echo, printf, which, where, whoami, date, uname, sort, uniq, cut, tr, diff, tree, git status|diff|log|show|rev-parse|ls-files|remote -v|branch (list form)|blame|describe|config --get, node|python|go|cargo --version, npm ls|outdated|view, pi --version}`, has no output redirection (`>`, `>>`, `1>`, `2>&1 >`, `tee`), no command substitution (`$(`, backtick), no process substitution, no here-document, and for `find` no `-exec`, `-delete`, `-ok`, `-fprint`. `echo` and `printf` are read-only only without redirection. Anything else falls to `exec-dev` or `exec-unknown`. The parser's job is to be conservative: a false "unknown" costs one ask; a false "read" would be a defect, so the parser is table-tested against an adversarial list.

**Attribution and no double asks.** `guardConfirmed` is true when the wrapped `confirm` (unit c) resolved `true` for this call id (exactly one pending call at that time); then the shell skips its own ask for the same call in every mode (the user has seen and approved the action). When attribution is impossible (parallel calls) the shell may ask a second time: the safe direction. A guard that answered `false` has already blocked the call and the shell never sees it.

**Session memory.** `s` stores the class key (`write:<projectRoot>`, `bash:<normalized prefix>`, `tool:<name>`, `delegate:<unit>`) in a `Map` that lives for the session only and is cleared by `session_shutdown`. Memory never covers `write-sensitive`, `write-outside`, `exec-backstop`, `tool-destructive`, any guard question, or a bash command that contains a segment of another class. A key is a prefix of at most two words so `npm test` does not cover `npm install`.

**Counters.** Per session: allowed by mode, asked, denied by the user, allowed from memory. Shown in `/qbit:mode` and `/qbit:status` (`Auto: 14 allowed, 3 asked`), never on the always-visible chrome except the non-default mode chip (unit d).

### The handler (`extensions/control/mode.ts`)

`pi.on("tool_call", handler)`: if no UI, return. `decide(...)`; `allow` returns nothing; `ask` goes through `approvals.request({ source: "mode", tool, input, key, rememberable, label })` (unit c) and returns `{ block: true, reason }` on a denial or the user's text (`The user declined: <what>` or `The user declined and said: <text>`; English, short, because the model reads it). Aborts (`signal`) deny. A thrown error in `decide` or the card denies the call with `The shell could not decide; the call was not run` (fail safe, as `tool_call` errors block).

### The command (`extensions/control/mode-command.ts`)

`/qbit:mode` without argument opens a three-row chooser (`ctx.ui.select`-style custom list, labels from the catalog, one sentence each, current marked `▸`); with an argument sets it. Normal and Auto save to `permissionMode` in `qbit-shell.json`. `yolo` opens the ask card with title `YOLO` and the text `no asks except destructive actions, for this session only` and applies only on `y`. Leaving YOLO is immediate and needs no confirmation. The status chip (unit d) and `/qbit:status` show the mode; a first YOLO activation in a session also appends a trace entry. Palette entry: `Mode`.

## Data it needs

| Data | Source | Today |
|---|---|---|
| The call: tool name, input, id | `tool_call`, `tool_execution_start` | Pi yes |
| Tool hints (read-only, destructive) | `ToolAnnotations` (`readOnlyHint`, `destructiveHint`) on registered tools, from `pi.getAllTools()` | Pi supports them; whether each tool declares them is up to its author (built-ins and qbit-ai tools: to verify at build; undeclared counts as unknown) |
| Project root, cwd, home | `ctx.cwd`, `git rev-parse --show-toplevel` once at start, qbit home | yes |
| A guard already confirmed this call | the wrapped `confirm` (unit c) and the pending-call record | built in c; attribution is best effort |
| Which shell commands R44 covers | qbit-ai's R44 table (`guards/r44.ts`, not exported) | **gap**: the shell's backstop list partly overlaps. **Seam asked of qbit-ai**: export the R44 classifier as a function so the shell asks "would a guard ask?" instead of keeping a second list |
| Saved default mode | `qbit-shell.json` | yes |

## Tests (written first)

`test/tui/policy.test.mjs`: G1 the class table in full: for each class and each mode the documented outcome, one row per case; G2 `write` inside, outside, `../` escaping, a symlink pointing out (realpath), `.git/config`, Windows drive and case differences (a platform argument), a sensitive filename; G3 `subagent_run` read roles allowed in Normal, `worker` asks; G4 a tool with `readOnlyHint` allowed, `destructiveHint` asks in YOLO, an unannotated MCP name is `other`; G5 `decide` never throws on garbage input (fuzz with 500 random shapes) and returns `ask` in Normal and Auto for them; G6 YOLO asks for every `write-sensitive`, `write-outside`, `exec-backstop` and `tool-destructive` case.
`test/tui/shell-parse.test.mjs`: G7 read-only list: each allowed program passes alone and in `a && b | c` forms; G8 adversarial: `ls && rm -rf x`, `echo $(rm x)`, `` echo `rm x` ``, `cat a > b`, `git status; git push`, `FOO=1 git push`, `env git push`, `sh -c "rm x"`, `bash -lc ...`, `find . -delete`, `find . -exec rm {} +`, `x=$(rm y) ls`, quoted separators `echo "a && rm b"` (one read-only segment), here-docs, `git branch -D x`, `git config user.name y` (write form), Windows `del`, `Remove-Item`, `cmd /c`, PowerShell `-EncodedCommand`, line continuations and CRLF; all non-read forms come back `exec-unknown` or `exec-dev`, never `read`; G9 the dev allowlist exact forms (`npm test` yes, `npm install` no, `npm run build` yes, `npm run deploy` no); G10 prefix memory key of two words.
`test/tui/mode.test.mjs`: G11 Normal asks for a write through the card and a denial blocks with the reason; G12 `s` stores the key, the second identical call is allowed without a card, a different class is not, and shutdown clears it; G13 an `s` is refused for a non-rememberable class (chip absent, key ignored); G14 Auto allows an in-project write, asks for `npm install`; G15 YOLO allows an unknown bash, asks for `sudo`; G16 a call the guard already confirmed (attributed) is not asked again; two parallel calls may be (documented, asserted); G17 abort denies; G18 a decide error blocks with the fail-safe reason; G19 no UI: the handler does nothing; G20 the first request to the scripted provider with the shell loaded is identical in Normal, Auto and YOLO (no mode text reaches the model).
`test/tui/mode-command.test.mjs`: G21 default Normal; `normal` and `auto` persist and survive a restart; G22 `yolo` needs `y`, applies for the session only, is not in the saved file, and a stored `yolo` resets to Normal with a notice; G23 leaving YOLO needs no card; G24 the status chip shows only non-default modes (`! YOLO`) in `--warn` bold; G25 invalid argument lists the three names; G26 counters shown.
`test/tui/guards-unchanged.test.mjs` (the instruction's "destructive still asks"): G27 run the real qbit-ai guard runner with the shell's handler loaded in all three modes against its own R44 fixtures (`rm -rf`, `git push --force`, `git reset --hard`, a data rewrite): in every mode the guard's confirm is shown (the wrapped confirm is called) and a denial blocks; G28 YOLO plus a guard `confirm` returning `true` runs once and the shell adds no second prompt (attributed); G29 the e2e scripted session of Phase 1 passes in `--mode rpc` (no UI) with the shell loaded.
**Visual check**: G30 the mode chooser, the YOLO card and a Normal ask at the three widths, by role grid and the Playwright look.

## Byte and size budget

Model-facing bytes: 0 (G20). Persisted: `permissionMode` string in `qbit-shell.json`; the session memory is in memory only. Code about 380 lines (`policy.ts` 150, `shell-parse.ts` 130, `mode.ts` 50, `mode-command.ts` 50), tests about 380 (the adversarial table is most of it). Handler cost: parse of one command under 1 ms for commands under 4 KB; commands over 16 KB are `exec-unknown` without parsing.

## Known limits

- The shell parser is conservative and not a sandbox; Auto and YOLO are conveniences. A program that writes files, runs the network or deletes things behind a name the parser calls dev (`npm test` runs whatever the project's script says) is trusted in Auto. The README says so.
- The backstop duplicates part of qbit-ai's R44 until qbit-ai exports its classifier (the seam named above). A test lists the overlap so it is visible.
- The shell sees only the primary session. A worker runs in its own process without UI; its safety is qbit-ai's (edit surfaces, child guards), not the mode's. Starting a worker is what the mode controls.
- In a session with several parallel tool calls a guard answer cannot always be attributed, so one action can be asked about twice. This errs on the side of asking.
- The saved default applies to every project of the user; a per-project default is not offered.
- Anything the model does through a tool the shell does not recognize is class `other`: asked in Normal and Auto, allowed in YOLO.
