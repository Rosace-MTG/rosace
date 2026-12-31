/* The real server on a free port, closed at the end of the test, with its own folder. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../../app/server.mjs';

/* Removed once every server is closed: Windows does not delete files in use. */
const folders = [];
process.on('exit', () => {
  for (const dir of folders)
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {}
});
function folder() {
  const dir = mkdtempSync(join(tmpdir(), 'rosace-'));
  folders.push(dir);
  return dir;
}
/* Sends a request the way the page does. Throws like it does when the answer is an error. */
export const client = url => async (path, body) => {
  const r = await fetch(url + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), Origin: url },
      body: typeof body === 'string' || body === undefined ? body : JSON.stringify(body),
    }),
    json = await r.json();
  if (!r.ok) throw Object.assign(new Error(json.error), { status: r.status });
  return json;
};
export async function launch(t, options = {}) {
  const dataDir = options.dataDir ?? folder(),
    server = await startServer({ ports: [0], ...options, dataDir });
  let open = true;
  const close = async () => {
    if (open) await server.close();
    open = false;
  };
  t.after(close);
  return { url: server.url, dataDir, api: client(server.url), close };
}
