import { createGameServer } from '../server.mjs';
import { GAME_VERSION } from '../public/version.js';

const preferredPort = 32178;
let port = preferredPort;
const server = createGameServer();
server.on('error', error => {
  if (error.code === 'EADDRINUSE' && port === preferredPort) {
    port = 0;
    server.listen(port, '127.0.0.1');
    return;
  }
  console.error('Bel Buah gagal dimulai:', error.message);
  process.exitCode = 1;
});
server.once('listening', () => {
  const address = server.address();
  const url = 'http://127.0.0.1:' + address.port + '/?belWindows=' + GAME_VERSION;
  console.log('Buka ' + url);
  console.log('Tekan Ctrl+C untuk menutup server.');
});
server.listen(port, '127.0.0.1');
