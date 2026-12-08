"use strict";

const { app, BrowserWindow, Menu, dialog, ipcMain, screen, session, shell } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { readEnvFile } = require("./env-file.cjs");

// Stable profile name so dev and packaged builds share the same userData folder.
app.setName("OpenChat");

const DEFAULT_BOUNDS = { width: 1200, height: 820 };
const MIN_SIZE = { width: 900, height: 600 };

// In dev the Electron dev runner passes the already-running `next dev` URL.
const DEV_URL = process.env.OPENCHAT_DEV_URL || "";
const IS_DEV = Boolean(DEV_URL);

const KEY_FILE_TEMPLATE = `# OpenChat provider keys. This file only ever leaves your machine.
# Paste your OpenAI key after the "=", save, then restart OpenChat.

OPENAI_API_KEY=

# Optional: point at an OpenAI-compatible gateway instead of api.openai.com
# OPENAI_BASE_URL=
`;

let mainWindow = null;
let nextProcess = null;
let serverUrl = IS_DEV ? DEV_URL : "";
let quitting = false;

/* ------------------------------------------------------------------ paths */

function keyFilePath() {
  if (IS_DEV) return path.join(app.getAppPath(), ".env.local");
  return path.join(app.getPath("userData"), ".env.local");
}

function windowStatePath() {
  return path.join(app.getPath("userData"), "window-state.json");
}

function ensureKeyFile() {
  const file = keyFilePath();
  try {
    if (!fs.existsSync(file)) fs.writeFileSync(file, KEY_FILE_TEMPLATE, { mode: 0o600 });
  } catch (error) {
    console.error("[openchat] could not create key file", error);
  }
  return file;
}

/* -------------------------------------------------------------- next server */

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

function waitForUrl(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      if (Date.now() > deadline) {
        reject(new Error(`Timed out waiting for the local server at ${url}.`));
        return;
      }
      const request = http.get(url, (response) => {
        response.resume();
        resolve();
      });
      request.on("error", () => setTimeout(attempt, 300));
      request.setTimeout(2000, () => request.destroy());
    };
    attempt();
  });
}

let starting = null;

/** Starts `next start` on a free port and resolves once it answers. */
async function startNextServer() {
  if (starting) return starting;

  starting = (async () => {
    const port = await freePort();
    const url = `http://127.0.0.1:${port}`;
    const env = {
      ...process.env,
      ...readEnvFile(ensureKeyFile()),
      NEXT_TELEMETRY_DISABLED: "1",
      // Run the Next CLI with Electron's bundled Node instead of a second runtime.
      ELECTRON_RUN_AS_NODE: "1",
    };

    const child = spawn(
      process.execPath,
      [path.join(app.getAppPath(), "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(port)],
      { cwd: app.getAppPath(), env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
    );
    nextProcess = child;

    child.stdout.on("data", (chunk) => process.stdout.write(`[next] ${chunk}`));
    child.stderr.on("data", (chunk) => process.stderr.write(`[next] ${chunk}`));

    const exited = new Promise((_, reject) => {
      child.once("exit", (code, signal) => {
        nextProcess = null;
        if (!quitting) {
          reject(new Error(`The local OpenChat server exited (${code ?? signal ?? "unknown"}).`));
        }
      });
      child.once("error", (error) => {
        nextProcess = null;
        reject(new Error(`Could not start the local server: ${error.message}`));
      });
    });

    await Promise.race([waitForUrl(url, 90_000), exited]);
    serverUrl = url;
    return url;
  })().finally(() => {
    starting = null;
  });

  return starting;
}

function stopNextServer() {
  if (!nextProcess) return;
  const child = nextProcess;
  nextProcess = null;
  try {
    child.kill("SIGTERM");
  } catch {
    // Already gone.
  }
  serverUrl = "";
}

async function restartServer() {
  if (IS_DEV) {
    // `next dev` reloads env files itself; reloading the window re-reads /api/models.
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.reload();
    return;
  }

  stopNextServer();
  const url = await startNextServer();
  if (mainWindow && !mainWindow.isDestroyed()) await mainWindow.loadURL(url);
}

/* ------------------------------------------------------------- key file UX */

async function openKeyFile() {
  const file = ensureKeyFile();
  const error = await shell.openPath(file);
  // On failure the renderer shows the path so the user can open it by hand.
  return error ? { ok: false, path: file, error } : { ok: true, path: file };
}

/* --------------------------------------------------------------- window */

function isVisibleOnSomeDisplay(bounds) {
  return screen.getAllDisplays().some(({ workArea }) =>
    bounds.x < workArea.x + workArea.width - 80 &&
    bounds.x + bounds.width > workArea.x + 80 &&
    bounds.y < workArea.y + workArea.height - 60 &&
    bounds.y + bounds.height > workArea.y + 60,
  );
}

/** Remembered bounds, unless the file is invalid or points off every display. */
function loadWindowState() {
  const fallback = { bounds: { ...DEFAULT_BOUNDS }, maximized: false };

  let saved;
  try {
    saved = JSON.parse(fs.readFileSync(windowStatePath(), "utf8"));
  } catch {
    return fallback;
  }

  const { width, height, x, y } = saved?.bounds ?? {};
  if (!Number.isFinite(width) || !Number.isFinite(height)) return fallback;
  if (width < MIN_SIZE.width || height < MIN_SIZE.height) return fallback;

  const bounds = { width: Math.round(width), height: Math.round(height) };
  if (Number.isFinite(x) && Number.isFinite(y)) {
    const placed = { ...bounds, x: Math.round(x), y: Math.round(y) };
    if (!isVisibleOnSomeDisplay(placed)) return fallback;
    Object.assign(bounds, { x: placed.x, y: placed.y });
  }

  return { bounds, maximized: Boolean(saved.maximized) };
}

let saveTimer = null;

function saveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    const bounds = mainWindow.getNormalBounds();
    fs.mkdirSync(path.dirname(windowStatePath()), { recursive: true });
    fs.writeFileSync(
      windowStatePath(),
      JSON.stringify({ bounds, maximized: mainWindow.isMaximized() }, null, 2),
    );
  } catch (error) {
    console.error("[openchat] could not save window state", error);
  }
}

function scheduleWindowStateSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveWindowState, 400);
}

