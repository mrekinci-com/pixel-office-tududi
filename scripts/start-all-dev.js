const path = require('path');
const { launch, stop } = require('./native-process');
const root = path.resolve(__dirname, '..');
const children = [
    launch(process.execPath, ['backend/cmd/start-dev.js'], { cwd: root }),
    launch(
        process.execPath,
        [
            'node_modules/webpack-cli/bin/cli.js',
            'serve',
            '--config',
            'webpack.config.js',
            '--hot',
        ],
        { cwd: root }
    ),
];
let stopping = false;
function shutdown(code = 0) {
    if (stopping) return;
    stopping = true;
    children.forEach(stop);
    process.exitCode = code;
}
for (const signal of ['SIGINT', 'SIGTERM'])
    process.on(signal, () => shutdown());
children.forEach((child) => {
    child.on('error', (error) => {
        console.error(error.message);
        shutdown(1);
    });
    child.on('exit', (code) => shutdown(code || 0));
});
