// Run once: creates the key pair that signs updates.
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..'),
  publicFile = join(ROOT, 'desktop', 'update-public-key.pem'),
  privateFile = join(ROOT, 'update-private-key.pem');
if (existsSync(publicFile) || existsSync(privateFile)) {
  console.error('A key already exists. Replacing it would cut off updates for every installed app.');
  process.exit(1);
}
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
writeFileSync(publicFile, publicKey.export({ type: 'spki', format: 'pem' }));
writeFileSync(privateFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
console.log(`Public key:  desktop/update-public-key.pem (commit it)
Private key: update-private-key.pem (never commit it, git already ignores it)

Add the content of the private key to the GitHub repository secrets, as UPDATE_SIGNING_KEY:
  Settings > Secrets and variables > Actions > New repository secret
Then store update-private-key.pem in your password manager and delete the file.`);
