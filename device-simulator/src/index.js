import { loadConfig } from './config.js';
import { runSimulation } from './simulation.js';
import { createStats } from './stats.js';

const ms = (value) => Math.round(value);

function printReport(summary, devices) {
    const { latency, kinds, statuses } = summary;
    const byKind = Object.entries(kinds).map(([k, v]) => `${k} ${v.ok} ok / ${v.failed} err`).join(', ');
    const byStatus = Object.entries(statuses).map(([s, n]) => `${s}×${n}`).join(', ');

    console.log('\nИтоги');
    console.log(`  Устройств: ${devices}, время: ${summary.seconds.toFixed(1)} с`);
    console.log(`  Запросов: ${summary.total} (${summary.requestsPerSecond.toFixed(1)}/с), успешно ${summary.ok}, ошибок ${summary.failed} (${(summary.successRate * 100).toFixed(2)}% успеха)`);
    console.log(`  Задержка, мс: p50 ${ms(latency.p50)}, p95 ${ms(latency.p95)}, p99 ${ms(latency.p99)}, max ${ms(latency.max)}`);
    console.log(`  По типам: ${byKind}`);
    console.log(`  Статусы: ${byStatus}`);
}

async function main() {
    let config;
    try {
        config = loadConfig();
    } catch (error) {
        console.error(`Ошибка настроек: ${error.message}`);
        process.exit(2);
    }

    const isLocal = ['127.0.0.1', 'localhost'].includes(new URL(config.baseUrl).hostname);
    console.log(`Цель: ${config.baseUrl}${isLocal ? '' : '  (реальный сервер: данные запишутся в базу!)'}`);
    console.log(`Устройств: ${config.devices}, длительность: ${config.durationMs / 1000} с, шаг: ${config.intervalMs} мс. Ctrl+C: остановить раньше.`);

    const stats = createStats();
    const controller = new AbortController();
    process.once('SIGINT', () => controller.abort());

    const progress = setInterval(() => {
        const { total, ok, failed } = stats.totals();
        console.log(`  запросов ${total}, успешно ${ok}, ошибок ${failed}`);
    }, 5000);

    const summary = await runSimulation(config, { signal: controller.signal, stats });
    clearInterval(progress);

    printReport(summary, config.devices);
    process.exitCode = summary.failed > 0 ? 1 : 0;
}

main();