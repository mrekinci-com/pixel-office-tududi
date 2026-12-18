const request = require('supertest');
const app = require('../../app');
const { createTestUser } = require('../helpers/testUtils');

describe('Browser account sessions', () => {
    let agent, first, second, outsider;
    const call = (method, path) =>
        agent[method](`/api/${path}`).set('Host', 'localhost');
    const cookie = (response) =>
        response.headers['set-cookie'].find((value) =>
            value.startsWith(
                `${process.env.TUDUDI_SESSION_COOKIE_NAME || 'pixel_office_tududi.sid'}=`
            )
        );
    const login = (remember = false) =>
        call('post', 'login').send({
            email: first.email,
            password: 'password123',
            remember,
        });
    beforeEach(async () => {
        agent = request.agent(app);
        first = await createTestUser({
            email: 'first@example.test',
            email_verified: true,
        });
        second = await createTestUser({
            email: 'second@example.test',
            email_verified: true,
        });
        outsider = await createTestUser({
            email: 'other@example.test',
            email_verified: true,
        });
    });
    it('verifies, rotates, switches, removes and logs out all accounts', async () => {
        const initial = await login();
        expect(initial.status).toBe(200);
        let list = await call('get', 'accounts');
        expect(list.body).toEqual([
            {
                id: first.id,
                email: first.email,
                name: first.name ?? null,
                app_title: first.app_title ?? null,
                avatar_image: null,
                active: true,
            },
        ]);
        expect(
            (
                await call('post', 'accounts/add').send({
                    email: second.email,
                    password: 'wrong',
                })
            ).status
        ).toBe(401);
        expect((await call('get', 'accounts')).body).toHaveLength(1);
        const added = await call('post', 'accounts/add').send({
            email: second.email,
            password: 'password123',
        });
        expect(added.status).toBe(200);
        expect(cookie(added).split(';')[0]).not.toBe(
            cookie(initial).split(';')[0]
        );
        expect((await call('get', 'current_user')).body.user.email).toBe(
            second.email
        );
        expect(
            (await call('post', 'accounts/switch').send({ user_id: first.id }))
                .status
        ).toBe(200);
        expect((await call('get', 'current_user')).body.user.email).toBe(
            first.email
        );
        expect(
            (
                await call('post', 'accounts/switch').send({
                    user_id: outsider.id,
                })
            ).status
        ).toBe(403);
        expect(
            (await call('post', 'accounts/remove').send({ user_id: first.id }))
                .status
        ).toBe(400);
        expect(
            (await call('post', 'accounts/remove').send({ user_id: second.id }))
                .status
        ).toBe(200);
        list = await call('get', 'accounts');
        expect(list.body.map((user) => user.id)).toEqual([first.id]);
        expect(
            (await call('post', 'accounts/switch').send({ user_id: second.id }))
                .status
        ).toBe(403);
        await call('get', 'logout');
        expect((await call('get', 'accounts')).status).toBe(401);
        expect((await call('get', 'current_user')).body.user).toBeNull();
    });
    it.each([true, false])(
        'preserves remember=%s through add and switch',
        async (remember) => {
            await login(remember);
            const added = await call('post', 'accounts/add').send({
                email: second.email,
                password: 'password123',
            });
            const switched = await call('post', 'accounts/switch').send({
                user_id: first.id,
            });
            for (const response of [added, switched]) {
                expect(response.status).toBe(200);
                const expires = /Expires=([^;]+)/.exec(cookie(response));
                const days = expires
                    ? (Date.parse(expires[1]) - Date.now()) / 86400000
                    : null;
                expect(days !== null).toBe(remember);
                expect(days === null || days > 364).toBe(true);
            }
        }
    );
    it('filters deleted users and a normal login resets linked accounts', async () => {
        await login();
        await call('post', 'accounts/add').send({
            email: second.email,
            password: 'password123',
        });
        await first.destroy();
        expect(
            (await call('get', 'accounts')).body.map((user) => user.id)
        ).toEqual([second.id]);
        await call('post', 'accounts/add').send({
            email: outsider.email,
            password: 'password123',
        });
        await call('post', 'login').send({
            email: second.email,
            password: 'password123',
        });
        expect(
            (await call('get', 'accounts')).body.map((user) => user.id)
        ).toEqual([second.id]);
    });
    it('rejects unverified accounts, foreign origins, non-JSON and Bearer authentication', async () => {
        await login();
        await second.update({ email_verified: false });
        expect(
            (
                await call('post', 'accounts/add').send({
                    email: second.email,
                    password: 'password123',
                })
            ).status
        ).toBe(401);
        expect(
            (
                await call('post', 'accounts/switch')
                    .set('Origin', 'https://evil.test')
                    .send({ user_id: first.id })
            ).status
        ).toBe(403);
        // Behind the HTTPS tunnel the browser says https while the app sees
        // http; the same host must still be accepted.
        expect(
            (
                await call('post', 'accounts/switch')
                    .set('Origin', 'https://localhost')
                    .send({ user_id: first.id })
            ).status
        ).toBe(200);
        expect(
            (
                await call('post', 'accounts/switch')
                    .type('form')
                    .send({ user_id: first.id })
            ).status
        ).toBe(415);
        for (const path of [
            'accounts',
            'accounts/add',
            'accounts/switch',
            'accounts/remove',
        ]) {
            const method = path === 'accounts' ? 'get' : 'post';
            expect(
                (
                    await call(method, path)
                        .set('Authorization', 'Bearer token')
                        .send({})
                ).status
            ).toBe(401);
        }
    });
});
