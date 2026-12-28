// À lancer une seule fois : crée la paire de clés qui signe les mises à jour.
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const R = join(import.meta.dirname, '..'), pub = join(R, 'bureau', 'cle-publique.pem'), priv = join(R, 'cle-privee.pem');
if (existsSync(pub) || existsSync(priv)) { console.error('Une clé existe déjà. La remplacer couperait la mise à jour des applications déjà installées.'); process.exit(1); }
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
writeFileSync(pub, publicKey.export({ type: 'spki', format: 'pem' }));
writeFileSync(priv, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
console.log(`Clé publique : bureau/cle-publique.pem (à committer)
Clé privée   : cle-privee.pem (jamais dans le dépôt, déjà ignorée par git)

Ajoute la clé privée aux secrets du dépôt GitHub, sous le nom SIGNATURE_MAJ :
  Settings > Secrets and variables > Actions > New repository secret
Puis range cle-privee.pem dans ton gestionnaire de mots de passe et supprime le fichier.`);
