import { createGameServer } from '../server.mjs';
import { GAME_VERSION } from '../public/version.js';

const server = createGameServer();
server.on('error', error => {
  console.error('Bel Buah gagal dimulai:', error.message);
  process.exitCode = 1;
});
server.listen(32178, '127.0.0.1', () => {
  const address = server.address();
  const url = 'http://127.0.0.1:' + address.port + '/?belWindows=' + GAME_VERSION;
  console.log('Buka ' + url);
  console.log('Tekan Ctrl+C untuk menutup server.');
});
