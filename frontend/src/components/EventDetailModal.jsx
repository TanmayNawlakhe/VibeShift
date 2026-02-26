'use client'
import { useEffect, useRef, useState, useCallback } from 'react'
import {
    X, MapPin, Clock, DollarSign, Mountain, Cloud, Flame, Star,
    Tag, Link2, Info, Zap, Navigation, Send, Trash2
} from 'lucide-react'
import dynamic from 'next/dynamic'

const EventMap = dynamic(() => import('./EventMap'), {
    ssr: false,
    loading: () => (
        <div className="w-full h-full flex items-center justify-center bg-white/[0.02]">
            <div className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
        </div>
    ),
})

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

const VIBE_STYLES = {
    Peaceful:      { pill: 'bg-emerald-50/10 text-emerald-200 border-emerald-200/20', dot: 'bg-emerald-400', glow: 'from-emerald-500/15' },
    Serene:        { pill: 'bg-teal-50/10 text-teal-200 border-teal-200/20',          dot: 'bg-teal-400',    glow: 'from-teal-500/15' },
    Adventurous:   { pill: 'bg-green-50/10 text-green-200 border-green-200/20',       dot: 'bg-teal-400',    glow: 'from-green-500/15' },
    Refreshing:    { pill: 'bg-cyan-50/10 text-cyan-200 border-cyan-200/20',          dot: 'bg-cyan-400',    glow: 'from-cyan-500/15' },
    Solitary:      { pill: 'bg-emerald-50/10 text-emerald-300 border-emerald-300/20', dot: 'bg-emerald-400', glow: 'from-emerald-500/15' },
    'High Energy': { pill: 'bg-rose-50/10 text-rose-200 border-rose-200/20',          dot: 'bg-rose-400',    glow: 'from-rose-500/15' },
    Exhilarating:  { pill: 'bg-orange-50/10 text-orange-200 border-orange-200/20',    dot: 'bg-orange-400',  glow: 'from-orange-500/15' },
    Intense:       { pill: 'bg-violet-50/10 text-violet-200 border-violet-200/20',    dot: 'bg-violet-400',  glow: 'from-violet-500/15' },
    Social:        { pill: 'bg-fuchsia-50/10 text-fuchsia-200 border-fuchsia-200/20', dot: 'bg-fuchsia-400', glow: 'from-fuchsia-500/15' },
    Relaxing:      { pill: 'bg-indigo-50/10 text-indigo-200 border-indigo-200/20',    dot: 'bg-indigo-400',  glow: 'from-indigo-500/15' },
    Chill:         { pill: 'bg-blue-50/10 text-blue-200 border-blue-200/20',          dot: 'bg-blue-400',    glow: 'from-blue-500/15' },
    Romantic:      { pill: 'bg-pink-50/10 text-pink-200 border-pink-200/20',          dot: 'bg-pink-400',    glow: 'from-pink-500/15' },
    Nostalgic:     { pill: 'bg-rose-50/10 text-rose-200 border-rose-200/20',          dot: 'bg-rose-400',    glow: 'from-rose-500/15' },
    Euphoric:      { pill: 'bg-amber-50/10 text-amber-200 border-amber-200/20',       dot: 'bg-amber-400',   glow: 'from-amber-500/15' },
}
const DEFAULT_STYLE = { pill: 'bg-white/5 text-slate-400 border-white/10', dot: 'bg-slate-400', glow: 'from-slate-500/10' }

