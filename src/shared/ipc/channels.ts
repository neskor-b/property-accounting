export const ipcChannels = Object.freeze({
  dataRebuildBalances: 'accounting:data:rebuild-balances',
  dataGetLocation: 'accounting:data:get-location',
  dataRevealDatabase: 'accounting:data:reveal-database',
  dataCreateBackup: 'accounting:data:create-backup',
  dataCheckIntegrity: 'accounting:data:check-integrity',
  dataRestoreBackup: 'accounting:data:restore-backup',
  dataCreateDatabase: 'accounting:data:create-database',
  dataRelaunch: 'accounting:data:relaunch',
  homeGetDashboard: 'accounting:home:get-dashboard',
} as const);

export type IpcChannel = (typeof ipcChannels)[keyof typeof ipcChannels];
