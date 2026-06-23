// Set up default environment variables for tests
process.env.APP_PORT ??= '3000';
process.env.DB_HOST ??= 'localhost';
process.env.DB_PORT ??= '5432';
process.env.DB_USER ??= 'test';
process.env.DB_PASS ??= 'test';
process.env.DB_NAME ??= 'test';
process.env.BOT_TOKEN ??= 'test-token';
process.env.GROUP_ID ??= '1';
process.env.ADMINS_GROUP_ID ??= '2';
