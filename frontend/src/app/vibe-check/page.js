'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Circle, Heart, Save, Sparkles, X } from 'lucide-react'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

const MOODS = [
    { id: 'Stressed', emoji: '😓', label: 'Stressed', subtitle: 'Need to decompress', gradient: 'from-rose-600 via-red-500 to-orange-400', border: 'border-red-400', glow: 'shadow-red-500/50' },
    { id: 'Energetic', emoji: '⚡', label: 'Energetic', subtitle: 'Ready to move!', gradient: 'from-amber-400 via-yellow-400 to-lime-400', border: 'border-yellow-400', glow: 'shadow-yellow-400/50' },
    { id: 'Calm', emoji: '🌊', label: 'Calm', subtitle: 'Flowing with the moment', gradient: 'from-cyan-500 via-blue-500 to-indigo-500', border: 'border-cyan-400', glow: 'shadow-blue-500/50' },
    { id: 'Happy', emoji: '✨', label: 'Happy', subtitle: 'Life is good!', gradient: 'from-pink-400 via-fuchsia-400 to-purple-500', border: 'border-pink-400', glow: 'shadow-pink-400/50' },
    { id: 'Bored', emoji: '🎲', label: 'Bored', subtitle: 'Craving something new', gradient: 'from-teal-400 via-emerald-400 to-green-500', border: 'border-emerald-400', glow: 'shadow-emerald-400/50' },
    { id: 'Romantic', emoji: '🌹', label: 'Romantic', subtitle: 'In the mood for magic', gradient: 'from-rose-400 via-pink-500 to-fuchsia-500', border: 'border-pink-500', glow: 'shadow-pink-500/50' },
    { id: 'Tired', emoji: '🌙', label: 'Tired', subtitle: 'Low-key only', gradient: 'from-slate-500 via-indigo-500 to-violet-600', border: 'border-indigo-400', glow: 'shadow-indigo-500/50' },
    { id: 'Anxious', emoji: '🍃', label: 'Anxious', subtitle: 'Seeking grounding', gradient: 'from-green-400 via-teal-500 to-cyan-500', border: 'border-teal-400', glow: 'shadow-teal-500/50' },
]

const MIN_MOODS = 3

