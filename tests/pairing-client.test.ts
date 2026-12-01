import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, statSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  connectionPath,
  saveConnection,
  loadConnection,
  validateServer,
} from "../src/connector/pairing";
test("saved connections are private and scoped to server, repository and adapter", () => {
  const directory = mkdtempSync(join(tmpdir(), "community-pairing-"));
  try {
    const path = connectionPath(
      directory,
      "https://example.test",
      "/repo",
      "codex",
    );
    const config = {
      roomId: crypto.randomUUID(),
      connectorToken: crypto.randomUUID() + crypto.randomUUID(),
      serverUrl: "https://example.test",
    };
    saveConnection(directory, path, config);
    assert.deepEqual(loadConnection(path), config);
    assert.equal(statSync(path).mode & 0o777, 0o600);
    assert.notEqual(
      path,
      connectionPath(directory, "https://other.test", "/repo", "codex"),
    );
    assert.notEqual(
      path,
      connectionPath(directory, "https://example.test", "/other", "codex"),
    );
    assert.notEqual(
      path,
      connectionPath(directory, "https://example.test", "/repo", "demo"),
    );
    assert.notEqual(
      connectionPath(
        directory,
        "https://example.test",
        "/repo",
        "codex",
        "room-one",
      ),
      connectionPath(
        directory,
        "https://example.test",
        "/repo",
        "codex",
        "room-two",
      ),
    );
    assert.equal(readFileSync(path, "utf8").includes("deviceSecret"), false);
    assert.throws(() => validateServer("http://example.test"), /HTTPS/);
    assert.throws(
      () => validateServer("https://user:secret@example.test"),
      /credentials/,
    );
    assert.equal(
      validateServer("http://127.0.0.1:5173/path"),
      "http://127.0.0.1:5173",
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
