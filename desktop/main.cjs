// Desktop app: a window on the local server, plus updates.
// Any change to this folder or to the Electron version requires a new installer (see README).
const { app, BrowserWindow, Menu, dialog, net, session, shell } = require('electron');
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { createUpdater, shellHash } = require('./updater.cjs');

const ROOT = join(__dirname, '..'),
  PKG = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const readText = name => (existsSync(join(__dirname, name)) ? readFileSync(join(__dirname, name), 'utf8').trim() : '');
// Written by scripts/prepare-build.mjs when an installer is built.
const BUILD = JSON.parse(readText('build-info.json') || '{}');
// The folder keeps the first name of the app: renaming it would lose the collection.
const HOME = process.env.COLLECTION_MAGIC_HOME || join(app.getPath('appData'), 'Collection Magic');
// For development only: the installed app talks to GitHub and nothing else.
const TEST_API = app.isPackaged ? undefined : process.env.COLLECTION_MAGIC_API;
const CONFIRM_TIMEOUT = Number(process.env.COLLECTION_MAGIC_CONFIRM_TIMEOUT) || 45000;
app.setName('Rosace');
mkdirSync(HOME, { recursive: true });
app.setPath('userData', HOME);

let win = null,
  server = null,
  quitting = false;
async function restart() {
  quitting = true;
  try {
    await server?.close();
  } catch {}
  app.relaunch();
  app.exit(0);
}
const updater = createUpdater({
  versionsDir: join(HOME, 'versions'),
  bundledVersion: PKG.version,
  bundledDir: join(ROOT, 'app'),
  shell: BUILD.shell || shellHash(__dirname, process.versions.electron),
  repository: BUILD.repository || process.env.COLLECTION_MAGIC_REPOSITORY,
  publicKey: (app.isPackaged || TEST_API) && readText('update-public-key.pem'),
  api: TEST_API,
  fetch: (url, options) => net.fetch(url, options),
  restart,
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app
    .whenReady()
    .then(launch)
    .catch(e => {
      console.error(e);
      dialog.showErrorBox('Rosace', e.message);
      app.exit(1);
    });
}
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
app.on('activate', () => {
  if (!win && server) openWindow();
});
app.on('before-quit', async e => {
  if (!server || quitting) return;
  e.preventDefault();
  quitting = true;
  try {
    await server.close();
  } finally {
    app.exit(0);
  }
});

async function launch() {
  const selected = updater.select();
  try {
    const { startServer } = await import(pathToFileURL(join(selected.dir, 'server.mjs')).href);
    // Keep the same port from one run to the next: display preferences are tied to it.
    server = await startServer({
      dataDir: join(HOME, 'data'),
      ports: Array.from({ length: 10 }, (_, i) => 43217 + i),
      requireKey: true,
      updater,
      version: selected.version,
    });
  } catch (e) {
    if (!selected.needsConfirmation) throw e;
    console.error(`Version ${selected.version} failed to start, rolling back:`, e.message);
    updater.rollBack();
    return restart();
  }
  // A freshly installed version has to display its UI, otherwise the previous one comes back.
  if (selected.needsConfirmation)
    setTimeout(() => {
      if (updater.isPending()) {
        console.error(`Version ${selected.version} did not confirm its startup, rolling back`);
        updater.rollBack();
        restart();
      }
    }, CONFIRM_TIMEOUT);
  session.defaultSession.setPermissionRequestHandler((_, permission, allow) =>
    allow(permission === 'clipboard-sanitized-write'),
  );
  buildMenu(app.getLocale().split('-')[0]);
  openWindow();
  setTimeout(() => updater.check(), 4000);
  setInterval(() => updater.check(), 6 * 3600e3);
}

function openWindow() {
  const boundsFile = join(HOME, 'window.json');
  let bounds = {};
  try {
    bounds = JSON.parse(readFileSync(boundsFile, 'utf8'));
  } catch {}
  win = new BrowserWindow({
    width: bounds.width || 1280,
    height: bounds.height || 860,
    minWidth: 380,
    minHeight: 500,
    backgroundColor: '#120d1a',
    title: 'Rosace',
    autoHideMenuBar: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  if (bounds.maximized) win.maximize();
  win.on('close', () => {
    try {
      writeFileSync(boundsFile, JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() }));
    } catch {}
  });
  win.on('closed', () => {
    win = null;
  });
  const isOwnPage = url => {
    try {
      return new URL(url).origin === server.url;
    } catch {
      return false;
    }
  };
  win.webContents.on('will-navigate', (e, url) => {
    if (!isOwnPage(url)) e.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const u = new URL(url);
      if (u.protocol === 'https:' && ['scryfall.com', 'github.com'].includes(u.hostname)) shell.openExternal(url);
    } catch {}
    return { action: 'deny' };
  });
  win.webContents.on('did-finish-load', async () => {
    buildMenu(await win?.webContents.executeJavaScript('document.documentElement.lang').catch(() => ''));
  });
  win.loadURL(`${server.url}/?key=${server.key}`);
}

/* The menu speaks the language of the page, which knows the one chosen in the settings. */
const MENU = {
  fr: {
    file: 'Fichier',
    data: 'Ouvrir le dossier des données',
    close: 'Fermer',
    quit: 'Quitter',
    edit: 'Édition',
    undo: 'Annuler la saisie',
    redo: 'Rétablir',
    cut: 'Couper',
    copy: 'Copier',
    paste: 'Coller',
    selectAll: 'Tout sélectionner',
    view: 'Affichage',
    reload: 'Recharger',
    zoomIn: 'Agrandir',
    zoomOut: 'Réduire',
    resetZoom: 'Taille normale',
    togglefullscreen: 'Plein écran',
  },
  en: {
    file: 'File',
    data: 'Open the data folder',
    close: 'Close',
    quit: 'Quit',
    edit: 'Edit',
    undo: 'Undo typing',
    redo: 'Redo',
    cut: 'Cut',
    copy: 'Copy',
    paste: 'Paste',
    selectAll: 'Select all',
    view: 'View',
    reload: 'Reload',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    resetZoom: 'Actual size',
    togglefullscreen: 'Full screen',
  },
};
function buildMenu(lang) {
  const isMac = process.platform === 'darwin',
    text = MENU[lang] ?? MENU.en,
    item = role => ({ role, label: text[role] });
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(isMac ? [{ role: 'appMenu' }] : []),
      {
        label: text.file,
        submenu: [
          { label: text.data, click: () => shell.openPath(join(HOME, 'data')) },
          { type: 'separator' },
          item(isMac ? 'close' : 'quit'),
        ],
      },
      {
        label: text.edit,
        submenu: [
          item('undo'),
          item('redo'),
          { type: 'separator' },
          item('cut'),
          item('copy'),
          item('paste'),
          item('selectAll'),
        ],
      },
      {
        label: text.view,
        submenu: [
          ...['reload', 'zoomIn', 'zoomOut', 'resetZoom', 'togglefullscreen'].map(item),
          ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }]),
        ],
      },
    ]),
  );
}
