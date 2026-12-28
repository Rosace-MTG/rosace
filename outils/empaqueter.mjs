// Crée et signe la mise à jour publiée dans une release : application.json + application.sig.
import { createPrivateKey, sign } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const R = join(import.meta.dirname, '..'), { empreinte, ouvrir } = createRequire(import.meta.url)('../bureau/maj.cjs');
const pkg = JSON.parse(readFileSync(join(R, 'package.json'), 'utf8')), sortie = process.env.SORTIE || join(R, 'sortie'), arret = m => { console.error(m); process.exit(1); };
const tag = process.env.GITHUB_REF_NAME; if (tag && tag !== 'v' + pkg.version) arret(`Le tag ${tag} ne correspond pas à la version ${pkg.version} de package.json. Utilise « npm version ».`);
if (!process.env.SIGNATURE_MAJ) arret('Secret SIGNATURE_MAJ absent : ajoute la clé privée aux secrets du dépôt.');
const app = join(R, 'app'), fichiers = {};
for (const e of readdirSync(app, { recursive: true, withFileTypes: true })) if (e.isFile()) { const c = join(e.parentPath, e.name); fichiers[c.slice(app.length + 1).replaceAll('\\', '/')] = readFileSync(c).toString('base64'); }
const donnees = Buffer.from(JSON.stringify({ nom: 'collection-magic', version: pkg.version, socle: empreinte(join(R, 'bureau'), pkg.devDependencies.electron), fichiers }));
const sig = sign(null, donnees, createPrivateKey(process.env.SIGNATURE_MAJ)).toString('base64');
try { ouvrir(donnees, sig, readFileSync(join(R, 'bureau/cle-publique.pem'), 'utf8')); } catch (e) { arret('La clé privée ne correspond pas à bureau/cle-publique.pem. ' + e.message); }
mkdirSync(sortie, { recursive: true }); writeFileSync(join(sortie, 'application.json'), donnees); writeFileSync(join(sortie, 'application.sig'), sig);
console.log(`Mise à jour ${pkg.version} signée : ${Object.keys(fichiers).length} fichiers, ${Math.round(donnees.length / 1024)} Ko`);
