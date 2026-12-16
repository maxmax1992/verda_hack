import { spawn } from "bun";

const server = spawn(["bun", "--watch", "server/index.ts"], {
  stdout: "inherit",
  stderr: "inherit",
  env: { ...process.env },
});

const client = spawn(["bunx", "vite", "--host"], {
  stdout: "inherit",
  stderr: "inherit",
  env: { ...process.env },
});

function shutdown() {
  server.kill();
  client.kill();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await Promise.race([server.exited, client.exited]);
shutdown();
