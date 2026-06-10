import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
const require = createRequire(new URL('../apps/control-plane/package.json', import.meta.url));
const vite = join(dirname(require.resolve('vite/package.json')), 'bin/vite.js');
const children = [
  spawn(process.execPath, ['--watch', 'services/local/server.mjs'], { stdio: 'inherit' }),
  spawn(
    process.execPath,
    [
      vite,
      '--host',
      '127.0.0.1',
      '--config',
      'apps/control-plane/vite.config.ts',
      'apps/control-plane',
    ],
    { stdio: 'inherit' },
  ),
];
const stop = () => children.forEach((child) => child.kill());
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
children.forEach((child) =>
  child.on('exit', (code) => {
    stop();
    process.exitCode = code ?? 0;
  }),
);
