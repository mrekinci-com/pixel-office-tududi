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
    'TERMINAL_LARGE_UPLOAD_EMAILS',
    'TERMINAL_LARGE_UPLOAD_MAX_MB',
];
const originalEnv = Object.fromEntries(
    envNames.map((name) => [name, process.env[name]])
);
const endpoint = '/api/terminal/upload-file/chunk';
const MB = 1024 * 1024;
const id = 'a'.repeat(32);

describe('Terminal upload in pieces', () => {
    let agent;
    let dir;
    beforeEach(async () => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'terminal-upload-chunk-'));
        process.env.TERMINAL_ENABLED = 'true';
        process.env.TERMINAL_SOCKET = '/unused/ttyd.sock';
        process.env.TERMINAL_ALLOWED_EMAILS = 'test@example.com';
        process.env.TERMINAL_UPLOAD_DIR = dir;
        process.env.TERMINAL_UPLOAD_HOST_DIR = '/host/terminal-uploads';
        process.env.TERMINAL_LARGE_UPLOAD_EMAILS = 'TEST@example.com';
        process.env.TERMINAL_LARGE_UPLOAD_MAX_MB = '100';
        const user = await createTestUser();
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
    const piece = (
        bytes,
        offset,
        size,
        name = 'Oyun Şubat.zip',
        uploadId = id
    ) =>
        agent
            .post(endpoint)
            .set('Content-Type', 'application/octet-stream')
            .set('X-Upload-Id', uploadId)
            .set('X-Upload-Offset', String(offset))
            .set('X-Upload-Size', String(size))
            .set('X-Upload-Name', encodeURIComponent(name))
            .send(bytes);

    it('joins the pieces of a ZIP over 50 MB into one stored file', async () => {
        const whole = Buffer.concat([
            Buffer.from('504b0304', 'hex'),
            Buffer.alloc(60 * MB - 4, 7),
        ]);
        const first = await piece(whole.subarray(0, 32 * MB), 0, whole.length);
        expect(first.status).toBe(200);
        expect(first.body).toEqual({ received: 32 * MB });
        const last = await piece(
            whole.subarray(32 * MB),
            32 * MB,
            whole.length
        );
        expect(last.status).toBe(200);
        expect(last.body.path).toMatch(
            /^\/host\/terminal-uploads\/\d{8}-\d{6}-[a-f0-9]{8}-Oyun-Subat\.zip$/
        );
        const stored = path.join(dir, path.basename(last.body.path));
        expect(fs.readFileSync(stored).equals(whole)).toBe(true);
        expect(fs.statSync(stored).mode & 0o777).toBe(0o640);
        expect(fs.readdirSync(dir)).toEqual([path.basename(last.body.path)]);
    });

    it('keeps 50 MB for accounts that are not listed', async () => {
        process.env.TERMINAL_LARGE_UPLOAD_EMAILS = 'large@example.com';
        const response = await piece(
            Buffer.from('504b0304', 'hex'),
            0,
            60 * MB
        );
        expect(response.status).toBe(413);
        expect(response.body.max_mb).toBe(50);
        expect(fs.readdirSync(dir)).toEqual([]);
    });

    it('refuses files over the account limit and pieces over 32 MB', async () => {
        const over = await piece(
            Buffer.from('504b0304', 'hex'),
            0,
            100 * MB + 1
        );
        expect(over.status).toBe(413);
        expect(over.body.max_mb).toBe(100);
        const tooBig = await piece(Buffer.alloc(32 * MB + 1), 0, 90 * MB);
        expect(tooBig.status).toBe(413);
        expect(fs.readdirSync(dir)).toEqual([]);
    });

    it('rejects a wrong offset, an unknown upload and bad headers', async () => {
        expect((await piece(Buffer.alloc(10), 10, 100)).status).toBe(409);
        expect(
            (await piece(Buffer.from('504b0304', 'hex'), 0, 100)).status
        ).toBe(200);
        expect((await piece(Buffer.alloc(10), 5, 100)).status).toBe(409);
        expect(
            (await piece(Buffer.alloc(10), 0, 100, 'a.zip', 'not-hex')).status
        ).toBe(400);
        expect((await piece(Buffer.alloc(10), 0, 5)).status).toBe(400);
        const badName = await piece(Buffer.alloc(10), 0, 100).set(
            'X-Upload-Name',
            '%E0%A4%A'
        );
        expect(badName.status).toBe(400);
    });

    it('drops the joined file when it is not a ZIP', async () => {
        const response = await piece(
            Buffer.from('not a zip'),
            0,
            9,
            'fake.zip'
        );
        expect(response.status).toBe(415);
        expect(fs.readdirSync(dir)).toEqual([]);
    });

    it('requires a session, the allowlist and a same-host Origin', async () => {
        const anonymous = await request(app)
            .post(endpoint)
            .set('Host', 'localhost')
            .set('Content-Type', 'application/octet-stream')
            .send(Buffer.alloc(4));
        expect(anonymous.status).toBe(401);
        const foreign = await piece(Buffer.alloc(4), 0, 4).set(
            'Origin',
            'https://example.com'
        );
        expect(foreign.status).toBe(403);
        process.env.TERMINAL_ALLOWED_EMAILS = 'other@example.com';
        expect((await piece(Buffer.alloc(4), 0, 4)).status).toBe(403);
        expect(fs.readdirSync(dir)).toEqual([]);
    });
});
