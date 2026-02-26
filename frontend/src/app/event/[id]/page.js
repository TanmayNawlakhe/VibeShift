'use client'
import { useEffect, useState, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import {
    ArrowLeft, Star, Clock, MapPin, DollarSign, Mountain, Cloud,
    Tag, Link2, Info, Zap, Flame, Send, Trash2, ExternalLink, ChevronRight, Map
} from 'lucide-react'

const EventDetailMap = dynamic(() => import('@/components/EventDetailMap'), {
    ssr: false,
    loading: () => (
        <div className="w-full h-full flex items-center justify-center" style={{ background: '#080a0f' }}>
            <div className="flex flex-col items-center gap-3">
                <div className="w-8 h-8 border-2 border-indigo-500/60 border-t-indigo-400 rounded-full animate-spin" />
                <p className="text-[9px] text-slate-700 tracking-[0.25em] uppercase font-black">Loading map...</p>
            </div>
        </div>
    ),
})

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

const VIBE_STYLES = {
    Peaceful:      { pill: 'bg-emerald-50/10 text-emerald-200 border-emerald-200/20', dot: 'bg-emerald-400', glow: 'from-emerald-500/15 to-transparent', bar: 'from-emerald-400 to-teal-500' },
    Serene:        { pill: 'bg-teal-50/10 text-teal-200 border-teal-200/20',          dot: 'bg-teal-400',    glow: 'from-teal-500/15 to-transparent',    bar: 'from-teal-400 to-cyan-500' },
    Adventurous:   { pill: 'bg-green-50/10 text-green-200 border-green-200/20',       dot: 'bg-teal-400',    glow: 'from-green-500/15 to-transparent',   bar: 'from-teal-400 to-green-500' },
    Refreshing:    { pill: 'bg-cyan-50/10 text-cyan-200 border-cyan-200/20',          dot: 'bg-cyan-400',    glow: 'from-cyan-500/15 to-transparent',    bar: 'from-cyan-400 to-teal-500' },
    Solitary:      { pill: 'bg-emerald-50/10 text-emerald-300 border-emerald-300/20', dot: 'bg-emerald-400', glow: 'from-emerald-500/15 to-transparent', bar: 'from-emerald-500 to-green-600' },
    'High Energy': { pill: 'bg-rose-50/10 text-rose-200 border-rose-200/20',          dot: 'bg-rose-400',    glow: 'from-rose-500/15 to-transparent',    bar: 'from-rose-500 to-orange-400' },
    Exhilarating:  { pill: 'bg-orange-50/10 text-orange-200 border-orange-200/20',    dot: 'bg-orange-400',  glow: 'from-orange-500/15 to-transparent',  bar: 'from-orange-400 to-rose-500' },
    Intense:       { pill: 'bg-violet-50/10 text-violet-200 border-violet-200/20',    dot: 'bg-violet-400',  glow: 'from-violet-500/15 to-transparent',  bar: 'from-violet-500 to-purple-500' },
    Social:        { pill: 'bg-fuchsia-50/10 text-fuchsia-200 border-fuchsia-200/20', dot: 'bg-fuchsia-400', glow: 'from-fuchsia-500/15 to-transparent', bar: 'from-fuchsia-500 to-violet-500' },
    Relaxing:      { pill: 'bg-indigo-50/10 text-indigo-200 border-indigo-200/20',    dot: 'bg-indigo-400',  glow: 'from-indigo-500/15 to-transparent',  bar: 'from-indigo-500 to-blue-500' },
    Chill:         { pill: 'bg-blue-50/10 text-blue-200 border-blue-200/20',          dot: 'bg-blue-400',    glow: 'from-blue-500/15 to-transparent',    bar: 'from-blue-400 to-indigo-500' },
    Romantic:      { pill: 'bg-pink-50/10 text-pink-200 border-pink-200/20',          dot: 'bg-pink-400',    glow: 'from-pink-500/15 to-transparent',    bar: 'from-pink-400 to-rose-500' },
    Nostalgic:     { pill: 'bg-rose-50/10 text-rose-200 border-rose-200/20',          dot: 'bg-rose-400',    glow: 'from-rose-500/15 to-transparent',    bar: 'from-rose-400 to-pink-500' },
    Euphoric:      { pill: 'bg-amber-50/10 text-amber-200 border-amber-200/20',       dot: 'bg-amber-400',   glow: 'from-amber-500/15 to-transparent',   bar: 'from-amber-400 to-yellow-400' },
}
const DEFAULT_STYLE = { pill: 'bg-white/5 text-slate-400 border-white/10', dot: 'bg-slate-400', glow: 'from-slate-500/10 to-transparent', bar: 'from-slate-500 to-slate-400' }

function fmt(iso, opts) {
    if (!iso) return null
    try { return new Date(iso).toLocaleString(undefined, opts) } catch { return null }
}
const fmtFull  = s => fmt(s, { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const fmtShort = s => fmt(s, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

function MetaRow({ icon: Icon, label, value, link = false }) {
    if (!value) return null
    return (
        <div className="flex items-start gap-3 px-4 py-3 border-b border-white/[0.04] last:border-0">
            <div className="mt-0.5 w-7 h-7 rounded-xl bg-white/[0.03] border border-white/[0.05] flex items-center justify-center flex-shrink-0">
                <Icon className="w-3 h-3 text-slate-600" />
            </div>
            <div className="min-w-0 flex-1">
                <p className="text-[8px] font-black uppercase tracking-[0.25em] text-slate-600 mb-1">{label}</p>
                {link
                    ? <a href={value} target="_blank" rel="noopener noreferrer"
                         className="text-xs text-indigo-400 hover:text-indigo-300 hover:underline break-all flex items-center gap-1 leading-relaxed">
                         <span className="truncate">{value}</span>
                         <ExternalLink className="w-2.5 h-2.5 flex-shrink-0 opacity-60" />
                      </a>
                    : <p className="text-xs text-slate-300 break-words leading-relaxed font-light">{value}</p>
                }
            </div>
        </div>
    )
}

function StarRating({ value, onChange, readonly = false, size = 'md' }) {
    const [hovered, setHovered] = useState(0)
    const sz = size === 'sm' ? 'w-3 h-3' : 'w-4 h-4'
    return (
        <div className="flex gap-1">
            {[1,2,3,4,5].map(n => (
                <button key={n} type="button" disabled={readonly}
                    onClick={() => !readonly && onChange?.(n)}
                    onMouseEnter={() => !readonly && setHovered(n)}
                    onMouseLeave={() => !readonly && setHovered(0)}
                    className={readonly ? 'cursor-default' : 'cursor-pointer transition-transform hover:scale-110 active:scale-95'}>
                    <Star className={`${sz} transition-colors ${n <= (hovered || value) ? 'fill-amber-400 text-amber-400' : 'text-white/[0.08] fill-white/[0.04]'}`} />
                </button>
            ))}
        </div>
    )
}

function ReviewCard({ review, currentUserId, onDelete }) {
    const isOwn    = review.user_id === currentUserId
    const initials = (review.display_name || review.user_id || '?').slice(0, 2).toUpperCase()
    return (
        <div className="flex gap-3 py-4 border-b border-white/[0.04] last:border-0 group">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/10 border border-indigo-500/15 flex-shrink-0
                            flex items-center justify-center text-[9px] font-black text-indigo-300 tracking-wide">
                {initials}
            </div>
            <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2.5">
                        <span className="text-xs font-bold text-slate-200 tracking-tight">{review.display_name || review.user_id}</span>
                        <StarRating value={review.rating} readonly size="sm" />
                    </div>
                    <div className="flex items-center gap-2">
                        <span className="text-[9px] text-slate-700 font-medium">{fmtShort(review.created_at)}</span>
                        {isOwn && (
                            <button onClick={onDelete} className="opacity-0 group-hover:opacity-100 transition-opacity">
                                <Trash2 className="w-3 h-3 text-slate-700 hover:text-rose-400 transition-colors" />
                            </button>
                        )}
                    </div>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed font-light">{review.body}</p>
            </div>
        </div>
    )
}

// ── Multi-source free image fetcher ──────────────────────────────────────────
async function fetchEventImage(eventName, city, category) {
    const tryWikiPage = async (q) => {
        try {
            const url = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(q)}&prop=pageimages&format=json&pithumbsize=800&origin=*`
            const res = await fetch(url, { signal: AbortSignal.timeout(4000) })
            if (!res.ok) return null
            const data = await res.json()
            const page = Object.values(data?.query?.pages || {})[0]
            return page?.thumbnail?.source || null
        } catch { return null }
    }
    const tryCommonsSearch = async (q) => {
        try {
            const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srnamespace=0&srlimit=1&prop=pageimages&format=json&pithumbsize=800&origin=*`
            const res = await fetch(url, { signal: AbortSignal.timeout(4000) })
            if (!res.ok) return null
            const data = await res.json()
            const title = data?.query?.search?.[0]?.title
            if (!title) return null
            return tryWikiPage(title)
        } catch { return null }
    }
    const unsplashUrl = (q) => `https://source.unsplash.com/800x450/?${encodeURIComponent(q)}`

    if (!eventName) return null
    if (city) { const r = await tryWikiPage(`${eventName} ${city}`); if (r) return r }
    const r2 = await tryWikiPage(eventName); if (r2) return r2
    if (city) { const r3 = await tryWikiPage(city); if (r3) return r3 }
    const searchQ = [category, city].filter(Boolean).join(' ')
    if (searchQ) { const r4 = await tryCommonsSearch(searchQ); if (r4) return r4 }
    return unsplashUrl([category, city, eventName].filter(Boolean).join(' '))
}

export default function EventDetailPage() {
    const { id }  = useParams()
    const router  = useRouter()

    const [event,        setEvent]        = useState(null)
    const [allEvents,    setAllEvents]    = useState([])
    const [userState,    setUserState]    = useState(null)
    const [pinning,      setPinning]      = useState(false)
    const [isPinned,     setIsPinned]     = useState(false)
    const [activeTab,    setActiveTab]    = useState('details')

    const [reviews,      setReviews]      = useState([])
    const [avgRating,    setAvgRating]    = useState(null)
    const [loadingR,     setLoadingR]     = useState(true)
    const [myRating,     setMyRating]     = useState(0)
    const [myBody,       setMyBody]       = useState('')
    const [submitting,   setSubmitting]   = useState(false)

    const [heroImage,    setHeroImage]    = useState(null)
    const [imgLoading,   setImgLoading]   = useState(true)

    const userId      = typeof window !== 'undefined' ? (localStorage.getItem('vs_user_id')      || 'demo-user') : 'demo-user'
    const displayName = typeof window !== 'undefined' ? (localStorage.getItem('vs_display_name') || userId)     : userId

    useEffect(() => {
        setEvent(null)
        setHeroImage(null)
        setReviews([])
        setAvgRating(null)
        setMyRating(0)
        setMyBody('')
        setActiveTab('details')
        try {
            const raw = sessionStorage.getItem('vs_recommendations')
            if (raw) {
                const recs = JSON.parse(raw)
                const found = recs.find(r => String(r.id) === String(id))
                if (found) { setEvent(found); setAllEvents(recs) }
            }
            const stateRaw = sessionStorage.getItem('vs_user_state')
            if (stateRaw) setUserState(JSON.parse(stateRaw))
            const pinnedRaw = sessionStorage.getItem('vs_pinned')
            if (pinnedRaw) {
                const p = JSON.parse(pinnedRaw)
                setIsPinned(p.some(x => String(x.event_id) === String(id)))
            }
        } catch (_) {}
    }, [id])

    useEffect(() => {
        if (!event) return
        setImgLoading(true)
        fetchEventImage(event.name, event.location?.city, event.category).then(url => {
            setHeroImage(url)
            setImgLoading(false)
        })
    }, [event])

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

    const handlePin = async () => {
        setPinning(true)
        try {
            if (isPinned) {
                await fetch(`${API_URL}/api/plan?user_id=${encodeURIComponent(userId)}&event_id=${encodeURIComponent(event.id)}`, { method: 'DELETE' })
                setIsPinned(false)
            } else {
                await fetch(`${API_URL}/api/plan`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ user_id: userId, event }),
                })
                setIsPinned(true)
            }
        } finally { setPinning(false) }
    }

    // ── Loading state ────────────────────────────────────────────────────────
    if (!event) {
        return (
            <div className="min-h-screen flex items-center justify-center" style={{ background: '#080a0f' }}>
                <div className="text-center space-y-5">
                    <div className="w-10 h-10 border-2 border-indigo-500/60 border-t-indigo-400 rounded-full animate-spin mx-auto" />
                    <div className="space-y-1">
                        <p className="text-[9px] font-black uppercase tracking-[0.3em] text-slate-600">Loading event</p>
                    </div>
                    <button onClick={() => router.push('/dashboard')}
                        className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-slate-700 hover:text-slate-400 transition-colors mx-auto">
                        <ArrowLeft className="w-3 h-3" /> Go back
                    </button>
                </div>
            </div>
        )
    }

    const style       = VIBE_STYLES[event.vibe] ?? DEFAULT_STYLE
    const loc         = event.location
    const locationStr = [loc?.venue, loc?.city, loc?.region].filter(Boolean).join(', ') || null
    const scorePct    = Math.round((event.recommendation_score ?? 0) * 100)
    const busyness    = event.busyness_score
    const hasMyReview = reviews.some(r => r.user_id === userId)

    const TABS = [
        { id: 'details', label: 'Details' },
        { id: 'reviews', label: avgRating ? `Reviews · ${avgRating}★` : reviews.length ? `Reviews · ${reviews.length}` : 'Reviews' },
    ]

    return (
        <div className="flex h-screen overflow-hidden" style={{ background: '#080a0f' }}>

            {/* ── LEFT PANEL ──────────────────────────────────────────────────── */}
            <div className="w-full lg:w-1/2 flex-shrink-0 flex flex-col h-screen overflow-hidden border-r border-white/[0.05]"
                 style={{ background: 'linear-gradient(160deg,#0b0d15 0%,#0f1119 60%,#0c0e16 100%)' }}>

                {/* ── Top nav ── */}
                <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.04] flex-shrink-0">
                    <button onClick={() => router.push('/dashboard')}
                        className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-slate-600 hover:text-white transition-colors group">
                        <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
                        Dashboard
                    </button>
                    <span className="text-[9px] font-black uppercase tracking-[0.3em] text-slate-700">Event Detail</span>
                </div>

                {/* ── Hero image ── */}
                <div className="relative flex-shrink-0 h-52 overflow-hidden">
                    {imgLoading ? (
                        <div className="w-full h-full flex items-center justify-center gap-3" style={{ background: '#0b0d15' }}>
                            <div className="w-4 h-4 border-2 border-indigo-500/40 border-t-indigo-400 rounded-full animate-spin" />
                            <span className="text-[9px] text-slate-700 uppercase tracking-[0.25em] font-black">Finding image…</span>
                        </div>
                    ) : heroImage ? (
                        <>
                            <img src={heroImage} alt={event.name}
                                 className="w-full h-full object-cover opacity-60"
                                 onError={(e) => { e.target.style.display = 'none' }} />
                            <div className="absolute inset-0 bg-gradient-to-t from-[#0b0d15] via-[#0b0d15]/30 to-transparent" />
                            <div className="absolute top-3 right-3 px-2 py-0.5 rounded-full bg-black/60 border border-white/[0.08] backdrop-blur-sm">
                                <span className="text-[8px] text-slate-600 font-black uppercase tracking-[0.2em]">
                                    {heroImage.includes('unsplash') ? 'Unsplash' : 'Wikimedia'}
                                </span>
                            </div>
                        </>
                    ) : (
                        <div className={`w-full h-full flex items-center justify-center bg-gradient-to-br ${style.glow}`}>
                            <div className="text-center opacity-20">
                                <MapPin className="w-10 h-10 text-slate-600 mx-auto mb-2" />
                                <p className="text-[9px] text-slate-700 uppercase tracking-widest font-black">No image found</p>
                            </div>
                        </div>
                    )}
                    {/* Vibe colour bloom at bottom */}
                    <div className={`absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t ${style.glow} opacity-50 pointer-events-none`} />
                </div>

                {/* ── Event heading ── */}
                <div className="px-6 pt-5 pb-4 border-b border-white/[0.04] flex-shrink-0 space-y-3">
                    <div>
                        <p className="text-[9px] font-black uppercase tracking-[0.3em] text-slate-600 mb-1">{event.category}</p>
                        {/* Title row — name + pin star + plan now */}
                        <div className="flex items-start gap-3">
                            <h1 className="flex-1 text-2xl font-light text-white tracking-tight leading-tight">
                                {event.name.split(' ').slice(0, -1).join(' ')}{' '}
                                <span className="font-semibold italic text-indigo-400">{event.name.split(' ').slice(-1)[0]}</span>
                            </h1>
                            {/* Star — pin to dashboard */}
                            <button
                                onClick={handlePin}
                                disabled={pinning}
                                title={isPinned ? 'Unpin from dashboard' : 'Save to dashboard'}
                                className={`flex-shrink-0 w-9 h-9 rounded-xl border flex items-center justify-center transition-all duration-300
                                    ${isPinned
                                        ? 'bg-amber-500/15 border-amber-500/30 text-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.2)]'
                                        : 'bg-white/[0.03] border-white/[0.08] text-slate-600 hover:border-amber-500/30 hover:bg-amber-500/10 hover:text-amber-400'}`}>
                                <Star className={`w-3.5 h-3.5 transition-all ${isPinned ? 'fill-amber-400 scale-110' : ''}`} />
                            </button>
                            {/* Plan Now — create trip */}
                            <button
                                onClick={() => {
                                    const params = new URLSearchParams({
                                        event_id:   event.id,
                                        event_name: event.name || '',
                                    });
                                    const rawDate = event.time || event.start_date || event.date || '';
                                    if (rawDate) params.set('event_date', rawDate.slice(0, 10));
                                    router.push(`/trips/new?${params.toString()}`);
                                }}
                                title="Plan a trip around this event"
                                className="flex-shrink-0 h-9 px-3 rounded-xl border border-purple-500/20 bg-purple-500/[0.08] text-purple-400 flex items-center gap-1.5 hover:border-purple-500/40 hover:bg-purple-500/15 hover:text-purple-300 transition-all duration-300">
                                <Map className="w-3.5 h-3.5" />
                                <span className="text-[9px] font-black uppercase tracking-[0.18em]">Plan Trip</span>
                            </button>
                        </div>
                    </div>

                    {/* Pills row */}
                    <div className="flex flex-wrap items-center gap-2">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[8px] font-black uppercase tracking-[0.15em] border ${style.pill}`}>
                            <span className={`w-1 h-1 rounded-full ${style.dot} animate-pulse`} />
                            {event.vibe ?? 'Unknown'}
                        </span>
                        {busyness != null && (
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[8px] font-black uppercase tracking-[0.15em] border
                                ${busyness >= 75 ? 'bg-rose-500/10 text-rose-300 border-rose-500/20'
                                  : busyness >= 45 ? 'bg-amber-500/10 text-amber-300 border-amber-500/20'
                                  : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'}`}>
                                <Flame className="w-2 h-2 opacity-70" />
                                {busyness >= 75 ? 'Electric' : busyness >= 50 ? 'Buzzing' : busyness >= 25 ? 'Lively' : 'Zen'}
                                <span className="opacity-40">· {busyness}%</span>
                            </span>
                        )}
                        {scorePct > 0 && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[8px] font-black uppercase tracking-[0.15em] border bg-indigo-500/10 text-indigo-300 border-indigo-500/20">
                                <Zap className="w-2 h-2 opacity-70" />{scorePct}% match
                            </span>
                        )}
                        {avgRating && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[8px] font-black uppercase tracking-[0.15em] border bg-amber-500/10 text-amber-300 border-amber-500/20">
                                <Star className="w-2 h-2 fill-amber-400 text-amber-400" />
                                {avgRating} · {reviews.length} {reviews.length === 1 ? 'review' : 'reviews'}
                            </span>
                        )}
                    </div>

                    {/* Score resonance bar */}
                    {scorePct > 0 && (
                        <div className="space-y-1.5 pt-1">
                            <div className="flex justify-between items-center">
                                <span className="text-[8px] font-black text-slate-600 uppercase tracking-[0.25em]">Resonance</span>
                                <span className="text-[10px] font-black text-white/80 tabular-nums">{scorePct}%</span>
                            </div>
                            <div className="h-px bg-white/[0.06] rounded-full overflow-hidden">
                                <div className={`h-full bg-gradient-to-r ${style.bar} opacity-70`} style={{ width: `${scorePct}%` }} />
                            </div>
                        </div>
                    )}
                </div>

                {/* ── Action bar — website link only ── */}
                {event.url && (
                    <div className="flex items-center gap-3 px-6 py-2.5 border-b border-white/[0.04] flex-shrink-0">
                        <a href={event.url} target="_blank" rel="noopener noreferrer"
                           className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-[9px] font-black uppercase tracking-widest text-slate-500 hover:text-white hover:border-white/20 transition-all">
                            <Link2 className="w-3 h-3" /> Website
                        </a>
                    </div>
                )}

                {/* ── Tab bar ── */}
                <div className="flex border-b border-white/[0.04] flex-shrink-0">
                    {TABS.map(t => (
                        <button key={t.id} onClick={() => setActiveTab(t.id)}
                            className={`px-6 py-3 text-[9px] font-black uppercase tracking-[0.2em] transition-all relative
                                ${activeTab === t.id ? 'text-white' : 'text-slate-600 hover:text-slate-400'}`}>
                            {t.label}
                            {activeTab === t.id && (
                                <div className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-indigo-500 to-purple-600" />
                            )}
                        </button>
                    ))}
                </div>

                {/* ── Tab content ── */}
                <div className="flex-1 overflow-y-auto min-h-0 scrollbar-thin scrollbar-track-transparent scrollbar-thumb-white/[0.06]">

                    {/* Details tab */}
                    {activeTab === 'details' && (
                        <div className="px-6 py-5 space-y-6">

                            {/* Description */}
                            {event.description && (
                                <div className="space-y-2">
                                    <p className="text-[8px] font-black uppercase tracking-[0.25em] text-slate-600 flex items-center gap-1.5">
                                        <Info className="w-2.5 h-2.5" /> About
                                    </p>
                                    <p className="text-sm text-slate-400 leading-relaxed font-light">{event.description}</p>
                                </div>
                            )}

                            {/* Meta fields */}
                            <div className="rounded-2xl border border-white/[0.05] bg-white/[0.02]">
                                <MetaRow icon={Clock}      label="Starts"     value={fmtFull(event.time)} />
                                <MetaRow icon={Clock}      label="Ends"       value={fmtFull(event.end_time)} />
                                <MetaRow icon={MapPin}     label="Location"   value={locationStr} />
                                <MetaRow icon={DollarSign} label="Price"      value={event.price_usd != null ? `$${Number(event.price_usd).toFixed(2)}` : null} />
                                <MetaRow icon={Mountain}   label="Difficulty" value={event.difficulty} />
                                <MetaRow icon={Cloud}      label="Weather"    value={event.weather} />
                                <MetaRow icon={Tag}        label="Tags"       value={Array.isArray(event.tags) && event.tags.length ? event.tags.join(' · ') : null} />
                            </div>

                            {/* Other recommendations */}
                            {allEvents.length > 1 && (
                                <div className="space-y-3">
                                    <p className="text-[8px] font-black uppercase tracking-[0.25em] text-slate-600">Other Recommendations</p>
                                    <div className="space-y-1.5">
                                        {allEvents.filter(e => String(e.id) !== String(event.id)).map(e => {
                                            const s = VIBE_STYLES[e.vibe] ?? DEFAULT_STYLE
                                            return (
                                                <button key={e.id}
                                                    onClick={() => router.push(`/event/${e.id}`)}
                                                    className="w-full text-left flex items-center gap-3 px-4 py-3 rounded-2xl bg-white/[0.02] border border-white/[0.04] hover:bg-white/[0.05] hover:border-white/[0.08] transition-all duration-200 group">
                                                    <span className={`w-2 h-2 rounded-full flex-shrink-0 ${s.dot} opacity-80`} />
                                                    <div className="flex-1 min-w-0">
                                                        <p className="text-xs font-semibold text-slate-300 truncate group-hover:text-white transition-colors leading-tight">{e.name}</p>
                                                        <p className="text-[9px] text-slate-700 font-medium mt-0.5">{e.vibe} · {e.category}</p>
                                                    </div>
                                                    <div className="flex items-center gap-2 flex-shrink-0">
                                                        {e.busyness_score != null && (
                                                            <span className={`text-[8px] font-black px-2 py-0.5 rounded-full border
                                                                ${e.busyness_score >= 75 ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                                                                  : e.busyness_score >= 45 ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                                                                  : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'}`}>
                                                                {e.busyness_score >= 75 ? '⚡' : e.busyness_score >= 50 ? '🔥' : e.busyness_score >= 25 ? '🌊' : '🌿'}
                                                            </span>
                                                        )}
                                                        <ChevronRight className="w-3 h-3 text-slate-700 group-hover:text-slate-400 transition-colors" />
                                                    </div>
                                                </button>
                                            )
                                        })}
                                    </div>
                                </div>
                            )}
                            <div className="h-4" />
                        </div>
                    )}

                    {/* Reviews tab */}
                    {activeTab === 'reviews' && (
                        <div className="px-6 py-5 space-y-5">

                            {/* Write / edit review */}
                            <div className="rounded-2xl border border-white/[0.05] bg-white/[0.02] p-4 space-y-3">
                                <p className="text-[8px] font-black uppercase tracking-[0.25em] text-slate-600">
                                    {hasMyReview ? 'Your Review' : 'Leave a Review'}
                                </p>
                                <StarRating value={myRating} onChange={setMyRating} />
                                <textarea
                                    value={myBody}
                                    onChange={e => setMyBody(e.target.value)}
                                    placeholder="What was the vibe like..."
                                    rows={3}
                                    className="w-full bg-white/[0.03] border border-white/[0.06] rounded-xl px-3 py-2.5 text-xs text-slate-300 placeholder-slate-700 resize-none focus:outline-none focus:border-indigo-500/30 focus:bg-white/[0.04] transition-all leading-relaxed"
                                />
                                <div className="flex items-center justify-between">
                                    {hasMyReview && (
                                        <button onClick={deleteReview}
                                            className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest text-slate-700 hover:text-rose-400 transition-colors">
                                            <Trash2 className="w-3 h-3" /> Remove
                                        </button>
                                    )}
                                    <button onClick={submitReview}
                                        disabled={!myRating || !myBody.trim() || submitting}
                                        className="ml-auto flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-500/15 border border-indigo-500/25 text-indigo-300 text-[9px] font-black uppercase tracking-widest hover:bg-indigo-500/25 hover:text-white transition-all disabled:opacity-30 disabled:pointer-events-none">
                                        <Send className="w-3 h-3" />
                                        {submitting ? 'Posting…' : hasMyReview ? 'Update' : 'Post'}
                                    </button>
                                </div>
                            </div>

                            {/* Review list */}
                            {loadingR ? (
                                <div className="py-10 flex justify-center">
                                    <div className="w-5 h-5 border-2 border-indigo-500/60 border-t-indigo-400 rounded-full animate-spin" />
                                </div>
                            ) : reviews.length === 0 ? (
                                <div className="py-12 text-center space-y-2 opacity-30">
                                    <Star className="w-7 h-7 text-slate-700 mx-auto" />
                                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-600">No reviews yet</p>
                                    <p className="text-xs text-slate-700 font-light">Be the first to share your vibe.</p>
                                </div>
                            ) : (
                                <div className="rounded-2xl border border-white/[0.05] bg-white/[0.02] divide-y divide-white/[0.04] overflow-hidden">
                                    {reviews.map(r => (
                                        <ReviewCard key={r.id} review={r} currentUserId={userId} onDelete={deleteReview} />
                                    ))}
                                </div>
                            )}
                            <div className="h-4" />
                        </div>
                    )}
                </div>
            </div>

            {/* ── RIGHT PANEL: FULL MAP ───────────────────────────────────────── */}
            <div className="flex-1 relative">
                <EventDetailMap
                    selectedEvent={event}
                    allEvents={allEvents}
                    userLat={userState?.lat ?? null}
                    userLon={userState?.lon ?? null}
                    onSelectEvent={(e) => router.push(`/event/${e.id}`)}
                />
            </div>
        </div>
    )
}
