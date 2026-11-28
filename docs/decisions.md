# Decisions

## S1. Phase 0b and Phase 1: open points of the first runtime piece

Date: 2026-11-28. Status: decided by Opus, pending owner review. Each point takes the recommended option.
Specification: `docs/build/phase1/01-runtime.md`.

1. **qbit-ai is pinned as `git+https://github.com/qbitdevz/qbit-ai.git#<sha>`, not `github:qbitdevz/qbit-ai#<sha>`.** npm
   writes the `github:` shorthand into the lockfile as `git+ssh://git@github.com/...`, which a CI runner without an ssh key
   cannot fetch. The https form (and the lockfile entry edited to https) installed with `npm ci` and ssh disabled
   (`GIT_SSH_COMMAND=false`). A test fails if the lockfile holds an ssh address. The sha is `322a87839863f43239f192a7b5aeead888a7714e`.
   Not chosen: the shorthand; a tag (none exists yet).
2. **Pi is resolved by `import.meta.resolve` of its entry plus a walk up to its package folder**, then `bin.pi`
   (`dist/bundle/cli.js`). Pi's `exports` list only `.` (import condition) and `./rpc-entry`, so `require.resolve` of the
   package or of its `package.json` is refused. Not chosen: a path guessed under `node_modules/`.
3. **Telemetry off through the environment variable `PI_TELEMETRY=0`**, not by writing `enableInstallTelemetry: false` into
   `settings.json` (both documented by Pi). The variable needs no write to a file the user may edit, applies to every start,
   and a value the user sets wins. Not chosen: editing settings (it would have to guard against overwriting the user's file).
4. **Also `PI_SKIP_VERSION_CHECK=1`.** Not asked: Pi's request to pi.dev for a newer version would suggest updating a pinned
   Pi; updates will come through `qbit update` (D49 point 7). Remove the line in `bin/launch.mjs` if the owner wants Pi's notice.
5. **Home `~/.qbit-shell/agent`, no migration** from `~/.qbit-ai/agent` or `~/.pi`. Inside `~/.pi` is refused. Existing
   qbit-ai users start empty and run `/login`, consistent with D49 point 5.
6. **The "no model" hint** is one line on every start until a non-empty `auth.json`, a `models.json` or an `*_API_KEY`
   variable exists, and never blocks (product 5.6 said the first run shows a screen and exits; the screen and `qbit login`
   belong to Phase 3). Not chosen: exit 0 without starting Pi.
7. **Setup checks.** Kept: node (now floor 22.19.0, Pi's own), git (required), qbit-vault (optional). Dropped: the personal
   import and the Engram line (no Engram name in this product; memory tooling is Phase 3). Added: the bundled Pi runs `--version`
   offline, the qbit-ai core resolves, and a model line. Pi version other than 1.6.0 warns, as before.
8. **The launcher keeps no Windows shim code.** With Pi started as `node <cli>` there is nothing to quote; `quoteForCmdShim`
   and `buildSpawn` are not ported and a test fails any shell option in `bin/`.
9. **`"private": true`, version `0.1.0-alpha.0`.** The product is released through GitHub Releases (D49 point 2), not npm; this
   also prevents an accidental publish. CI installs with `npm ci`.
10. **Owner's folders in the clean-HOME test.** The sandbox PATH drops folders that hold `pi` and folders inside the real
    `~/.pi`, `~/.qbit-ai`, `~/.qbit-shell`; the trace preload covers the launcher and the Pi probe.

Not done, left open for the owner or the next piece: the workers' Pi-command setting (qbit-ai side, `runner.ts:309`); the
scripted-provider session and worker run of the Phase 1 exit; a first CI run on the three systems.
