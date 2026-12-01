import { bindings, defineConfig, defineWorker, exports } from "cf/config";
import * as entrypoint from "./src/worker/index.ts" with { type: "cf-worker" };
const emailMode = process.env.DIFF_TOGETHER_EMAIL_MODE ?? "disabled";
const emailFrom =
  process.env.DIFF_TOGETHER_EMAIL_FROM ?? "invites@rudala.com";
const roomWorker = defineWorker({
  name: "diff-together",
  compatibilityDate: "2026-11-30",
  entrypoint,
  exports: {
    Room: exports.durableObject({ storage: "sqlite" }),
    Pairing: exports.durableObject({ storage: "sqlite" }),
  },
});
export default defineConfig({
  worker: {
    ...roomWorker,
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    env: {
      RESEND_API_KEY: bindings.secret(),
      EMAIL_FROM: bindings.text(emailFrom),
      EMAIL_MODE: bindings.text(emailMode),
      PUBLIC_APP_ORIGIN: bindings.text(
        process.env.DIFF_TOGETHER_PUBLIC_ORIGIN ?? "",
      ),
      PAIRINGS: bindings.durableObject<typeof roomWorker, "Pairing">({
        worker: roomWorker,
        exportName: "Pairing",
      }),
      ROOMS: bindings.durableObject<typeof roomWorker, "Room">({
        worker: roomWorker,
        exportName: "Room",
      }),
    },
    observability: {
      enabled: true,
      redactQueryString: true,
      logs: { enabled: true, invocationLogs: true, persist: true },
      traces: { enabled: true },
    },
  },
});
