import { spawn } from "node:child_process";

const isWindows = process.platform === "win32";
const npm = isWindows ? "npm.cmd" : "npm";

const processes = [
  run("dotnet-api", "dotnet", [
    "run",
    "--project",
    "dotnet-backend/SmartTripPlanner.Api.csproj",
    "--urls",
    "http://localhost:5000"
  ]),
  run("frontend", npm, ["run", "dev", "--prefix", "frontend"])
];

function run(label, command, args) {
  const executable = isWindows && command.endsWith(".cmd") ? "cmd.exe" : command;
  const commandArgs = isWindows && command.endsWith(".cmd") ? ["/c", command, ...args] : args;

  const child = spawn(executable, commandArgs, {
    stdio: ["ignore", "pipe", "pipe"],
    shell: false
  });

  child.stdout.on("data", (chunk) => {
    process.stdout.write(prefixLines(label, chunk));
  });

  child.stderr.on("data", (chunk) => {
    process.stderr.write(prefixLines(label, chunk));
  });

  return child;
}

function prefixLines(label, chunk) {
  return String(chunk)
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => `[${label}] ${line}\n`)
    .join("");
}

function shutdown() {
  for (const child of processes) {
    if (!child.killed) {
      child.kill("SIGTERM");
    }
  }
}

process.on("SIGINT", () => {
  shutdown();
  process.exit(0);
});

process.on("SIGTERM", () => {
  shutdown();
  process.exit(0);
});

for (const child of processes) {
  child.on("exit", (code) => {
    if (code && code !== 0) {
      shutdown();
      process.exit(code);
    }
  });
}
