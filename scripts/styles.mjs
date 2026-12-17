import { copyFileSync, readdirSync } from 'node:fs';

for (const file of readdirSync('src/render')) {
  if (file.endsWith('.css')) copyFileSync('src/render/' + file, 'lib/src/render/' + file);
}
