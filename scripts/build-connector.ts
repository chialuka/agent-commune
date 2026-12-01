import { build } from "esbuild";
import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  rename,
  copyFile,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  CONNECTOR_VERSION,
  CONNECTOR_DOWNLOAD,
} from "../src/shared/connector-distribution.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
let pending: Promise<void> | undefined;
export function buildConnector() {
  return (pending ??= packConnector());
}
async function packConnector() {
  const directory = await mkdtemp(join(tmpdir(), "diff-together-package-"));
  try {
    const lock = JSON.parse(
      await readFile(join(root, "package-lock.json"), "utf8"),
    );
    const dependencies = Object.fromEntries(
      ["zod", "ws", "@anthropic-ai/claude-agent-sdk"].map((name) => [
        name,
        lock.packages[`node_modules/${name}`].version,
      ]),
    );
    await build({
      entryPoints: [join(root, "src/connector/main.ts")],
      outfile: join(directory, "connector.mjs"),
      bundle: true,
      packages: "external",
      platform: "node",
      format: "esm",
      target: "node22",
      define: {
        "process.env.DIFF_TOGETHER_PUBLIC_ORIGIN": JSON.stringify(
          process.env.DIFF_TOGETHER_PUBLIC_ORIGIN ?? "",
        ),
      },
      banner: { js: "#!/usr/bin/env node" },
    });
    await writeFile(
      join(directory, "package.json"),
      JSON.stringify(
        {
          name: "diff-together-connector",
          version: CONNECTOR_VERSION,
          description:
            "Local Codex and Claude Code connector for Diff-Together",
          type: "module",
          bin: { "diff-together": "connector.mjs" },
          engines: { node: ">=22.23" },
          files: ["connector.mjs"],
          dependencies,
        },
        null,
        2,
      ),
    );
    const { stdout } = await promisify(execFile)(
      process.platform === "win32" ? "npm.cmd" : "npm",
      [
        "pack",
        "--json",
        "--ignore-scripts",
        "--cache",
        join(directory, ".npm-cache"),
      ],
      { cwd: directory },
    );
    const [{ filename }] = JSON.parse(stdout);
    const destination = resolve(root, "public", CONNECTOR_DOWNLOAD.slice(1));
    await mkdir(join(root, "public/downloads"), { recursive: true });
    // The operating system's temp directory may be on a different filesystem.
    await copyFile(join(directory, filename), destination + ".tmp");
    await rename(destination + ".tmp", destination);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
