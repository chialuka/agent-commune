import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConnections, rememberConnection } from "../src/web/connections";
function storage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  } as Storage;
}
test("multiple rooms retain independent credentials after returning home", () => {
  const s = storage();
  const first = { roomId: "first", token: "host", connectorToken: "connector" };
  const second = { roomId: "second", token: "guest" };
  s.setItem("community.session", JSON.stringify(first));
  rememberConnection(second, s);
  s.removeItem("community.session");
  assert.deepEqual(loadConnections(s), {
    active: null,
    connections: [second, first],
  });
  assert.deepEqual(rememberConnection(first, s), [first, second]);
});
test("invalid saved data does not prevent starting a connection", () => {
  const s = storage();
  s.setItem("community.session", '{"roomId":"broken"}');
  s.setItem("community.connections", "invalid JSON");
  assert.deepEqual(loadConnections(s), { active: null, connections: [] });
});
