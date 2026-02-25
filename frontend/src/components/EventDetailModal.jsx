import { useEffect, useRef } from 'react'
import {
    X, MapPin, Clock, DollarSign, Mountain, Cloud, Flame, Star,
    Tag, Link2, Info, Zap, Globe, Navigation
} from 'lucide-react'

const VIBE_STYLES = {
    Peaceful:     { pill: 'bg-emerald-50/10 text-emerald-200 border-emerald-200/20', dot: 'bg-emerald-400', glow: 'from-emerald-500/20 to-transparent' },
    Serene:       { pill: 'bg-teal-50/10 text-teal-200 border-teal-200/20',         dot: 'bg-teal-400',    glow: 'from-teal-500/20 to-transparent' },
    Adventurous:  { pill: 'bg-green-50/10 text-green-200 border-green-200/20',      dot: 'bg-teal-400',    glow: 'from-green-500/20 to-transparent' },
    Refreshing:   { pill: 'bg-cyan-50/10 text-cyan-200 border-cyan-200/20',         dot: 'bg-cyan-400',    glow: 'from-cyan-500/20 to-transparent' },
    Solitary:     { pill: 'bg-emerald-50/10 text-emerald-300 border-emerald-300/20',dot: 'bg-emerald-400', glow: 'from-emerald-500/20 to-transparent' },
    'High Energy':{ pill: 'bg-rose-50/10 text-rose-200 border-rose-200/20',         dot: 'bg-rose-400',    glow: 'from-rose-500/20 to-transparent' },
    Exhilarating: { pill: 'bg-orange-50/10 text-orange-200 border-orange-200/20',   dot: 'bg-orange-400',  glow: 'from-orange-500/20 to-transparent' },
    Intense:      { pill: 'bg-violet-50/10 text-violet-200 border-violet-200/20',   dot: 'bg-violet-400',  glow: 'from-violet-500/20 to-transparent' },
    Social:       { pill: 'bg-fuchsia-50/10 text-fuchsia-200 border-fuchsia-200/20',dot: 'bg-fuchsia-400', glow: 'from-fuchsia-500/20 to-transparent' },
    Relaxing:     { pill: 'bg-indigo-50/10 text-indigo-200 border-indigo-200/20',   dot: 'bg-indigo-400',  glow: 'from-indigo-500/20 to-transparent' },
    Chill:        { pill: 'bg-blue-50/10 text-blue-200 border-blue-200/20',         dot: 'bg-blue-400',    glow: 'from-blue-500/20 to-transparent' },
    Romantic:     { pill: 'bg-pink-50/10 text-pink-200 border-pink-200/20',         dot: 'bg-pink-400',    glow: 'from-pink-500/20 to-transparent' },
    Nostalgic:    { pill: 'bg-rose-50/10 text-rose-200 border-rose-200/20',         dot: 'bg-rose-400',    glow: 'from-rose-500/20 to-transparent' },
    Euphoric:     { pill: 'bg-amber-50/10 text-amber-200 border-amber-200/20',      dot: 'bg-amber-400',   glow: 'from-amber-500/20 to-transparent' },
}
const DEFAULT_STYLE = { pill: 'bg-white/5 text-slate-400 border-white/10', dot: 'bg-slate-400', glow: 'from-slate-500/10 to-transparent' }

function formatTime(isoStr) {
    if (!isoStr) return null
    try {
        return new Date(isoStr).toLocaleString(undefined, {
            weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
            hour: '2-digit', minute: '2-digit',
        })
    } catch { return null }
}

function Row({ icon: Icon, label, value, mono = false, link = false }) {
    if (!value) return null
    return (
        <div className="flex items-start gap-3 py-3 border-b border-white/[0.04] last:border-0 group">
            <div className="mt-0.5 w-7 h-7 rounded-lg bg-white/[0.03] border border-white/[0.06] flex items-center justify-center flex-shrink-0">
                <Icon className="w-3.5 h-3.5 text-slate-500 group-hover:text-slate-300 transition-colors" />
            </div>
            <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-600">{label}</span>
                {link ? (
                    <a
                        href={value}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`text-sm font-medium text-indigo-400 hover:text-indigo-300 hover:underline break-all transition-colors ${mono ? 'font-mono' : ''}`}
                    >
                        {value}
                    </a>
                ) : (
                    <span className={`text-sm font-medium text-slate-200 break-words leading-relaxed ${mono ? 'font-mono' : ''}`}>{value}</span>
                )}
            </div>
        </div>
    )
}

