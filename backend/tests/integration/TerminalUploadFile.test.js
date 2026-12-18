const request = require('supertest');
const fs = require('fs');
const os = require('os');
const path = require('path');
const app = require('../../app');
const { createTestUser } = require('../helpers/testUtils');

const envNames = [
    'TERMINAL_ENABLED',
    'TERMINAL_SOCKET',
    'TERMINAL_ALLOWED_EMAILS',
    'TERMINAL_UPLOAD_DIR',
    'TERMINAL_UPLOAD_HOST_DIR',
];
const originalEnv = Object.fromEntries(
    envNames.map((name) => [name, process.env[name]])
);
const endpoint = '/api/terminal/upload-file';
// Empty ZIP archive (end of central directory record only).
const emptyZip = Buffer.from(
    '504b0506000000000000000000000000000000000000',
    'hex'
);
const zipWithEntry = Buffer.concat([
    Buffer.from('504b0304', 'hex'),
    Buffer.alloc(60),
]);

describe('Terminal ZIP upload', () => {
    let agent;
    let dir;
    beforeEach(async () => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'terminal-upload-file-'));
        process.env.TERMINAL_ENABLED = 'true';
        process.env.TERMINAL_SOCKET = '/unused/ttyd.sock';
        process.env.TERMINAL_ALLOWED_EMAILS = 'TEST@example.com';
        process.env.TERMINAL_UPLOAD_DIR = dir;
        process.env.TERMINAL_UPLOAD_HOST_DIR = '/host/terminal-uploads';
        const user = await createTestUser();
        // The public panel gate (5bd16b8) answers 503 for non-private hosts; tests use localhost.
        agent = request
            .agent(app)
            .set('Host', 'localhost')
            .set('Origin', 'http://localhost');
        if (
            (
                await agent.post('/api/login').send({
                    email: user.email,
                    password: 'password123',
                })
            ).status !== 200
        )
            throw new Error('Upload test login failed');
    });
    afterEach(() => {
        fs.rmSync(dir, { recursive: true, force: true });
        for (const name of envNames) {
            if (originalEnv[name] === undefined) delete process.env[name];
            else process.env[name] = originalEnv[name];
        }
    });
    const attach = (
        req,
        bytes = zipWithEntry,
        filename = 'Rapor Şubat (son).zip'
    ) =>
        req.attach('file', bytes, { filename, contentType: 'application/zip' });

    it('stores a ZIP under a server name with a safe slug of the original name', async () => {
        const response = await attach(agent.post(endpoint));
        expect(response.status).toBe(200);
        expect(response.headers['cache-control']).toBe('no-store');
        expect(response.body.path).toMatch(
            /^\/host\/terminal-uploads\/\d{8}-\d{6}-[a-f0-9]{8}-Rapor-Subat-son\.zip$/
        );
        const stored = path.join(dir, path.basename(response.body.path));
        expect(fs.readFileSync(stored)).toEqual(zipWithEntry);
        expect(fs.statSync(stored).mode & 0o777).toBe(0o640);
    });

    it('accepts an empty archive and a name without safe characters', async () => {
        const response = await attach(
            agent.post(endpoint),
            emptyZip,
            'çöğ.zip'
        );
        expect(response.status).toBe(200);
        expect(response.body.path).toMatch(
            /\/\d{8}-\d{6}-[a-f0-9]{8}-cog\.zip$/
        );
        const bare = await attach(agent.post(endpoint), emptyZip, '%%%.zip');
        expect(bare.body.path).toMatch(/\/\d{8}-\d{6}-[a-f0-9]{8}\.zip$/);
    });

    it('rejects files that are not ZIP archives, whatever their name', async () => {
        for (const bytes of [
            Buffer.from('not a zip at all'),
            Buffer.from('PK'),
            Buffer.from('504b0102', 'hex'),
        ]) {
            expect(
                (await attach(agent.post(endpoint), bytes, 'fake.zip')).status
            ).toBe(415);
        }
        expect(fs.readdirSync(dir)).toEqual([]);
    });

    it('requires a session, the allowlist and a same-host Origin', async () => {
        expect(
            (await attach(request(app).post(endpoint).set('Host', 'localhost')))
                .status
        ).toBe(401);
        expect(
            (
                await attach(
                    agent
                        .post(endpoint)
                        .set('Host', 'localhost')
                        .set('Origin', 'https://example.com')
                )
            ).status
        ).toBe(403);
        process.env.TERMINAL_ALLOWED_EMAILS = 'other@example.com';
        expect((await attach(agent.post(endpoint))).status).toBe(403);
        expect(fs.readdirSync(dir)).toEqual([]);
    });

    it('limits archives to 50 MB and the image field is not accepted here', async () => {
        const big = Buffer.concat([
            Buffer.from('504b0304', 'hex'),
            Buffer.alloc(50 * 1024 * 1024 - 3),
        ]);
        expect((await attach(agent.post(endpoint), big)).status).toBe(413);
        const wrongField = await agent
            .post(endpoint)
            .attach('image', zipWithEntry, { filename: 'a.zip' });
        expect(wrongField.status).toBe(400);
        expect(fs.readdirSync(dir)).toEqual([]);
    });
});

