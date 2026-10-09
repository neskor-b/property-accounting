export const ipcChannels = Object.freeze({
  homeGetDashboard: 'accounting:home:get-dashboard',
} as const);

export type IpcChannel = (typeof ipcChannels)[keyof typeof ipcChannels];
