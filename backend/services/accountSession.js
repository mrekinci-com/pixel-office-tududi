// Rotate the session whenever its active identity changes. Keep the login's
// cookie policy, including a browser-session cookie (maxAge === null).
async function activateAccount(req, userId, linkedUserIds) {
    const { remember, rememberRenewedAt, cookie } = req.session;
    const maxAge = cookie.maxAge;
    // The panel gate marks the cookie Secure per request on the public HTTPS
    // host; a regenerated session starts with the default, so carry it over.
    const secure = cookie.secure;
    await new Promise((resolve, reject) => {
        req.session.regenerate((error) => (error ? reject(error) : resolve()));
    });
    req.session.userId = userId;
    req.session.linkedUserIds = [...new Set(linkedUserIds)];
    req.session.remember = remember;
    req.session.rememberRenewedAt = rememberRenewedAt;
    req.session.cookie.maxAge = maxAge;
    req.session.cookie.secure = secure;
}

module.exports = { activateAccount };
