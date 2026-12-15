// Starts the in-memory demo API and the owner app (port 3000, or $PORT) pointed at it.
// Usage: npm run dev:demo -w @bodamanager/owner
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const apiPort = process.env.DEMO_API_PORT ?? '4100';
const appPort = process.env.PORT ?? '3000';
const env = { ...process.env, DEMO_API_PORT: apiPort, NUXT_API_PROXY: `http://localhost:${apiPort}/api/**` };

const children = [
  spawn(process.execPath, ['demo/server.mjs'], { cwd: root, env, stdio: 'inherit' }),
  spawn('npx', ['nuxt', 'dev', '--port', appPort, '--host'], { cwd: root, env, stdio: 'inherit', shell: true }),
];
const stop = () => children.forEach((c) => c.kill());
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
children.forEach((c) => c.on('exit', (code) => code && stop()));
