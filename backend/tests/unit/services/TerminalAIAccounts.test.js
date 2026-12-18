const fs = require('fs');
const os = require('os');
const path = require('path');
const service = require('../../../services/TerminalAIAccounts');
const keys = [
    'TERMINAL_AI_HOME',
    'TERMINAL_AI_STORE',
    'CLAUDE_CONFIG_DIR',
    'CODEX_HOME',
];
const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
describe('AI account storage without sockets', () => {
    let home;
    const put = (file, value) => {
        const target = path.join(home, file);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, JSON.stringify(value));
    };
    const get = (file) =>
        JSON.parse(fs.readFileSync(path.join(home, file), 'utf8'));
    beforeEach(() => {
        home = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-storage-'));
        for (const key of keys) delete process.env[key];
        process.env.TERMINAL_AI_HOME = home;
        process.env.TERMINAL_AI_STORE = path.join(home, 'store');
    });
    afterEach(() => {
        fs.rmSync(home, { recursive: true, force: true });
        for (const key of keys) {
            if (original[key] === undefined) delete process.env[key];
            else process.env[key] = original[key];
        }
    });
    it.each(['claude', 'codex'])(
        'saves, refreshes, switches, backs up and removes %s without leaking secrets',
        async (tool) => {
            const login = (email, token) => {
                if (tool === 'claude') {
                    put('.claude/.credentials.json', {
                        claudeAiOauth: {
                            accessToken: token,
                            subscriptionType: 'pro',
                        },
                    });
                    put('.claude.json', {
                        other: { kept: true },
                        oauthAccount: { emailAddress: email },
                    });
                } else
                    put('.codex/auth.json', {
                        tokens: {
                            access_token: token,
                            id_token: `a.${Buffer.from(JSON.stringify({ email })).toString('base64url')}.b`,
                        },
                    });
            };
            login('first@example.com', 'first-secret');
            await service.change(tool, 'save', 'first');
            login('second@example.com', 'second-secret');
            await service.change(tool, 'save', 'second');
            login('second@example.com', 'rotated-secret');
            await service.change(tool, 'switch', 'first');
            expect(JSON.stringify(get(`store/${tool}/second.json`))).toContain(
                'rotated-secret'
            );
            let state = await service.list();
            expect(state[tool].active.email).toBe('first@example.com');
            expect(
                state[tool].saved.find((item) => item.name === 'first').active
            ).toBe(true);
            expect(JSON.stringify(state)).not.toMatch(
                /secret|tokens|credentials/
            );
            expect(JSON.stringify(state)).not.toContain(home);
            for (let i = 0; i < 11; i++)
                await service.change(tool, 'switch', 'first');
            expect(
                fs.readdirSync(path.join(home, 'store/backups'))
            ).toHaveLength(10);
            expect(
                tool === 'claude' ? get('.claude.json').other : { kept: true }
            ).toEqual({ kept: true });
            const fileMode =
                fs.statSync(path.join(home, 'store', tool, 'first.json')).mode &
                0o777;
            const dirMode =
                fs.statSync(path.join(home, 'store', tool)).mode & 0o777;
            expect(process.platform === 'win32' || fileMode === 0o600).toBe(
                true
            );
            expect(process.platform === 'win32' || dirMode === 0o700).toBe(
                true
            );
            await service.change(tool, 'remove', 'first');
            state = await service.list();
            expect(state[tool].signedIn).toBe(true);
            expect(state[tool].saved).toHaveLength(1);
        }
    );
    it('validates names, empty logins, disabled and relative homes', async () => {
        await expect(
            service.change('claude', 'save', 'one')
        ).rejects.toMatchObject({ status: 409 });
        for (const name of ['../bad', 'UPPER', '', 'a'.repeat(33), null])
            await expect(
                service.change('claude', 'save', name)
            ).rejects.toMatchObject({ status: 400 });
        for (const homeValue of ['', 'relative', path.join(home, 'missing')]) {
            process.env.TERMINAL_AI_HOME = homeValue;
            expect((await service.list()).available).toBe(false);
            await expect(
                service.change('claude', 'save', 'one')
            ).rejects.toMatchObject({ status: 404 });
        }
    });
    it('honours server config overrides and recognizes API key login', async () => {
        process.env.CLAUDE_CONFIG_DIR = path.join(home, 'custom');
        process.env.CODEX_HOME = path.join(home, 'custom-codex');
        put('custom/.credentials.json', {
            claudeAiOauth: { accessToken: 'private' },
        });
        put('custom/.claude.json', {
            other: true,
            oauthAccount: { emailAddress: 'test@example.com' },
        });
        put('custom-codex/auth.json', { OPENAI_API_KEY: 'private-key' });
        await service.change('claude', 'save', 'one');
        await service.change('claude', 'switch', 'one');
        expect(get('custom/.claude.json').other).toBe(true);
        const state = await service.list();
        expect(state.codex.signedIn).toBe(true);
        expect(state.codex.active.email).toBeNull();
    });
});
