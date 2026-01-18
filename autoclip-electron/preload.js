// Electron Preload Script
// Provides secure bridge between renderer and main process

const { contextBridge, ipcRenderer } = require("electron");

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld("electronAPI", {
  // Send commands to Python backend
  startEngine: (payload) => ipcRenderer.invoke("start-engine", payload),
  stopEngine: () => ipcRenderer.invoke("stop-engine"),

  // File system operations
  selectFile: () => ipcRenderer.invoke("select-file"),
  selectFolder: () => ipcRenderer.invoke("select-folder"),
  showItemInFolder: (path) => ipcRenderer.invoke("show-item-in-folder", path),
  showItemInFolder: (path) => ipcRenderer.invoke("show-item-in-folder", path),
  deleteFile: (path) => ipcRenderer.invoke("delete-file", path),
  copyFiles: (data) => ipcRenderer.invoke("copy-files", data),
  openExternal: (url) => ipcRenderer.invoke("open-external", url),

  // Receive events from Python backend
  onEvent: (callback) => {
    ipcRenderer.on("engine-event", (event, data) => callback(event, data));
  },

  // Remove event listeners
  removeEventListener: (channel) => {
    ipcRenderer.removeAllListeners(channel);
  },

  // Get app state
  getAppState: () => ipcRenderer.invoke("get-app-state"),

  // Update app state
  updateAppState: (state) => ipcRenderer.invoke("update-app-state", state),

  // Data persistence
  getHistory: () => ipcRenderer.invoke("get-history"),
  getClips: () => ipcRenderer.invoke("get-clips"),
  
  // Utility
  getDownloadsPath: () => ipcRenderer.invoke("get-downloads-path"),
});

// Log that preload script loaded
console.log("Preload script loaded successfully");
