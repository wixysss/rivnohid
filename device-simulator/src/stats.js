function percentile(sorted, p) {
    if (sorted.length === 0) return 0;
    const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
    return sorted[index];
}

export function createStats() {
    const startedAt = performance.now();
    const kinds = {}; // { track: { ok, failed } }
    const statuses = {}; // { 200: n, 503: n, timeout: n }
    const latencies = [];
    let ok = 0;
    let failed = 0;

    return {
        record(kind, result) {
            const bucket = (kinds[kind] ??= { ok: 0, failed: 0 });
            if (result.ok) {
                bucket.ok++;
                ok++;
            } else {
                bucket.failed++;
                failed++;
            }
            statuses[result.status] = (statuses[result.status] ?? 0) + 1;
            latencies.push(result.ms);
        },

        totals() {
            return { total: ok + failed, ok, failed };
        },

        summary() {
            const sorted = [...latencies].sort((a, b) => a - b);
            const total = ok + failed;
            const seconds = (performance.now() - startedAt) / 1000;
            return {
                total,
                ok,
                failed,
                successRate: total === 0 ? 0 : ok / total,
                seconds,
                requestsPerSecond: seconds === 0 ? 0 : total / seconds,
                latency: {
                    p50: percentile(sorted, 50),
                    p95: percentile(sorted, 95),
                    p99: percentile(sorted, 99),
                    max: sorted.at(-1) ?? 0,
                },
                kinds,
                statuses,
            };
        },
    };
}