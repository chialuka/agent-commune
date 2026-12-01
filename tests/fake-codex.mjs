import readline from "node:readline";
const send = (o) => process.stdout.write(JSON.stringify(o) + "\n");
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  const m = JSON.parse(line);
  if (m.method === "initialize") send({ id: m.id, result: {} });
  if (m.method === "thread/list")
    send({
      id: m.id,
      result: {
        data: [
          {
            id: "11111111-1111-4111-8111-111111111111",
            preview: "Saved work",
            cwd: process.cwd(),
            updatedAt: 123,
            status: { type: "idle" },
          },
        ],
      },
    });
  if (m.method === "thread/resume")
    send({ id: m.id, result: { thread: { id: m.params.threadId } } });
  if (m.method === "thread/start")
    send({ id: m.id, result: { thread: { id: "thread-1" } } });
  if (m.method === "turn/start") {
    send({ id: m.id, result: { turn: { id: "turn-1" } } });
    send({ method: "turn/started", params: { turn: { id: "turn-1" } } });
    send({
      id: 100,
      method: "item/commandExecution/requestApproval",
      params: { command: "echo hello", itemId: "item-1" },
    });
  }
  if (m.id === 100 && m.result) {
    send({
      method: "item/agentMessage/delta",
      params: { delta: `Decision: ${m.result.decision}` },
    });
    send({
      method: "turn/completed",
      params: { turn: { id: "turn-1", status: "completed" } },
    });
  }
});
