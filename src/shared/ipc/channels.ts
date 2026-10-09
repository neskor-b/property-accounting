export const ipcChannels = Object.freeze({} as const);

export type IpcChannel = (typeof ipcChannels)[keyof typeof ipcChannels];
