// Starts the game server (port 2567, restarts on change) and the web app (Vite, port 5173) together.
import { spawn } from "node:child_process";

const run = (name, args, color) => {
  const p = spawn("npm", args, { stdio: ["inherit", "pipe", "pipe"], shell: process.platform === "win32" });
  const tag = `\x1b[${color}m[${name}]\x1b[0m `;
  const pipe = (stream, out) => stream.on("data", (d) => out.write(d.toString().replace(/^(?=.)/gm, tag)));
  pipe(p.stdout, process.stdout);
  pipe(p.stderr, process.stderr);
  return p;
};

const procs = [run("server", ["run", "dev", "-w", "apps/server"], "36"), run("web", ["run", "dev", "-w", "apps/web", "--", "--host"], "32")];
const stop = () => {
  for (const p of procs) p.kill("SIGTERM");
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const p of procs) p.on("exit", (code) => code && stop());
