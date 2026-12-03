import {useQuery} from "@tanstack/react-query";
import type {Point} from "../map/types.ts";
import {getPath} from "../routing/requests.ts";
import {cumulative, pointAt} from "../routing/lib/path.ts";
import type {TrackSample} from "../track/requests.ts";
import type {MarkerRow} from "../map/components/mapView.tsx";
import {useDemo} from "./demoStore.ts";

// Демо-світ: кільце справжніми вулицями центру Житомира (маршрут бере OpenRouteService),
// уздовж нього — ділянки різного стану, ями й позначки. Усе вигадане і живе лише в браузері.
const LOOP: Point[] = [
    {lat: 50.25450, lng: 28.65830},   // Майдан Корольова
    {lat: 50.25900, lng: 28.66520},   // Михайлівська
    {lat: 50.25640, lng: 28.67350},   // Велика Бердичівська
    {lat: 50.25150, lng: 28.66600},   // Київська
    {lat: 50.25450, lng: 28.65830},
]

export const DEMO_SPEED = 1.4          // м/с — швидкість демо-пристрою (як людина на колясці)

// Стан дороги вздовж кільця: [від, до] частки довжини → RMS струсу (g)
const ROUGHNESS: [number, number, number][] = [
    [0, 0.18, 0.03], [0.18, 0.33, 0.09], [0.33, 0.45, 0.19], [0.45, 0.68, 0.035],
    [0.68, 0.8, 0.31], [0.8, 0.9, 0.1], [0.9, 1, 0.04],
]
export const demoRmsAt = (frac: number) => ROUGHNESS.find(([a, b]) => frac >= a && frac < b)?.[2] ?? 0.04

// Типи позначок. Перші п'ять є в базі (marker_types), решта існують лише в демо-режимі
// (id від 101, щоб не перетнутися з базою) і додаються у фільтр «Тип проблеми» на карті.
const T = {
    ramp: {id: 1, slug: 'ramp', label: 'Пандус'},
    noise: {id: 2, slug: 'noise', label: 'Шум'},
    obstacle: {id: 3, slug: 'obstacle', label: 'Перешкода'},
    pothole: {id: 4, slug: 'pothole', label: 'Яма / нерівність'},
    point: {id: 7, slug: 'point', label: 'Точка з пристрою'},
    stairs: {id: 101, slug: 'stairs', label: 'Сходи'},
    curb: {id: 102, slug: 'curb', label: 'Високий бордюр'},
    works: {id: 103, slug: 'works', label: 'Ремонт / огорожа'},
    parking: {id: 104, slug: 'parking', label: 'Авто на тротуарі'},
    narrow: {id: 105, slug: 'narrow', label: 'Вузький прохід'},
    slippery: {id: 106, slug: 'slippery', label: 'Слизько / калюжа'},
    cobble: {id: 107, slug: 'cobble', label: 'Бруківка'},
    slope: {id: 108, slug: 'slope', label: 'Крутий схил'},
} as const
type TypeKey = keyof typeof T
const DB_TYPE_IDS = new Set<number>([T.ramp.id, T.noise.id, T.obstacle.id, T.pothole.id, T.point.id])
export const DEMO_MARKER_TYPES = Object.values(T).filter((t) => !DB_TYPE_IDS.has(t.id)).map((t) => ({...t}))

// Вулиці, уздовж яких стоять позначки: 0 — кільце (по ньому їздить демо-пристрій), решта — відгалуження
const STREETS: Point[][] = [
    LOOP,
    [{lat: 50.25450, lng: 28.65830}, {lat: 50.26050, lng: 28.65700}, {lat: 50.26650, lng: 28.66100}],   // на північ від центру
    [{lat: 50.25900, lng: 28.66520}, {lat: 50.26120, lng: 28.67000}, {lat: 50.26280, lng: 28.67420}],   // на схід, до точки Б прикладу маршруту
    [{lat: 50.25150, lng: 28.66600}, {lat: 50.24750, lng: 28.66250}, {lat: 50.24550, lng: 28.65600}],   // на південь
    [{lat: 50.25450, lng: 28.65830}, {lat: 50.25380, lng: 28.65200}, {lat: 50.25250, lng: 28.64700}],   // на захід, до Замкової гори
]

