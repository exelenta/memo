import { readdir, readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
for (const directory of ['api', 'lib', 'public', 'scripts', 'test']) {
  for (const file of await readdir(directory)) {
    if (!/\.(js|mjs)$/.test(file)) continue;
    const result = spawnSync(process.execPath, ['--check', `${directory}/${file}`], { stdio: 'inherit' });
    if (result.status !== 0) process.exit(result.status || 1);
  }
}
JSON.parse(await readFile('vercel.json', 'utf8'));
JSON.parse(await readFile('package.json', 'utf8'));
console.log('JavaScript syntax and deployment configuration checked.');
