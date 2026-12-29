// Runs when main changes: bumps the version and pushes its tag if a merged pull request changed the app.
// Labels of the pull request choose the version: "major", "patch" or "bug", "no-release"; minor otherwise.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

const {
  GITHUB_SHA: sha,
  GITHUB_REPOSITORY: repository,
  GITHUB_RUN_ATTEMPT: attempt,
  GITHUB_OUTPUT: output,
} = process.env;
const run = (command, ...args) =>
  execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const lines = text => text.split('\n').filter(Boolean);
/* What ends up in the installers or in the update. */
const SHIPPED = /^(app|desktop|assets)\/|^(electron-builder\.yml|package\.json)$/;

function release(tag, why) {
  console.log(`${tag ? `Releasing ${tag}` : 'No release'}: ${why}`);
  if (tag && output) appendFileSync(output, `tag=${tag}\n`);
  process.exit();
}

const [tagged] = lines(run('git', 'tag', '--contains', sha, '--sort=creatordate', 'v*'));
if (tagged) {
  // The whole run was started again: finish the release it had begun.
  const published = lines(run('gh', 'api', '--paginate', `repos/${repository}/releases`, '--jq', '.[].tag_name'));
  if (attempt > 1 && !published.includes(tagged)) release(tagged, 'its version already exists, but not its release');
  release(null, `already part of ${tagged}`);
}

const pulls = JSON.parse(run('gh', 'api', `repos/${repository}/commits/${sha}/pulls`)),
  pull = pulls.find(p => p.merged_at && p.merge_commit_sha === sha && p.base.ref === 'main');
if (!pull) release(null, 'this commit does not come from a pull request');
const labels = pull.labels.map(l => l.name);
if (labels.includes('no-release')) release(null, `#${pull.number} has the "no-release" label`);
const files = lines(
  run('gh', 'api', '--paginate', `repos/${repository}/pulls/${pull.number}/files`, '--jq', '.[].filename'),
);
if (!files.some(f => SHIPPED.test(f))) release(null, `#${pull.number} does not change the app`);

const bump = labels.includes('major') ? 'major' : labels.some(l => l === 'patch' || l === 'bug') ? 'patch' : 'minor';
const tag = run('npm', 'version', bump);
run('git', 'push', '--atomic', 'origin', 'HEAD:refs/heads/main', `refs/tags/${tag}`);
release(tag, `${bump} version for #${pull.number}`);
