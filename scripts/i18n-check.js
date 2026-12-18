/* global require, module, __dirname, process */
/* eslint-disable @typescript-eslint/no-require-imports */
/* Check frontend translation references without loading the application. */
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function files(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const name = path.join(dir, entry.name);
        if (entry.isDirectory())
            return /(__tests__|node_modules)/.test(entry.name)
                ? []
                : files(name);
        return /\.[jt]sx?$/.test(name) && !/\.(test|spec)\./.test(name)
            ? [name]
            : [];
    });
}
function references() {
    const refs = new Map();
    for (const file of files(path.join(root, 'frontend'))) {
        const source = ts.createSourceFile(
            file,
            fs.readFileSync(file, 'utf8'),
            ts.ScriptTarget.Latest,
            true
        );
        const helpers = new Map();
        const discover = (node) => {
            if (
                ts.isVariableDeclaration(node) &&
                node.initializer &&
                ts.isArrowFunction(node.initializer)
            ) {
                const match = node.initializer
                    .getText(source)
                    .match(
                        /\b(?:t|translate(?:\.current)?)\(`([^`$]+)\$\{\w+\}`/
                    );
                if (match) helpers.set(node.name.getText(source), match[1]);
            }
            ts.forEachChild(node, discover);
        };
        discover(source);
        const visit = (node) => {
            if (ts.isCallExpression(node)) {
                const name = node.expression.getText(source);
                if (
                    name === 't' ||
                    name === 'translate' ||
                    name === 'translate.current' ||
                    name.endsWith('.t') ||
                    helpers.has(name)
                ) {
                    const [key, argument] = node.arguments;
                    let fallback = argument;
                    if (argument && ts.isObjectLiteralExpression(argument)) {
                        const prop = argument.properties.find(
                            (p) =>
                                p.name &&
                                p.name.getText(source) === 'defaultValue'
                        );
                        fallback = prop && prop.initializer;
                    }
                    if (key && ts.isConditionalExpression(key)) {
                        for (const branch of [key.whenTrue, key.whenFalse]) {
                            if (ts.isStringLiteralLike(branch)) {
                                const value =
                                    (helpers.get(name) || '') + branch.text;
                                refs.set(value, {
                                    key: value,
                                    file: path.relative(root, file),
                                });
                            }
                        }
                    }
                    if (key && ts.isStringLiteralLike(key)) {
                        const prefix =
                            file.endsWith('TerminalTouch.tsx') &&
                            name === 't' &&
                            key.text.startsWith('mobile.')
                                ? 'terminal.'
                                : helpers.get(name) || '';
                        const value = key.text.startsWith(prefix)
                            ? key.text
                            : prefix + key.text;
                        refs.set(value, {
                            key: value,
                            fallback:
                                fallback && ts.isStringLiteralLike(fallback)
                                    ? fallback.text
                                    : undefined,
                            file: path.relative(root, file),
                        });
                    }
                }
            }
            if (
                ts.isPropertyAssignment(node) &&
                ['labelKey', 'translationKey'].includes(
                    node.name.getText(source)
                ) &&
                ts.isStringLiteralLike(node.initializer)
            ) {
                const key = node.initializer.text;
                refs.set(key, { key, file: path.relative(root, file) });
            }
            if (
                ts.isJsxAttribute(node) &&
                node.name.getText(source) === 'i18nKey' &&
                node.initializer
            ) {
                const value = ts.isStringLiteral(node.initializer)
                    ? node.initializer
                    : ts.isJsxExpression(node.initializer)
                      ? node.initializer.expression
                      : undefined;
                if (value && ts.isStringLiteralLike(value))
                    refs.set(value.text, {
                        key: value.text,
                        file: path.relative(root, file),
                    });
            }
            ts.forEachChild(node, visit);
        };
        visit(source);
    }
    // Finite runtime choices: these unions mirror the UI selectors and helpers.
    const dynamic = {
        'dateFormats.': [
            'long',
            'short',
            'monthYear',
            'dayMonth',
            'time',
            'dateTime',
        ],
        'upcoming.': [
            'overdue',
            'today',
            'tomorrow',
            'thisWeek',
            'nextWeek',
            'thisMonth',
            'later',
            'agenda',
            'calendar',
        ],
        'projects.states.': [
            'idea',
            'planned',
            'in_progress',
            'blocked',
            'completed',
        ],
        'calendar.': ['month', 'week', 'day', 'low', 'medium', 'high'],
    };
    for (const [prefix, suffixes] of Object.entries(dynamic)) {
        for (const suffix of suffixes) {
            const key = prefix + suffix;
            if (!refs.has(key))
                refs.set(key, { key, file: 'finite runtime translation keys' });
        }
    }
    for (const entity of ['task', 'project']) {
        for (const suffix of [
            'overdueTitle',
            'dueTitle',
            'overdueToday',
            'overdueYesterday',
            'overdueDays',
            'dueLessThanHour',
            'dueHours',
            'dueTomorrow',
        ]) {
            const key = `notifications.content.${entity}.${suffix}`;
            refs.set(key, {
                key,
                file: 'frontend/utils/notificationContent.ts',
            });
        }
    }
    const terminal = fs.readFileSync(
        path.join(root, 'frontend/components/Terminal/TerminalTouch.tsx'),
        'utf8'
    );
    for (const match of terminal.matchAll(
        /name:\s*\['([^']+)',\s*'([^']+)'\]/g
    )) {
        const key = `terminal.mobile.${match[1]}`;
        refs.set(key, {
            key,
            fallback: match[2],
            file: 'frontend/components/Terminal/TerminalTouch.tsx',
        });
    }
    return [...refs.values()];
}
function check() {
    const missing = [];
    const refs = references();
    for (const language of ['tr', 'en']) {
        const data = JSON.parse(
            fs.readFileSync(
                path.join(root, `public/locales/${language}/translation.json`),
                'utf8'
            )
        );
        for (const ref of refs) {
            const value = ref.key
                .split('.')
                .reduce((obj, key) => obj && obj[key], data);
            if (value === undefined || value === '')
                missing.push({ language, ...ref });
        }
    }
    return missing;
}
module.exports = { check, references };
if (require.main === module) {
    const missing = check();
    missing.forEach(({ language, key, file }) =>
        console.log(`${language}: ${key} (${file})`)
    );
    console.log(`${missing.length} missing translation keys`);
    process.exitCode = missing.length ? 1 : 0;
}
