'use strict';

const { User, Role } = require('../models');
const bcrypt = require('bcrypt');
const { nativeUserDefaults } = require('./nativeUserDefaults');
const _ = require('lodash');

/**
 * Creates a user or updates password if user already exists
 * @param {string} email - User email
 * @param {string} password - User password (plain text)
 * @returns {Promise<{user: User, created: boolean}>} User object and creation status
 */
async function createOrUpdateUser(email, password, options = {}) {
    const hashedPassword = await bcrypt.hash(password, 10);

    const [user, created] = await User.findOrCreate({
        where: { email },
        defaults: {
            email,
            password_digest: hashedPassword,
            ...options.defaults,
        },
    });

    // User exists, update password
    if (!created && options.updateExisting !== false) {
        await user.update({ password_digest: hashedPassword });
    }

    return { user, created };
}

// Native setup only creates accounts. Existing passwords, roles and preferences stay intact.
async function createNativeUser(email, password, env = process.env) {
    if (!validateEmail(email)) throw new Error('Invalid email format');
    const existing = await User.findOne({ where: { email } });
    if (existing) return { user: existing, created: false };
    if (!validatePassword(password)) {
        throw new Error('Password must be at least 6 characters long');
    }
    const result = await createOrUpdateUser(email, password, {
        defaults: nativeUserDefaults(env),
        updateExisting: false,
    });
    if (result.created) {
        await Role.findOrCreate({
            where: { user_id: result.user.id },
            defaults: { user_id: result.user.id, is_admin: true },
        });
    }
    return result;
}

/**
 * Validates email format
 * @param {string} email - Email to validate
 * @returns {boolean} True if valid
 */
function validateEmail(email) {
    if (_.trim(email) === '') return false;

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

    // Check for common invalid patterns
    return !(
        !email.includes('@') ||
        !email.includes('.') ||
        email.includes('@@') ||
        email.includes(' ') ||
        email.startsWith('@') ||
        email.endsWith('@') ||
        email.endsWith('.') ||
        email.includes('@.') ||
        email.includes('.@') ||
        !emailRegex.test(email)
    );
}

/**
 * Validates password strength
 * @param {string} password - Password to validate
 * @returns {boolean} True if valid
 */
function validatePassword(password) {
    if (_.trim(password) === '') return false;
    return password.length >= 6;
}

module.exports = {
    createOrUpdateUser,
    createNativeUser,
    validateEmail,
    validatePassword,
};
