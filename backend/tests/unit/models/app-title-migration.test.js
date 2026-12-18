const { Sequelize, DataTypes } = require('sequelize');
const migration = require('../../../migrations/20261218000001-add-app-title-to-users');

describe('application title migration', () => {
    it('applies to an existing users table and can be reversed', async () => {
        const db = new Sequelize('sqlite::memory:', { logging: false });
        try {
            const qi = db.getQueryInterface();
            await qi.createTable('users', {
                id: { type: DataTypes.INTEGER, primaryKey: true },
            });
            await qi.bulkInsert('users', [{ id: 1 }]);
            await migration.up(qi, Sequelize);
            const columns = await qi.describeTable('users');
            expect(columns.app_title.allowNull).toBe(true);
            const [rows] = await db.query('SELECT app_title FROM users');
            expect(rows[0].app_title).toBeNull();
            await migration.down(qi);
            expect((await qi.describeTable('users')).app_title).toBeUndefined();
        } finally {
            await db.close();
        }
    });
});
