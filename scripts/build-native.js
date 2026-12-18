const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const root = path.resolve(__dirname, '..');
const options = {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'production' },
};
const result = process.env.npm_execpath
    ? spawnSync(
          process.execPath,
          [process.env.npm_execpath, 'run', 'frontend:build'],
          options
      )
    : process.platform === 'win32'
      ? spawnSync(
            'cmd.exe',
            ['/d', '/s', '/c', 'npm run frontend:build'],
            options
        )
      : spawnSync('npm', ['run', 'frontend:build'], options);
if (result.error || result.status !== 0) process.exit(result.status || 1);
const target = path.join(root, 'backend/dist');
fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(path.join(root, 'dist'), target, { recursive: true });
for (const name of fs.readdirSync(path.join(root, 'public'))) {
    if (
        name.startsWith('favicon') ||
        name === 'manifest.json' ||
        name === 'locales'
    )
        fs.cpSync(path.join(root, 'public', name), path.join(target, name), {
            recursive: true,
        });
}
