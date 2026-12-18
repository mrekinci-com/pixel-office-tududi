// "Remember me" ("Beni hatırla") on the login page. A remembered session
// lives a year and renews itself at most once a day while it is used, so an
// active user is not asked to sign in again; without it the cookie ends with
// the browser. A login request without the field keeps the default 30 days
// (API clients, older pages).
const DAY_MS = 24 * 60 * 60 * 1000;
const REMEMBER_MS = 365 * DAY_MS;

function applyLoginChoice(session, remember) {
    if (remember === true) {
        session.remember = true;
        session.cookie.maxAge = REMEMBER_MS;
        session.rememberRenewedAt = Date.now();
    } else if (remember === false) {
        session.remember = false;
        session.cookie.maxAge = null; // browser-session cookie
    }
}

// Changing a session field makes express-session save it and send the cookie
// again with the new expiry; once a day keeps the database writes rare.
function renewRememberedSession(req, res, next) {
    const session = req.session;
    if (
        session &&
        session.remember === true &&
        session.userId &&
        Date.now() - (session.rememberRenewedAt || 0) > DAY_MS
    ) {
        session.cookie.maxAge = REMEMBER_MS;
        session.rememberRenewedAt = Date.now();
    }
    next();
}

module.exports = {
    DAY_MS,
    REMEMBER_MS,
    applyLoginChoice,
    renewRememberedSession,
};
