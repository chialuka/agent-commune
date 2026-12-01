import { accessSync, constants, statSync } from "node:fs";
import { delimiter, join, resolve } from "node:path";
import { homedir } from "node:os";
function executable(path: string) {
  try {
    accessSync(path, constants.X_OK);
    return statSync(path).isFile();
  } catch {
    return false;
  }
}
export function resolveCodexExecutable(
  override?: string,
  options: { path?: string; bundledPaths?: string[] } = {},
) {
  const path = options.path ?? process.env.PATH ?? "";
  const search = (command: string) =>
    path
      .split(delimiter)
      .filter(Boolean)
      .map((directory) => resolve(directory, command))
      .find(executable);
  if (override) {
    const selected =
      override.includes("/") || override.includes("\\")
        ? executable(resolve(override))
          ? resolve(override)
          : undefined
        : search(override);
    if (selected) return selected;
    throw new Error(
      `Cannot execute Codex at "${override}". Check --codex points to an executable file.`,
    );
  }
  const fromPath = search("codex");
  if (fromPath) return fromPath;
  const bundles =
    options.bundledPaths ??
    (process.platform === "darwin"
      ? [
          "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex",
          join(
            homedir(),
            "Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex",
          ),
        ]
      : []);
  const bundled = bundles.find(executable);
  if (bundled) return bundled;
  throw new Error(
    "Codex executable not found. Install the Codex CLI or pass --codex /absolute/path/to/codex. To test without Codex, add --demo.",
  );
}
