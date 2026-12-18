const express = require('express');
const { User } = require('../models');
const { authLimiter } = require('../middleware/rateLimiter');
const { activateAccount } = require('../services/accountSession');
const { logError } = require('../services/logService');
const router = express.Router();

router.use('/accounts', async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    try {
        if (
            req.headers.authorization ||
            !req.session?.userId ||
            !(await User.findByPk(req.session.userId))
        ) {
            return res.status(401).json({ error: 'Session required' });
        }
        if (req.method === 'POST') {
            if (!req.is('application/json')) {
                return res.status(415).json({ error: 'JSON required' });
            }
            // CORS alone does not prevent writes. Reject foreign origins even
            // on private hosts; the panel gate also runs before these routes.
            // Compare hosts only: behind the HTTPS tunnel the app itself sees
            // http (no trust proxy), while the browser's Origin says https.
            if (req.headers.origin) {
                let originHost = null;
                try {
                    originHost = new URL(req.headers.origin).host.toLowerCase();
                } catch {
                    originHost = null;
                }
                if (
                    originHost !== String(req.get('host') || '').toLowerCase()
                ) {
                    return res.status(403).json({ error: 'Invalid origin' });
                }
            }
        }
        req.session.linkedUserIds = req.session.linkedUserIds || [
            req.session.userId,
        ];
        next();
    } catch (error) {
        next(error);
    }
});

router.get('/accounts', async (req, res, next) => {
    try {
        const users = await User.findAll({
            where: { id: req.session.linkedUserIds },
            attributes: ['id', 'email', 'name', 'app_title', 'avatar_image'],
        });
        res.json(
            users.map((user) => ({
                id: user.id,
                email: user.email,
                name: user.name,
                app_title: user.app_title,
                avatar_image: user.avatar_image || null,
                active: user.id === req.session.userId,
            }))
        );
    } catch (error) {
        next(error);
    }
});

router.post('/accounts/add', authLimiter, async (req, res, next) => {
    try {
        const { email, password } = req.body;
        const user =
            typeof email === 'string' &&
            typeof password === 'string' &&
            email &&
            password
                ? await User.findOne({ where: { email } })
                : null;
        if (
            !user ||
            !(await User.checkPassword(password, user.password_digest)) ||
            !user.email_verified
        ) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        await activateAccount(req, user.id, [
            ...req.session.linkedUserIds,
            user.id,
        ]);
        res.json({ success: true });
    } catch (error) {
        logError('Add account error:', error);
        next(error);
    }
});

router.post('/accounts/switch', async (req, res, next) => {
    try {
        const id = req.body.user_id;
        if (
            !Number.isInteger(id) ||
            !req.session.linkedUserIds.includes(id) ||
            !(await User.findByPk(id))
        ) {
            return res.status(403).json({ error: 'Account not linked' });
        }
        await activateAccount(req, id, req.session.linkedUserIds);
        res.json({ success: true });
    } catch (error) {
        next(error);
    }
});

router.post('/accounts/remove', (req, res) => {
    const id = req.body.user_id;
    if (id === req.session.userId) {
        return res.status(400).json({ error: 'Cannot remove active account' });
    }
    if (!Number.isInteger(id) || !req.session.linkedUserIds.includes(id)) {
        return res.status(403).json({ error: 'Account not linked' });
    }
    req.session.linkedUserIds = req.session.linkedUserIds.filter(
        (value) => value !== id
    );
    res.json({ success: true });
});
module.exports = router;