function createWindow(url) {
  const state = loadWindowState();

  mainWindow = new BrowserWindow({
    ...state.bounds,
    minWidth: MIN_SIZE.width,
    minHeight: MIN_SIZE.height,
    show: false,
    title: "OpenChat",
    backgroundColor: "#f8fafc",
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      // Explicit even though these are Electron's defaults, so a regression is visible.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once("ready-to-show", () => mainWindow.show());
  if (state.maximized) mainWindow.maximize();

  mainWindow.on("resize", scheduleWindowStateSave);
  mainWindow.on("move", scheduleWindowStateSave);
  mainWindow.on("close", saveWindowState);
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  // Links leave the app: no in-window navigation to the wider web.
  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:\/\//i.test(target)) void shell.openExternal(target);
    return { action: "deny" };
  });

  // Only the local server may load in this window; anything else goes outward.
  const isAppUrl = (target) => Boolean(serverUrl) && new URL(target).origin === new URL(serverUrl).origin;
  mainWindow.webContents.on("will-navigate", (event, target) => {
    if (isAppUrl(target)) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(target)) void shell.openExternal(target);
  });

  mainWindow.loadURL(url).catch((error) => {
    console.error("[openchat] failed to load window", error);
  });

  return mainWindow;
}

/* ------------------------------------------------------------------ menu */

function buildMenu() {
  const isMac = process.platform === "darwin";

  const setKeyItem = {
    label: "Set API Key…",
    accelerator: "CmdOrCtrl+Shift+K",
    click: () => {
      void openKeyFile();
    },
  };

  const restartItem = IS_DEV
    ? { label: "Reload Window", click: () => mainWindow?.reload() }
    : {
        label: "Restart Server",
        click: async () => {
          try {
            await restartServer();
          } catch (error) {
            dialog.showErrorBox("OpenChat could not restart", String(error?.message ?? error));
          }
        },
      };

  const viewSubmenu = [
    ...(IS_DEV
      ? [
          { role: "reload" },
          { role: "forceReload" },
          { role: "toggleDevTools" },
          { type: "separator" },
        ]
      : []),
    { role: "resetZoom" },
    { role: "zoomIn" },
    { role: "zoomOut" },
    { type: "separator" },
    { role: "togglefullscreen" },
  ];

  const template = [];

  if (isMac) {
    template.push({
      label: app.name,
      submenu: [
        { role: "about" },
        { type: "separator" },
        setKeyItem,
        restartItem,
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    });
  } else {
    template.push({
      label: "File",
      submenu: [setKeyItem, restartItem, { type: "separator" }, { role: "quit" }],
    });
  }

  template.push(
    { role: "editMenu" },
    { label: "View", submenu: viewSubmenu },
    { role: "windowMenu" },
  );

  if (!isMac) {
    template.push({
      label: "Help",
      submenu: [
        {
          label: "About OpenChat",
          click: () => {
            void dialog.showMessageBox({
              type: "info",
              title: "About OpenChat",
              message: `OpenChat ${app.getVersion()}`,
              detail: "An unrestricted, self-hosted chat interface. No account, no limits.",
              buttons: ["OK"],
            });
          },
        },
      ],
    });
  }

  return Menu.buildFromTemplate(template);
}

/* ------------------------------------------------------------- lifecycle */

async function bootstrap() {
  Menu.setApplicationMenu(buildMenu());

  try {
    if (IS_DEV) {
      serverUrl = DEV_URL;
    } else if (!serverUrl) {
      await startNextServer();
    }
    createWindow(serverUrl);
  } catch (error) {
    dialog.showErrorBox(
      "OpenChat could not start",
      `${error?.message ?? error}\n\nBuild the app first with "npm run build", then try again.`,
    );
    app.quit();
  }
}

const hasLock = app.requestSingleInstanceLock();

if (!hasLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  // IPC is reachable from any renderer in this app, so only answer our own window.
  const fromApp = (event) =>
    Boolean(mainWindow) && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents;

  ipcMain.handle("openchat:key-file-path", (event) =>
    fromApp(event) ? keyFilePath() : Promise.reject(new Error("Unexpected sender.")),
  );

  ipcMain.handle("openchat:open-key-file", async (event) => {
    if (!fromApp(event)) return { ok: false, path: "", error: "Unexpected sender." };
    try {
      return await openKeyFile();
    } catch (error) {
      return { ok: false, path: keyFilePath(), error: String(error?.message ?? error) };
    }
  });

  ipcMain.handle("openchat:restart-server", async (event) => {
    if (!fromApp(event)) return { ok: false, error: "Unexpected sender." };
    try {
      await restartServer();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error) };
    }
  });

  app.whenReady().then(() => {
    if (process.platform === "win32") app.setAppUserModelId("com.openchat.app");
    // Deny camera, mic, notifications and friends; the app needs none of them.
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) =>
      callback(false),
    );
    void bootstrap();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) void bootstrap();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });

  app.on("before-quit", () => {
    quitting = true;
    if (saveTimer) clearTimeout(saveTimer);
    saveWindowState();
    stopNextServer();
  });
}
