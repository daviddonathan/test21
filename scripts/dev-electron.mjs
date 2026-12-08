import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import electronPath from "electron";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function waitForUrl(url, child, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  let exited = false;
  child.once("exit", () => {
    exited = true;
  });

  while (Date.now() < deadline) {
    if (exited) throw new Error("`next dev` exited before it was ready.");
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (response.ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }

  throw new Error(`Timed out waiting for ${url}`);
}

const port = await freePort();
const url = `http://127.0.0.1:${port}`;
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" };

console.log(`[dev:electron] starting next dev on ${url}`);

const next = spawn(process.execPath, [nextBin, "dev", "-H", "127.0.0.1", "-p", String(port)], {
  cwd: root,
  env,
  stdio: "inherit",
  windowsHide: true,
});

let electron = null;
let shuttingDown = false;

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of [electron, next]) {
    if (child && !child.killed) {
      try {
        child.kill();
      } catch {
        // Already gone.
      }
    }
  }
  process.exit(code);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

try {
  await waitForUrl(url, next);
} catch (error) {
  console.error(`[dev:electron] ${error.message}`);
  shutdown(1);
}

console.log("[dev:electron] opening the desktop window");

electron = spawn(electronPath, ["."], {
  cwd: root,
  env: { ...env, OPENCHAT_DEV_URL: url },
  stdio: "inherit",
  windowsHide: true,
});

electron.on("exit", (code) => shutdown(code ?? 0));
electron.on("error", (error) => {
  console.error("[dev:electron] could not launch Electron:", error.message);
  shutdown(1);
});

next.on("exit", (code) => {
  if (!shuttingDown && code !== 0) shutdown(code ?? 1);
});
