// Lancement sans l'application de bureau, dans le navigateur.
// npm start        → accessible depuis cet ordinateur uniquement
// npm run reseau   → accessible aussi depuis le wifi, avec le lien à clé affiché
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { demarrer } from './app/serveur.mjs';

const ICI = import.meta.dirname, port = Number(process.env.PORT) || 4321;
try {
  const s = await demarrer({
    donnees: process.env.DONNEES || join(ICI, 'donnees'), ports: [port], reseau: process.argv.includes('--reseau'),
    version: JSON.parse(readFileSync(join(ICI, 'package.json'), 'utf8')).version,
  });
  console.log(`Collection Magic : http://localhost:${s.port}`);
  for (const l of s.liens()) console.log(`Depuis le wifi   : ${l}`);
} catch (e) {
  console.error(e.code === 'EADDRINUSE' ? `Le port ${port} est déjà pris. Essaie avec une autre valeur de PORT, par exemple 4322.` : e.message);
  process.exit(1);
}
