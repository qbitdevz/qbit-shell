# qbit-shell

qbit-shell is the product half of qbit: a launcher that runs its **own pinned copy of [Pi](https://www.npmjs.com/package/@earendil-works/pi-coding-agent)** with the **qbit-ai** engineering core loaded, in its own home folder. The engineering (rules, skills, guards, memory, delegation, review) lives in [qbit-ai](https://github.com/qbitdevz/qbit-ai); qbit-shell pins an exact qbit-ai commit and an exact Pi version.

**Status: pre-release.** Nothing is published and there is no one-command installer yet. What works today, from a checkout:

```
npm install
node bin/qbit.mjs setup      # checks the bundled Pi, the qbit-ai core, node and git
node bin/qbit.mjs --version  # qbit-shell, qbit-ai and Pi versions
node bin/qbit.mjs doctor     # read-only health report (add --json for scripts); exit 1 only when a required item fails
node bin/qbit.mjs backup list # snapshots of settings.json, AGENTS.md and the setup record; `backup restore <id>` puts one back
node bin/qbit.mjs            # starts the bundled Pi with qbit-ai; run /login the first time
```

## What it does

- Runs the Pi that is installed as its own dependency, with the same Node that runs the launcher. It never looks for `pi` on `PATH` and never starts a shell.
- Keeps its data in `~/.qbit-shell/agent` (override with `QBIT_HOME`). It never reads or writes Pi's `~/.pi`, and it imports no personal rules from anywhere.
- Switches off Pi's anonymous install telemetry (`PI_TELEMETRY=0`) and Pi's request to pi.dev for a newer version. qbit-shell sends nothing of its own. A value you set yourself in the environment is respected.
- When no model is configured it tells you to run `/login`. Credentials are Pi's; qbit-shell never reads them.

## Requirements

Node 22.19 or newer and git. Install and update scripts, a private Node, tools, and the interface come in later phases; see `docs/`.

## Licence

MIT, see `LICENSE`. Third-party notices: `THIRD_PARTY_NOTICES.md`.
