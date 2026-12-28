// Runs before an installer is built: records which repository to update from and the shell fingerprint.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..'),
  { shellHash } = createRequire(import.meta.url)('../desktop/updater.cjs');
const fail = message => {
  console.error(message);
  process.exit(1);
};
/* Set by GitHub Actions; read from the "origin" remote on a developer machine. */
function findRepository() {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
  try {
    return /github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\s*$/.exec(
      execFileSync('git', ['remote', 'get-url', 'origin'], {
        cwd: ROOT,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }),
    )?.[1];
  } catch {}
}

if (!existsSync(join(ROOT, 'desktop/update-public-key.pem')))
  fail('Missing public key. Run "npm run keys", then commit desktop/update-public-key.pem.');
const repository = findRepository();
if (!repository) fail('Unknown GitHub repository. Add an "origin" remote or set GITHUB_REPOSITORY=owner/name.');
const { electron } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).devDependencies;
const info = { repository, shell: shellHash(join(ROOT, 'desktop'), electron) };
writeFileSync(join(ROOT, 'desktop/build-info.json'), JSON.stringify(info, null, 2) + '\n');
console.log(`Building for ${info.repository}, shell ${info.shell}`);
