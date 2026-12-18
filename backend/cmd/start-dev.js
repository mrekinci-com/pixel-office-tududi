const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
process.env.NODE_ENV = 'development';
process.env.PORT ||= '3002';
process.env.DB_FILE ||= 'backend/db/development.sqlite3';
require('./start');
