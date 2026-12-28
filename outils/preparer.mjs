// Avant la construction d'un installeur : fige l'empreinte du socle dans l'application.
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const R = join(import.meta.dirname, '..'), { empreinte } = createRequire(import.meta.url)('../bureau/maj.cjs');
if (!existsSync(join(R, 'bureau/cle-publique.pem'))) { console.error('Clé publique absente : lance d’abord « npm run cles » et committe bureau/cle-publique.pem.'); process.exit(1); }
const electron = JSON.parse(readFileSync(join(R, 'package.json'), 'utf8')).devDependencies.electron;
writeFileSync(join(R, 'bureau/empreinte.txt'), empreinte(join(R, 'bureau'), electron));
