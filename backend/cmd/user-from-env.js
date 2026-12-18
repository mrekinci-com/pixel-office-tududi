process.argv = [
    process.execPath,
    'user-create.js',
    process.env.TUDUDI_USER_EMAIL,
    process.env.TUDUDI_USER_PASSWORD,
    'true',
];
require('../scripts/user-create');
