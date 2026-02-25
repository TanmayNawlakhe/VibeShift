'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Heart } from 'lucide-react'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

const MOODS = [
    { id: 'Stressed',  emoji: '😓', label: 'Stressed',  subtitle: 'Need to decompress',      gradient: 'from-rose-600 via-red-500 to-orange-400',    border: 'border-red-400',     glow: 'shadow-red-500/50' },
    { id: 'Energetic', emoji: '⚡', label: 'Energetic', subtitle: 'Ready to move!',           gradient: 'from-amber-400 via-yellow-400 to-lime-400',   border: 'border-yellow-400',  glow: 'shadow-yellow-400/50' },
    { id: 'Calm',      emoji: '🌊', label: 'Calm',      subtitle: 'Flowing with the moment',  gradient: 'from-cyan-500 via-blue-500 to-indigo-500',    border: 'border-cyan-400',    glow: 'shadow-blue-500/50' },
    { id: 'Happy',     emoji: '✨', label: 'Happy',     subtitle: 'Life is good!',             gradient: 'from-pink-400 via-fuchsia-400 to-purple-500', border: 'border-pink-400',    glow: 'shadow-pink-400/50' },
    { id: 'Bored',     emoji: '🎲', label: 'Bored',     subtitle: 'Craving something new',    gradient: 'from-teal-400 via-emerald-400 to-green-500',  border: 'border-emerald-400', glow: 'shadow-emerald-400/50' },
    { id: 'Romantic',  emoji: '🌹', label: 'Romantic',  subtitle: 'In the mood for magic',   gradient: 'from-rose-400 via-pink-500 to-fuchsia-500',   border: 'border-pink-500',    glow: 'shadow-pink-500/50' },
    { id: 'Tired',     emoji: '🌙', label: 'Tired',     subtitle: 'Low-key only',             gradient: 'from-slate-500 via-indigo-500 to-violet-600', border: 'border-indigo-400',  glow: 'shadow-indigo-500/50' },
    { id: 'Anxious',   emoji: '🍃', label: 'Anxious',   subtitle: 'Seeking grounding',        gradient: 'from-green-400 via-teal-500 to-cyan-500',     border: 'border-teal-400',    glow: 'shadow-teal-500/50' },
]

const MIN_MOODS = 3

