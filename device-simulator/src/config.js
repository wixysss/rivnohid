import { parseArgs } from 'node:util';

try {
    process.loadEnvFile();
} catch {
    // .env необязателен: переменные можно передать окружением
}

const OPTIONS = {
    devices: { type: 'string' },
    duration: { type: 'string' },
    interval: { type: 'string' },
    batch: { type: 'string' },
    'point-chance': { type: 'string' },
    timeout: { type: 'string' },
};

export function loadConfig(argv = process.argv.slice(2), env = process.env) {
    const { values } = parseArgs({ args: argv, options: OPTIONS });

    const number = (name, fallback, min, max = Infinity) => {
        const value = Number(values[name] ?? fallback);
        if (!Number.isFinite(value) || value < min || value > max) {
            throw new Error(`--${name}: ожидается число от ${min} до ${max}, получено "${values[name]}"`);
        }
        return value;
    };

    const tokens = (env.DEVICE_TOKENS ?? '').split(',').map((t) => t.trim()).filter(Boolean);
    if (!env.SUPABASE_URL) throw new Error('Не задан SUPABASE_URL');
    if (!env.SUPABASE_ANON_KEY) throw new Error('Не задан SUPABASE_ANON_KEY');
    if (tokens.length === 0) throw new Error('Не задан DEVICE_TOKENS (токены через запятую)');

    return {
        baseUrl: new URL(env.SUPABASE_URL).origin,
        anonKey: env.SUPABASE_ANON_KEY,
        tokens,
        devices: number('devices', 50, 1, 5000),
        durationMs: number('duration', 60, 1) * 1000,
        intervalMs: number('interval', 3000, 10),
        batchSize: number('batch', 7, 1, 100),
        pointChance: number('point-chance', 0.1, 0, 1),
        timeoutMs: number('timeout', 10000, 100),
    };
}