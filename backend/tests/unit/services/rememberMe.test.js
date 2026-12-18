const {
    DAY_MS,
    REMEMBER_MS,
    applyLoginChoice,
    renewRememberedSession,
} = require('../../../services/rememberMe');

const session = () => ({ cookie: { maxAge: 30 * DAY_MS } });

describe('rememberMe', () => {
    it('remembered login lasts a year, unchecked ends with the browser, missing keeps 30 days', () => {
        const yes = session();
        applyLoginChoice(yes, true);
        expect(yes.remember).toBe(true);
        expect(yes.cookie.maxAge).toBe(REMEMBER_MS);
        const no = session();
        applyLoginChoice(no, false);
        expect(no.remember).toBe(false);
        expect(no.cookie.maxAge).toBeNull();
        const old = session();
        applyLoginChoice(old, undefined);
        expect(old.cookie.maxAge).toBe(30 * DAY_MS);
        expect(old.remember).toBeUndefined();
    });

    it('renews a remembered session at most once a day, only while signed in', () => {
        const next = jest.fn();
        const s = {
            userId: 1,
            remember: true,
            rememberRenewedAt: Date.now() - 2 * DAY_MS,
            cookie: { maxAge: 100 * DAY_MS },
        };
        renewRememberedSession({ session: s }, {}, next);
        expect(s.cookie.maxAge).toBe(REMEMBER_MS);
        expect(Date.now() - s.rememberRenewedAt).toBeLessThan(1000);
        s.cookie.maxAge = 364 * DAY_MS;
        renewRememberedSession({ session: s }, {}, next);
        expect(s.cookie.maxAge).toBe(364 * DAY_MS); // renewed less than a day ago
        const notRemembered = {
            userId: 1,
            remember: false,
            cookie: { maxAge: null },
        };
        renewRememberedSession({ session: notRemembered }, {}, next);
        expect(notRemembered.cookie.maxAge).toBeNull();
        const signedOut = {
            remember: true,
            rememberRenewedAt: 0,
            cookie: { maxAge: 5 },
        };
        renewRememberedSession({ session: signedOut }, {}, next);
        expect(signedOut.cookie.maxAge).toBe(5);
        renewRememberedSession({}, {}, next);
        expect(next).toHaveBeenCalledTimes(5);
    });
});
