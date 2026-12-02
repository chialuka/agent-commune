export const CONNECTOR_VERSION = "0.1.2";
export const CONNECTOR_PACKAGE = "diff-together-connector";
export const CONNECTOR_NPM_SERVER =
  "https://diff-together.alukachiama.workers.dev";
export const CONNECTOR_SERVER =
  process.env.DIFF_TOGETHER_PUBLIC_ORIGIN || "http://127.0.0.1:5173";
export const CONNECTOR_DOWNLOAD = `/downloads/${CONNECTOR_PACKAGE}-${CONNECTOR_VERSION}.tgz`;

export function connectorServerFlag(origin: string, fromNpm = false) {
  const server = new URL(origin).origin;
  return server ===
    new URL(fromNpm ? CONNECTOR_NPM_SERVER : CONNECTOR_SERVER).origin
    ? ""
    : ` --server ${server}`;
}

export function connectorCommand(origin: string, fromNpm = false) {
  const server = new URL(origin);
  if (!["http:", "https:"].includes(server.protocol))
    throw new Error("Invalid server URL");
  if (fromNpm) return `npx ${CONNECTOR_PACKAGE}`;
  return `npx --yes "${server.origin}${CONNECTOR_DOWNLOAD}"`;
}
