export const CONNECTOR_VERSION = "0.1.1";
export const CONNECTOR_SERVER =
  process.env.DIFF_TOGETHER_PUBLIC_ORIGIN || "http://127.0.0.1:5173";
export const CONNECTOR_DOWNLOAD = `/downloads/diff-together-connector-${CONNECTOR_VERSION}.tgz`;

export function connectorServerFlag(origin: string) {
  const server = new URL(origin).origin;
  return server === new URL(CONNECTOR_SERVER).origin
    ? ""
    : ` --server ${server}`;
}

export function connectorCommand(origin: string) {
  const server = new URL(origin);
  if (!["http:", "https:"].includes(server.protocol))
    throw new Error("Invalid server URL");
  return `npx --yes --package="${server.origin}${CONNECTOR_DOWNLOAD}" diff-together connect`;
}
