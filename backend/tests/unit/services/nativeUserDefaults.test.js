const { User, Role } = require('../../../models');
const {
    createOrUpdateUser,
    createNativeUser,
} = require('../../../services/userService');
const { nativeUserDefaults } = require('../../../services/nativeUserDefaults');
const bcrypt = require('bcrypt');

test('native account creation persists language and time zone without changing an existing account', async () => {
    const options = {
        defaults: nativeUserDefaults({
            TUDUDI_USER_LANGUAGE: 'tr',
            TUDUDI_USER_TIMEZONE: 'Europe/Istanbul',
        }),
        updateExisting: false,
    };
    const run = (password) =>
        createNativeUser('native@example.test', password, {
            TUDUDI_USER_LANGUAGE: options.defaults.language,
            TUDUDI_USER_TIMEZONE: options.defaults.timezone,
        });
    expect((await run('first-password')).created).toBe(true);
    const first = await User.findOne({
        where: { email: 'native@example.test' },
    });
    expect(first.language).toBe('tr');
    expect(first.timezone).toBe('Europe/Istanbul');
    const role = await Role.findOne({ where: { user_id: first.id } });
    expect(role.is_admin).toBe(true);
    await first.update({ language: 'de', timezone: 'Europe/Berlin' });
    await role.update({ is_admin: false });
    expect((await run('replacement-password')).created).toBe(false);
    await role.reload();
    expect(role.is_admin).toBe(false);
    const stored = await User.findByPk(first.id);
    expect(stored.language).toBe('de');
    expect(stored.timezone).toBe('Europe/Berlin');
    expect(await bcrypt.compare('first-password', stored.password_digest)).toBe(
        true
    );
});

test.each([
    [{}, { language: 'en', timezone: 'UTC' }],
    [
        { TUDUDI_USER_LANGUAGE: 'invalid', TUDUDI_USER_TIMEZONE: 'not/a-zone' },
        { language: 'en', timezone: 'UTC' },
    ],
    [
        {
            TUDUDI_USER_LANGUAGE: 'fr',
            TUDUDI_USER_TIMEZONE: 'America/New_York',
        },
        { language: 'fr', timezone: 'America/New_York' },
    ],
])('validates native defaults: %j', (env, expected) => {
    expect(nativeUserDefaults(env)).toEqual(expected);
});

test('normal user creation retains its existing update behavior and default preferences', async () => {
    const first = await createOrUpdateUser(
        'normal@example.test',
        'first-password'
    );
    expect(first.user.language).toBe('en');
    expect(first.user.timezone).toBe('UTC');
    await createOrUpdateUser('normal@example.test', 'replacement-password');
    await first.user.reload();
    expect(
        await bcrypt.compare('replacement-password', first.user.password_digest)
    ).toBe(true);
});
