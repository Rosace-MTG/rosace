// Application de bureau : une fenêtre sur le serveur local, plus la mise à jour.
// Toute modification de ce dossier ou de la version d'Electron demande un nouvel installeur (voir README).
const { app, BrowserWindow, Menu, dialog, net, session, shell } = require('electron');
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { creer, empreinte } = require('./maj.cjs');

const RACINE = join(__dirname, '..'), PKG = JSON.parse(readFileSync(join(RACINE, 'package.json'), 'utf8'));
const DOSSIER = process.env.COLLECTION_MAGIC_DOSSIER || join(app.getPath('appData'), 'Collection Magic');
// Réservé aux essais en développement : l'application installée ne parle qu'à GitHub.
const API_ESSAI = app.isPackaged ? undefined : process.env.COLLECTION_MAGIC_API;
app.setName('Collection Magic'); mkdirSync(DOSSIER, { recursive: true }); app.setPath('userData', DOSSIER);

const texte = f => existsSync(join(__dirname, f)) ? readFileSync(join(__dirname, f), 'utf8').trim() : '';
let fenetre = null, serveur = null, enCours = true;
async function redemarrer() { enCours = false; try { await serveur?.fermer(); } catch { } app.relaunch(); app.exit(0); }
const maj = creer({
  dossier: join(DOSSIER, 'versions'), embarquee: PKG.version, dossierEmbarque: join(RACINE, 'app'),
  socle: texte('empreinte.txt') || empreinte(__dirname, process.versions.electron),
  depot: PKG.depot || process.env.COLLECTION_MAGIC_DEPOT, clePublique: (app.isPackaged || API_ESSAI) && texte('cle-publique.pem'), api: API_ESSAI, fetch: (u, o) => net.fetch(u, o), redemarrer,
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (fenetre) { if (fenetre.isMinimized()) fenetre.restore(); fenetre.focus(); } });
  app.whenReady().then(lancer).catch(e => { dialog.showErrorBox('Collection Magic', e.message); app.exit(1); });
}
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (!fenetre && serveur) ouvrir(); });
app.on('before-quit', async e => { if (!serveur || !enCours) return; e.preventDefault(); enCours = false; try { await serveur.fermer(); } finally { app.exit(0); } });

async function lancer() {
  const choix = maj.choisir();
  try {
    const { demarrer } = await import(pathToFileURL(join(choix.dossier, 'serveur.mjs')).href);
    // Port stable d'une fois sur l'autre : les préférences d'affichage y sont rattachées.
    serveur = await demarrer({ donnees: join(DOSSIER, 'donnees'), ports: Array.from({ length: 10 }, (_, i) => 43217 + i), cleObligatoire: true, maj, version: choix.version });
  } catch (e) {
    if (!choix.aConfirmer) throw e;
    maj.abandonner(); return redemarrer();
  }
  // Une version fraîchement installée doit afficher son interface, sinon on revient à la précédente.
  if (choix.aConfirmer) setTimeout(() => { if (maj.choixEnAttente()) { maj.abandonner(); redemarrer(); } }, Number(process.env.COLLECTION_MAGIC_DELAI) || 45000);
  session.defaultSession.setPermissionRequestHandler((_, permission, ok) => ok(permission === 'clipboard-sanitized-write'));
  menu(); ouvrir();
  setTimeout(() => maj.chercher(), 4000); setInterval(() => maj.chercher(), 6 * 3600e3);
}

function ouvrir() {
  const f = join(DOSSIER, 'fenetre.json'); let t = {}; try { t = JSON.parse(readFileSync(f, 'utf8')); } catch { }
  fenetre = new BrowserWindow({ width: t.width || 1280, height: t.height || 860, minWidth: 380, minHeight: 500, backgroundColor: '#0d3b40', title: 'Collection Magic', autoHideMenuBar: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false } });
  if (t.plein) fenetre.maximize();
  fenetre.on('close', () => { try { writeFileSync(f, JSON.stringify({ ...fenetre.getNormalBounds(), plein: fenetre.isMaximized() })); } catch { } });
  fenetre.on('closed', () => { fenetre = null; });
  const chezNous = u => { try { return new URL(u).origin === serveur.url; } catch { return false; } };
  fenetre.webContents.on('will-navigate', (e, u) => { if (!chezNous(u)) e.preventDefault(); });
  fenetre.webContents.setWindowOpenHandler(({ url }) => { try { const u = new URL(url); if (u.protocol === 'https:' && ['scryfall.com', 'github.com'].includes(u.hostname)) shell.openExternal(url); } catch { } return { action: 'deny' }; });
  fenetre.loadURL(`${serveur.url}/?cle=${serveur.cle}`);
}

function menu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'Fichier', submenu: [{ label: 'Ouvrir le dossier des données', click: () => shell.openPath(join(DOSSIER, 'donnees')) }, { type: 'separator' }, process.platform === 'darwin' ? { role: 'close', label: 'Fermer' } : { role: 'quit', label: 'Quitter' }] },
    { label: 'Édition', submenu: [{ role: 'undo', label: 'Annuler la saisie' }, { role: 'redo', label: 'Rétablir' }, { type: 'separator' }, { role: 'cut', label: 'Couper' }, { role: 'copy', label: 'Copier' }, { role: 'paste', label: 'Coller' }, { role: 'selectAll', label: 'Tout sélectionner' }] },
    { label: 'Affichage', submenu: [{ role: 'reload', label: 'Recharger' }, { role: 'zoomIn', label: 'Agrandir' }, { role: 'zoomOut', label: 'Réduire' }, { role: 'resetZoom', label: 'Taille normale' }, { role: 'togglefullscreen', label: 'Plein écran' }, ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }])] },
  ]));
}
