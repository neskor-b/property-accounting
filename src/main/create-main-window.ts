import { BrowserWindow, screen, shell } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { developerLinkedInUrl } from '../shared/developer-profile';
import { docxtemplaterDocumentationUrl } from '../shared/document-templates/document-template-documentation';

const maximumWindowWidth = 1920;
const maximumWindowHeight = 1200;
const windowChromeHeight = 44;
const windowChromeBackground = '#EEF2F6';
const windowChromeForeground = '#273444';

type ApplicationUrlInput = {
  readonly developmentServerUrl?: string;
  readonly rendererDirectory: string;
  readonly rendererName: string;
};

type WindowSecurityTarget = Pick<BrowserWindow, 'webContents'>;
type ExternalLinks = {
  readonly openExternal: (url: string) => Promise<void>;
  readonly reportFailure: (error: unknown) => void;
};

const developmentLoopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

export function applicationUrlFrom(input: ApplicationUrlInput): string {
  if (input.developmentServerUrl) {
    const developmentUrl = new URL(input.developmentServerUrl);
    if (!['http:', 'https:'].includes(developmentUrl.protocol)) {
      throw new Error('Development server URL must use HTTP or HTTPS');
    }
    if (developmentUrl.username || developmentUrl.password) {
      throw new Error('Development server URL must not include credentials');
    }
    if (!developmentLoopbackHosts.has(developmentUrl.hostname)) {
      throw new Error('Development server URL must use a loopback host');
    }
    return developmentUrl.href;
  }
  return pathToFileURL(
    path.join(input.rendererDirectory, `../renderer/${input.rendererName}/index.html`),
  ).href;
}

export function resolveApplicationUrl(): string {
  return applicationUrlFrom({
    developmentServerUrl: MAIN_WINDOW_VITE_DEV_SERVER_URL,
    rendererDirectory: __dirname,
    rendererName: MAIN_WINDOW_VITE_NAME,
  });
}

function isExpectedApplicationDocument(navigationUrl: string, applicationUrl: string): boolean {
  try {
    const navigation = new URL(navigationUrl);
    const expected = new URL(applicationUrl);
    navigation.hash = '';
    expected.hash = '';
    return navigation.href === expected.href;
  } catch {
    return false;
  }
}

export function configureWindowSecurity(
  target: WindowSecurityTarget,
  applicationUrl: string,
  externalLinks: ExternalLinks = {
    openExternal: (url) => shell.openExternal(url),
    reportFailure: (error) =>
      console.error('Не вдалося відкрити зовнішнє посилання', error),
  },
): void {
  const guardNavigation = (event: Electron.Event, navigationUrl: string): void => {
    if (!isExpectedApplicationDocument(navigationUrl, applicationUrl)) {
      event.preventDefault();
    }
  };
  target.webContents.on('will-navigate', guardNavigation);
  target.webContents.on('will-redirect', guardNavigation);
  target.webContents.setWindowOpenHandler(({ url }) => {
    if (url === docxtemplaterDocumentationUrl || url === developerLinkedInUrl) {
      void Promise.resolve()
        .then(() => externalLinks.openExternal(url))
        .catch(externalLinks.reportFailure);
    }
    return { action: 'deny' };
  });
}

export function isExpectedApplicationUrl(candidateUrl: string, applicationUrl: string): boolean {
  return isExpectedApplicationDocument(candidateUrl, applicationUrl);
}

export function createMainWindow(applicationUrl: string): BrowserWindow {
  const { width: workAreaWidth, height: workAreaHeight } = screen.getPrimaryDisplay().workArea;
  const isMacOs = process.platform === 'darwin';

  const mainWindow = new BrowserWindow({
    width: Math.min(workAreaWidth, maximumWindowWidth),
    height: Math.min(workAreaHeight, maximumWindowHeight),
    minWidth: 1024,
    minHeight: 680,
    center: true,
    title: 'AssetLedger',
    titleBarStyle: isMacOs ? 'hiddenInset' : 'hidden',
    titleBarOverlay: {
      color: windowChromeBackground,
      symbolColor: windowChromeForeground,
      height: windowChromeHeight,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  configureWindowSecurity(mainWindow, applicationUrl);
  void mainWindow.loadURL(applicationUrl);

  return mainWindow;
}
