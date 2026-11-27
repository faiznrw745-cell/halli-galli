export function serverAddress(value) {
  let url;
  try { url = new URL(value.trim()); } catch { throw new Error('Masukkan alamat HTTPS server Bel Buah.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('Gunakan alamat HTTPS server tanpa kode, nama pengguna, atau kata sandi.');
  }
  return url.href;
}
