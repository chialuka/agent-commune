import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveCodexExecutable } from "../src/connector/codex-executable";
test("Codex discovery respects explicit paths, PATH precedence and app-bundle fallback", () => {
  const directory = mkdtempSync(join(tmpdir(), "community-codex-"));
  try {
    const onPath = join(directory, "codex"),
      bundled = join(directory, "app-codex");
    for (const path of [onPath, bundled])
      writeFileSync(path, "#!/bin/sh\nexit 0\n", { mode: 0o700 });
    assert.equal(
      resolveCodexExecutable(undefined, {
        path: directory,
        bundledPaths: [bundled],
      }),
      onPath,
    );
    assert.equal(
      resolveCodexExecutable(undefined, { path: "", bundledPaths: [bundled] }),
      bundled,
    );
    assert.equal(
      resolveCodexExecutable(bundled, { path: directory, bundledPaths: [] }),
      bundled,
    );
    assert.throws(
      () =>
        resolveCodexExecutable(join(directory, "missing"), {
          path: directory,
          bundledPaths: [bundled],
        }),
      /Check --codex/,
    );
    const denied = join(directory, "not-executable");
    writeFileSync(denied, "text", { mode: 0o600 });
    assert.throws(
      () =>
        resolveCodexExecutable(undefined, { path: "", bundledPaths: [denied] }),
      /Codex executable not found/,
    );
    const folder = join(directory, "folder");
    mkdirSync(folder);
    assert.throws(() => resolveCodexExecutable(folder), /Check --codex/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
