'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import RecommendationCard from '@/components/RecommendationCard'
import { Plus, RefreshCcw, Calendar, SlidersHorizontal, MapPin, User, Map } from 'lucide-react'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

const MOOD_COLORS = {
    'Stressed': 'bg-rose-50/10 text-rose-200 border-rose-200/20',
    'Energetic': 'bg-amber-50/10 text-amber-200 border-amber-200/20',
    'Calm': 'bg-cyan-50/10 text-cyan-200 border-cyan-200/20',
    'Happy': 'bg-pink-50/10 text-pink-200 border-pink-200/20',
    'Bored': 'bg-teal-50/10 text-teal-200 border-teal-200/20',
    'Romantic': 'bg-slate-50/10 text-fuchsia-200 border-fuchsia-200/20',
    'Tired': 'bg-indigo-50/10 text-indigo-200 border-indigo-200/20',
    'Anxious': 'bg-emerald-50/10 text-emerald-200 border-emerald-200/20',
}

export default function DashboardPage() {
    const router = useRouter()
    const [userId, setUserId] = useState('demo-user')
    const [displayName, setDisplayName] = useState('')
    const [activeTab, setActiveTab] = useState('recommendations') // 'recommendations' | 'pinned'
    const [recommendations, setRecommendations] = useState([])
    const [pinned, setPinned] = useState([])
    const [userState, setUserState] = useState(null)
    const [loading, setLoading] = useState(true)
    const [refreshing, setRefreshing] = useState(false)
    const [localOnly, setLocalOnly] = useState(false)
    const [pinningId, setPinningId] = useState(null)
    const [error, setError] = useState(null)
    const [lastUpdated, setLastUpdated] = useState(null)

    useEffect(() => {
        const storedId   = localStorage.getItem('vs_user_id')      || 'demo-user'
        const storedName = localStorage.getItem('vs_display_name') || storedId
        setUserId(storedId)
        setDisplayName(storedName)
    }, [])

    // Resolve city from lat/lon via Nominatim, then persist to backend
    const resolveAndPersistCity = useCallback(async (uid, lat, lon, existingMoods) => {
        try {
            const geo = await fetch(
                `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=10`
            )
            if (!geo.ok) return null
            const geoData = await geo.json()
            const a = geoData.address || {}
            const city = a.city || a.town || a.municipality || a.city_district
                || a.county || a.state_district || a.suburb || a.village || null
            if (!city) return null
            // Persist city to both profile and state
            await Promise.all([
                fetch(`${API_URL}/api/profile`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ user_id: uid, city, phone: null, preferences: {}, notifications_enabled: true }),
                }),
                fetch(`${API_URL}/api/mood`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ user_id: uid, moods: existingMoods || ['Calm'], lat, lon, city }),
                }),
            ])
            return city
        } catch (_) { return null }
    }, [])

    const fetchData = useCallback(async (isManual = false, overrideLocalOnly = null) => {
        const uid = localStorage.getItem('vs_user_id') || 'demo-user'
        const useLocalOnly = overrideLocalOnly !== null ? overrideLocalOnly : localOnly
        if (isManual) setRefreshing(true)
        try {
            // 1. Fetch recommendations
            const recsRes = await fetch(`${API_URL}/api/recommendations?user_id=${encodeURIComponent(uid)}&local_only=${useLocalOnly}`)
            if (!recsRes.ok) throw new Error('Failed to fetch recommendations')
            const recsData = await recsRes.json()
            setRecommendations(recsData.recommendations || [])

            // 2. Fetch user state (moods + lat/lon) AND profile (city from Postgres)
            const [stateRes, profileRes] = await Promise.all([
                fetch(`${API_URL}/api/state?user_id=${encodeURIComponent(uid)}`),
                fetch(`${API_URL}/api/profile?user_id=${encodeURIComponent(uid)}`),
            ])
            if (stateRes.ok) {
                const stateData = await stateRes.json()
                // Profile city is persisted in Postgres from login — more reliable than Redis state
                let city = stateData.city || null
                if (!city && profileRes.ok) {
                    const profileData = await profileRes.json()
                    city = profileData.city || null
                }

                // If city is still missing but we have lat/lon, resolve it now
                if (!city && stateData.lat && stateData.lon) {
                    city = await resolveAndPersistCity(uid, stateData.lat, stateData.lon, stateData.moods)
                }

                // If no lat/lon at all, try browser geolocation silently
                if (!city && !stateData.lat) {
                    try {
                        const pos = await new Promise((res, rej) =>
                            navigator.geolocation.getCurrentPosition(res, rej, { timeout: 5000 })
                        )
                        city = await resolveAndPersistCity(uid, pos.coords.latitude, pos.coords.longitude, stateData.moods)
                        if (city) {
                            stateData.lat = pos.coords.latitude
                            stateData.lon = pos.coords.longitude
                        }
                    } catch (_) { }
                }

                setUserState({ ...stateData, city })
            }

            // 3. Fetch pinned
            const pinnedRes = await fetch(`${API_URL}/api/plan?user_id=${encodeURIComponent(uid)}`)
            if (pinnedRes.ok) {
                const pinnedData = await pinnedRes.json()
                setPinned(pinnedData.pinned || [])
            }

            setLastUpdated(new Date().toLocaleTimeString())
            setError(null)
        } catch (err) {
            console.error('Data fetch error:', err)
            setError('Is the backend running? Checking for new experiences...')
        } finally {
            setLoading(false)
            setRefreshing(false)
        }
    }, [])

    // Keep sessionStorage in sync for the event detail page
    useEffect(() => {
        try {
            if (recommendations.length) sessionStorage.setItem('vs_recommendations', JSON.stringify(recommendations))
            if (userState)            sessionStorage.setItem('vs_user_state', JSON.stringify(userState))
            if (pinned.length)        sessionStorage.setItem('vs_pinned', JSON.stringify(pinned))
        } catch(_) {}
    }, [recommendations, userState, pinned])

    useEffect(() => {
        fetchData()
        const interval = setInterval(() => fetchData(), 15 * 60 * 1000) // Auto-refresh every 15 min
        return () => clearInterval(interval)
    }, [fetchData, localOnly])

    const handlePin = async (event) => {
        const uid = localStorage.getItem('vs_user_id') || 'demo-user'
        const evId = event.id
        setPinningId(evId)
        try {
            const res = await fetch(`${API_URL}/api/plan`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: uid, event }),
            })
            if (res.ok) {
                // Optimistically add to pinned list
                setPinned(prev => [
                    { event_id: evId, category: event.category, name: event.name, vibe: event.vibe, payload: event, pinned_at: new Date().toISOString(), is_pinned: true },
                    ...prev.filter(p => p.event_id !== evId),
                ])
            }
        } catch (err) {
            console.error('Pinning failed:', err)
        } finally {
            setPinningId(null)
        }
    }

    const handleUnpin = async (eventId) => {
        const uid = localStorage.getItem('vs_user_id') || 'demo-user'
        setPinningId(eventId)
        try {
            await fetch(`${API_URL}/api/plan?user_id=${encodeURIComponent(uid)}&event_id=${encodeURIComponent(eventId)}`, {
                method: 'DELETE',
            })
            setPinned(prev => prev.filter(p => p.event_id !== eventId))
        } catch (err) {
            console.error('Unpin failed:', err)
        } finally {
            setPinningId(null)
        }
    }

    return (
        <div className="max-w-6xl mx-auto px-4 py-8">
            {/* Top Utility Bar */}
            <div className="mb-8 flex items-center justify-between">
                <div className="flex items-center gap-6">
                    <div className="flex items-center gap-2.5 group cursor-default">
                        <div className="w-9 h-9 rounded-xl bg-white/5 flex items-center justify-center border border-white/10 group-hover:border-indigo-500/30 transition-all duration-300">
                            <MapPin className="w-4 h-4 text-slate-400 group-hover:text-indigo-400 transition-colors" />
                        </div>
                        <div className="flex flex-col">
                            <span className="text-[9px] font-black text-slate-500 uppercase tracking-[0.2em]">Location</span>
                            <span className="text-xs font-semibold text-slate-300">
                                {userState?.city
                                    ? <span className="text-indigo-300 font-bold">{userState.city}</span>
                                    : <span className="text-slate-500 italic">Unknown city</span>
                                }
                                {userState?.lat && userState?.lon && (
                                    <span className="text-xs font-thin text-slate-500 ml-1.5">
                                        {`${userState.lat.toFixed(2)}, ${userState.lon.toFixed(2)}`}
                                    </span>
                                )}
                                {!userState?.city && !userState?.lat && (
                                    <span className="text-xs font-thin text-slate-500 ml-1">Locating...</span>
                                )}
                            </span>
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-3">
                    <button
                        onClick={() => { localStorage.removeItem('vs_user_id'); localStorage.removeItem('vs_display_name'); router.push('/') }}
                        className="hidden sm:flex items-center gap-1.5 text-[10px] font-bold text-slate-600 hover:text-rose-400 transition-colors uppercase tracking-widest"
                        title="Switch user"
                    >
                        <span>Exit</span>
                        <span className="opacity-40">/</span>
                    </button>
                    <button
                        onClick={() => router.push('/trips')}
                        className="h-10 px-3 rounded-xl bg-white/5 flex items-center gap-2 border border-white/10 hover:border-purple-500/30 hover:bg-white/10 transition-all group"
                        title="My Trip Plans"
                    >
                        <Map className="w-4 h-4 text-slate-400 group-hover:text-purple-400 transition-colors" />
                        <span className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-500 group-hover:text-purple-400 transition-colors">My Trips</span>
                    </button>
                    <button
                        onClick={() => router.push('/profile')}
                        className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center border border-white/10 hover:border-indigo-500/30 hover:bg-white/10 transition-all group"
                        title="Your Profile"
                    >
                        <User className="w-4 h-4 text-slate-400 group-hover:text-white transition-colors" />
                    </button>
                    <button
                        onClick={() => fetchData(true)}
                        className={`w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center border border-white/10 hover:border-indigo-500/30 hover:bg-white/10 transition-all group ${refreshing ? 'opacity-70 pointer-events-none' : ''}`}
                        title="Sync Data"
                    >
                        <RefreshCcw className={`w-4 h-4 text-slate-400 group-hover:text-white transition-colors ${refreshing ? 'animate-spin' : ''}`} />
                    </button>
                </div>
            </div>

            {/* Dashboard Header */}
            <div className="mb-12 flex flex-col md:flex-row md:items-end justify-between gap-8 py-4 border-b border-white/5">
                <div className="space-y-4">
                    <div className="space-y-2">
                        <h1 className="text-5xl md:text-6xl font-light text-white tracking-tighter leading-[1.1]">
                            Your <span className="font-semibold italic text-indigo-400">Personalized</span> Feed
                        </h1>
                        <p className="text-slate-500 text-lg font-medium italic opacity-80">
                            Aligning your day with your natural frequency.
                        </p>

                        <div className="flex flex-wrap items-center gap-4 py-2">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[10px] font-black text-slate-600 uppercase tracking-[0.3em]">Current Vibes</span>
                                <div className="flex flex-wrap gap-2">
                                    {userState?.moods && userState.moods.length > 0 ? (
                                        userState.moods.map((m, i) => (
                                            <span key={i} className={`px-3 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider border ring-1 ring-inset ring-white/5 shadow-inner transition-transform hover:-translate-y-0.5 active:translate-y-0 cursor-default ${MOOD_COLORS[m] || 'bg-white/5 border-white/10 text-slate-400'}`}>
                                                {m}
                                            </span>
                                        ))
                                    ) : (
                                        <span className="text-xs text-slate-700 italic font-medium">Listening for your signal...</span>
                                    )}
                                </div>
                            </div>

                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-6 pb-2">
                    <button
                        onClick={() => router.push('/schedule')}
                        className="group flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.25em] text-slate-500 hover:text-white transition-all"
                    >
                        <Calendar className="w-4 h-4 group-hover:text-indigo-400 text-slate-600 transition-colors" />
                        Availability
                    </button>
                    <button
                        onClick={() => router.push('/mood')}
                        className="group flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.25em] text-slate-500 hover:text-white transition-all"
                    >
                        <SlidersHorizontal className="w-4 h-4 group-hover:text-indigo-400 text-slate-600 transition-colors" />
                        Mood
                    </button>
                    <button
                        onClick={() => {
                            const next = !localOnly
                            setLocalOnly(next)
                            fetchData(true, next)
                        }}
                        className={`flex items-center gap-2 px-3 h-8 rounded-xl border text-[10px] font-black uppercase tracking-[0.2em] transition-all duration-300
                            ${ localOnly
                                ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-300 shadow-[0_0_12px_rgba(99,102,241,0.3)]'
                                : 'bg-white/5 border-white/10 text-slate-500 hover:border-white/20 hover:text-slate-300'
                            }`}
                        title={localOnly ? 'Showing local events only — click to show all' : 'Click to show only nearby events'}
                    >
                        <MapPin className={`w-3 h-3 ${localOnly ? 'text-indigo-400' : 'text-slate-600'}`} />
                        {localOnly ? 'Local Only' : 'Nearby'}
                    </button>
                </div>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-white/5 mb-8">
                <button
                    onClick={() => setActiveTab('recommendations')}
                    className={`px-8 py-4 text-sm font-bold tracking-widest uppercase transition-all relative
                        ${activeTab === 'recommendations' ? 'text-white' : 'text-slate-500 hover:text-slate-300'}`}
                >
                    Recommendations
                    {recommendations.length > 0 && (
                        <span className="ml-2 px-1.5 py-0.5 rounded-md bg-indigo-500 text-[10px] text-white">
                            {recommendations.length}
                        </span>
                    )}
                    {activeTab === 'recommendations' && (
                        <div className="absolute bottom-0 left-0 right-0 h-1 bg-gradient-to-r from-indigo-500 to-purple-600" />
                    )}
                </button>
                <button
                    onClick={() => setActiveTab('pinned')}
                    className={`px-8 py-4 text-sm font-bold tracking-widest uppercase transition-all relative
                        ${activeTab === 'pinned' ? 'text-white' : 'text-slate-500 hover:text-slate-300'}`}
                >
                    Pinned Events
                    {pinned.length > 0 && (
                        <span className="ml-2 px-1.5 py-0.5 rounded-md bg-white/10 text-[10px] text-slate-400">
                            {pinned.length}
                        </span>
                    )}
                    {activeTab === 'pinned' && (
                        <div className="absolute bottom-0 left-0 right-0 h-1 bg-gradient-to-r from-indigo-500 to-purple-600" />
                    )}
                </button>
            </div>

            {/* Content Area */}
            {loading && recommendations.length === 0 ? (
                <div className="py-20 flex flex-col items-center justify-center space-y-4">
                    <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
                    <p className="text-slate-500 animate-pulse font-medium">Brewing your custom escapes...</p>
                </div>
            ) : error && recommendations.length === 0 ? (
                <div className="py-20 text-center space-y-6 glass rounded-3xl p-12 border border-red-500/10">
                    <div className="text-5xl">📡</div>
                    <div className="space-y-2">
                        <h3 className="text-xl font-bold text-white tracking-tight">No signals found yet</h3>
                        <p className="text-slate-400 max-w-sm mx-auto text-sm leading-relaxed">{error}</p>
                    </div>
                    <button
                        onClick={() => fetchData(true)}
                        disabled={refreshing}
                        className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-indigo-500/15 border border-indigo-500/30
                                   text-indigo-300 text-sm font-bold tracking-wider uppercase hover:bg-indigo-500/25 hover:text-white
                                   transition-all duration-200 disabled:opacity-50 disabled:pointer-events-none"
                    >
                        <RefreshCcw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                        {refreshing ? 'Retrying…' : 'Try Again'}
                    </button>
                </div>
            ) : activeTab === 'recommendations' ? (
                <div className="space-y-8">
                    {recommendations.length === 0 ? (
                        <div className="py-20 text-center glass rounded-3xl border-white/5 space-y-4">
                            <p className="text-slate-500 font-medium">Our engine is still processing data peaks.<br />Check back in a few seconds!</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            {recommendations.map((rec, index) => {
                                const isPinned = pinned.some(p => p.event_id === rec.id)
                                return (
                                    <RecommendationCard
                                        key={rec.id}
                                        rank={index + 1}
                                        rec={rec}
                                        isPinned={isPinned}
                                        pinning={pinningId === rec.id}
                                        onPin={() => isPinned ? handleUnpin(rec.id) : handlePin(rec)}
                                        onDetails={() => router.push(`/event/${rec.id}`)}
                                    />
                                )
                            })}
                        </div>
                    )}
                </div>
            ) : (
                <div className="space-y-6">
                    {pinned.length === 0 ? (
                        <div className="py-20 text-center glass rounded-3xl border-white/5 space-y-4 opacity-50">
                            <Plus className="w-12 h-12 text-slate-700 mx-auto" />
                            <p className="text-slate-500">Your planned escapes will appear here.</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            {pinned.map((item) => (
                                <div key={item.event_id}>
                                    <RecommendationCard
                                        rec={item.payload}
                                        isPinned={true}
                                        pinning={pinningId === item.event_id}
                                        onPin={() => handleUnpin(item.event_id)}
                                        onDetails={() => router.push(`/event/${item.event_id}`)}
                                        showPinBadge={false}
                                    />
                                    <button
                                        onClick={(e) => { e.stopPropagation(); router.push(`/trips/new?event_id=${item.event_id}&event_name=${encodeURIComponent(item.name || item.payload?.name || '')}`) }}
                                        className="mt-2 w-full flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-300 text-[10px] font-black uppercase tracking-widest hover:bg-purple-500/20 hover:text-white transition-all"
                                    >
                                        <Map className="w-3 h-3" /> Plan This Trip
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}


        </div>
    )
}