describe('Terminal Markdown upload', () => {
    let agent;
    let dir;
    beforeEach(async () => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'terminal-upload-md-'));
        process.env.TERMINAL_ENABLED = 'true';
        process.env.TERMINAL_SOCKET = '/unused/ttyd.sock';
        process.env.TERMINAL_ALLOWED_EMAILS = 'TEST@example.com';
        process.env.TERMINAL_UPLOAD_DIR = dir;
        process.env.TERMINAL_UPLOAD_HOST_DIR = '/host/terminal-uploads';
        const user = await createTestUser();
        agent = request
            .agent(app)
            .set('Host', 'localhost')
            .set('Origin', 'http://localhost');
        if (
            (
                await agent
                    .post('/api/login')
                    .send({ email: user.email, password: 'password123' })
            ).status !== 200
        )
            throw new Error('Upload test login failed');
    });
    afterEach(() => {
        fs.rmSync(dir, { recursive: true, force: true });
        for (const name of envNames) {
            if (originalEnv[name] === undefined) delete process.env[name];
            else process.env[name] = originalEnv[name];
        }
    });
    const send = (bytes, filename) =>
        agent
            .post(endpoint)
            .attach('file', bytes, { filename, contentType: 'text/markdown' });

    it('stores a UTF-8 .md file as .md with a safe slug', async () => {
        const text = Buffer.from('# Başlık\n\nŞirket notu — çğüöı\n', 'utf8');
        const response = await send(text, 'Örnek Notu.md');
        expect(response.status).toBe(200);
        expect(response.body.path).toMatch(
            /^\/host\/terminal-uploads\/\d{8}-\d{6}-[a-f0-9]{8}-Ornek-Notu\.md$/
        );
        expect(
            fs.readFileSync(path.join(dir, path.basename(response.body.path)))
        ).toEqual(text);
        const long = await send(Buffer.from('a'), 'x.markdown');
        expect(long.body.path).toMatch(/-x\.md$/);
    });

    it('rejects binary content, wrong names and files over 5 MB', async () => {
        expect(
            (await send(Buffer.from([0x23, 0x00, 0x41]), 'nul.md')).status
        ).toBe(415);
        expect(
            (await send(Buffer.from([0xff, 0xfe, 0xfd]), 'bad-utf8.md')).status
        ).toBe(415);
        expect((await send(Buffer.from('# text'), 'note.txt')).status).toBe(
            415
        );
        expect(
            (await send(Buffer.alloc(5 * 1024 * 1024 + 1, 0x61), 'big.md'))
                .status
        ).toBe(415);
        expect(fs.readdirSync(dir)).toEqual([]);
    });
});
