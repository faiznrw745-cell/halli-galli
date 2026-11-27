import { createGameServer } from '../server.mjs';

const server = createGameServer();
const host = '127.0.0.1';
server.once('error', error => {
  if (error.code !== 'EADDRINUSE') throw error;
  server.listen(0, host);
});
server.once('listening', () => process.stdout.write('PORT=' + server.address().port + '\n'));
server.listen(32178, host);

// The launcher owns this pipe. Closing the launcher also shuts down the game server.
process.stdin.on('end', () => {
  server.close();
  server.closeAllConnections();
  process.exit(0);
});
process.stdin.resume();
