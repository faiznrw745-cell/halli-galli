import { GAME_VERSION, RELEASE_API, compareVersions, isVersion, releaseDownload, releaseVersion } from './version.js';

export function updateGate({ screen, native, storage, onBlock }) {
  const name = native?.platform;
  const current = native?.version ?? GAME_VERSION;
  const storedVersion = 'bel-buah-min-' + name;
  let required;
  try { required = name && storage.getItem(storedVersion); } catch {}
  let verified = false;
  let mandatory = false;
  let pending;
  let lastCheck = -Infinity;

  function show(message, label, href, retry = false) {
    screen.querySelector('h2').textContent = label ? 'Update wajib' : 'Memeriksa versi game';
    screen.querySelector('p').textContent = message;
    const link = screen.querySelector('a');
    link.hidden = !label;
    if (label) {
      link.href = href;
      link.textContent = label;
    }
    screen.querySelector('button').hidden = !retry;
    if (!screen.open) screen.showModal();
  }

  function requireVersion(version, platform) {
    if (!isVersion(version)) return;
    if (platform === name && name) {
      if (!isVersion(required) || compareVersions(version,required) > 0) {
        required = version;
        try { storage.setItem(storedVersion,version); } catch {}
      }
      if (compareVersions(required,current) <= 0) return;
      const android = platform === 'android';
      show('Versi ' + required + ' tersedia. ' + (android
        ? 'Pasang APK terbaru untuk melanjutkan.'
        : 'Ekstrak ZIP terbaru lalu jalankan Mulai_Bel_Buah.cmd dari folder baru.'),
        android ? 'Unduh APK terbaru' : 'Unduh ZIP Windows', releaseDownload(platform,required));
    } else {
      if (compareVersions(version,GAME_VERSION) <= 0) return;
      const page = new URL(location.href);
      page.searchParams.set('versi',version);
      show('Versi web ' + version + ' tersedia. Muat ulang untuk melanjutkan.', 'Muat ulang game', page.href);
    }
    const first = !mandatory;
    mandatory = true;
    if (first) onBlock();
  }

  async function check(force = false) {
    if (pending) return pending;
    if (!force && verified && performance.now() - lastCheck < 15_000) return !mandatory;
    if (!verified && !mandatory) show('Sebentar, game sedang memeriksa pembaruan.');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(),8000);
    pending = (async () => {
      try {
        const response = await fetch(name ? RELEASE_API : './api/version', {
          cache:'no-store', signal:controller.signal,
        });
        if (!response.ok) throw new Error('Update check unavailable');
        const data = await response.json();
        const latest = name ? releaseVersion(data.assets,name) : data.version;
        if (!name && !isVersion(latest)) throw new Error('Unknown server version');
        if (latest) requireVersion(latest,name);
        verified = true;
        if (!mandatory) screen.close();
        return !mandatory;
      } catch {
        if (!verified && !mandatory) show('Hubungkan ke internet, lalu coba periksa versi lagi.', undefined, undefined, true);
        return verified && !mandatory;
      } finally {
        clearTimeout(timeout);
        lastCheck = performance.now();
        pending = null;
      }
    })();
    return pending;
  }

  screen.addEventListener('cancel', event => event.preventDefault());
  if (isVersion(required) && compareVersions(required,current) > 0) {
    // Let the entry point finish initializing before its onBlock callback renders.
    queueMicrotask(() => requireVersion(required,name));
  }
  return { check, requireWeb: version => requireVersion(version,undefined), get blocked() { return mandatory || !verified; } };
}
