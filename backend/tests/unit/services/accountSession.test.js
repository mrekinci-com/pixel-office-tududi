const { activateAccount } = require('../../../services/accountSession');

describe('account session rotation', () => {
    it.each([
        [true, true, 365 * 86400000],
        [false, false, null],
        [undefined, true, 30 * 86400000],
    ])(
        'carries remember=%s, secure=%s and lifetime=%s into a fresh session',
        async (remember, secure, maxAge) => {
            const renewedAt = Date.now();
            const req = {
                session: {
                    userId: 1,
                    remember,
                    rememberRenewedAt: renewedAt,
                    cookie: { secure, maxAge },
                    regenerate: jest.fn((done) => {
                        req.session = {
                            cookie: { secure: false, maxAge: 123 },
                        };
                        done();
                    }),
                },
            };
            const original = req.session;
            await activateAccount(req, 2, [1, 2, 2]);
            expect(original.regenerate).toHaveBeenCalledTimes(1);
            expect(req.session).not.toBe(original);
            expect(req.session).toEqual({
                userId: 2,
                linkedUserIds: [1, 2],
                remember,
                rememberRenewedAt: renewedAt,
                cookie: { secure, maxAge },
            });
        }
    );
    it('does not activate another identity if regeneration fails', async () => {
        const req = {
            session: {
                userId: 1,
                cookie: {},
                regenerate: (done) => done(new Error('store failure')),
            },
        };
        await expect(activateAccount(req, 2, [1, 2])).rejects.toThrow(
            'store failure'
        );
        expect(req.session.userId).toBe(1);
    });
});
