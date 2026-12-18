const { createNativeUser } = require('../services/userService');
const { sequelize } = require('../models');

createNativeUser(
    process.env.TUDUDI_USER_EMAIL,
    process.env.TUDUDI_USER_PASSWORD
)
    .then(({ created }) => {
        console.log(
            created ? 'User created successfully' : 'User exists, unchanged'
        );
    })
    .catch((error) => {
        console.error('Error creating user:', error.message);
        process.exitCode = 1;
    })
    .finally(() => sequelize.close());
