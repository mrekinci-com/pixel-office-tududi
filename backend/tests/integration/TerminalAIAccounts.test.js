const request = require('supertest');
const fs = require('fs');
const os = require('os');
const path = require('path');
const app = require('../../app');
const { createTestUser } = require('../helpers/testUtils');
const service = require('../../services/TerminalAIAccounts');
const endpoint = '/api/terminal/ai-accounts';
const keys = [
    'TERMINAL_ENABLED',
    'TERMINAL_SOCKET',
    'TERMINAL_ALLOWED_EMAILS',
    'TERMINAL_AI_HOME',
    'TERMINAL_AI_STORE',
    'CLAUDE_CONFIG_DIR',
    'CODEX_HOME',
];
const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
describe('Terminal AI accounts', () => {
    let home, agent;
    const put = (file, data) => {
        const target = path.join(home, file);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, JSON.stringify(data));
    };
    const get = (file) =>
        JSON.parse(fs.readFileSync(path.join(home, file), 'utf8'));
    const claude = (email, token) => {
        put('.claude/.credentials.json', {
            claudeAiOauth: { accessToken: token, subscriptionType: 'pro' },
        });
        put('.claude.json', {
            theme: 'dark',
            oauthAccount: { emailAddress: email },
        });
    };
    const codex = (email, token) =>
        put('.codex/auth.json', {
            tokens: {
                access_token: token,
                id_token: `header.${Buffer.from(JSON.stringify({ email })).toString('base64url')}.signature`,
            },
        });
    const post = (tool, action, name) =>
        agent.post(`${endpoint}/${tool}/${action}`).send({ name });
    it('reports the server platform for shell commands', async () => {
        const response = await agent.get(endpoint);
        expect(response.status).toBe(200);
        expect(response.body.platform).toBe(process.platform);
    });
    beforeEach(async () => {
        home = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-accounts-'));
        for (const key of keys) delete process.env[key];
        Object.assign(process.env, {
            TERMINAL_ENABLED: 'true',
            TERMINAL_SOCKET: path.join(home, 'ttyd.sock'),
            TERMINAL_ALLOWED_EMAILS: 'test@example.com',
            TERMINAL_AI_HOME: home,
            TERMINAL_AI_STORE: path.join(home, 'store'),
        });
        const user = await createTestUser();
        agent = request
            .agent(app)
            .set('Host', 'localhost')
            .set('Origin', 'http://localhost');
        const response = await agent
            .post('/api/login')
            .send({ email: user.email, password: 'password123' });
        if (response.status !== 200) throw new Error('Test login failed');
    });
    afterEach(() => {
        fs.rmSync(home, { recursive: true, force: true });
        for (const key of keys) {
            if (original[key] === undefined) delete process.env[key];
            else process.env[key] = original[key];
        }
    });
    it('lists metadata only, saves, refreshes the active saved login before switching and removes copies', async () => {
        for (const tool of ['claude', 'codex']) {
            const login = tool === 'claude' ? claude : codex;
            login('one@example.com', 'secret-one');
            expect((await post(tool, 'save', 'one')).status).toBe(200);
            login('two@example.com', 'secret-two');
            expect((await post(tool, 'save', 'two')).status).toBe(200);
            login('two@example.com', 'rotated-secret');
            const switched = await post(tool, 'switch', 'one');
            expect(switched.status).toBe(200);
            expect(JSON.stringify(get(`store/${tool}/two.json`))).toContain(
                'rotated-secret'
            );
            expect(
                fs
                    .readdirSync(path.join(home, 'store/backups'))
                    .some((file) => file.endsWith(`-${tool}.json`))
            ).toBe(true);
            const response = await agent.get(endpoint);
            expect(response.body[tool]).toMatchObject({
                signedIn: true,
                active: { email: 'one@example.com' },
            });
            expect(
                response.body[tool].saved.find((item) => item.name === 'one')
                    .active
            ).toBe(true);
            expect(JSON.stringify(response.body)).not.toMatch(
                /secret|tokens|credentials|signature/
            );
            expect(JSON.stringify(response.body)).not.toContain(home);
            expect((await post(tool, 'remove', 'one')).status).toBe(200);
            expect((await agent.get(endpoint)).body[tool].signedIn).toBe(true);
        }
        expect(get('.claude.json').theme).toBe('dark');
    });
    it('rejects bad names, missing login and disabled writes', async () => {
        expect((await post('claude', 'save', 'empty')).status).toBe(409);
        for (const name of ['../bad', 'UPPER', '', 'a'.repeat(33), null])
            expect((await post('codex', 'save', name)).status).toBe(400);
        delete process.env.TERMINAL_AI_HOME;
        expect((await agent.get(endpoint)).body.available).toBe(false);
        expect((await post('claude', 'save', 'one')).status).toBe(404);
        process.env.TERMINAL_AI_HOME = 'relative';
        expect((await post('claude', 'switch', 'one')).status).toBe(404);
    });
    it('uses config overrides and retains only ten backups', async () => {
        process.env.CLAUDE_CONFIG_DIR = path.join(home, 'custom');
        process.env.CODEX_HOME = path.join(home, 'custom-codex');
        put('custom/.credentials.json', {
            claudeAiOauth: { accessToken: 'private' },
        });
        put('custom/.claude.json', {
            other: true,
            oauthAccount: { emailAddress: 'one@example.com' },
        });
        put('custom-codex/auth.json', { OPENAI_API_KEY: 'private-key' });
        await service.change('claude', 'save', 'one');
        for (let i = 0; i < 11; i++)
            await service.change('claude', 'switch', 'one');
        expect(fs.readdirSync(path.join(home, 'store/backups'))).toHaveLength(
            10
        );
        expect(get('custom/.claude.json').other).toBe(true);
        expect((await service.list()).codex.signedIn).toBe(true);
    });
    it('requires browser sessions and rejects Bearer with or without a session', async () => {
        for (const client of [request(app), agent]) {
            expect(
                (
                    await client
                        .get(endpoint)
                        .set('Authorization', 'Bearer invalid')
                ).status
            ).toBe(401);
            expect(
                (
                    await client
                        .post(`${endpoint}/claude/save`)
                        .set('Authorization', 'Bearer invalid')
                        .send({ name: 'one' })
                ).status
            ).toBe(401);
        }
        expect((await request(app).get(endpoint)).status).toBe(401);
        expect(
            (await agent.get(endpoint).set('Origin', 'https://other.example'))
                .status
        ).toBe(403);
        process.env.TERMINAL_ALLOWED_EMAILS = 'other@example.com';
        expect((await agent.get(endpoint)).status).toBe(403);
    });
});
