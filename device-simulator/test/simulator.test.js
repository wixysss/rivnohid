import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runSimulation } from '../src/simulation.js';
import { loadConfig } from '../src/config.js';
import { createStats } from '../src/stats.js';
import { createMockServer } from '../mock/server.js';

const BATCH = 3;

const makeConfig = (url, overrides = {}) => ({
    baseUrl: url,
    anonKey: 'test-key',
    tokens: ['test-token'],
    devices: 20,
    durationMs: 1500,
    intervalMs: 50,
    batchSize: BATCH,
    pointChance: 0.3,
    timeoutMs: 2000,
    ...overrides,
});

async function withMock(options, run) {
    const mock = await createMockServer(options);
    try {
        await run(mock);
    } finally {
        await mock.close();
    }
}

test('все запросы успешны, данные доходят до сервера без потерь', async () => {
    await withMock({}, async (mock) => {
        const summary = await runSimulation(makeConfig(mock.url));
        const { received } = mock;

        assert.equal(summary.failed, 0);
        assert.ok(summary.total > 100, `мало запросов: ${summary.total}`);
        assert.equal(received.hello, summary.kinds.hello.ok);
        assert.equal(received.points.length, summary.kinds.point.ok);
        assert.equal(received.trackRequests, summary.kinds.track.ok);
        assert.equal(received.trackRows.length, summary.kinds.track.ok * BATCH);

        for (const row of [...received.trackRows, ...received.points]) {
            assert.ok(row.lat > 50.1 && row.lat < 50.4, `lat вне Житомира: ${row.lat}`);
            assert.ok(row.lng > 28.4 && row.lng < 28.9, `lng вне Житомира: ${row.lng}`);
        }
        for (const row of received.trackRows) {
            assert.ok(Number.isInteger(row.secsAgo) && row.secsAgo >= 0);
            assert.ok(row.rms >= 0 && row.rms <= 0.6);
        }
        for (const point of received.points) assert.ok(['ok', 'warning', 'bad'].includes(point.severity));
    });
});

test('сервер сбоит на каждом 3-м запросе: устройства не падают, точки не теряются', async () => {
    await withMock({ failEvery: 3 }, async (mock) => {
        const summary = await runSimulation(makeConfig(mock.url));

        assert.ok(summary.failed > 0 && summary.ok > 0);
        assert.equal(summary.statuses[503], summary.failed);
        assert.ok(mock.received.trackRows.length >= summary.kinds.track.ok * BATCH);
    });
});

test('неверный токен: все запросы получают 403, в базу ничего не попадает', async () => {
    await withMock({}, async (mock) => {
        const summary = await runSimulation(makeConfig(mock.url, { tokens: ['wrong'], durationMs: 600 }));

        assert.equal(summary.ok, 0);
        assert.equal(summary.statuses[403], summary.total);
        assert.equal(mock.received.points.length + mock.received.trackRows.length, 0);
    });
});

test('медленный сервер: запросы завершаются по таймауту и считаются ошибками', async () => {
    await withMock({ latencyMs: 400 }, async (mock) => {
        const summary = await runSimulation(makeConfig(mock.url, { devices: 5, durationMs: 800, timeoutMs: 100 }));

        assert.equal(summary.ok, 0);
        assert.ok(summary.statuses.timeout > 0);
    });
});

test('сервер недоступен: сетевые ошибки считаются, симуляция завершается штатно', async () => {
    const mock = await createMockServer();
    const { url } = mock;
    await mock.close();

    const summary = await runSimulation(makeConfig(url, { devices: 5, durationMs: 600 }));
    assert.equal(summary.ok, 0);
    assert.equal(summary.statuses.network, summary.total);
});

test('остановка по сигналу (Ctrl+C) завершает прогон сразу, не дожидаясь duration', async () => {
    await withMock({}, async (mock) => {
        const controller = new AbortController();
        setTimeout(() => controller.abort(), 300);
        const startedAt = Date.now();

        await runSimulation(makeConfig(mock.url, { durationMs: 60_000 }), { signal: controller.signal });
        assert.ok(Date.now() - startedAt < 3000);
    });
});

test('несколько токенов раздаются устройствам по кругу', async () => {
    await withMock({ tokens: ['a', 'b'] }, async (mock) => {
        const summary = await runSimulation(makeConfig(mock.url, { tokens: ['a', 'b'], devices: 4, durationMs: 600 }));
        assert.equal(summary.failed, 0);
    });
});

test('конфиг: читает env и аргументы, отклоняет неверные значения', () => {
    const env = { SUPABASE_URL: 'https://x.supabase.co/', SUPABASE_ANON_KEY: 'k', DEVICE_TOKENS: ' a, b ,' };

    const config = loadConfig(['--devices', '10', '--point-chance', '0'], env);
    assert.equal(config.baseUrl, 'https://x.supabase.co');
    assert.deepEqual(config.tokens, ['a', 'b']);
    assert.equal(config.devices, 10);
    assert.equal(config.pointChance, 0);

    assert.throws(() => loadConfig(['--devices', '0'], env), /--devices/);
    assert.throws(() => loadConfig(['--point-chance', '2'], env), /--point-chance/);
    assert.throws(() => loadConfig([], { ...env, DEVICE_TOKENS: '' }), /DEVICE_TOKENS/);
    assert.throws(() => loadConfig([], { ...env, SUPABASE_URL: undefined }), /SUPABASE_URL/);
});

test('статистика: перцентили и счётчики', () => {
    const stats = createStats();
    for (let ms = 1; ms <= 100; ms++) stats.record('track', { ok: ms !== 100, status: ms === 100 ? 500 : 200, ms });

    const summary = stats.summary();
    assert.equal(summary.total, 100);
    assert.equal(summary.failed, 1);
    assert.deepEqual(summary.latency, { p50: 50, p95: 95, p99: 99, max: 100 });
    assert.deepEqual(summary.statuses, { 200: 99, 500: 1 });
});