export default function MoodCheckPage() {
    const router = useRouter()
    const [userId, setUserId] = useState('demo-user')
    const [selected, setSelected] = useState(new Set())
    const [loading, setLoading] = useState(false)
    const [savingDefaults, setSavingDefaults] = useState(false)
    const [done, setDone] = useState(false)

    // ── Hydration ───────────────────────────────────────────────────────────
    useEffect(() => {
        const uid = localStorage.getItem('vs_user_id') || 'demo-user'
        setUserId(uid)

        async function loadCurrentMoods() {
            try {
                // 1. Try current active state first
                const res = await fetch(`${API_URL}/api/state?user_id=${encodeURIComponent(uid)}`)
                if (res.ok) {
                    const data = await res.json()
                    if (data.moods && data.moods.length > 0) {
                        setSelected(new Set(data.moods))
                        return
                    }
                }
            } catch (e) { console.warn('State hydration failed:', e) }

            // 2. Fall back to saved default/liked moods from profile
            try {
                const profRes = await fetch(`${API_URL}/api/profile?user_id=${encodeURIComponent(uid)}`)
                if (profRes.ok) {
                    const profData = await profRes.json()
                    if (profData.liked_moods && profData.liked_moods.length > 0) {
                        setSelected(new Set(profData.liked_moods))
                    }
                }
            } catch (e) { console.warn('Profile hydration failed:', e) }
        }
        loadCurrentMoods()
    }, [])

    function toggle(moodId) {
        if (loading || done) return
        setSelected((prev) => {
            const next = new Set(prev)
            next.has(moodId) ? next.delete(moodId) : next.add(moodId)
            return next
        })
    }

    async function handleSaveDefaults() {
        if (selected.size < 1) return
        setSavingDefaults(true)
        try {
            await fetch(`${API_URL}/api/profile`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: userId, liked_moods: [...selected] }),
            })
            // Subtle feedback would be good, but staying minimal
        } catch (e) { console.error(e) }
        setSavingDefaults(false)
    }

    async function handleSubmit() {
        if (selected.size < MIN_MOODS || loading || done) return
        setLoading(true)

        const moods = [...selected]
        let lat = null
        let lon = null
        let city = null

        // Try to get geolocation
        try {
            const pos = await new Promise((resolve, reject) => {
                navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000 })
            })
            lat = pos.coords.latitude
            lon = pos.coords.longitude

            // Reverse Geocode
            try {
                const geoRes = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=10`)
                if (geoRes.ok) {
                    const geoData = await geoRes.json()
                    city = geoData.address.city || geoData.address.town || geoData.address.suburb || geoData.address.village || null
                }
            } catch (e) { console.warn('Reverse geocode failed:', e) }

        } catch (err) {
            console.warn('Geolocation failed or denied:', err)
        }

        try {
            await fetch(`${API_URL}/api/mood`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: userId, moods, lat, lon, city }),
            })
            setDone(true)
            setTimeout(() => router.push('/dashboard'), 1200)
        } catch (err) {
            console.error('Mood update failed:', err)
            alert('Vibe sync failed! Your recommendations might be generic. Please try again.')
            setLoading(false)
        }
    }

    const ready = selected.size >= MIN_MOODS

    return (
        <div className="min-h-screen bg-[#0f0f1a] text-slate-100 flex flex-col">
            {/* Sticky Action Bar */}
            <div className="sticky top-0 z-50 w-full bg-[#0f0f1a]/80 backdrop-blur-xl border-b border-white/5 py-4 px-6">
                <div className="max-w-5xl mx-auto flex items-center justify-between">
                    <div className="flex items-center gap-6">
                        <div className="flex flex-col">
                            <span className="text-[10px] font-black text-indigo-400 uppercase tracking-[0.3em]">Vibe Status</span>
                            <div className="flex gap-2 mt-1.5">
                                {[...Array(MIN_MOODS)].map((_, i) => (
                                    <div
                                        key={i}
                                        className={`w-1.5 h-1.5 rounded-full transition-all duration-700 ${i < selected.size
                                            ? 'bg-indigo-500 scale-125 shadow-[0_0_8px_rgba(99,102,241,0.6)]'
                                            : 'bg-white/10'
                                            }`}
                                    />
                                ))}
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-4">
                        {!done && (
                            <button
                                onClick={handleSaveDefaults}
                                disabled={selected.size === 0 || savingDefaults}
                                className="px-4 py-2 text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 hover:text-indigo-400 transition-colors flex items-center gap-2 border border-white/5 rounded-xl hover:bg-white/5"
                            >
                                <Heart className={`w-3 h-3 ${selected.size > 0 ? 'fill-current text-indigo-400' : ''}`} />
                                {savingDefaults ? 'SAVING...' : 'Set Default'}
                            </button>
                        )}
                        <button
                            onClick={handleSubmit}
                            disabled={!ready || loading || done}
                            className={`px-8 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-all duration-500
                            ${ready && !done
                                    ? 'bg-white text-black hover:scale-[1.05] active:scale-95 shadow-xl'
                                    : 'bg-white/5 text-slate-600 border border-white/5'
                                }`}
                        >
                            {loading ? 'SYNCING...' : done ? 'LOCKED ✓' : ready ? 'FIND ESCAPES 🚀' : `PICK ${MIN_MOODS} VIBES`}
                        </button>
                    </div>
                </div>
            </div>

            <div className="flex-1 flex flex-col items-center px-4 py-8 max-w-5xl mx-auto w-full">
                {/* Compact Hero */}
                <div className="text-center mb-10 space-y-3 max-w-xl">
                    <h1 className="text-3xl md:text-4xl font-extralight tracking-tighter text-white">
                        How are you <span className="italic font-serif">feeling</span>?
                    </h1>
                    <p className="text-slate-500 text-xs tracking-wide font-light">
                        Blend your current moods into a personalized escape mix.
                    </p>
                </div>

                {/* Compact Mood grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full px-2">
                    {MOODS.map((mood) => {
                        const isSelected = selected.has(mood.id)
                        return (
                            <button
                                key={mood.id}
                                onClick={() => toggle(mood.id)}
                                disabled={loading || done}
                                className={`group relative flex flex-col items-center justify-center gap-3 p-6 rounded-[1.5rem]
                              border transition-all duration-500 cursor-pointer select-none
                              ${isSelected
                                        ? `bg-white/[0.04] border-indigo-500/40 shadow-2xl`
                                        : 'bg-white/[0.01] border-white/5 hover:border-white/10 hover:bg-white/[0.02]'
                                    }`}
                            >
                                <span className={`text-3xl transition-transform duration-500 ${isSelected ? 'scale-110' : 'grayscale opacity-40 group-hover:grayscale-0 group-hover:opacity-100'}`}>
                                    {mood.emoji}
                                </span>
                                <div className="text-center">
                                    <p className={`text-[10px] uppercase tracking-[0.2em] font-bold ${isSelected ? 'text-indigo-400' : 'text-slate-600 group-hover:text-slate-400'}`}>
                                        {mood.label}
                                    </p>
                                </div>
                            </button>
                        )
                    })}
                </div>

                {done && (
                    <div className="mt-12 flex flex-col items-center gap-3 animate-pulse">
                        <div className="w-12 h-12 rounded-full bg-indigo-500/20 flex items-center justify-center border border-indigo-500/30">
                            <Sparkles className="w-6 h-6 text-indigo-400" />
                        </div>
                        <p className="text-[10px] font-black text-indigo-400 tracking-[0.4em] uppercase">
                            Redirecting to your feed
                        </p>
                    </div>
                )}
            </div>
        </div>
    )
}
