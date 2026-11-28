// Classifier for the paths a traced run touched (used by the e2e "nothing of the owner's is read" check). Pure: no file system access.
// Callers pass sandbox roots in every spelling the run may use (the path as created and its realpath), because Windows has
// 8.3 short names (C:\Users\RUNNER~1) that only the file system can expand.
import { isAbsolute, relative } from "node:path";

export const norm = (p) => p.split("\\").join("/").toLowerCase().replace(/(.)\/+$/, "$1");
export const inside = (dir, p) => {
  const r = relative(dir, p);
  return r === "" || (!r.startsWith("..") && !isAbsolute(r));
};
// `inside` on normalised paths: `relative` is OS-specific, so compare segments ourselves (a Windows path must classify the same on Linux).
export const under = (dir, p) => {
  const d = norm(dir);
  const q = norm(p);
  return q === d || q.startsWith(d.endsWith("/") ? d : d + "/");
};

/** Reads under the owner's folders (~/.pi, ~/.qbit-ai, ~/.qbit-shell of the real or the temporary home): always a failure. */
export function ownerReads(paths, folders) {
  return paths.filter((p) => folders.some((f) => under(f, p)));
}

/** Reads anywhere in the real home that are neither in an allowed folder, the sandbox, a PATH search, nor a probe. */
export function strayReads(paths, { realHome, allowed = [], sandboxRoots = [], pathDirs = [], probe = () => false }) {
  const dirnameOf = (p) => norm(p).replace(/\/[^/]*$/, "");
  return [
    ...new Set(
      paths.filter(
        (p) =>
          under(realHome, p) &&
          !allowed.some((a) => under(a, p)) &&
          !sandboxRoots.some((r) => under(r, p)) &&
          !pathDirs.includes(dirnameOf(p)) &&
          !probe(p),
      ),
    ),
  ];
}