type Sev = 'ok' | 'warning' | 'bad'
type DemoMarkerDef = { s: number, at: number, severity: Sev, type: TypeKey, text: string, daysAgo: number, by?: string }
const MARKERS: DemoMarkerDef[] = [
    // Кільце: стан узгоджений з ділянками ROUGHNESS
    {s: 0, at: 0.40, severity: 'bad', type: 'pothole', text: 'Глибока яма біля бордюру', daysAgo: 2},
    {s: 0, at: 0.74, severity: 'bad', type: 'pothole', text: 'Вибоїна на всю ширину тротуару', daysAgo: 5},
    {s: 0, at: 0.25, severity: 'warning', type: 'obstacle', text: 'Розбита плитка, колеса провалюються', daysAgo: 9},
    {s: 0, at: 0.56, severity: 'ok', type: 'ramp', text: 'Зручний пологий пандус до переходу', daysAgo: 14},
    {s: 0, at: 0.63, severity: 'warning', type: 'noise', text: 'Шумне перехрестя, погано чути сигнал світлофора', daysAgo: 3},
    {s: 0, at: 0.30, severity: 'warning', type: 'point', text: "Високий бордюр без з'їзду", daysAgo: 1},
    {s: 0, at: 0.77, severity: 'bad', type: 'point', text: 'Тут застряг передніми колесами', daysAgo: 1},
    {s: 0, at: 0.05, severity: 'ok', type: 'cobble', text: 'Бруківка, але є рівна смуга з плитки вздовж будинків', daysAgo: 21, by: 'Олена'},
    {s: 0, at: 0.11, severity: 'warning', type: 'parking', text: 'Машини паркуються двома колесами на тротуарі, лишається ~1 м', daysAgo: 0, by: 'Андрій'},
    {s: 0, at: 0.20, severity: 'warning', type: 'curb', text: 'Бордюр ~8 см на переході, з допомогою можна заїхати', daysAgo: 12},
    {s: 0, at: 0.36, severity: 'bad', type: 'works', text: 'Розкопано тротуар, обходити по проїжджій частині', daysAgo: 4, by: 'Ірина'},
    {s: 0, at: 0.43, severity: 'bad', type: 'stairs', text: 'Підземний перехід лише сходами, ліфт не працює', daysAgo: 30},
    {s: 0, at: 0.50, severity: 'ok', type: 'stairs', text: 'Сходи до входу, поруч є кнопка виклику й розкладний пандус', daysAgo: 45, by: 'Олена'},
    {s: 0, at: 0.60, severity: 'ok', type: 'works', text: 'Ремонт закінчили, плитку переклали рівно', daysAgo: 6},
    {s: 0, at: 0.70, severity: 'bad', type: 'cobble', text: 'Стара бруківка з дірками, візок сильно трясе', daysAgo: 18},
    {s: 0, at: 0.72, severity: 'warning', type: 'slippery', text: 'Після дощу велика калюжа на всю ширину', daysAgo: 1, by: 'Андрій'},
    {s: 0, at: 0.82, severity: 'warning', type: 'narrow', text: 'Між стовпом і парканом ~80 см', daysAgo: 25},
    {s: 0, at: 0.86, severity: 'bad', type: 'ramp', text: 'Пандус дуже крутий і без поручнів', daysAgo: 60},
    {s: 0, at: 0.93, severity: 'ok', type: 'curb', text: 'Бордюр занижено до нуля на обох боках переходу', daysAgo: 10},
    {s: 0, at: 0.97, severity: 'ok', type: 'noise', text: 'Світлофор зі звуковим сигналом, добре чути', daysAgo: 35},

    // На північ
    {s: 1, at: 0.08, severity: 'warning', type: 'slope', text: 'Довгий підйом, самостійно важко', daysAgo: 16, by: 'Марко'},
    {s: 1, at: 0.18, severity: 'bad', type: 'parking', text: 'Тротуар повністю заставлений авто', daysAgo: 0},
    {s: 1, at: 0.27, severity: 'ok', type: 'ramp', text: 'Новий пандус до аптеки', daysAgo: 8, by: 'Ірина'},
    {s: 1, at: 0.36, severity: 'warning', type: 'pothole', text: 'Кілька дрібних вибоїн підряд', daysAgo: 11},
    {s: 1, at: 0.45, severity: 'bad', type: 'curb', text: 'Бордюр ~15 см, з\'їзду немає', daysAgo: 27},
    {s: 1, at: 0.55, severity: 'warning', type: 'obstacle', text: 'Рекламний щит посеред тротуару', daysAgo: 4, by: 'Олена'},
    {s: 1, at: 0.64, severity: 'ok', type: 'slippery', text: 'Взимку тут посипають і чистять, ковзко не буває', daysAgo: 70},
    {s: 1, at: 0.73, severity: 'bad', type: 'stairs', text: 'Вхід у поліклініку тільки сходами', daysAgo: 40},
    {s: 1, at: 0.83, severity: 'warning', type: 'noise', text: 'Будівництво поруч, шумно з 8:00 до 18:00', daysAgo: 2},
    {s: 1, at: 0.93, severity: 'warning', type: 'point', text: 'Нерівна плитка, трясе', daysAgo: 3},

    // На схід
    {s: 2, at: 0.10, severity: 'bad', type: 'works', text: 'Огорожа будмайданчика перекрила тротуар повністю', daysAgo: 1, by: 'Андрій'},
    {s: 2, at: 0.22, severity: 'warning', type: 'narrow', text: 'Кіоски звужують прохід до 1 м', daysAgo: 15},
    {s: 2, at: 0.34, severity: 'ok', type: 'parking', text: 'Тут поставили стовпчики, авто більше не заїжджають', daysAgo: 20, by: 'Марко'},
    {s: 2, at: 0.46, severity: 'bad', type: 'pothole', text: 'Провал асфальту біля зливу', daysAgo: 6},
    {s: 2, at: 0.58, severity: 'warning', type: 'cobble', text: 'Бруківка на переході, трясе', daysAgo: 33},
    {s: 2, at: 0.70, severity: 'ok', type: 'ramp', text: 'Пандус до ТЦ, пологий, з поручнями', daysAgo: 50},
    {s: 2, at: 0.82, severity: 'bad', type: 'slippery', text: 'Лід під водостоком, дуже слизько', daysAgo: 0, by: 'Ірина'},
    {s: 2, at: 0.92, severity: 'warning', type: 'curb', text: 'Бордюр ~6 см, переднє колесо чіпляється', daysAgo: 9},

    // На південь
    {s: 3, at: 0.10, severity: 'ok', type: 'obstacle', text: 'Гілку, що лежала на тротуарі, прибрали', daysAgo: 5},
    {s: 3, at: 0.22, severity: 'bad', type: 'slope', text: 'Крутий спуск без поручнів, небезпечно', daysAgo: 13, by: 'Марко'},
    {s: 3, at: 0.35, severity: 'warning', type: 'works', text: 'Ремонт фасаду, пройти можна під риштуванням', daysAgo: 7},
    {s: 3, at: 0.48, severity: 'bad', type: 'narrow', text: 'Тротуар 60 см, візок не проходить', daysAgo: 22},
    {s: 3, at: 0.60, severity: 'warning', type: 'pothole', text: 'Вибоїна біля зупинки', daysAgo: 4},
    {s: 3, at: 0.72, severity: 'ok', type: 'stairs', text: 'Біля сходів є пологий об\'їзд через двір', daysAgo: 28, by: 'Олена'},
    {s: 3, at: 0.84, severity: 'bad', type: 'point', text: 'Різкий перепад висоти плитки', daysAgo: 2},
    {s: 3, at: 0.95, severity: 'warning', type: 'slippery', text: 'Глина після дощу', daysAgo: 3},

    // На захід
    {s: 4, at: 0.12, severity: 'warning', type: 'cobble', text: 'Історична бруківка, рівна смуга лише посередині', daysAgo: 19},
    {s: 4, at: 0.30, severity: 'ok', type: 'narrow', text: 'Тротуар розширили, проходить навіть двомісний візок', daysAgo: 31},
    {s: 4, at: 0.48, severity: 'bad', type: 'obstacle', text: 'Повалене дерево перекрило прохід', daysAgo: 0, by: 'Андрій'},
    {s: 4, at: 0.64, severity: 'warning', type: 'slope', text: 'Підйом до Замкової гори, краще з супроводом', daysAgo: 24},
    {s: 4, at: 0.80, severity: 'bad', type: 'stairs', text: 'До оглядового майданчика лише сходи', daysAgo: 55},
    {s: 4, at: 0.94, severity: 'ok', type: 'ramp', text: 'Пандус до парку, зручний', daysAgo: 12, by: 'Ірина'},
]

