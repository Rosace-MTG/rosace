// Updates from GitHub releases.
// A release holds "update.json" (the app/ folder and its version) and "update.sig", its Ed25519
// signature. Nothing is written to disk until the signature has been checked against the public
// key shipped with the app.
const { verify, createHash } = require('node:crypto');
const { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } = require('node:fs');
const { dirname, join } = require('node:path');

const APP_NAME = 'collection-magic',
  PAYLOAD = 'update.json',
  SIGNATURE = 'update.sig',
  GITHUB_API = 'https://api.github.com';
const VERSION = /^\d+\.\d+\.\d+$/,
  SAFE_PATH = /^(?!\.)[\w-][\w.-]*(\/(?!\.)[\w-][\w.-]*)*$/,
  MAX_SIZE = 20 * 1024 * 1024;

class UpdateError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function compareVersions(a, b) {
  const x = a.split('.').map(Number),
    y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/* Fingerprint of the shell: this folder and the Electron version. When it changes, a new installer is needed. */
function shellHash(dir, electronVersion) {
  const hash = createHash('sha256').update('electron ' + electronVersion + '\n');
  for (const file of readdirSync(dir)
    .filter(f => /\.(cjs|pem)$/.test(f))
    .sort())
    hash.update(file + '\n' + readFileSync(join(dir, file), 'utf8').replace(/\r\n/g, '\n'));
  return hash.digest('hex').slice(0, 16);
}

/* Checks the signature, then the content. Throws at the slightest doubt. */
function openPayload(data, signature, publicKey) {
  const sig = Buffer.from(String(signature).trim(), 'base64');
  if (sig.length !== 64 || !verify(null, data, publicKey, sig))
    throw new UpdateError('signature', 'Invalid signature, update refused');
  const payload = JSON.parse(data.toString('utf8'));
  if (
    payload.name !== APP_NAME ||
    !VERSION.test(payload.version) ||
    typeof payload.files !== 'object' ||
    !payload.files['server.mjs']
  )
    throw new UpdateError('payload', 'Invalid update content');
  for (const file of Object.keys(payload.files))
    if (!SAFE_PATH.test(file)) throw new UpdateError('payload', 'Unsafe path in update: ' + file);
  return payload;
}

/**
 * @param versionsDir    where downloaded versions are stored
 * @param bundledVersion version shipped with the installer, located in bundledDir
 * @param repository     "owner/name" on GitHub
 */
function createUpdater({
  versionsDir,
  bundledVersion,
  bundledDir,
  shell,
  repository,
  publicKey,
  fetch,
  api = GITHUB_API,
  restart,
}) {
  mkdirSync(versionsDir, { recursive: true });
  const stateFile = join(versionsDir, 'state.json');
  const readState = () => {
    try {
      return JSON.parse(readFileSync(stateFile, 'utf8'));
    } catch {
      return {};
    }
  };
  const writeState = state => {
    writeFileSync(stateFile + '.tmp', JSON.stringify(state));
    renameSync(stateFile + '.tmp', stateFile);
  };
  const isUsable = v =>
    !!v && VERSION.test(v) && compareVersions(v, bundledVersion) > 0 && existsSync(join(versionsDir, v, 'server.mjs'));
  let current = bundledVersion,
    ready = null,
    status = { status: 'idle' };

  /* Drops the active version and goes back to the previous one, or to the bundled one. */
  function rollBack(state = readState()) {
    writeState({
      shell,
      active: isUsable(state.previous) ? state.previous : null,
      confirmed: true,
      rejected: state.active,
    });
  }

  return {
    /* Call once at startup: which version should be loaded? */
    select() {
      let state = readState();
      if (state.active && (state.shell !== shell || !isUsable(state.active))) {
        state = { rejected: state.rejected };
        writeState(state);
      }
      if (state.active && !state.confirmed) {
        if (state.attempts >= 1) {
          rollBack(state);
          state = readState();
        } else {
          state.attempts = 1;
          writeState(state);
        }
      }
      for (const name of readdirSync(versionsDir))
        if (name !== 'state.json' && name !== state.active && name !== state.previous)
          rmSync(join(versionsDir, name), { recursive: true, force: true });
      current = state.active || bundledVersion;
      return {
        version: current,
        dir: state.active ? join(versionsDir, state.active) : bundledDir,
        needsConfirmation: !!state.active && !state.confirmed,
      };
    },
    /* The UI started properly: keep this version. Returns true right after an update. */
    confirm() {
      const state = readState();
      if (!state.active || state.confirmed || state.active !== current) return false;
      writeState({ ...state, confirmed: true, attempts: 0 });
      return true;
    },
    /* True until the new version has confirmed that it started. */
    isPending() {
      const state = readState();
      return !!state.active && !state.confirmed && state.active === current;
    },
    rollBack: () => rollBack(),
    status: () => ({ ...status }),
    async check() {
      if (!repository || !publicKey) return (status = { status: 'disabled' });
      if (status.status === 'installing') return status;
      const get = async (url, options) => {
        try {
          return await fetch(url, options);
        } catch (e) {
          throw new UpdateError('network', e.message);
        }
      };
      try {
        const res = await get(`${api}/repos/${repository}/releases/latest`, {
          headers: { Accept: 'application/vnd.github+json' },
        });
        if (res.status === 404) return (status = { status: 'up-to-date' });
        if (!res.ok) throw new UpdateError('http', 'GitHub returned ' + res.status);
        const release = await res.json(),
          version = String(release.tag_name || '').replace(/^v/, '');
        if (!VERSION.test(version) || compareVersions(version, current) <= 0) {
          ready = null;
          return (status = { status: 'up-to-date' });
        }
        const info = {
          version,
          url: `https://github.com/${repository}/releases/tag/v${version}`,
          notes: String(release.body || '').slice(0, 4000),
        };
        if (readState().rejected === version) return (status = { ...info, status: 'rejected' });
        const download = async name => {
          const asset = (release.assets || []).find(a => a.name === name);
          if (!asset) throw new UpdateError('payload', `"${name}" is missing from the release`);
          if (
            !String(asset.browser_download_url).startsWith(
              api === GITHUB_API ? `https://github.com/${repository}/releases/download/` : api,
            )
          )
            throw new UpdateError('payload', 'Unexpected download address');
          const file = await get(asset.browser_download_url);
          if (!file.ok) throw new UpdateError('http', 'GitHub returned ' + file.status);
          const data = Buffer.from(await file.arrayBuffer());
          if (data.length > MAX_SIZE) throw new UpdateError('payload', 'Update is too large');
          return data;
        };
        const payload = openPayload(await download(PAYLOAD), await download(SIGNATURE), publicKey);
        // The signed version is authoritative: an old payload republished under a new number is refused.
        if (payload.version !== version)
          throw new UpdateError('payload', 'The signed version does not match the release');
        if (payload.shell !== shell) {
          ready = null;
          return (status = { ...info, status: 'installer-required' });
        }
        ready = payload;
        return (status = { ...info, status: 'available' });
      } catch (e) {
        console.error('Update check failed:', e.message);
        return (status = {
          ...status,
          status: ['available', 'installer-required'].includes(status.status) ? status.status : 'error',
          code: e.code,
          message: e.message,
        });
      }
    },
    async install() {
      if (!ready) throw new Error('No update is ready');
      const { version, files } = ready,
        tmp = join(versionsDir, 'tmp-' + process.pid),
        target = join(versionsDir, version);
      status = { ...status, status: 'installing' };
      try {
        rmSync(tmp, { recursive: true, force: true });
        for (const [file, content] of Object.entries(files)) {
          const path = join(tmp, file);
          mkdirSync(dirname(path), { recursive: true });
          writeFileSync(path, Buffer.from(content, 'base64'));
        }
        rmSync(target, { recursive: true, force: true });
        renameSync(tmp, target);
        writeState({
          shell,
          active: version,
          confirmed: false,
          attempts: 0,
          previous: current === bundledVersion ? null : current,
        });
      } catch (e) {
        status = { ...status, status: 'available', message: e.message };
        throw e;
      }
      setTimeout(restart, 600);
    },
  };
}
module.exports = { APP_NAME, PAYLOAD, SIGNATURE, compareVersions, createUpdater, openPayload, shellHash };
