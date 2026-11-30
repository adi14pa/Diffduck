import test from "node:test"; import assert from "node:assert";
import { annotate, splitDiff } from "../src/diff";
const d = "diff --git a/a.ts b/a.ts\n@@ -1,2 +10,3 @@\n ctx\n+added\n-removed\n+more\ndiff --git a/package-lock.json b/package-lock.json\n+x";
test("skips lockfiles", () => assert.deepStrictEqual(splitDiff(d).map(f => f.path), ["a.ts"]));
test("numbers new-file lines, ignores removed", () => {
  const a = annotate(splitDiff(d)[0].patch);
  assert.ok(a.includes("10|  ctx")); assert.ok(a.includes("11| +added")); assert.ok(a.includes("12| +more"));
});
