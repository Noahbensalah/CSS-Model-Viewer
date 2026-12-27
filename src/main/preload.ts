import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { Bridge, UpdateState } from './api.ts';

const bridge: Bridge = {
  invoke: (method, ...args) => ipcRenderer.invoke('api', method, args),
  pathForFile: (file) => webUtils.getPathForFile(file),
  onOpenFile: (callback) => { ipcRenderer.on('open-file', (_e, path: string) => callback(path)); },
  onTestEnd: (callback) => { ipcRenderer.on('test-end', () => callback()); },
  onUpdate: (callback) => { ipcRenderer.on('update', (_e, state: UpdateState) => callback(state)); },
};
contextBridge.exposeInMainWorld('bridge', bridge);