export default function EventDetailModal({ event, isPinned, pinning, onPin, onClose }) {
    const overlayRef = useRef(null)
    const style = VIBE_STYLES[event?.vibe] ?? DEFAULT_STYLE
    const score = event?.recommendation_score ?? 0
    const scorePct = Math.round((score / 1.0) * 100)
    const loc = event?.location
    const locationStr = [loc?.venue, loc?.city, loc?.region, loc?.country].filter(Boolean).join(', ') || null
    const latLon = loc?.lat && loc?.lon ? `${Number(loc.lat).toFixed(4)}, ${Number(loc.lon).toFixed(4)}` : null
    const time = formatTime(event?.time)
    const endTime = formatTime(event?.end_time)
    const busyness = event?.busyness_score

    // Close on backdrop click
    const handleOverlayClick = (e) => {
        if (e.target === overlayRef.current) onClose()
    }

    // Close on Escape
    useEffect(() => {
        const handler = (e) => { if (e.key === 'Escape') onClose() }
        document.addEventListener('keydown', handler)
        return () => document.removeEventListener('keydown', handler)
    }, [onClose])

    // Lock body scroll
    useEffect(() => {
        document.body.style.overflow = 'hidden'
        return () => { document.body.style.overflow = '' }
    }, [])

    if (!event) return null

    return (
        <div
            ref={overlayRef}
            onClick={handleOverlayClick}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6"
            style={{ backgroundColor: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(12px)' }}
        >
            {/* Sheet panel */}
            <div
                className="relative w-full sm:max-w-lg max-h-[92dvh] sm:max-h-[88vh] flex flex-col
                           rounded-t-3xl sm:rounded-3xl overflow-hidden
                           border border-white/[0.07] shadow-2xl shadow-black/60"
                style={{ background: 'linear-gradient(160deg, #0f1117 0%, #13151e 100%)' }}
            >
                {/* Vibe ambient glow at top */}
                <div
                    className={`absolute inset-x-0 top-0 h-40 bg-gradient-to-b ${style.glow} pointer-events-none`}
                />

                {/* ── Header ───────────────────────────────────── */}
                <div className="relative z-10 px-6 pt-6 pb-5 border-b border-white/[0.05]">
                    {/* drag handle (mobile) */}
                    <div className="w-10 h-1 rounded-full bg-white/10 mx-auto mb-5 sm:hidden" />

                    <div className="flex items-start gap-4">
                        <div className="flex-1 min-w-0">
                            {/* Category */}
                            <p className="text-[9px] font-black uppercase tracking-[0.25em] text-slate-500 mb-1.5">{event.category}</p>
                            {/* Name */}
                            <h2 className="text-xl font-bold text-white leading-tight tracking-tight">{event.name}</h2>
                        </div>

                        {/* Close */}
                        <button
                            onClick={onClose}
                            className="flex-shrink-0 w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center
                                       hover:bg-white/10 hover:border-white/20 transition-all group"
                        >
                            <X className="w-4 h-4 text-slate-500 group-hover:text-white transition-colors" />
                        </button>
                    </div>

                    {/* Vibe + busyness pills */}
                    <div className="flex flex-wrap items-center gap-2 mt-4">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-[0.15em] border ${style.pill}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${style.dot} animate-pulse`} />
                            {event.vibe ?? 'Unknown'}
                        </span>
                        {busyness != null && (
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-widest border
                                ${busyness >= 75
                                    ? 'bg-rose-50/5 text-rose-300 border-rose-200/10'
                                    : busyness >= 45
                                        ? 'bg-amber-50/5 text-amber-300 border-amber-200/10'
                                        : 'bg-emerald-50/5 text-emerald-300 border-emerald-200/10'
                                }`}>
                                <Flame className="w-2.5 h-2.5 opacity-70" />
                                {busyness}% busy
                            </span>
                        )}
                        {scorePct > 0 && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-widest border bg-indigo-500/10 text-indigo-300 border-indigo-500/20">
                                <Zap className="w-2.5 h-2.5 opacity-70" />
                                {scorePct}% resonance
                            </span>
                        )}
                    </div>
                </div>

                {/* ── Scrollable body ──────────────────────────── */}
                <div className="flex-1 overflow-y-auto overscroll-contain px-6 py-4 space-y-1 relative z-10
                                scrollbar-thin scrollbar-track-transparent scrollbar-thumb-white/10">

                    {/* Description */}
                    {event.description && (
                        <div className="mb-2 px-4 py-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.05]">
                            <p className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-600 mb-2 flex items-center gap-1.5">
                                <Info className="w-3 h-3" /> About
                            </p>
                            <p className="text-sm text-slate-300 leading-relaxed font-light">{event.description}</p>
                        </div>
                    )}

                    {/* Core details */}
                    <div className="px-1">
                        <Row icon={Clock}       label="Starts"       value={time} />
                        <Row icon={Clock}       label="Ends"         value={endTime} />
                        <Row icon={MapPin}      label="Location"     value={locationStr} />
                        <Row icon={Navigation}  label="Coordinates"  value={latLon} mono />
                        <Row icon={DollarSign}  label="Price (USD)"  value={event.price_usd != null ? `$${Number(event.price_usd).toFixed(2)}` : null} />
                        <Row icon={Mountain}    label="Difficulty"   value={event.difficulty} />
                        <Row icon={Cloud}       label="Weather"      value={event.weather} />
                        <Row icon={Tag}         label="Tags"         value={Array.isArray(event.tags) && event.tags.length ? event.tags.join(' · ') : null} />
                        <Row icon={Globe}       label="Source"       value={event.source} />
                        <Row icon={Link2}       label="Link"         value={event.url} link />
                    </div>

                    {/* Extra raw keys — render any remaining keys producer added */}
                    {(() => {
                        const known = new Set([
                            'id', 'name', 'category', 'vibe', 'description', 'time', 'end_time',
                            'location', 'price_usd', 'difficulty', 'weather', 'tags', 'source',
                            'url', 'recommendation_score', 'busyness_score',
                        ])
                        const extras = Object.entries(event).filter(
                            ([k, v]) => !known.has(k) && v != null && v !== '' && typeof v !== 'object'
                        )
                        if (!extras.length) return null
                        return (
                            <div className="mt-2 px-4 py-3 rounded-2xl bg-white/[0.02] border border-white/[0.04]">
                                <p className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-600 mb-3">More Details</p>
                                <div className="space-y-0 divide-y divide-white/[0.04]">
                                    {extras.map(([k, v]) => (
                                        <div key={k} className="py-2 flex items-baseline gap-3">
                                            <span className="text-[9px] font-black uppercase tracking-widest text-slate-600 w-24 flex-shrink-0 capitalize">
                                                {k.replace(/_/g, ' ')}
                                            </span>
                                            <span className="text-xs text-slate-400 break-words">{String(v)}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )
                    })()}

                    {/* Spacer so last item clears the sticky footer */}
                    <div className="h-6" />
                </div>

                {/* ── Sticky footer (pin action) ───────────────── */}
                <div className="relative z-10 px-6 py-4 border-t border-white/[0.05] bg-[#0f1117]/80 backdrop-blur-sm">
                    <button
                        onClick={onPin}
                        disabled={pinning}
                        className={`w-full h-11 rounded-2xl flex items-center justify-center gap-2.5 text-sm font-bold tracking-wider uppercase
                                   transition-all duration-300
                                   ${isPinned
                                ? 'bg-rose-500/10 border border-rose-500/30 text-rose-400 hover:bg-rose-500/20'
                                : 'bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 hover:bg-indigo-500/25 hover:text-white'
                            }`}
                    >
                        {pinning ? (
                            <span className="animate-pulse text-xs tracking-widest">Updating…</span>
                        ) : isPinned ? (
                            <>
                                <X className="w-4 h-4" />
                                Remove from Board
                            </>
                        ) : (
                            <>
                                <Star className="w-4 h-4" />
                                Save to Board
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>
    )
}
