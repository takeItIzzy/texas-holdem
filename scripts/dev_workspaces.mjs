import { spawn } from "node:child_process";

const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";

const workspaceRuns = [
  {
    name: "backend",
    args: ["run", "dev", "--workspace", "backend"],
    env: {
      HOST: "0.0.0.0",
      PORT: "4174"
    }
  },
  {
    name: "frontend",
    args: ["run", "dev", "--workspace", "frontend"],
    env: {
      HOST: "0.0.0.0",
      PORT: "5173",
      API_BASE_URL: "http://127.0.0.1:4174"
    }
  }
];

const children = [];
let shuttingDown = false;

function shutdown(exitCode = 0) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;

  for (const child of children) {
    if (!child.killed) {
      child.kill("SIGTERM");
    }
  }

  setTimeout(() => process.exit(exitCode), 200);
}

for (const run of workspaceRuns) {
  const child = spawn(npmCommand, run.args, {
    stdio: "inherit",
    env: {
      ...process.env,
      ...run.env
    }
  });

  child.on("exit", (code, signal) => {
    if (shuttingDown) {
      return;
    }

    if (signal) {
      console.error(`[dev orchestrator] ${run.name} stopped with signal ${signal}`);
      shutdown(1);
      return;
    }

    if ((code ?? 0) !== 0) {
      console.error(`[dev orchestrator] ${run.name} exited with code ${code}`);
      shutdown(code ?? 1);
      return;
    }

    shutdown(0);
  });

  children.push(child);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
