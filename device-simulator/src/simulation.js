import { createClient } from './client.js';
import { createDevice } from './device.js';
import { createStats } from './stats.js';

function sleep(ms, signal) {
    return new Promise((resolve) => {
        const timer = setTimeout(resolve, ms);
        signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
    });
}

async function runDevice(device, intervalMs, signal) {
    await sleep(Math.random() * intervalMs, signal); // разброс старта, чтобы запросы не шли залпом
    if (signal.aborted) return;
    await device.hello();

    while (!signal.aborted) {
        await device.tick();
        await sleep(intervalMs * (0.8 + Math.random() * 0.4), signal);
    }
}

// Запускает config.devices виртуальных пультов на config.durationMs (или до signal).
export async function runSimulation(config, { signal, stats = createStats() } = {}) {
    const rpc = createClient(config);
    const stop = AbortSignal.any([AbortSignal.timeout(config.durationMs), ...(signal ? [signal] : [])]);

    const devices = Array.from({ length: config.devices }, (_, index) =>
        createDevice({
            token: config.tokens[index % config.tokens.length],
            rpc,
            stats,
            batchSize: config.batchSize,
            pointChance: config.pointChance,
        }),
    );

    await Promise.all(devices.map((device) => runDevice(device, config.intervalMs, stop)));
    return stats.summary();
}