import { z } from "zod";

const credentialsSchema = z.object({
  roomId: z.string().min(1),
  token: z.string().min(1),
  connectorToken: z.string().optional(),
  name: z.string().optional(),
});
export type Credentials = z.infer<typeof credentialsSchema>;
const connectionsKey = "community.connections";

export function loadConnections(storage: Storage = sessionStorage): {
  active: Credentials | null;
  connections: Credentials[];
} {
  function read(key: string): unknown {
    try {
      return JSON.parse(storage.getItem(key) ?? "null");
    } catch {
      return null;
    }
  }
  const active = credentialsSchema.safeParse(read("community.session"));
  const saved = z.array(credentialsSchema).safeParse(read(connectionsKey));
  const connections = saved.success ? saved.data : [];
  if (
    active.success &&
    !connections.some((c) => c.roomId === active.data.roomId)
  ) {
    connections.push(active.data);
  }
  return { active: active.success ? active.data : null, connections };
}

export function rememberConnection(
  c: Credentials,
  storage: Storage = sessionStorage,
) {
  const connections = loadConnections(storage).connections;
  const next = [c, ...connections.filter((saved) => saved.roomId !== c.roomId)];
  storage.setItem(connectionsKey, JSON.stringify(next));
  return next;
}
