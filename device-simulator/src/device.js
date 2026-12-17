const ZHYTOMYR = { lat: 50.2547, lng: 28.6587 };
const STEP_DEG = 0.0001; // ~11 м за один шаг
const TRACK_CAP = 600; // как в прошивке: в памяти не больше 600 точек
const TRACK_SEND_MAX = 100; // и не больше 100 точек в одном запросе

const round = (value, digits) => Number(value.toFixed(digits));
const severityOf = (rms) => (rms < 0.15 ? 'ok' : rms < 0.35 ? 'warning' : 'bad');

// Виртуальный пульт: ходит случайным маршрутом по Житомиру,
// копит точки трека и отправляет их пачкой, как настоящая прошивка.
export function createDevice({ token, rpc, stats, batchSize, pointChance, random = Math.random }) {
    let lat = ZHYTOMYR.lat + (random() - 0.5) * 0.04;
    let lng = ZHYTOMYR.lng + (random() - 0.5) * 0.04;
    let buffer = []; // точки трека, которые сервер ещё не подтвердил

    async function call(kind, name, body) {
        const result = await rpc(name, body);
        stats.record(kind, result);
        return result;
    }

    async function flushTrack() {
        const batch = buffer.slice(0, TRACK_SEND_MAX);
        const now = Date.now();
        const points = batch.map((p) => [round(p.lat, 6), round(p.lng, 6), round(p.rms, 3), Math.round((now - p.at) / 1000)]);
        const result = await call('track', 'device_add_track', { p_token: token, p_points: points });
        if (result.ok) buffer = buffer.slice(batch.length); // при сбое точки остаются до следующей попытки
    }

    async function sendPoint(rms) {
        await call('point', 'device_add_point', {
            p_token: token,
            p_lat: round(lat, 6),
            p_lng: round(lng, 6),
            p_severity: severityOf(rms),
            p_rms: round(rms, 3),
        });
    }

    return {
        hello: () => call('hello', 'device_hello', { p_token: token }),

        async tick() {
            lat += (random() - 0.5) * 2 * STEP_DEG;
            lng += (random() - 0.5) * 2 * STEP_DEG;
            const rms = random() * 0.6;

            buffer.push({ lat, lng, rms, at: Date.now() });
            if (buffer.length > TRACK_CAP) buffer.splice(0, buffer.length - TRACK_CAP);

            if (buffer.length >= batchSize) await flushTrack();
            if (random() < pointChance) await sendPoint(rms);
        },
    };
}