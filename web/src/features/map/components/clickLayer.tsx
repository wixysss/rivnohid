import {useMapEvents} from "react-leaflet";
import type {Point} from "../types.ts";

type ClickLayerProps = {
    onPick: (point: Point) => void
    coveredBottom?: () => number      // скільки пікселів знизу закриє панель (телефон)
}
export const ClickLayer = ({onPick, coveredBottom}: ClickLayerProps) => {
    const map = useMapEvents({
        click: (e) => {
            onPick({lat: e.latlng.lat, lng: e.latlng.lng})
            // Телефон: нижня панель закриває карту — піднімаємо точку у видиму частину
            const covered = coveredBottom?.() ?? 0
            if (covered <= 0) return
            const visible = map.getSize().y - covered
            const y = map.latLngToContainerPoint(e.latlng).y
            if (y > visible - 48) map.panBy([0, y - visible / 2], {animate: true})
        },
    })
    return null
}