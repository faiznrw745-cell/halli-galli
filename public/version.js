export const GAME_VERSION = '1.1.3';
export const RELEASE_API = 'https://api.github.com/repos/faiznrw745-cell/halli-galli/releases/tags/latest';
const downloads = 'https://github.com/faiznrw745-cell/halli-galli/releases/download/latest/';
const assetNames = {
  android: ['Bel_Buah_Android-v', '.apk'],
  windows: ['Bel_Buah_Windows-v', '.exe'],
};

export function isVersion(value) {
  return typeof value === 'string' && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(value);
}

export function compareVersions(a,b) {
  const right = b.split('.');
  return a.split('.').reduce((order, part, index) => order || Number(part) - Number(right[index]), 0);
}

export function releaseVersion(assets, platform) {
  const [prefix,suffix] = assetNames[platform];
  let version = null;
  for (const asset of assets) {
    if (asset?.state !== 'uploaded' || typeof asset.name !== 'string' ||
        !asset.name.startsWith(prefix) || !asset.name.endsWith(suffix)) continue;
    const candidate = asset.name.slice(prefix.length, -suffix.length);
    if (isVersion(candidate) && (!version || compareVersions(candidate,version) > 0)) version = candidate;
  }
  return version;
}

export function releaseDownload(platform, version) {
  const [prefix,suffix] = assetNames[platform];
  return downloads + prefix + version + suffix;
}
