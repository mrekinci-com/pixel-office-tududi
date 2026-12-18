const { spawn, spawnSync } = require('child_process');
function stop(child) {
    if (!child || child.exitCode !== null) return;
    if (process.platform === 'win32')
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
            stdio: 'ignore',
        });
    else {
        try {
            process.kill(-child.pid, 'SIGTERM');
        } catch {
            /* Already exited. */
        }
    }
}
function launch(file, args, options = {}) {
    return spawn(file, args, {
        stdio: 'inherit',
        detached: process.platform !== 'win32',
        ...options,
    });
}
module.exports = { launch, stop };
