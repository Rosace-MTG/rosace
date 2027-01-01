/* A new version, offered as a present. The updater itself is tested in unit/updater.test.mjs. */
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { closeBrowser, eventually, openApp } from '../helpers/app.mjs';

after(closeBrowser);

const url = 'https://github.com/Rosace-MTG/rosace/releases/tag/v9.9.0',
  NEW = { status: 'available', version: '9.9.0', url };
/* The updater of the desktop app, which finds this. */
function finds(found) {
  const calls = [];
  let status = { status: 'idle' };
  return {
    calls,
    status: () => status,
    confirm: () => false,
    check: async () => {
      calls.push('check');
      status = found;
    },
    install: async () => {
      calls.push('install');
      status = { ...found, status: 'installing' };
    },
  };
}

describe('updates', () => {
  test('should look for a new version and offer it each time the app opens', async t => {
    const updater = finds(NEW),
      { page } = await openApp(t, { updater });
    await page.act('update-dismiss').click();
    await page.locator('#update').waitFor({ state: 'hidden' });

    await page.reload();

    await page.act('update-open').waitFor();
    assert.match(await page.locator('#update').textContent(), /9\.9\.0/);
    assert.deepEqual(updater.calls, ['check', 'check']);
  });

  test('should install only once the present is open and the button pressed', async t => {
    const updater = finds(NEW),
      { page } = await openApp(t, { updater });
    await page.act('update-open').click();
    await page.act('update-install').waitFor();
    assert.deepEqual(updater.calls, ['check']);

    await page.keyboard.press('Enter');

    await eventually(() => assert.deepEqual(updater.calls, ['check', 'install']));
    assert.match(await page.locator('#update').textContent(), /Installation/);
  });

  test('should keep the present open when the app is read again', async t => {
    const { page } = await openApp(t, { updater: finds(NEW) });
    await page.act('update-open').click();
    const button = await page.act('update-install').elementHandle();

    await page.act('settings').click();
    await page.locator('#dlg [data-act=update-install]').waitFor();

    assert.ok(await button.evaluate(x => x.isConnected));
  });

  test('should give the link when the installer is needed', async t => {
    const { page } = await openApp(t, { updater: finds({ ...NEW, status: 'installer-required' }) });

    await page.act('update-open').click();

    assert.equal(await page.locator('#update a.hot').getAttribute('href'), url);
    assert.equal(await page.locator('#update [data-act=update-install]').count(), 0);
  });

  test('should say nothing without a new version', async t => {
    const updater = finds({ status: 'up-to-date' }),
      { page } = await openApp(t, { updater });

    await eventually(() => assert.deepEqual(updater.calls, ['check']));

    assert.ok(await page.locator('#update').isHidden());
  });
});
