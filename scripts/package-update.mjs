// Builds and signs the update published with a release: update.json + update.sig.
import { createPrivateKey, sign } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..'),
  { APP_NAME, PAYLOAD, SIGNATURE, openPayload, shellHash } = createRequire(import.meta.url)('../desktop/updater.cjs');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')),
  output = process.env.OUTPUT_DIR || join(ROOT, 'dist');
const fail = message => {
  console.error(message);
  process.exit(1);
};

const tag = process.env.GITHUB_REF_NAME;
if (tag && tag !== 'v' + pkg.version)
  fail(`Tag ${tag} does not match version ${pkg.version} in package.json. Use "npm version".`);
if (!process.env.UPDATE_SIGNING_KEY) fail('Missing UPDATE_SIGNING_KEY: add the private key to the repository secrets.');

/* Tolerates a key pasted without its BEGIN/END lines or with its line breaks lost. */
function readSigningKey(text) {
  try {
    const der = Buffer.from(text.replace(/-----[^-]*-----|\\n|\s/g, ''), 'base64');
    return createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
  } catch {
    fail('UPDATE_SIGNING_KEY is not a private key. Paste the whole content of update-private-key.pem in the secret.');
  }
}

const appDir = join(ROOT, 'app'),
  files = {};
for (const entry of readdirSync(appDir, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const path = join(entry.parentPath, entry.name);
  files[path.slice(appDir.length + 1).replaceAll('\\', '/')] = readFileSync(path).toString('base64');
}
const data = Buffer.from(
  JSON.stringify({
    name: APP_NAME,
    version: pkg.version,
    shell: shellHash(join(ROOT, 'desktop'), pkg.devDependencies.electron),
    files,
  }),
);
const signature = sign(null, data, readSigningKey(process.env.UPDATE_SIGNING_KEY)).toString('base64');
try {
  openPayload(data, signature, readFileSync(join(ROOT, 'desktop/update-public-key.pem'), 'utf8'));
} catch (e) {
  fail('The private key does not match desktop/update-public-key.pem: ' + e.message);
}
mkdirSync(output, { recursive: true });
writeFileSync(join(output, PAYLOAD), data);
writeFileSync(join(output, SIGNATURE), signature);
console.log(`Signed update ${pkg.version}: ${Object.keys(files).length} files, ${Math.round(data.length / 1024)} KB`);
