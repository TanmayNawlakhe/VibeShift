import { MapPin, Clock, DollarSign, Mountain, Cloud, Flame, Star, ChevronRight } from 'lucide-react'

const VIBE_STYLES = {
    // ─── Nature ────────────────────────────────────────────────────
    Peaceful: { pill: 'bg-emerald-50/10 text-emerald-200 border-emerald-200/20', bar: 'from-emerald-400 to-teal-500', dot: 'bg-emerald-400' },
    Serene: { pill: 'bg-teal-50/10 text-teal-200 border-teal-200/20', bar: 'from-teal-400 to-cyan-500', dot: 'bg-teal-400' },
    Adventurous: { pill: 'bg-green-50/10 text-green-200 border-green-200/20', bar: 'from-teal-400 to-green-500', dot: 'bg-teal-400' },
    Refreshing: { pill: 'bg-cyan-50/10  text-cyan-200 border-cyan-200/20', bar: 'from-cyan-400 to-teal-500', dot: 'bg-cyan-400' },
    Solitary: { pill: 'bg-emerald-50/10 text-emerald-300 border-emerald-300/20', bar: 'from-emerald-500 to-green-600', dot: 'bg-emerald-400' },
    // ─── Energy ────────────────────────────────────────────────────
    'High Energy': { pill: 'bg-rose-50/10   text-rose-200 border-rose-200/20', bar: 'from-rose-500 to-orange-400', dot: 'bg-rose-400' },
    Exhilarating: { pill: 'bg-orange-50/10 text-orange-200 border-orange-200/20', bar: 'from-orange-400 to-rose-500', dot: 'bg-orange-400' },
    Intense: { pill: 'bg-violet-50/10 text-violet-200 border-violet-200/20', bar: 'from-violet-500 to-purple-500', dot: 'bg-violet-400' },
    Social: { pill: 'bg-fuchsia-50/10 text-fuchsia-200 border-fuchsia-200/20', bar: 'from-fuchsia-500 to-violet-500', dot: 'bg-fuchsia-400' },
    // ─── Chill ─────────────────────────────────────────────────────
    Relaxing: { pill: 'bg-indigo-50/10 text-indigo-200 border-indigo-200/20', bar: 'from-indigo-500 to-blue-500', dot: 'bg-indigo-400' },
    Chill: { pill: 'bg-blue-50/10   text-blue-200 border-blue-200/20', bar: 'from-blue-400 to-indigo-500', dot: 'bg-blue-400' },
    // ─── Romantic ──────────────────────────────────────────────────
    Romantic: { pill: 'bg-pink-50/10  text-pink-200 border-pink-200/20', bar: 'from-pink-400 to-rose-500', dot: 'bg-pink-400' },
    Nostalgic: { pill: 'bg-rose-50/10  text-rose-200 border-rose-200/20', bar: 'from-rose-400 to-pink-500', dot: 'bg-rose-400' },
    // ─── Euphoric ──────────────────────────────────────────────────
    Euphoric: { pill: 'bg-amber-50/10 text-amber-200 border-amber-200/20', bar: 'from-amber-400 to-yellow-400', dot: 'bg-amber-400' },
}

const DEFAULT_STYLE = { pill: 'bg-white/5 text-slate-400 border-white/10', bar: 'from-slate-500 to-slate-400', dot: 'bg-slate-400' }

function formatTime(isoStr) {
    if (!isoStr) return null
    try {
        return new Date(isoStr).toLocaleString(undefined, {
            weekday: 'short', month: 'short', day: 'numeric',
            hour: '2-digit', minute: '2-digit',
        })
    } catch { return null }
}

