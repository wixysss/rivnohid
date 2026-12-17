import { createMockServer } from './server.js';

const token = process.env.DEVICE_TOKENS?.split(',')[0]?.trim() || 'test-token';
const mock = await createMockServer({ tokens: [token] });
console.log(`Mock-сервер: ${mock.url}  (токен: ${token})`);
console.log('В .env: SUPABASE_URL равен адресу выше. Остановить: Ctrl+C.');

process.once('SIGINT', async () => {
    const { hello, points, trackRows } = mock.received;
    console.log(`\nПолучено: hello ${hello}, точек ${points.length}, строк трека ${trackRows.length}`);
    await mock.close();
});