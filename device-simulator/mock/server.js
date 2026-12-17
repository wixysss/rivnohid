import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

// Локальная копия контракта RPC из supabase/migrations (device_hello, device_add_point, device_add_track).
// Ответы и проверки повторяют SQL-функции, коды ошибок: так, как их отдаёт PostgREST.

class RpcError extends Error {
    constructor(status, code, message) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

const SIGNATURES = {
    device_hello: { required: ['p_token'], optional: [] },
    device_add_point: { required: ['p_token', 'p_lat', 'p_lng'], optional: ['p_severity', 'p_rms'] },
    device_add_track: { required: ['p_token', 'p_points'], optional: [] },
};

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function createMockServer({ tokens = ['test-token'], latencyMs = 0, failEvery = 0 } = {}) {
    const received = { hello: 0, points: [], trackRequests: 0, trackRows: [] };
    let requestCount = 0;

    const requireDevice = (token) => {
        if (!tokens.includes(token)) throw new RpcError(403, '28000', 'unknown device');
    };

    const handlers = {
        device_hello(body) {
            requireDevice(body.p_token);
            received.hello++;
            return { sos_phone: null, sos_name: null };
        },

        device_add_point(body) {
            requireDevice(body.p_token);
            const { p_lat: lat, p_lng: lng } = body;
            if (!isNumber(lat) || !isNumber(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
                throw new RpcError(400, 'P0001', 'bad coordinates');
            }
            const severity = ['ok', 'warning', 'bad'].includes(body.p_severity) ? body.p_severity : 'ok';
            received.points.push({ lat, lng, severity, rms: body.p_rms ?? null });
            return randomUUID();
        },

        device_add_track(body) {
            requireDevice(body.p_token);
            const points = body.p_points;
            if (!Array.isArray(points) || points.length > 300) throw new RpcError(400, 'P0001', 'bad points');
            received.trackRequests++;
            let inserted = 0;
            for (const [lat, lng, rms, secsAgo] of points.filter(Array.isArray)) {
                if (!isNumber(lat) || !isNumber(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
                received.trackRows.push({ lat, lng, rms, secsAgo });
                inserted++;
            }
            return inserted;
        },
    };

    function process(request, body) {
        if (!request.headers.apikey || !request.headers.authorization) {
            throw new RpcError(401, 'PGRST301', 'No API key found in request');
        }
        const name = request.url.replace('/rest/v1/rpc/', '');
        const signature = SIGNATURES[name];
        const keys = Object.keys(body);
        const known = signature && keys.every((k) => [...signature.required, ...signature.optional].includes(k));
        if (!known || !signature.required.every((k) => keys.includes(k))) {
            throw new RpcError(404, 'PGRST202', `Could not find the function public.${name}`);
        }
        return handlers[name](body);
    }

    const server = createServer(async (request, response) => {
        const send = (status, payload) => {
            response.writeHead(status, { 'Content-Type': 'application/json' });
            response.end(JSON.stringify(payload));
        };

        try {
            let raw = '';
            for await (const chunk of request) raw += chunk;
            requestCount++;

            if (latencyMs) await sleep(latencyMs);
            if (failEvery && requestCount % failEvery === 0) return send(503, { message: 'injected failure' });
            if (request.method !== 'POST' || !request.url.startsWith('/rest/v1/rpc/')) {
                return send(404, { message: 'not found' });
            }

            let body;
            try {
                body = JSON.parse(raw);
            } catch {
                return send(400, { code: 'PGRST102', message: 'Invalid JSON' });
            }
            send(200, process(request, body));
        } catch (error) {
            if (error instanceof RpcError) return send(error.status, { code: error.code, message: error.message });
            send(500, { message: error.message });
        }
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

    return {
        url: `http://127.0.0.1:${server.address().port}`,
        received,
        async close() {
            server.closeAllConnections();
            await new Promise((resolve) => server.close(resolve));
        },
    };
}