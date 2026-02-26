'use client'
import { useEffect, useRef } from 'react'

// Busyness → zone config
function getZoneConfig(busyness) {
    if (busyness >= 75) return { color: '#f43f5e', fillColor: '#f43f5e', fillOpacity: 0.10, weight: 1.5, label: '⚡ Electric', textColor: '#fda4af' }
    if (busyness >= 50) return { color: '#f97316', fillColor: '#f97316', fillOpacity: 0.08, weight: 1.2, label: '🔥 Buzzing',  textColor: '#fdba74' }
    if (busyness >= 25) return { color: '#6366f1', fillColor: '#6366f1', fillOpacity: 0.07, weight: 1.0, label: '🌊 Lively',   textColor: '#a5b4fc' }
    return               { color: '#10b981', fillColor: '#10b981', fillOpacity: 0.06, weight: 0.8, label: '🌿 Zen',       textColor: '#6ee7b7' }
}

// Busyness → pin color for non-selected events
function getPinColor(busyness) {
    if (busyness == null) return '#6366f1'
    if (busyness >= 75) return '#f43f5e'
    if (busyness >= 50) return '#f97316'
    if (busyness >= 25) return '#6366f1'
    return '#10b981'
}

export default function EventDetailMap({ selectedEvent, allEvents = [], userLat, userLon, onSelectEvent }) {
    const containerRef = useRef(null)
    const mapRef       = useRef(null)
    const LfRef        = useRef(null)
    const layersRef    = useRef([])
    const initDone     = useRef(false)

    useEffect(() => {
        if (initDone.current || !containerRef.current) return
        initDone.current = true

        import('leaflet').then(L => {
            if (mapRef.current) return  // extra guard
            const Lf = L.default

            // Fix default icon paths
            delete Lf.Icon.Default.prototype._getIconUrl
            Lf.Icon.Default.mergeOptions({
                iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
                iconUrl:       'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
                shadowUrl:     'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
            })

            // Determine initial center
            const selLat = selectedEvent?.location?.lat ? Number(selectedEvent.location.lat) : null
            const selLon = selectedEvent?.location?.lon ? Number(selectedEvent.location.lon) : null
            const centerLat = selLat ?? userLat ?? 20
            const centerLon = selLon ?? userLon ?? 0

            const map = Lf.map(containerRef.current, {
                center:          [centerLat, centerLon],
                zoom:            13,
                zoomControl:     false,
                attributionControl: false,
            })
            mapRef.current = map

            // CartoDB dark tiles
            Lf.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
                subdomains: 'abcd',
                maxZoom: 20,
            }).addTo(map)

            Lf.control.attribution({ prefix: false, position: 'bottomright' })
                .addAttribution('<span style="opacity:.3;font-size:9px">© CartoDB · OSM</span>')
                .addTo(map)
            Lf.control.zoom({ position: 'bottomright' }).addTo(map)

            LfRef.current = Lf
            updateLayers(map, Lf, true)
        })

        return () => {
            if (mapRef.current) {
                mapRef.current.remove()
                mapRef.current = null
                LfRef.current  = null
                initDone.current = false
            }
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    // Re-draw when selected event changes — also re-fit
    useEffect(() => {
        if (!mapRef.current || !LfRef.current) return
        updateLayers(mapRef.current, LfRef.current, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedEvent?.id])

    // Re-draw when list/user changes — no re-fit
    useEffect(() => {
        if (!mapRef.current || !LfRef.current) return
        updateLayers(mapRef.current, LfRef.current, false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [allEvents.length, userLat, userLon])

    function updateLayers(map, Lf, fitView = false) {
        // Remove old layers
        layersRef.current.forEach(l => { try { map.removeLayer(l) } catch(_) {} })
        layersRef.current = []

        if (!Lf) return

        const selLat = selectedEvent?.location?.lat ? Number(selectedEvent.location.lat) : null
        const selLon = selectedEvent?.location?.lon ? Number(selectedEvent.location.lon) : null
        const bounds = []

        // ── 1. Draw all event zones + pins ──────────────────────────
        allEvents.forEach(ev => {
            const lat = ev.location?.lat ? Number(ev.location.lat) : null
            const lon = ev.location?.lon ? Number(ev.location.lon) : null
            if (lat == null || lon == null) return

            const isSelected = String(ev.id) === String(selectedEvent?.id)
            const busy  = ev.busyness_score
            const zone  = getZoneConfig(busy ?? 0)
            const name  = ev.name || 'Event'
            const loc   = [lat, lon]
            bounds.push(loc)

            // Busyness zone circle
            const radius = isSelected ? 320 : 200
            const circle = Lf.circle(loc, {
                radius,
                color:       isSelected ? zone.color : zone.color,
                fillColor:   isSelected ? zone.fillColor : zone.fillColor,
                fillOpacity: isSelected ? zone.fillOpacity * 2 : zone.fillOpacity,
                weight:      isSelected ? zone.weight * 2 : zone.weight,
                dashArray:   isSelected ? null : '4 6',
                className:   isSelected ? 'zone-selected' : 'zone-other',
            }).addTo(map)
            layersRef.current.push(circle)

            // Zone label tooltip (for all events)
            if (busy != null) {
                const zoneTooltip = Lf.tooltip({
                    permanent:   true,
                    direction:   'top',
                    offset:      [0, -(radius * 0.006 + 18)],
                    className:   'vs-zone-label',
                    interactive: false,
                })
                zoneTooltip.setContent(
                    `<span style="font-size:9px;font-weight:900;letter-spacing:.12em;text-transform:uppercase;color:${zone.textColor};opacity:${isSelected ? 1 : 0.55};">${zone.label}</span>`
                )
                circle.bindTooltip(zoneTooltip)
                circle.openTooltip()
            }

            // ── Pin icon ──
            if (isSelected) {
                // Large indigo selected pin
                const icon = Lf.divIcon({
                    html: `<div style="width:38px;height:38px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);
                               background:linear-gradient(135deg,#6366f1,#8b5cf6);
                               border:2.5px solid rgba(255,255,255,0.3);
                               box-shadow:0 4px 20px rgba(99,102,241,0.7),0 0 0 6px rgba(99,102,241,0.15);"></div>`,
                    className: '',
                    iconSize:   [38, 38],
                    iconAnchor: [19, 38],
                    popupAnchor:[0, -42],
                })
                const marker = Lf.marker(loc, { icon, zIndexOffset: 1000 }).addTo(map)
                marker.bindPopup(
                    `<div style="font-family:system-ui;background:#1a1d2e;border:1px solid rgba(255,255,255,.1);border-radius:12px;padding:10px 14px;min-width:160px;">
                        <div style="font-size:9px;font-weight:900;letter-spacing:.15em;text-transform:uppercase;color:#818cf8;margin-bottom:4px;">${ev.category || ''}</div>
                        <div style="font-size:12px;font-weight:700;color:#f1f5f9;line-height:1.3;">${name}</div>
                        ${busy != null ? `<div style="margin-top:6px;font-size:9px;color:${zone.textColor};font-weight:700;">${zone.label}</div>` : ''}
                    </div>`,
                    { className: 'vs-popup', closeButton: false }
                )
                marker.openPopup()
                layersRef.current.push(marker)
            } else {
                // Smaller pin for other events — color by busyness
                const pinColor = getPinColor(busy)
                const icon = Lf.divIcon({
                    html: `<div style="width:22px;height:22px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);
                               background:${pinColor};border:2px solid rgba(255,255,255,0.2);
                               box-shadow:0 2px 10px ${pinColor}88;opacity:0.75;"></div>`,
                    className: '',
                    iconSize:   [22, 22],
                    iconAnchor: [11, 22],
                    popupAnchor:[0, -26],
                })
                const marker = Lf.marker(loc, { icon }).addTo(map)
                marker.bindPopup(
                    `<div style="font-family:system-ui;background:#1a1d2e;border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:8px 12px;min-width:140px;cursor:pointer;" onclick="window.__vsNav&&window.__vsNav('${ev.id}')">
                        <div style="font-size:9px;font-weight:900;letter-spacing:.12em;text-transform:uppercase;color:#64748b;margin-bottom:3px;">${ev.category || ''}</div>
                        <div style="font-size:11px;font-weight:600;color:#cbd5e1;line-height:1.3;">${name}</div>
                        ${busy != null ? `<div style="margin-top:4px;font-size:9px;color:${zone.textColor};font-weight:700;">${zone.label}</div>` : ''}
                        <div style="margin-top:6px;font-size:9px;font-weight:700;color:#6366f1;letter-spacing:.1em;text-transform:uppercase;">→ View Details</div>
                    </div>`,
                    { className: 'vs-popup', closeButton: false }
                )
                // Navigate immediately on pin click (before popup opens)
                marker.on('click', () => onSelectEvent?.(ev))
                layersRef.current.push(marker)
            }
        })

        // ── 2. User location marker ──────────────────────────────────
        if (userLat != null && userLon != null) {
            const userIcon = Lf.divIcon({
                html: `<div style="width:16px;height:16px;border-radius:50%;background:#fff;
                           border:2.5px solid rgba(255,255,255,0.7);
                           box-shadow:0 0 0 5px rgba(255,255,255,0.12),0 2px 10px rgba(0,0,0,0.6);">
                       </div>`,
                className: '',
                iconSize:   [16, 16],
                iconAnchor: [8, 8],
            })
            const uMarker = Lf.marker([userLat, userLon], { icon: userIcon }).addTo(map)
            uMarker.bindTooltip(
                '<span style="font-size:9px;font-weight:700;color:#94a3b8;letter-spacing:.1em;text-transform:uppercase;">You</span>',
                { permanent: true, direction: 'top', offset: [0, -12], className: 'vs-you-label' }
            ).openTooltip()
            layersRef.current.push(uMarker)
            bounds.push([userLat, userLon])

            // ── 3. Route: user → selected event (OSRM roads, fallback dashed) ──
            if (selLat != null && selLon != null) {
                const dist      = getDistanceKm(userLat, userLon, selLat, selLon)
                const distLabel = dist < 1 ? `${Math.round(dist * 1000)} m away` : `${dist.toFixed(1)} km away`
                const midLat    = (userLat + selLat) / 2
                const midLon    = (userLon + selLon) / 2

                // Distance badge
                const distIcon = Lf.divIcon({
                    html: `<div style="background:#1a1d2e;border:1px solid rgba(99,102,241,0.4);border-radius:20px;padding:3px 9px;font-size:9px;font-weight:900;color:#a5b4fc;letter-spacing:.1em;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.5);">${distLabel}</div>`,
                    className: '', iconAnchor: [36, 12],
                })
                const badge = Lf.marker([midLat, midLon], { icon: distIcon, interactive: false }).addTo(map)
                layersRef.current.push(badge)

                // OSRM road route (async) — fallback to dashed straight line
                const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${userLon},${userLat};${selLon},${selLat}?overview=full&geometries=geojson`
                fetch(osrmUrl)
                    .then(r => r.ok ? r.json() : null)
                    .then(data => {
                        if (!mapRef.current) return
                        const coords = data?.routes?.[0]?.geometry?.coordinates
                        const line = coords
                            ? Lf.polyline(coords.map(([ln, lt]) => [lt, ln]), { color: '#6366f1', weight: 3.5, opacity: 0.80, lineJoin: 'round' })
                            : Lf.polyline([[userLat, userLon], [selLat, selLon]], { color: '#6366f1', weight: 2.5, opacity: 0.55, dashArray: '8 10' })
                        line.addTo(map)
                        layersRef.current.push(line)
                    })
                    .catch(() => {
                        if (!mapRef.current) return
                        const fb = Lf.polyline([[userLat, userLon], [selLat, selLon]], { color: '#6366f1', weight: 2.5, opacity: 0.55, dashArray: '8 10' }).addTo(map)
                        layersRef.current.push(fb)
                    })
            }
        }

        // ── 4. Fit to user + selected event only (not all pins) ────────
        if (fitView) {
            const fitPts = []
            if (selLat != null && selLon != null) fitPts.push([selLat, selLon])
            if (userLat != null && userLon != null) fitPts.push([userLat, userLon])
            if (fitPts.length === 2) {
                map.fitBounds(fitPts, { padding: [80, 80], maxZoom: 15, animate: true })
            } else if (fitPts.length === 1) {
                map.setView(fitPts[0], 13, { animate: true })
            } else if (bounds.length > 0) {
                map.fitBounds(bounds, { padding: [60, 60], maxZoom: 13, animate: true })
            }
        }
    }

    return (
        <>
            <style>{`
                @import url('https://unpkg.com/leaflet@1.9.4/dist/leaflet.css');

                .vs-popup .leaflet-popup-content-wrapper,
                .vs-popup .leaflet-popup-tip {
                    background: transparent !important;
                    box-shadow: none !important;
                    padding: 0 !important;
                }
                .vs-popup .leaflet-popup-content { margin: 0 !important; }

                .vs-zone-label {
                    background: transparent !important;
                    border: none !important;
                    box-shadow: none !important;
                    padding: 0 !important;
                }
                .vs-zone-label .leaflet-tooltip-content { background: transparent; }
                .vs-zone-label::before { display: none !important; }

                .vs-you-label {
                    background: transparent !important;
                    border: none !important;
                    box-shadow: none !important;
                    padding: 0 !important;
                }
                .vs-you-label::before { display: none !important; }

                .leaflet-container { background: #080a0f; }

                @keyframes zone-pulse {
                    0%, 100% { opacity: 1; }
                    50%       { opacity: 0.6; }
                }
                .zone-selected path { animation: zone-pulse 2.5s ease-in-out infinite; }
            `}</style>
            <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
        </>
    )
}

// Haversine distance in km
function getDistanceKm(lat1, lon1, lat2, lon2) {
    const R = 6371
    const dLat = (lat2 - lat1) * Math.PI / 180
    const dLon = (lon2 - lon1) * Math.PI / 180
    const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180) * Math.cos(lat2*Math.PI/180) * Math.sin(dLon/2)**2
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a))
}
