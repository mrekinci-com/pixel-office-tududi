const fs = require('fs/promises');
const { constants } = require('fs');
const path = require('path');
const crypto = require('crypto');
const { terminalEnv } = require('./TerminalConfig');

async function read(file) {
    try {
        return JSON.parse(await fs.readFile(file, 'utf8'));
    } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
    }
}
async function write(file, value) {
    await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    const temp = `${file}.${crypto.randomBytes(12).toString('hex')}.tmp`;
    try {
        const handle = await fs.open(temp, 'wx', 0o600);
        try {
            await handle.writeFile(JSON.stringify(value));
            await handle.chmod(0o600);
        } finally {
            await handle.close();
        }
        await fs.rename(temp, file);
    } finally {
        await fs.unlink(temp).catch(() => {});
    }
}
async function config() {
    const home = terminalEnv('AI_HOME');
    if (!home || !path.isAbsolute(home)) return null;
    try {
        if (!(await fs.stat(home)).isDirectory()) return null;
    } catch {
        return null;
    }
    const store =
        terminalEnv('AI_STORE') ||
        path.join(
            process.platform === 'win32'
                ? process.env.LOCALAPPDATA ||
                      path.join(home, 'AppData', 'Local')
                : path.join(home, '.local', 'state'),
            'tududi-terminal',
            'ai-accounts'
        );
    if (!path.isAbsolute(store)) return null;
    const claude = process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude');
    return {
        home,
        store,
        claude: path.join(claude, '.credentials.json'),
        info: process.env.CLAUDE_CONFIG_DIR
            ? path.join(claude, '.claude.json')
            : path.join(home, '.claude.json'),
        codex: path.join(
            process.env.CODEX_HOME || path.join(home, '.codex'),
            'auth.json'
        ),
    };
}
async function installed(tool, home) {
    const dirs = (process.env.PATH || '').split(path.delimiter);
    if (home) dirs.push(path.join(home, '.local', 'bin'));
    const extensions =
        process.platform === 'win32'
            ? ['', ...(process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';')]
            : [''];
    for (const dir of dirs.filter(Boolean))
        for (const ext of extensions) {
            try {
                const file = path.join(dir, tool + ext);
                if ((await fs.stat(file)).isFile()) {
                    await fs.access(
                        file,
                        process.platform === 'win32'
                            ? constants.F_OK
                            : constants.X_OK
                    );
                    return true;
                }
            } catch {
                /* Not executable. */
            }
        }
    return false;
}
function identity(tool, data) {
    if (!data) return null;
    if (tool === 'claude')
        return data.account
            ? {
                  email: data.account.emailAddress || null,
                  plan:
                      data.credentials?.claudeAiOauth?.subscriptionType ||
                      data.account.billingType ||
                      null,
              }
            : null;
    try {
        const claims = JSON.parse(
            Buffer.from(
                data.tokens?.id_token?.split('.')[1] || '',
                'base64url'
            ).toString()
        );
        return { email: claims.email || null };
    } catch {
        return { email: null };
    }
}
function signedIn(tool, data) {
    return tool === 'claude'
        ? !!data?.credentials?.claudeAiOauth?.accessToken
        : !!(
              data?.OPENAI_API_KEY ||
              data?.tokens?.access_token ||
              data?.tokens?.id_token
          );
}
async function current(c, tool) {
    if (tool === 'codex') return read(c.codex);
    return {
        credentials: await read(c.claude),
        account: (await read(c.info))?.oauthAccount || null,
    };
}
async function saved(c, tool) {
    const dir = path.join(c.store, tool);
    let names;
    try {
        names = await fs.readdir(dir);
    } catch (error) {
        if (error.code === 'ENOENT') return [];
        throw error;
    }
    const result = [];
    for (const file of names.filter((n) => /^[a-z0-9-]{1,32}\.json$/.test(n)))
        result.push({
            name: file.slice(0, -5),
            data: await read(path.join(dir, file)),
        });
    return result;
}
async function list() {
    const c = await config();
    const result = { available: !!c };
    for (const tool of ['claude', 'codex']) {
        const data = c ? await current(c, tool) : null;
        const active = signedIn(tool, data) ? identity(tool, data) : null;
        result[tool] = {
            installed: await installed(
                tool,
                c?.home || process.env.USERPROFILE
            ),
            signedIn: signedIn(tool, data),
            active,
            saved: c
                ? (await saved(c, tool)).map((item) => ({
                      name: item.name,
                      ...identity(tool, item.data),
                      active:
                          !!active?.email &&
                          active.email === identity(tool, item.data)?.email,
                  }))
                : [],
        };
    }
    return result;
}
let backupClock = 0;
async function mutate(tool, action, name) {
    const c = await config();
    if (!c) throw Object.assign(new Error(), { status: 404 });
    if (typeof name !== 'string' || !/^[a-z0-9-]{1,32}$/.test(name))
        throw Object.assign(new Error(), { status: 400 });
    const file = path.join(c.store, tool, `${name}.json`);
    if (action === 'remove') {
        await fs.unlink(file).catch((e) => {
            if (e.code !== 'ENOENT') throw e;
        });
        return;
    }
    const data = await current(c, tool);
    if (action === 'save') {
        if (!signedIn(tool, data))
            throw Object.assign(new Error(), { status: 409 });
        await write(file, data);
        return;
    }
    const target = await read(file);
    if (!target) throw Object.assign(new Error(), { status: 404 });
    const email = identity(tool, data)?.email;
    let selected = target;
    if (email)
        for (const item of await saved(c, tool))
            if (identity(tool, item.data)?.email === email) {
                await write(
                    path.join(c.store, tool, `${item.name}.json`),
                    data
                );
                if (item.name === name) selected = data;
            }
    if (tool === 'claude' ? !!data.credentials : !!data) {
        const dir = path.join(c.store, 'backups');
        backupClock = Math.max(Date.now(), backupClock + 1);
        await write(
            path.join(
                dir,
                `${backupClock}-${crypto.randomBytes(4).toString('hex')}-${tool}.json`
            ),
            data
        );
        const files = (await fs.readdir(dir))
            .filter((n) => n.endsWith(`-${tool}.json`))
            .sort()
            .reverse();
        for (const old of files.slice(10)) await fs.unlink(path.join(dir, old));
    }
    if (tool === 'codex') await write(c.codex, selected);
    else {
        const info = (await read(c.info)) || {};
        await write(c.claude, selected.credentials);
        await write(c.info, { ...info, oauthAccount: selected.account });
    }
}
let pending = Promise.resolve();
function change(...args) {
    const next = pending.then(() => mutate(...args));
    pending = next.catch(() => {});
    return next;
}
module.exports = { list, change };
