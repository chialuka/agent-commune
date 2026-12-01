// Current development tunnel. Keep the Vite allowlist and shared invitation address aligned.
export const developmentTunnelHost =
  "blessed-racing-athletes-gratuit.trycloudflare.com";
export const developmentTunnelOrigin = `https://${developmentTunnelHost}`;
export function isLoopbackHost(host: string) {
  return ["localhost", "127.0.0.1", "[::1]"].includes(host);
}
