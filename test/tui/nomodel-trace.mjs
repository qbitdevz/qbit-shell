// Run by resume.test.mjs under the fs trace preload: the no-model screen with a credential file sitting in the home.
// argv: <home> [--touch]. It starts the banner unit with a context that has no model (what Pi reports), renders the header at the three
// widths and sends a first message. With --touch it also stats the credential file, so the test can prove the trace would have seen it.
import { statSync } from "node:fs";
import { join } from "node:path";
import { bindLanguage } from "../../extensions/i18n/t.ts";
import { headerUnit } from "../../extensions/ui/header.ts";
import { fakeCtx, fakePi, headerOf, unitDeps } from "./shell-fakes.mjs";

const [home, flag] = process.argv.slice(2);
if (!home) process.exit(0); // `node --test` also loads files under test/; this one only works when resume.test.mjs runs it
bindLanguage(() => "en");
if (flag === "--touch") statSync(join(home, ["auth", "json"].join(".")));
const deps = unitDeps(home);
const { pi, fire } = fakePi();
headerUnit.register(pi, deps);
const { ctx, calls } = fakeCtx({ model: undefined, dir: join(home, "sessions", "--p--") });
await fire("session_start", { reason: "startup" }, ctx);
deps.bus.publish({ phase: "nomodel" });
const comp = headerOf(calls);
const text = [150, 80, 44].map((w) => comp.render(w).join("\n")).join("\n");
await fire("message_end", { message: { role: "user", content: "hi" } }, ctx);
process.stdout.write(text.includes("no model configured") ? "no-model screen drawn\n" : "MISSING\n");
