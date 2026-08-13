import { contextBridge, ipcRenderer } from 'electron';
import { createAccountingApi } from './accounting-api';

const accountingApi = createAccountingApi((channel, request) =>
  ipcRenderer.invoke(channel, request),
);

contextBridge.exposeInMainWorld('accountingApi', accountingApi);
