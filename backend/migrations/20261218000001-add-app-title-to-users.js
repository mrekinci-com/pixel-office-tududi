'use strict';
const {
    safeAddColumns,
    safeRemoveColumn,
} = require('../utils/migration-utils');
module.exports = {
    async up(queryInterface, Sequelize) {
        await safeAddColumns(queryInterface, 'users', [
            {
                name: 'app_title',
                definition: { type: Sequelize.STRING(40), allowNull: true },
            },
        ]);
    },
    async down(queryInterface) {
        await safeRemoveColumn(queryInterface, 'users', 'app_title');
    },
};
