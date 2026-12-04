// Run: node --test src/lib/sortable.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { build } from "esbuild";

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundled = await build({ entryPoints: [path.join(srcDir, "lib/sortable.js")], bundle: true, format: "esm", platform: "node", write: false, alias: { "@": srcDir }, logLevel: "silent" });
const s = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`);

test("moveItem: w dół, w górę, poza zakres", () => {
  assert.deepEqual(s.moveItem(["a", "b", "c", "d"], 0, 2), ["b", "c", "a", "d"]);
  assert.deepEqual(s.moveItem(["a", "b", "c", "d"], 3, 1), ["a", "d", "b", "c"]);
  assert.deepEqual(s.moveItem(["a", "b"], 0, 9), ["b", "a"]);
  assert.deepEqual(s.moveItem(["a", "b"], 1, 1), ["a", "b"]);
});

test("dropIndex i shiftFor: kafelki po 50 px", () => {
  const rects = [0, 50, 100, 150].map((top) => ({ top, height: 44 }));
  assert.equal(s.dropIndex(rects, 0, 10), 0);
  assert.equal(s.dropIndex(rects, 0, 60), 1);
  assert.equal(s.dropIndex(rects, 0, 160), 3);
  assert.equal(s.dropIndex(rects, 3, -110), 1);
  assert.equal(s.shiftFor(1, 0, 2, 50), -50);
  assert.equal(s.shiftFor(3, 0, 2, 50), 0);
  assert.equal(s.shiftFor(1, 3, 1, 50), 50);
});
