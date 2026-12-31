/* A file that does not parse, or that the server does not know, leaves an empty window. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { launch } from '../helpers/server.mjs';

const fetchText = async url => {
  const r = await fetch(url);
  assert.equal(r.status, 200, url);
  return { type: r.headers.get('content-type'), text: await r.text() };
};

test('should serve every file the page needs, each one being valid', async t => {
  const { url } = await launch(t),
    { text: html } = await fetchText(url + '/'),
    linked = [...html.matchAll(/(?:src|href)="(?!https?:|#|data:)([^"]+)"/g)].map(m => new URL(m[1], url + '/').href),
    todo = [...linked],
    scripts = new Map();

  for (let file; (file = todo.pop());) {
    if (scripts.has(file)) continue;
    const { type, text } = await fetchText(file);
    if (!type.startsWith('text/javascript')) continue;
    scripts.set(file, text);
    for (const [, path] of text.matchAll(/^(?:import|\}) .*?from '(\.[^']+)'|^import '(\.[^']+)'/gm))
      todo.push(new URL(path, file).href);
  }

  assert.ok(scripts.size >= 10, `only ${scripts.size} scripts found`);
  for (const [file, text] of scripts)
    assert.doesNotThrow(
      () => execFileSync(process.execPath, ['--input-type=module', '--check'], { input: text, stdio: 'pipe' }),
      file,
    );
});