export default function MoodPage() {
    const router = useRouter()
    const [userId, setUserId] = useState('demo-user')
    const [displayName, setDisplayName] = useState('')
    const [selected, setSelected] = useState(new Set(['Calm', 'Happy', 'Anxious']))
    const [loading, setLoading] = useState(false)
    const [savingDefaults, setSavingDefaults] = useState(false)
    const [done, setDone] = useState(false)

    // ── Bootstrap user + hydrate existing moods ──────────────────────────────
    useEffect(() => {
        const storedId   = localStorage.getItem('vs_user_id')   || 'demo-user'
        const storedName = localStorage.getItem('vs_display_name') || storedId
        setUserId(storedId)
        setDisplayName(storedName)

        async function loadCurrentMoods(uid) {
            const DEFAULT_SET = new Set(['Calm', 'Happy', 'Anxious'])

            // 1. Profile liked_moods — these are explicitly user-chosen (highest trust).
            //    Only apply if they differ from the auto-seeded defaults.
            try {
                const profRes = await fetch(`${API_URL}/api/profile?user_id=${encodeURIComponent(uid)}`)
                if (profRes.ok) {
                    const profData = await profRes.json()
                    const lm = profData.liked_moods
                    if (lm && lm.length > 0) {
                        const isDifferent = lm.length !== DEFAULT_SET.size || lm.some(m => !DEFAULT_SET.has(m))
                        if (isDifferent) {
                            setSelected(new Set(lm))
                            return
                        }
                    }
                }
            } catch (e) { console.warn('Profile hydration failed:', e) }

            // 2. Active state moods — use only if they look user-chosen (more than 1, or not just "Calm")
            try {
                const res = await fetch(`${API_URL}/api/state?user_id=${encodeURIComponent(uid)}`)
                if (res.ok) {
                    const data = await res.json()
                    const sm = data.moods
                    if (sm && sm.length > 1) {
                        const isDifferent = sm.length !== DEFAULT_SET.size || sm.some(m => !DEFAULT_SET.has(m))
                        if (isDifferent) {
                            setSelected(new Set(sm))
                        }
                    }
                }
            } catch (e) { console.warn('State hydration failed:', e) }
            // Otherwise keep the default pre-selection (Calm, Happy, Anxious)
        }

        loadCurrentMoods(storedId)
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
        if (selected.size < 1 || savingDefaults) return
        setSavingDefaults(true)
        try {
            await fetch(`${API_URL}/api/profile`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: userId, liked_moods: [...selected] }),
            })
        } catch (e) { console.error(e) }
        setSavingDefaults(false)
    }

    async function handleSubmit() {
        if (selected.size < MIN_MOODS || loading || done) return
        setLoading(true)

        const moods = [...selected]

        // Read stored location from any previous login fetch (if available in profile)
        let lat = null
        let lon = null
        let city = null

        try {
            const profRes = await fetch(`${API_URL}/api/profile?user_id=${encodeURIComponent(userId)}`)
            if (profRes.ok) {
                const prof = await profRes.json()
                city = prof.city || null
            }
        } catch (_) { }

        // Also try current state for lat/lon
        try {
            const stateRes = await fetch(`${API_URL}/api/state?user_id=${encodeURIComponent(userId)}`)
            if (stateRes.ok) {
                const stateData = await stateRes.json()
                lat  = stateData.lat  ?? null
                lon  = stateData.lon  ?? null
                city = city || stateData.city || null
            }
        } catch (_) { }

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
            setLoading(false)
        }
    }

    const ready = selected.size >= MIN_MOODS

    return (
        <div className="min-h-[calc(100vh-5rem)] flex flex-col items-center px-4 py-16 scroll-smooth">

            {/* Hero */}
            <div className="text-center mb-12 space-y-4 max-w-xl animate-fade-in">
                <p className="text-[10px] font-black text-indigo-400 uppercase tracking-[0.4em] opacity-70">Precision Escape</p>
                <h1 className="text-5xl md:text-6xl font-light tracking-tighter text-white leading-tight">
                    Refine your <span className="italic font-normal text-indigo-400">resonance.</span>
                </h1>
                <p className="text-slate-500 text-sm font-medium leading-relaxed max-w-sm mx-auto">
                    Select the moods that define your current vibe. Pick at least {MIN_MOODS} to unlock your escape.
                </p>
            </div>

            {/* Progress dots */}
            <div className="flex items-center gap-2.5 mb-12">
                {Array.from({ length: MIN_MOODS }).map((_, i) => (
                    <div
                        key={i}
                        className={`w-2.5 h-2.5 rounded-full blur-[1px] transition-all duration-700 ${
                            i < selected.size
                                ? 'bg-indigo-400 scale-110 shadow-[0_0_12px_rgba(129,140,248,0.8)]'
                                : 'bg-white/10'
                        }`}
                    />
                ))}
            </div>

            {/* Mood grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full max-w-2xl px-2">
                {MOODS.map((mood) => {
                    const isSelected = selected.has(mood.id)
                    return (
                        <button
                            key={mood.id}
                            onClick={() => toggle(mood.id)}
                            disabled={loading || done}
                            className={`group relative flex flex-col items-center justify-center gap-3 p-6 rounded-[2rem]
                              border transition-all duration-500 cursor-pointer select-none
                              ${isSelected
                                ? 'bg-white/[0.04] border-indigo-500/40 shadow-2xl'
                                : 'bg-white/[0.01] border-white/5 hover:border-white/10 hover:bg-white/[0.02]'
                              }`}
                        >
                            {isSelected && (
                                <div className="absolute inset-0 rounded-[2rem] bg-indigo-500/5 pointer-events-none" />
                            )}
                            <span className={`text-4xl transition-transform duration-500 ${isSelected ? 'scale-110' : 'grayscale opacity-40 group-hover:grayscale-0 group-hover:opacity-100'}`}>
                                {mood.emoji}
                            </span>
                            <p className={`text-[10px] uppercase tracking-[0.2em] font-bold ${isSelected ? 'text-indigo-400' : 'text-slate-600 group-hover:text-slate-400'}`}>
                                {mood.label}
                            </p>
                        </button>
                    )
                })}
            </div>

            {/* CTA */}
            <div className="mt-16 flex flex-col items-center gap-6 w-full max-w-xs">
                {!done ? (
                    <div className="flex flex-col gap-3 w-full">
                        <button
                            onClick={handleSubmit}
                            disabled={!ready || loading}
                            className={`w-full px-10 py-4 rounded-2xl font-bold text-white text-lg transition-all duration-300 shadow-xl
                              ${ready
                                ? 'bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-400 hover:to-purple-500 hover:scale-105 active:scale-95 shadow-indigo-500/30'
                                : 'bg-white/10 text-slate-500 cursor-not-allowed'
                              }`}
                        >
                            {loading ? 'Syncing…' : ready ? 'Lock Vibe & Generate 🚀' : `Pick ${MIN_MOODS - selected.size} more`}
                        </button>
                        <button
                            onClick={handleSaveDefaults}
                            disabled={selected.size === 0 || savingDefaults}
                            className="w-full py-3 rounded-2xl text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 hover:text-indigo-400 transition-colors flex items-center justify-center gap-2 border border-white/5 hover:bg-white/5"
                        >
                            <Heart className={`w-3 h-3 ${selected.size > 0 ? 'fill-current text-indigo-400' : ''}`} />
                            {savingDefaults ? 'Saving…' : 'Set as Personal Default'}
                        </button>
                    </div>
                ) : (
                    <div className="text-center space-y-4 animate-fade-up">
                        <div className="text-4xl flex justify-center gap-2">
                            {[...selected].slice(0, 4).map(id => MOODS.find(m => m.id === id)?.emoji).filter(Boolean).map((em, i) => (
                                <span key={i} className="animate-bounce" style={{ animationDelay: `${i * 0.1}s` }}>{em}</span>
                            ))}
                        </div>
                        <p className="text-[10px] font-black text-indigo-400 tracking-[0.4em] uppercase">
                            Resonance Synchronized
                        </p>
                        <p className="text-slate-600 text-xs">Redirecting to your feed…</p>
                    </div>
                )}
            </div>
        </div>
    )
}
