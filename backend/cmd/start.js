// Native entry point. Docker continues to use cmd/start.sh.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const root = path.resolve(__dirname, '../..');
require('dotenv').config({ path: path.join(root, '.env') });
process.env.NODE_ENV ||= 'production';
process.env.DB_FILE = path.resolve(
    root,
    process.env.DB_FILE || 'tududi_db/production.sqlite3'
);
process.chdir(path.join(root, 'backend'));
const db = process.env.DB_FILE;
fs.mkdirSync(path.dirname(db), { recursive: true });
function run(args, optional = false) {
    const result = spawnSync(process.execPath, args, {
        stdio: 'inherit',
        env: process.env,
    });
    if (result.error || result.status !== 0) {
        if (!optional) throw new Error(`Startup step failed: ${args[0]}`);
        console.warn(
            'Migration failed, but continuing startup (may be expected for new installations)'
        );
    }
}
function dateKey(date) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}
try {
    if (!fs.existsSync(db)) run(['scripts/db-init.js']);
    else {
        const dir = path.dirname(db);
        const today = dateKey(new Date()).slice(0, 8);
        const cutoff = dateKey(new Date(Date.now() - 7 * 86400000)).slice(0, 8);
        const counts = {};
        const backups = fs
            .readdirSync(dir)
            .filter((n) => /^db-backup-\d{14}\.sqlite3$/.test(n))
            .sort(
                (a, b) =>
                    fs.statSync(path.join(dir, b)).mtimeMs -
                    fs.statSync(path.join(dir, a)).mtimeMs
            );
        for (const name of backups) {
            const day = name.slice(10, 18);
            counts[day] = (counts[day] || 0) + 1;
            if (day < cutoff || counts[day] > (day === today ? 3 : 1))
                fs.unlinkSync(path.join(dir, name));
        }
        fs.copyFileSync(
            db,
            path.join(dir, `db-backup-${dateKey(new Date())}.sqlite3`)
        );
        run(['scripts/db-status.js']);
    }
    run(
        [
            require.resolve('sequelize-cli/lib/sequelize'),
            'db:migrate',
            '--config',
            'config/database.js',
        ],
        true
    );
    if (process.env.TUDUDI_USER_EMAIL && process.env.TUDUDI_USER_PASSWORD) {
        // Pass secrets through the inherited environment, never process arguments.
        run([path.join(__dirname, 'user-from-env.js')]);
    }
    // windows/install.ps1 creates the first account once with --setup-only and keeps the
    // password out of .env, so a password changed in the app is never reset at the next start.
    if (process.argv.includes('--setup-only')) {
        console.log('Setup complete (database and first account).');
        return;
    }
    const { launch, stop } = require('../../scripts/native-process');
    const server = launch(process.execPath, ['app.js']);
    for (const signal of ['SIGINT', 'SIGTERM']) {
        process.on(signal, () => stop(server));
    }
    server.on('error', (error) => {
        console.error(error.message);
        process.exitCode = 1;
    });
    server.on('exit', (code) => {
        process.exitCode = code || 0;
    });
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
