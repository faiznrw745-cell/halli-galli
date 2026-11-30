import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createGameServer } from '../server.mjs';
import { updateGate } from '../public/update-gate.js';
import { GAME_VERSION, releaseDownload, releaseVersion } from '../public/version.js';

test('build version and client version agree', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url)));
  assert.equal(pkg.version, GAME_VERSION);
});

const asset = (name, state = 'uploaded') => ({ name, state });

test('detects the newest completed installer for the current platform', () => {
  const assets = [
    asset('Bel_Buah_Android-v1.2.13.apk'), asset('Bel_Buah_Android-v1.10.0.apk'),
    asset('Bel_Buah_Android-v2.0.0.apk','starter'), asset('Bel_Buah_Windows-v9.0.0.exe'),
    asset('Bel_Buah_Windows-v1.1.4.zip'), asset('Bel_Buah_Windows-v3.0.0.zip','starter'),
    asset('Bel_Buah.apk'), asset('Bel_Buah_Android-v4.0.0.exe'),
  ];
  assert.equal(releaseVersion(assets,'android'),'1.10.0');
  assert.equal(releaseVersion(assets,'windows'),'1.1.4');
  assert.match(releaseDownload('windows','1.1.4'),/\/Bel_Buah_Windows-v1\.1\.4\.zip$/);
});

test('the web server rejects gameplay from old browser versions', async t => {
  const server = createGameServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const version = await fetch(base + '/api/version');
  assert.equal(version.headers.get('cache-control'),'no-store');
  assert.deepEqual(await version.json(), { version:GAME_VERSION });
  const join = await fetch(base + '/api/join', { method:'POST', headers:{ 'X-Bel-Buah-Version':'1.0.0' } });
  assert.equal(join.status,426);
  assert.equal((await join.json()).requiredVersion,GAME_VERSION);
  assert.equal((await fetch(base + '/api/events')).status,426);
});

test('a native player is blocked when a newer installer appears and after a restart', async t => {
  const data = new Map();
  const storage = { getItem:key => data.get(key), setItem:(key,value) => data.set(key,value) };
  const makeScreen = () => {
    const dialog = new EventTarget();
    const fields = { h2:{}, p:{}, a:{}, button:{} };
    return Object.assign(dialog, {
      querySelector:key => fields[key],
      showModal() { this.open = true; },
      close() { this.open = false; },
    });
  };
  let installers, network = false, stopped = 0;
  t.mock.method(globalThis,'fetch', async () => {
    if (!network) throw new TypeError('offline');
    return { ok:true, json:async () => ({ assets:installers }) };
  });
  const screen = makeScreen();
  const native = {platform:'android',version:'1.1.0'};
  const gate = updateGate({ screen, storage, native, onBlock:() => stopped++ });
  assert.equal(await gate.check(true),false);
  assert.equal(screen.querySelector('button').hidden,false);
  network = true;
  installers = [asset('Bel_Buah_Android-v1.1.0.apk')];
  assert.equal(await gate.check(true),true);
  installers.push(asset('Bel_Buah_Android-v1.2.0.apk'));
  assert.equal(await gate.check(true),false);
  assert.equal(stopped,1);
  assert.match(screen.querySelector('a').href,/\/Bel_Buah_Android-v1\.2\.0\.apk$/);
  const cancel = new Event('cancel',{cancelable:true});
  screen.dispatchEvent(cancel);
  assert.equal(cancel.defaultPrevented,true);
  const restart = updateGate({ screen:makeScreen(), storage, native, onBlock() {} });
  let initialized = false;
  let wasInitialized;
  updateGate({ screen:makeScreen(), storage, native, onBlock:() => { wasInitialized = initialized; } });
  initialized = true;
  await Promise.resolve();
  assert.equal(wasInitialized,true);
  network = false;
  assert.equal(await restart.check(true),false);
  assert.equal(restart.blocked,true);
  network = true;
  const updated = updateGate({ screen:makeScreen(), storage, native:{ ...native, version:'1.2.0' }, onBlock() {} });
  assert.equal(await updated.check(true),true);
});
