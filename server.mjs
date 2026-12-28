// Runs the app in the browser, without the desktop shell.
// npm start          → reachable from this computer only
// npm run start:lan  → also reachable from the local network, through the link with its key
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer } from './app/server.mjs';

const HERE = import.meta.dirname,
  port = Number(process.env.PORT) || 4321;
try {
  const server = await startServer({
    dataDir: process.env.DATA_DIR || join(HERE, 'data'),
    ports: [port],
    lan: process.argv.includes('--lan'),
    version: JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8')).version,
  });
  console.log(`Collection Magic: http://localhost:${server.port}`);
  for (const link of server.lanLinks()) console.log(`Local network:    ${link}`);
} catch (e) {
  console.error(
    e.code === 'EADDRINUSE'
      ? `Port ${port} is already in use. Set another one with the PORT variable, for example 4322.`
      : e.message,
  );
  process.exit(1);
}
