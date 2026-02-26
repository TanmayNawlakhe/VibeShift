'use client'
import { useEffect, useRef } from 'react'

// Leaflet is loaded client-side only — this component is always used via dynamic import with ssr:false
export default function EventMap({ eventLat, eventLon, eventName, userLat, userLon }) {
    const containerRef = useRef(null)
    const mapRef       = useRef(null)

    useEffect(() => {
        if (!containerRef.current || mapRef.current) return
        if (eventLat == null || eventLon == null) return

        // Dynamic import so SSR never touches window
        import('leaflet').then(L => {
            // Fix default marker icon path broken by webpack
            delete L.default.Icon.Default.prototype._getIconUrl
            L.default.Icon.Default.mergeOptions({
                iconRetinaUrl:  'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
                iconUrl:        'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
                shadowUrl:      'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
            })
            const Lf = L.default

            const map = Lf.map(containerRef.current, {
                center:          [eventLat, eventLon],
                zoom:            14,
                zoomControl:     false,
                attributionControl: false,
            })
            mapRef.current = map

            // CartoDB dark tiles — no API key needed
            Lf.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
                subdomains: 'abcd',
                maxZoom:    19,
            }).addTo(map)

            // Minimal attribution bottom-right
            Lf.control.attribution({ prefix: false, position: 'bottomright' })
                .addAttribution('<span style="opacity:.35;font-size:9px">© CartoDB · OSM</span>')
                .addTo(map)

            // Zoom control bottom-right
            Lf.control.zoom({ position: 'bottomright' }).addTo(map)

            // ── Event marker (indigo pin) ──
            const eventIcon = Lf.divIcon({
                html: `
                    <div style="
                        width:32px;height:32px;border-radius:50% 50% 50% 0;
                        transform:rotate(-45deg);
                        background:linear-gradient(135deg,#6366f1,#8b5cf6);
                        border:2px solid rgba(255,255,255,0.25);
                        box-shadow:0 4px 14px rgba(99,102,241,0.55);">
                    </div>`,
                className: '',
                iconSize:   [32, 32],
                iconAnchor: [16, 32],
                popupAnchor:[0, -36],
            })

            const eventMarker = Lf.marker([eventLat, eventLon], { icon: eventIcon }).addTo(map)
            if (eventName) {
                eventMarker.bindPopup(
                    `<div style="font-family:system-ui;font-size:11px;font-weight:700;color:#e2e8f0;
                                 background:#1e2130;border:1px solid rgba(255,255,255,.08);
                                 border-radius:10px;padding:8px 12px;white-space:nowrap;max-width:200px;overflow:hidden;text-overflow:ellipsis;">
                        ${eventName}
                    </div>`,
                    { className: 'vs-popup', closeButton: false }
                )
            }

            // ── User marker (white dot) + route line ──
            if (userLat != null && userLon != null) {
                const userIcon = Lf.divIcon({
                    html: `
                        <div style="
                            width:14px;height:14px;border-radius:50%;
                            background:#fff;
                            border:2px solid rgba(255,255,255,0.6);
                            box-shadow:0 0 0 4px rgba(255,255,255,0.12),0 2px 8px rgba(0,0,0,0.5);">
                        </div>`,
                    className: '',
                    iconSize:   [14, 14],
                    iconAnchor: [7, 7],
                })

                Lf.marker([userLat, userLon], { icon: userIcon })
                    .addTo(map)
                    .bindPopup(
                        `<div style="font-family:system-ui;font-size:10px;color:#94a3b8;
                                     background:#1e2130;border:1px solid rgba(255,255,255,.06);
                                     border-radius:8px;padding:6px 10px;">You are here</div>`,
                        { className: 'vs-popup', closeButton: false }
                    )

                // Dashed route polyline
                Lf.polyline(
                    [[userLat, userLon], [eventLat, eventLon]],
                    { color: '#6366f1', weight: 2, opacity: 0.55, dashArray: '6 8' }
                ).addTo(map)

                // Fit both points with padding
                map.fitBounds(
                    [[userLat, userLon], [eventLat, eventLon]],
                    { padding: [40, 40], maxZoom: 15 }
                )
            }
        })

        // Cleanup
        return () => {
            if (mapRef.current) {
                mapRef.current.remove()
                mapRef.current = null
            }
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])   // run once on mount — coords are stable for life of modal

    return (
        <>
            {/* Leaflet CSS injected inline so we never need a global import */}
            <style>{`
                @import url('https://unpkg.com/leaflet@1.9.4/dist/leaflet.css');
                .vs-popup .leaflet-popup-content-wrapper,
                .vs-popup .leaflet-popup-tip { background:transparent!important; box-shadow:none!important; padding:0!important; }
                .vs-popup .leaflet-popup-content { margin:0!important; }
            `}</style>
            <div ref={containerRef} style={{ width: '100%', height: '100%', minHeight: '280px' }} />
        </>
    )
}
