import { contextBridge } from 'electron';
import type { AccountingApi } from '../shared/contracts';

const accountingApi: AccountingApi = Object.freeze({});

contextBridge.exposeInMainWorld('accountingApi', accountingApi);