export default function RecommendationCard({ rec, rank, isPinned, pinning, onPin, onDetails, icon, showPinBadge }) {
    const style = VIBE_STYLES[rec.vibe] ?? DEFAULT_STYLE
    const score = rec.recommendation_score ?? 0
    const scorePct = Math.round((score / 1.0) * 100)
    const location = rec.location
    const locationStr = location?.city ?? location?.region ?? null
    const time = formatTime(rec.time)
    const busyness = rec.busyness_score

    return (
        <div
            onClick={onDetails}
            className={`glass-hover p-6 flex flex-col gap-6 animate-fade-up group relative overflow-hidden ${onDetails ? 'cursor-pointer' : ''}`}
        >
            {/* Background Vibe Glow */}
            <div className={`absolute -right-12 -top-12 w-32 h-32 rounded-full blur-[80px] opacity-10 transition-opacity group-hover:opacity-20 ${style.dot}`} />

            {/* ── Header ───────────────────────────────────────────────── */}
            <div className="flex items-start justify-between gap-3 relative z-10">
                <div className="flex items-center gap-4 min-w-0">
                    {rank && (
                        <span className="flex-shrink-0 w-8 h-8 rounded-xl bg-white/5 
                             flex items-center justify-center text-[10px] font-black text-slate-500 border border-white/5 tracking-tighter">
                            {rank}
                        </span>
                    )}
                    <div className="min-w-0">
                        <h3 className="font-bold text-white text-lg tracking-tight leading-tight truncate drop-shadow-sm">{rec.name}</h3>
                        <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">{rec.category}</span>
                            {icon && <span className="text-sm opacity-60">{icon}</span>}
                        </div>
                    </div>
                </div>

                {/* Pin / Unpin button */}
                {!showPinBadge && (
                    <button
                        onClick={(e) => { e.stopPropagation(); onPin?.() }}
                        disabled={pinning}
                        title={isPinned ? 'Unpin event' : 'Save to Board'}
                        className={`flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center
                        transition-all duration-300 text-sm border group/pin
                        ${isPinned
                                ? 'bg-indigo-600/10 border-indigo-500/30 text-indigo-400 hover:bg-rose-500/10 hover:border-rose-500/30 hover:text-rose-400'
                                : 'bg-white/5 border-white/10 hover:border-indigo-500/40 hover:bg-white/10 text-slate-500 hover:text-white shadow-sm'
                            }`}
                    >
                        {pinning ? (
                            <span className="text-xs animate-pulse">…</span>
                        ) : isPinned ? (
                            <>
                                <span className="group-hover/pin:hidden">✨</span>
                                <span className="hidden group-hover/pin:block text-base leading-none">×</span>
                            </>
                        ) : (
                            <Star className="w-4 h-4" />
                        )}
                    </button>
                )}
            </div>

            {/* ── Vibe pill + busyness ─────────────────────────────────── */}
            <div className="flex items-center justify-between gap-2 flex-wrap relative z-10">
                <span className={`px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-[0.15em] border flex items-center gap-1.5 transition-colors ${style.pill}`}>
                    <span className={`w-1 h-1 rounded-full ${style.dot} animate-pulse`} />
                    {rec.vibe ?? 'Unknown'}
                </span>
                {busyness != null && (
                    <span className={`px-2.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-widest flex items-center gap-1.5 border ${busyness >= 75 ? 'bg-rose-50/5 text-rose-300 border-rose-200/10' :
                        busyness >= 45 ? 'bg-amber-50/5 text-amber-300 border-amber-200/10' :
                            'bg-emerald-50/5 text-emerald-300 border-emerald-200/10'
                        }`}>
                        <Flame className="w-3 h-3 opacity-60" />
                        {busyness}% busy
                    </span>
                )}
            </div>

            {/* ── Score bar ────────────────────────────────────────────── */}
            {score > 0 && (
                <div className="space-y-2 relative z-10 pt-2">
                    <div className="flex justify-between items-center px-0.5">
                        <span className="text-[9px] font-black text-slate-500 uppercase tracking-[0.2em] opacity-80">
                            Resonance
                        </span>
                        <span className="text-[10px] font-black text-white/90 tracking-tighter tabular-nums">{scorePct}%</span>
                    </div>
                    <div className="h-1 bg-white/5 rounded-full overflow-hidden border border-white/5">
                        <div
                            className={`h-full bg-gradient-to-r ${style.bar} rounded-full score-bar-fill opacity-80`}
                            style={{ width: `${scorePct}%` }}
                        />
                    </div>
                </div>
            )}

            {/* ── Meta ─────────────────────────────────────────────────── */}
            <div className="grid grid-cols-2 gap-y-3 gap-x-4 pt-2 border-t border-white/5 relative z-10">
                {locationStr && (
                    <div className="flex items-center gap-2 text-[11px] text-slate-400 font-medium">
                        <MapPin className="w-3 h-3 text-slate-600" />
                        <span className="truncate">{locationStr}</span>
                    </div>
                )}
                {time && (
                    <div className="flex items-center gap-2 text-[11px] text-slate-400 font-medium">
                        <Clock className="w-3 h-3 text-slate-600" />
                        <span className="truncate">{time}</span>
                    </div>
                )}
                {rec.price_usd != null && (
                    <div className="flex items-center gap-2 text-[11px] text-slate-400 font-medium">
                        <DollarSign className="w-3 h-3 text-slate-600" />
                        <span>{rec.price_usd.toFixed(2)}</span>
                    </div>
                )}
                {rec.difficulty && (
                    <div className="flex items-center gap-2 text-[11px] text-slate-400 font-medium">
                        <Mountain className="w-3 h-3 text-slate-600" />
                        <span className="truncate">{rec.difficulty}</span>
                    </div>
                )}
                {rec.weather && (
                    <div className="flex items-center gap-2 text-[11px] text-slate-400 font-medium">
                        <Cloud className="w-3 h-3 text-slate-600" />
                        <span className="truncate">{rec.weather}</span>
                    </div>
                )}
            </div>

            {/* View Details CTA */}
            {onDetails && (
                <div className="pt-2 flex items-center justify-end opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                    <span className="text-[9px] font-black uppercase tracking-widest text-indigo-400 flex items-center gap-1">
                        See Details <ChevronRight className="w-3 h-3" />
                    </span>
                </div>
            )}
        </div>
    )
}
