// Runs before every test file, before the app is imported.
// The tests use their own database and upload folder, never the dev ones.
process.env.NODE_ENV = 'test'; // MailService collects e-mails instead of sending
process.env.DATABASE_URL = 'file:./test.db';
process.env.UPLOAD_DIR = './test-uploads';
process.env.JWT_ACCESS_SECRET = 'test-access-secret';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret';
process.env.FRONTEND_URL = 'http://localhost:3001';
