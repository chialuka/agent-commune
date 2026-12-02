import { createInterface } from "node:readline";
import type { SessionInfo } from "../shared/protocol";

export async function pickSession(
  listSessions: () => Promise<SessionInfo[]>,
): Promise<string | undefined | null> {
  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true,
  });
  prompt.on("SIGINT", () => prompt.close());
  const lines = prompt[Symbol.asyncIterator]();

  async function choose(message: string, count: number) {
    while (true) {
      prompt.setPrompt(message);
      prompt.prompt();
      const answer = await lines.next();
      if (answer.done || answer.value.trim().toLowerCase() === "q") return null;
      const input = answer.value.trim();
      const choice = Number(input);
      if (/^\d+$/.test(input) && choice >= 1 && choice <= count) return choice;
      console.log(`Enter a number from 1 to ${count}, or q to cancel.`);
    }
  }

  try {
    while (true) {
      console.log("1. Create a new session\n2. Connect an existing session");
      const mode = await choose("Choose a session mode: ", 2);
      if (mode === null) return null;
      if (mode === 1) return undefined;

      const sessions = (await listSessions()).filter(
        (session) => !session.busy,
      );
      if (!sessions.length) {
        console.log("No available saved sessions in this folder.");
        continue;
      }

      console.log("Pause the original client before resuming a session.");
      sessions.forEach(({ title, id }, index) => {
        const label = title.replace(/[\p{Cc}\p{Cf}]/gu, " ").trim();
        console.log(`${index + 1}. ${label || "Untitled session"} (${id})`);
      });
      const choice = await choose("Choose a saved session: ", sessions.length);
      return choice === null ? null : sessions[choice - 1].id;
    }
  } finally {
    prompt.close();
  }
}