export type DemoWorld = {
    path: Point[]
    cum: number[]
    length: number
    track: TrackSample[]
    markers: MarkerRow[]
    pits: Point[]                     // місця ям (для демо-пристрою на сторінці «Наживо»)
}

const build = (streets: Point[][]): DemoWorld => {
    const path = streets[0]
    const cum = cumulative(path)
    const length = cum[cum.length - 1]
    const now = Date.now() / 1000

    // Трек: точка кожні 8 м, як пише пристрій із кнопкою 2
    const track: TrackSample[] = []
    const n = Math.floor(length / 8)
    for (let i = 0; i <= n; i++) {
        const d = i * 8
        const {p} = pointAt(path, cum, d)
        const base = demoRmsAt(d / length)
        track.push({lat: p.lat, lng: p.lng, rms: base * (0.85 + 0.3 * Math.abs(Math.sin(i * 1.7))), t: now - (n - i) * 6})
    }

    const lines = streets.map((sp) => {
        const c = cumulative(sp)
        return {sp, c, len: c[c.length - 1]}
    })
    const where = (m: DemoMarkerDef) => {
        const l = lines[m.s] ?? lines[0]
        return pointAt(l.sp, l.c, m.at * l.len).p
    }

    const markers = MARKERS.map((m, i) => {
        const p = where(m)
        const t = T[m.type]
        const device = m.type === 'point'
        return {
            id: `demo-${i}`,
            user_id: null,
            type_id: t.id,
            lat: p.lat,
            lng: p.lng,
            description: m.text,
            source: device ? 'device' : 'user',
            created_at: new Date(Date.now() - m.daysAgo * 864e5 - (i % 9) * 37e5).toISOString(),
            severity: m.severity,
            device_id: null,
            event_id: null,
            marker_types: {slug: t.slug, label: t.label},
            profiles: device ? null : {display_name: m.by ?? 'Демо-користувач'},
            voice_notes: [],
        } as unknown as MarkerRow
    })

    // Ями, на які «наїжджає» демо-пристрій на сторінці «Наживо»: лише на кільці й лише справжні вибоїни
    const pits = MARKERS.filter((m) => m.s === 0 && m.severity === 'bad' && (m.type === 'pothole' || m.type === 'point' || m.type === 'cobble')).map(where)
    return {path, cum, length, track, markers, pits}
}

// Кожна вулиця прокладається справжніми вулицями через OpenRouteService;
// якщо маршрут не прийшов — просто ламана між точками
const route = (pts: Point[]) => getPath(pts, 'foot-walking').then((r) => r.path).catch(() => pts)

const fetchWorld = async (): Promise<DemoWorld> => build(await Promise.all(STREETS.map(route)))

export const isDemoId = (id: string) => id.startsWith('demo-')

// Демо-світ завантажується один раз, коли увімкнено демо-режим
export const useDemoWorld = () => {
    const on = useDemo((s) => s.on)
    const q = useQuery({queryKey: ['demo-world'], queryFn: fetchWorld, enabled: on, staleTime: Infinity, gcTime: Infinity})
    return on ? q.data ?? null : null
}

// Де зараз демо-пристрій: однаково на всіх сторінках, бо рахується від годинника
export const demoDeviceAt = (w: DemoWorld, ms = Date.now()) => {
    const d = ((ms / 1000) * DEMO_SPEED) % w.length
    return {...pointAt(w.path, w.cum, d), dist: d}
}
