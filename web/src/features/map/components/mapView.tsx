import {AttributionControl, MapContainer, Marker, Popup, TileLayer, useMap} from "react-leaflet";
import 'leaflet/dist/leaflet.css'
import type L from "leaflet";
import * as React from "react";
import {useEffect} from "react";
import {BASE_LAYERS, MAP_CENTER, MAP_ZOOM, WORLD_LIMITS} from "../constants.ts";
import {useMarkers} from "../hooks/useMarkers.ts";
import {createMarkerIcon} from "../markerStyles.ts";
import {MarkerPopup} from "./markerPopup.tsx";
import {PointPopup} from "./pointPopup.tsx";
import {MapControls} from "./mapControls.tsx";
import {TrackLayer} from "../../track/components/trackLayer.tsx";
import {VoiceNoteLayer} from "../../voice/components/voiceNoteLayer.tsx";
import {useBaseLayer} from "../baseLayer.ts";
import type {getMarkers} from "../requests.ts";

// На телефоні зверху лежать пошук і фільтри — картка не повинна ховатися під ними
const POPUP_PAN_TOP_LEFT: [number, number] = typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches ? [16, 130] : [16, 16]

export type MarkerRow = Awaited<ReturnType<typeof getMarkers>>[number]

export const isDevicePoint = (m: MarkerRow) => m.source === 'device' && m.marker_types?.slug === 'point'

const Ready = ({onReady}: { onReady: (map: L.Map) => void }) => {
    const map = useMap()
    useEffect(() => { onReady(map) }, [map, onReady])
    return null
}

type MapViewProps = {
    children?: React.ReactNode
    filter?: (m: MarkerRow) => boolean
    showTrack?: boolean
    showVoice?: boolean
    onReady?: (map: L.Map) => void
    controlsBottom?: number          // підняти кнопки масштабу над мобільною панеллю
    className?: string
}

// Карта з позначками, обстеженими дорогами, голосовими нотатками й кнопками керування
export const MapView = ({children, filter, showTrack = true, showVoice = true, onReady, controlsBottom = 0, className = ''}: MapViewProps) => {
    const {data} = useMarkers()
    const layer = BASE_LAYERS[useBaseLayer((s) => s.layer)]
    const markers = filter ? data?.filter(filter) : data

    // Клас rv-pale — на обгортці: className самої карти Leaflet не оновлює після створення
    return (
        <div className={`h-full w-full ${layer.pale ? 'rv-pale' : ''}`}>
            <MapContainer center={MAP_CENTER} zoom={MAP_ZOOM} zoomControl={false} attributionControl={false} {...WORLD_LIMITS}
                          className={`h-full w-full ${className}`}>
                <TileLayer key={layer.label} url={layer.url} attribution={layer.attribution} maxZoom={layer.maxZoom} noWrap/>
                <AttributionControl position='bottomleft' prefix={false}/>

                {showTrack && <TrackLayer/>}

                {markers?.map((marker) => {
                    const point = isDevicePoint(marker)
                    return (
                        <Marker key={marker.id} position={[marker.lat, marker.lng]}
                                icon={createMarkerIcon(marker.severity, {
                                    device: point,
                                    voice: point && (marker.voice_notes?.length ?? 0) > 0,
                                    text: !!marker.description,
                                })}>
                            <Popup className='rv-popup' minWidth={240} maxWidth={300}
                                   autoPanPaddingTopLeft={POPUP_PAN_TOP_LEFT} autoPanPaddingBottomRight={[16, 16]}>
                                {point ? <PointPopup marker={marker}/> : <MarkerPopup marker={marker}/>}
                            </Popup>
                        </Marker>
                    )
                })}

                {showVoice && <VoiceNoteLayer/>}
                <MapControls bottomOffset={controlsBottom}/>
                {onReady && <Ready onReady={onReady}/>}
                {children}
            </MapContainer>
        </div>
    )
}