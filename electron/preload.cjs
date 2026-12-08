"use strict";

const { contextBridge, ipcRenderer } = require("electron");

// Only what the setup screen needs: where the key file is, open it, restart the
// local server. No Node, no fs, no generic IPC.
contextBridge.exposeInMainWorld("openchatDesktop", {
  isDesktop: true,
  keyFilePath: () => ipcRenderer.invoke("openchat:key-file-path"),
  openKeyFile: () => ipcRenderer.invoke("openchat:open-key-file"),
  restartServer: () => ipcRenderer.invoke("openchat:restart-server"),
});
