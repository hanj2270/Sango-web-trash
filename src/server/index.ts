import path from 'node:path';
import { createApp } from './app';
import { SaveStore } from './store';

const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || '0.0.0.0';
const dataDir = path.resolve(process.env.DATA_DIR || path.resolve(process.cwd(), 'data'));
const store = new SaveStore(dataDir);
const fixedSeed = process.env.GAME_SEED !== undefined && process.env.GAME_SEED !== '' ? Number(process.env.GAME_SEED) >>> 0 : undefined;
const app = createApp(store, {
  clientDir: path.resolve(process.env.CLIENT_DIR || path.join(process.cwd(), 'dist', 'client')),
  // Optional deterministic seed for reproducible QA/storyboards; unset in normal play uses cryptographic random.
  ...(fixedSeed !== undefined ? { seed: () => fixedSeed } : {})
});
const server = app.listen(port, host, () => {
  console.log(`[烽烟九州] 服务已启动 http://${host}:${port}  data=${store.dbPath}`);
});
server.on('error', (err) => { console.error('[烽烟九州] listen error', err); store.close(); process.exitCode = 1; });
let closing = false;
function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  console.log(`[烽烟九州] ${signal}，正在关闭并落盘...`);
  server.close(() => { store.close(); process.exit(0); });
  setTimeout(() => { store.close(); process.exit(0); }, 3000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
