import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { gameConfig } from './src/config.ts';
import { example } from './example/game.ts';

export default defineConfig({
  ...gameConfig(example, fileURLToPath(new URL('./src/app/main.ts', import.meta.url))),
  test: { include: ['tests/unit/**/*.test.ts'] },
});