function fmt(isoStr, opts) {
    if (!isoStr) return null
    try { return new Date(isoStr).toLocaleString(undefined, opts) } catch { return null }
}
const fmtFull  = s => fmt(s, { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const fmtShort = s => fmt(s, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

function Row({ icon: Icon, label, value, link = false }) {
    if (!value) return null
    return (
        <div className="flex items-start gap-3 py-2.5 border-b border-white/[0.04] last:border-0">
            <div className="mt-0.5 w-6 h-6 rounded-lg bg-white/[0.03] border border-white/[0.05] flex items-center justify-center flex-shrink-0">
                <Icon className="w-3 h-3 text-slate-600" />
            </div>
            <div className="min-w-0">
                <p className="text-[8px] font-black uppercase tracking-[0.2em] text-slate-600 mb-0.5">{label}</p>
                {link
                    ? <a href={value} target="_blank" rel="noopener noreferrer"
                         className="text-xs text-indigo-400 hover:text-indigo-300 hover:underline break-all">{value}</a>
                    : <p className="text-xs text-slate-300 break-words leading-relaxed">{value}</p>
                }
            </div>
        </div>
    )
}

function StarRating({ value, onChange, readonly = false, size = 'md' }) {
    const [hovered, setHovered] = useState(0)
    const sz = size === 'sm' ? 'w-3 h-3' : 'w-5 h-5'
    return (
        <div className="flex gap-0.5">
            {[1, 2, 3, 4, 5].map(n => (
                <button key={n} type="button" disabled={readonly}
                    onClick={() => !readonly && onChange?.(n)}
                    onMouseEnter={() => !readonly && setHovered(n)}
                    onMouseLeave={() => !readonly && setHovered(0)}
                    className={readonly ? 'cursor-default' : 'cursor-pointer transition-transform hover:scale-110'}
                >
                    <Star className={`${sz} transition-colors ${n <= (hovered || value) ? 'fill-amber-400 text-amber-400' : 'text-white/10 fill-white/5'}`} />
                </button>
            ))}
        </div>
    )
}

function ReviewCard({ review, currentUserId, onDelete }) {
    const isOwn    = review.user_id === currentUserId
    const initials = (review.display_name || review.user_id || '?').slice(0, 2).toUpperCase()
    return (
        <div className="flex gap-3 py-3.5 border-b border-white/[0.04] last:border-0 group">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/15 border border-indigo-500/20 flex-shrink-0
                            flex items-center justify-center text-[10px] font-black text-indigo-300">
                {initials}
            </div>
            <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-300">{review.display_name || review.user_id}</span>
                        <StarRating value={review.rating} readonly size="sm" />
                    </div>
                    <div className="flex items-center gap-2">
                        <span className="text-[9px] text-slate-600">{fmtShort(review.created_at)}</span>
                        {isOwn && (
                            <button onClick={() => onDelete()} className="opacity-0 group-hover:opacity-100 transition-opacity">
                                <Trash2 className="w-3 h-3 text-slate-600 hover:text-rose-400 transition-colors" />
                            </button>
                        )}
                    </div>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{review.body}</p>
            </div>
        </div>
    )
}

export default function EventDetailModal({ event, isPinned, pinning, onPin, onClose, userState }) {
    const overlayRef  = useRef(null)
    const style       = VIBE_STYLES[event?.vibe] ?? DEFAULT_STYLE
    const scorePct    = Math.round((event?.recommendation_score ?? 0) * 100)
    const loc         = event?.location
    const eventLat    = loc?.lat  ? Number(loc.lat)  : null
    const eventLon    = loc?.lon  ? Number(loc.lon)  : null
    const locationStr = [loc?.venue, loc?.city, loc?.region].filter(Boolean).join(', ') || null
    const busyness    = event?.busyness_score
    const hasMap      = eventLat != null && eventLon != null

    const userId      = typeof window !== 'undefined' ? (localStorage.getItem('vs_user_id')      || 'demo-user') : 'demo-user'
    const displayName = typeof window !== 'undefined' ? (localStorage.getItem('vs_display_name') || userId)     : userId

    const [activeTab, setActiveTab] = useState(hasMap ? 'map' : 'details')
    const [reviews,    setReviews]    = useState([])
    const [avgRating,  setAvgRating]  = useState(null)
    const [loadingR,   setLoadingR]   = useState(true)
    const [myRating,   setMyRating]   = useState(0)
    const [myBody,     setMyBody]     = useState('')
    const [submitting, setSubmitting] = useState(false)

    const fetchReviews = useCallback(async () => {
        if (!event?.id) return
        setLoadingR(true)
        try {
            const res = await fetch(`${API_URL}/api/reviews?event_id=${encodeURIComponent(event.id)}`)
            if (res.ok) {
                const data = await res.json()
                setReviews(data.reviews || [])
                setAvgRating(data.avg_rating)
                const mine = (data.reviews || []).find(r => r.user_id === userId)
                if (mine) { setMyRating(mine.rating); setMyBody(mine.body) }
            }
        } finally { setLoadingR(false) }
    }, [event?.id, userId])

    useEffect(() => { fetchReviews() }, [fetchReviews])

    const submitReview = async () => {
        if (!myRating || !myBody.trim()) return
        setSubmitting(true)
        try {
            await fetch(`${API_URL}/api/reviews`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ event_id: event.id, user_id: userId, display_name: displayName, rating: myRating, body: myBody.trim() }),
            })
            await fetchReviews()
        } finally { setSubmitting(false) }
    }

    const deleteReview = async () => {
        await fetch(`${API_URL}/api/reviews?event_id=${encodeURIComponent(event.id)}&user_id=${encodeURIComponent(userId)}`, { method: 'DELETE' })
        setMyRating(0); setMyBody(''); await fetchReviews()
    }

    useEffect(() => {
        const h = (e) => { if (e.key === 'Escape') onClose() }
        document.addEventListener('keydown', h)
        document.body.style.overflow = 'hidden'
        return () => { document.removeEventListener('keydown', h); document.body.style.overflow = '' }
    }, [onClose])

    if (!event) return null

    const hasMyReview = reviews.some(r => r.user_id === userId)
    const TABS = [
        ...(hasMap ? [{ id: 'map', label: 'Map' }] : []),
        { id: 'details', label: 'Details' },
        { id: 'reviews', label: avgRating ? `Reviews · ${avgRating}` + String.fromCharCode(9733) : reviews.length ? `Reviews · ${reviews.length}` : 'Reviews' },
    ]

    return (
        <div
            ref={overlayRef}
            onClick={(e) => { if (e.target === overlayRef.current) onClose() }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6"
            style={{ backgroundColor: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(14px)' }}
        >
            <div
                className="relative w-full sm:max-w-xl max-h-[94dvh] sm:max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl overflow-hidden border border-white/[0.07] shadow-2xl shadow-black/70"
                style={{ background: 'linear-gradient(170deg,#0d0f16 0%,#111420 100%)' }}
            >
                <div className={`absolute inset-x-0 top-0 h-48 bg-gradient-to-b ${style.glow} to-transparent opacity-60 pointer-events-none`} />

                <div className="relative z-10 px-5 pt-5 pb-0 flex-shrink-0">
                    <div className="w-8 h-1 rounded-full bg-white/10 mx-auto mb-4 sm:hidden" />
                    <div className="flex items-start gap-3">
                        <div className="flex-1 min-w-0">
                            <p className="text-[8px] font-black uppercase tracking-[0.28em] text-slate-500 mb-1">{event.category}</p>
                            <h2 className="text-lg font-bold text-white leading-tight tracking-tight line-clamp-2">{event.name}</h2>
                        </div>
                        <button onClick={onClose}
                            className="flex-shrink-0 w-8 h-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center hover:bg-white/10 transition-all group">
                            <X className="w-3.5 h-3.5 text-slate-500 group-hover:text-white transition-colors" />
                        </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 mt-3">
                        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[8px] font-black uppercase tracking-[0.15em] border ${style.pill}`}>
                            <span className={`w-1 h-1 rounded-full ${style.dot} animate-pulse`} />{event.vibe ?? 'Unknown'}
                        </span>
                        {busyness != null && (
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[8px] font-bold uppercase tracking-widest border ${busyness >= 75 ? 'bg-rose-50/5 text-rose-300 border-rose-200/10' : busyness >= 45 ? 'bg-amber-50/5 text-amber-300 border-amber-200/10' : 'bg-emerald-50/5 text-emerald-300 border-emerald-200/10'}`}>
                                <Flame className="w-2 h-2 opacity-70" />{busyness}% busy
                            </span>
                        )}
                        {scorePct > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[8px] font-bold border bg-indigo-500/10 text-indigo-300 border-indigo-500/20">
                                <Zap className="w-2 h-2 opacity-70" />{scorePct}% match
                            </span>
                        )}
                        {avgRating && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[8px] font-bold border bg-amber-500/10 text-amber-300 border-amber-500/20">
                                <Star className="w-2 h-2 fill-amber-400 text-amber-400" />{avgRating}  {reviews.length}
                            </span>
                        )}
                    </div>

                    <div className="flex gap-0 mt-4 border-b border-white/[0.05]">
                        {TABS.map(t => (
                            <button key={t.id} onClick={() => setActiveTab(t.id)}
                                className={`px-4 py-2.5 text-[9px] font-black uppercase tracking-[0.2em] transition-all relative ${activeTab === t.id ? 'text-white' : 'text-slate-600 hover:text-slate-400'}`}>
                                {t.label}
                                {activeTab === t.id && <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-indigo-500 to-purple-500" />}
                            </button>
                        ))}
                    </div>
                </div>

                {activeTab === 'map' && (
                    <div className="flex-1 overflow-hidden relative z-10 min-h-0">
                        {hasMap
                            ? <EventMap eventLat={eventLat} eventLon={eventLon} eventName={event.name}
                                        userLat={userState?.lat ?? null} userLon={userState?.lon ?? null} />
                            : <div className="h-full flex flex-col items-center justify-center gap-3 text-slate-600">
                                <MapPin className="w-8 h-8 opacity-30" />
                                <p className="text-xs">No location data for this event</p>
                              </div>
                        }
                        {locationStr && (
                            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-[1000] pointer-events-none px-3 py-1.5 rounded-full bg-black/70 border border-white/10 backdrop-blur-sm flex items-center gap-1.5">
                                <MapPin className="w-3 h-3 text-indigo-400" />
                                <span className="text-[10px] font-semibold text-slate-200 whitespace-nowrap">{locationStr}</span>
                            </div>
                        )}
                    </div>
                )}

                {activeTab === 'details' && (
                    <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 relative z-10 min-h-0 scrollbar-thin scrollbar-track-transparent scrollbar-thumb-white/10">
                        {event.description && (
                            <div className="mb-3 px-4 py-3 rounded-2xl bg-white/[0.03] border border-white/[0.04]">
                                <p className="text-[8px] font-black uppercase tracking-[0.2em] text-slate-600 mb-1.5 flex items-center gap-1.5">
                                    <Info className="w-2.5 h-2.5" /> About
                                </p>
                                <p className="text-xs text-slate-300 leading-relaxed font-light">{event.description}</p>
                            </div>
                        )}
                        <div className="px-1">
                            <Row icon={Clock}      label="Starts"     value={fmtFull(event.time)} />
                            <Row icon={Clock}      label="Ends"       value={fmtFull(event.end_time)} />
                            <Row icon={MapPin}     label="Location"   value={locationStr} />
                            <Row icon={DollarSign} label="Price"      value={event.price_usd != null ? `$${Number(event.price_usd).toFixed(2)}` : null} />
                            <Row icon={Mountain}   label="Difficulty" value={event.difficulty} />
                            <Row icon={Cloud}      label="Weather"    value={event.weather} />
                            <Row icon={Tag}        label="Tags"       value={Array.isArray(event.tags) && event.tags.length ? event.tags.join('  ') : null} />
                            <Row icon={Link2}      label="Link"       value={event.url} link />
                        </div>
                        <div className="h-4" />
                    </div>
                )}

                {activeTab === 'reviews' && (
                    <div className="flex-1 flex flex-col overflow-hidden relative z-10 min-h-0">
                        <div className="px-5 pt-4 pb-3 border-b border-white/[0.04] flex-shrink-0">
                            <p className="text-[8px] font-black uppercase tracking-[0.2em] text-slate-600 mb-2">
                                {hasMyReview ? 'Your Review' : 'Leave a Review'}
                            </p>
                            <StarRating value={myRating} onChange={setMyRating} />
                            <textarea
                                value={myBody}
                                onChange={e => setMyBody(e.target.value)}
                                placeholder="What was the vibe like..."
                                rows={2}
                                className="mt-2 w-full bg-white/[0.03] border border-white/[0.06] rounded-xl px-3 py-2 text-xs text-slate-300 placeholder-slate-700 resize-none focus:outline-none focus:border-indigo-500/40 focus:bg-white/[0.05] transition-all"
                            />
                            <div className="flex items-center justify-between mt-2">
                                {hasMyReview && (
                                    <button onClick={deleteReview}
                                        className="flex items-center gap-1 text-[9px] text-slate-600 hover:text-rose-400 transition-colors">
                                        <Trash2 className="w-3 h-3" /> Delete
                                    </button>
                                )}
                                <button onClick={submitReview}
                                    disabled={!myRating || !myBody.trim() || submitting}
                                    className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-500/15 border border-indigo-500/25 text-indigo-300 text-[9px] font-black uppercase tracking-widest hover:bg-indigo-500/25 transition-all disabled:opacity-30 disabled:pointer-events-none">
                                    <Send className="w-2.5 h-2.5" />
                                    {submitting ? 'Posting...' : hasMyReview ? 'Update' : 'Post'}
                                </button>
                            </div>
                        </div>
                        <div className="flex-1 overflow-y-auto px-5 py-2 scrollbar-thin scrollbar-track-transparent scrollbar-thumb-white/10">
                            {loadingR
                                ? <div className="py-8 flex justify-center"><div className="w-5 h-5 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" /></div>
                                : reviews.length === 0
                                    ? <div className="py-10 text-center space-y-2 opacity-40">
                                        <Star className="w-6 h-6 text-slate-600 mx-auto" />
                                        <p className="text-xs text-slate-600">No reviews yet. Be the first.</p>
                                      </div>
                                    : reviews.map(r => <ReviewCard key={r.id} review={r} currentUserId={userId} onDelete={deleteReview} />)
                            }
                            <div className="h-4" />
                        </div>
                    </div>
                )}

                <div className="relative z-10 px-5 py-3.5 border-t border-white/[0.05] bg-[#0d0f16]/90 backdrop-blur-sm flex-shrink-0 flex items-center gap-2">
                    {hasMap && activeTab !== 'map' && (
                        <button onClick={() => setActiveTab('map')}
                            className="flex items-center gap-1.5 px-3 h-9 rounded-xl bg-white/[0.04] border border-white/[0.07] text-[9px] font-black uppercase tracking-widest text-slate-500 hover:text-slate-300 hover:border-white/10 transition-all flex-shrink-0">
                            <Navigation className="w-3 h-3" /> Map
                        </button>
                    )}
                    <button onClick={onPin} disabled={pinning}
                        className={`flex-1 h-9 rounded-xl flex items-center justify-center gap-2 text-[10px] font-bold tracking-wider uppercase transition-all duration-300 ${isPinned ? 'bg-rose-500/10 border border-rose-500/25 text-rose-400 hover:bg-rose-500/20' : 'bg-indigo-500/15 border border-indigo-500/25 text-indigo-300 hover:bg-indigo-500/25 hover:text-white'}`}>
                        {pinning
                            ? <span className="animate-pulse">Updating...</span>
                            : isPinned ? <><X className="w-3.5 h-3.5" /> Remove from Board</>
                            : <><Star className="w-3.5 h-3.5" /> Save to Board</>
                        }
                    </button>
                </div>
            </div>
        </div>
    )
}