import { buildNpmConnector } from "./build-connector.ts";

console.log(await buildNpmConnector(process.argv[2] ?? "dist/npm"));
