// Один POST к Supabase RPC. Никогда не бросает исключение:
// всегда возвращает { ok, status, ms }, где status = код HTTP, 'timeout' или 'network'.
export function createClient({ baseUrl, anonKey, timeoutMs }) {
    const headers = {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        'Content-Type': 'application/json',
    };

    return async function rpc(name, body) {
        const startedAt = performance.now();
        const elapsed = () => performance.now() - startedAt;

        try {
            const response = await fetch(`${baseUrl}/rest/v1/rpc/${name}`, {
                method: 'POST',
                headers,
                body: JSON.stringify(body),
                signal: AbortSignal.timeout(timeoutMs),
            });
            await response.arrayBuffer(); // дочитываем тело, чтобы освободить соединение
            return { ok: response.ok, status: response.status, ms: elapsed() };
        } catch (error) {
            const status = error.name === 'TimeoutError' ? 'timeout' : 'network';
            return { ok: false, status, ms: elapsed() };
        }
    };
}