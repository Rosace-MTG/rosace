// Mise à jour depuis les releases GitHub.
// Une release contient « application.json » (le dossier app/ et sa version) et « application.sig »,
// sa signature Ed25519. Rien n'est écrit sur le disque tant que la signature n'est pas vérifiée
// avec la clé publique livrée dans l'application.
const { verify, createHash } = require('node:crypto');
const { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } = require('node:fs');
const { dirname, join } = require('node:path');

const VERSION = /^\d+\.\d+\.\d+$/, CHEMIN = /^(?!\.)[\w-][\w.-]*(\/(?!\.)[\w-][\w.-]*)*$/, MAX = 20 * 1024 * 1024;
function comparer(a, b) { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; }

/* Empreinte du « socle » : ce dossier et la version d'Electron. Si elle change, il faut un nouvel installeur. */
function empreinte(dossier, electron) {
  const h = createHash('sha256').update('electron ' + electron + '\n');
  for (const f of readdirSync(dossier).filter(f => /\.(cjs|pem)$/.test(f)).sort()) h.update(f + '\n' + readFileSync(join(dossier, f), 'utf8').replace(/\r\n/g, '\n'));
  return h.digest('hex').slice(0, 16);
}

/* Vérifie la signature puis le contenu ; lève une erreur au moindre doute. */
function ouvrir(donnees, signature, clePublique) {
  const sig = Buffer.from(String(signature).trim(), 'base64');
  if (sig.length !== 64 || !verify(null, donnees, clePublique, sig)) throw new Error('signature invalide, mise à jour refusée');
  const p = JSON.parse(donnees.toString('utf8'));
  if (p.nom !== 'collection-magic' || !VERSION.test(p.version) || typeof p.fichiers !== 'object' || !p.fichiers['serveur.mjs']) throw new Error('contenu de la mise à jour invalide');
  for (const f of Object.keys(p.fichiers)) if (!CHEMIN.test(f)) throw new Error('chemin interdit dans la mise à jour : ' + f);
  return p;
}

function creer({ dossier, embarquee, dossierEmbarque, socle, depot, clePublique, fetch, api = 'https://api.github.com', redemarrer }) {
  mkdirSync(dossier, { recursive: true });
  const fEtat = join(dossier, 'etat.json');
  const lire = () => { try { return JSON.parse(readFileSync(fEtat, 'utf8')); } catch { return {}; } };
  const ecrire = e => { writeFileSync(fEtat + '.tmp', JSON.stringify(e)); renameSync(fEtat + '.tmp', fEtat); };
  const utilisable = v => !!v && VERSION.test(v) && comparer(v, embarquee) > 0 && existsSync(join(dossier, v, 'serveur.mjs'));
  let courante = embarquee, paquet = null, ui = { statut: 'inconnu' };

  /* Abandonne la version active et revient à la précédente (ou à celle de l'installeur). */
  function abandonner(e = lire()) { ecrire({ socle, active: utilisable(e.precedente) ? e.precedente : null, confirmee: true, refusee: e.active }); }

  return {
    /* À appeler une fois au démarrage : quelle version charger ? */
    choisir() {
      let e = lire();
      if (e.active && (e.socle !== socle || !utilisable(e.active))) { e = { refusee: e.refusee }; ecrire(e); }
      if (e.active && !e.confirmee) { if (e.essais >= 1) { abandonner(e); e = lire(); } else { e.essais = 1; ecrire(e); } }
      for (const n of readdirSync(dossier)) if (n !== 'etat.json' && n !== e.active && n !== e.precedente) rmSync(join(dossier, n), { recursive: true, force: true });
      courante = e.active || embarquee;
      return { version: courante, dossier: e.active ? join(dossier, e.active) : dossierEmbarque, aConfirmer: !!e.active && !e.confirmee };
    },
    /* L'interface a démarré correctement : la version est gardée. Renvoie true juste après une mise à jour. */
    pret() { const e = lire(); if (!e.active || e.confirmee || e.active !== courante) return false; ecrire({ ...e, confirmee: true, essais: 0 }); return true; },
    /* Vrai tant que la nouvelle version n'a pas confirmé son démarrage. */
    choixEnAttente() { const e = lire(); return !!e.active && !e.confirmee && e.active === courante; },
    abandonner: () => abandonner(),
    etat: () => ({ ...ui }),
    async chercher() {
      if (!depot || !clePublique) return ui = { statut: 'inactif' };
      if (ui.statut === 'installation') return ui;
      try {
        const r = await fetch(`${api}/repos/${depot}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
        if (r.status === 404) return ui = { statut: 'a-jour' };
        if (!r.ok) throw new Error('GitHub répond ' + r.status);
        const rel = await r.json(), v = String(rel.tag_name || '').replace(/^v/, '');
        if (!VERSION.test(v) || comparer(v, courante) <= 0) { paquet = null; return ui = { statut: 'a-jour' }; }
        const base = { version: v, page: `https://github.com/${depot}/releases/tag/v${v}`, notes: String(rel.body || '').slice(0, 4000) };
        if (lire().refusee === v) return ui = { ...base, statut: 'refusee' };
        const prendre = async nom => {
          const a = (rel.assets || []).find(x => x.name === nom); if (!a) throw new Error(`« ${nom} » manque dans la release`);
          if (!String(a.browser_download_url).startsWith(api === 'https://api.github.com' ? `https://github.com/${depot}/releases/download/` : api)) throw new Error('adresse de téléchargement inattendue');
          const d = await fetch(a.browser_download_url); if (!d.ok) throw new Error('GitHub répond ' + d.status);
          const b = Buffer.from(await d.arrayBuffer()); if (b.length > MAX) throw new Error('fichier trop volumineux'); return b;
        };
        const p = ouvrir(await prendre('application.json'), await prendre('application.sig'), clePublique);
        // La version signée fait foi : une ancienne archive republiée sous un nouveau nom est refusée.
        if (p.version !== v) throw new Error('la version signée ne correspond pas à la release');
        if (p.socle !== socle) { paquet = null; return ui = { ...base, statut: 'installeur' }; }
        paquet = p; return ui = { ...base, statut: 'dispo' };
      } catch (e) { return ui = { ...ui, statut: ui.statut === 'dispo' || ui.statut === 'installeur' ? ui.statut : 'erreur', message: e.message }; }
    },
    async installer() {
      if (!paquet) throw new Error('aucune mise à jour prête');
      const v = paquet.version, tmp = join(dossier, 'tmp-' + process.pid), fin = join(dossier, v);
      ui = { ...ui, statut: 'installation' };
      try {
        rmSync(tmp, { recursive: true, force: true });
        for (const [f, b64] of Object.entries(paquet.fichiers)) { const c = join(tmp, f); mkdirSync(dirname(c), { recursive: true }); writeFileSync(c, Buffer.from(b64, 'base64')); }
        rmSync(fin, { recursive: true, force: true }); renameSync(tmp, fin);
        ecrire({ socle, active: v, confirmee: false, essais: 0, precedente: courante === embarquee ? null : courante });
      } catch (e) { ui = { ...ui, statut: 'dispo', message: e.message }; throw e; }
      setTimeout(redemarrer, 600);
    },
  };
}
module.exports = { creer, ouvrir, comparer, empreinte };
