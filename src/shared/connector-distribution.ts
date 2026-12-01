export const CONNECTOR_VERSION = "0.1.0";
export const CONNECTOR_DOWNLOAD = `/downloads/agent-community-connector-${CONNECTOR_VERSION}.tgz`;

export function connectorCommand(origin: string) {
  const server = new URL(origin);
  if (!["http:", "https:"].includes(server.protocol))
    throw new Error("Invalid server URL");
  return `npx --yes --package="${server.origin}${CONNECTOR_DOWNLOAD}" agent-community connect`;
}
