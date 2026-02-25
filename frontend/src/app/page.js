'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, MapPin, Loader2, Sparkles, Zap } from 'lucide-react'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

function slugify(name) {
    return name.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '').slice(0, 32) || 'user'
}

const PARTICLES = Array.from({ length: 18 }, (_, i) => ({
    id: i,
    x: (i * 17 + 7) % 100,
    y: (i * 23 + 11) % 100,
    size: (i % 3) + 1,
    delay: i % 5,
    duration: 8 + (i % 7),
}))

export default function LoginPage() {
    const router = useRouter()
    const inputRef = useRef(null)

    const [name, setName] = useState('')
    const [step, setStep] = useState('name')
    const [locationStatus, setLocationStatus] = useState('idle')
    const [cityName, setCityName] = useState(null)
    const [error, setError] = useState('')
    const [focused, setFocused] = useState(false)

    useEffect(() => {
        const stored = localStorage.getItem('vs_user_id')
        if (stored) {
            checkAndRedirect(stored)
        } else {
            setTimeout(() => inputRef.current?.focus(), 400)
        }
    }, [])

    async function checkAndRedirect(userId) {
        // Only trust liked_moods from the profile — these are explicitly user-set.
        // State moods alone are unreliable (API returns ["Calm"] as default fallback).
        try {
            const profRes = await fetch(`${API_URL}/api/profile?user_id=${encodeURIComponent(userId)}`)
            if (profRes.ok) {
                const prof = await profRes.json()
                if (prof.liked_moods && prof.liked_moods.length > 0) {
                    router.replace('/dashboard')
                    return
                }
            }
        } catch (_) { }
        router.replace('/mood')
    }

    async function handleContinue(e) {
        e.preventDefault()
        const trimmed = name.trim()
        if (trimmed.length < 2) {
            setError('Please enter at least 2 characters.')
            return
        }
        setError('')

        setStep('locating')
        setLocationStatus('requesting')

        // Always geolocate first — needed for both new and returning users
        let lat = null
        let lon = null
        let city = null

        try {
            const pos = await new Promise((resolve, reject) =>
                navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000 })
            )
            lat = pos.coords.latitude
            lon = pos.coords.longitude
            setLocationStatus('granted')
            try {
                const geo = await fetch(
                    `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=10`
                )
                if (geo.ok) {
                    const geoData = await geo.json()
                    const a = geoData.address || {}
                    city = a.city || a.town || a.municipality || a.city_district
                        || a.county || a.state_district || a.suburb || a.village || null
                    setCityName(city)
                }
            } catch (_) { }
        } catch (_) {
            setLocationStatus('denied')
        }

        // Check if this display name already has an account
        try {
            const lookupRes = await fetch(`${API_URL}/api/lookup?display_name=${encodeURIComponent(trimmed)}`)
            if (lookupRes.ok) {
                const lookup = await lookupRes.json()
                if (lookup.found) {
                    // Restore existing session — always refresh location + state
                    localStorage.setItem('vs_user_id', lookup.user_id)
                    localStorage.setItem('vs_display_name', lookup.display_name)
                    setStep('checking')
                    // Always update profile (persists city if we have it, keeps existing if we don't)
                    try {
                        await fetch(`${API_URL}/api/profile`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                user_id: lookup.user_id,
                                display_name: lookup.display_name,
                                city: city || null,
                                phone: null,
                                preferences: {},
                                notifications_enabled: true,
                            }),
                        })
                    } catch (_) { }
                    // Always refresh state with current moods + location (lat/lon/city may be null if denied)
                    try {
                        const profRes = await fetch(`${API_URL}/api/profile?user_id=${encodeURIComponent(lookup.user_id)}`)
                        const profData = profRes.ok ? await profRes.json() : {}
                        const existingMoods = profData.liked_moods?.length ? profData.liked_moods : ['Calm', 'Happy', 'Anxious']
                        await fetch(`${API_URL}/api/mood`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ user_id: lookup.user_id, moods: existingMoods, lat, lon, city }),
                        })
                    } catch (_) { }
                    await checkAndRedirect(lookup.user_id)
                    return
                }
            }
        } catch (_) { }

        const userId = slugify(trimmed)
        localStorage.setItem('vs_user_id', userId)
        localStorage.setItem('vs_display_name', trimmed)

        setStep('checking')

        try {
            await fetch(`${API_URL}/api/profile`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    user_id: userId,
                    liked_moods: [],
                    city: city || null,
                    phone: null,
                    preferences: { display_name: trimmed },
                    notifications_enabled: true,
                }),
            })
        } catch (_) { }

        // Always seed default moods so the recommendation engine starts working immediately.
        // The user will refine these on the mood page.
        const DEFAULT_MOODS = ['Calm', 'Happy', 'Anxious']
        try {
            await fetch(`${API_URL}/api/mood`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: userId, moods: DEFAULT_MOODS, lat, lon, city }),
            })
        } catch (_) { }

        setStep('done')
        await checkAndRedirect(userId)
    }

    const canSubmit = name.trim().length >= 2 && step === 'name'

    return (
        <div className="min-h-screen bg-[#0a0a14] flex flex-col items-center justify-center relative overflow-hidden px-4">

            {/* Ambient background */}
            <div className="absolute inset-0 pointer-events-none">
                <div className="absolute top-[-20%] left-[-10%] w-[600px] h-[600px] rounded-full bg-indigo-900/20 blur-[120px]" />
                <div className="absolute bottom-[-20%] right-[-10%] w-[500px] h-[500px] rounded-full bg-purple-900/15 blur-[120px]" />
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] rounded-full bg-indigo-950/30 blur-[160px]" />
                {PARTICLES.map((p) => (
                    <div
                        key={p.id}
                        className="absolute rounded-full bg-indigo-400/20"
                        style={{
                            left: `${p.x}%`,
                            top: `${p.y}%`,
                            width: `${p.size + 1}px`,
                            height: `${p.size + 1}px`,
                            animation: `loginFloat ${p.duration}s ${p.delay}s ease-in-out infinite alternate`,
                        }}
                    />
                ))}
                <div
                    className="absolute inset-0 opacity-[0.025]"
                    style={{
                        backgroundImage: `linear-gradient(rgba(99,102,241,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(99,102,241,0.5) 1px, transparent 1px)`,
                        backgroundSize: '60px 60px',
                    }}
                />
            </div>

            {/* Card */}
            <div className="relative z-10 w-full max-w-md">

                {/* Brand */}
                <div className="text-center mb-12 space-y-3">
                    <div className="inline-flex items-center justify-center w-16 h-16 rounded-[1.5rem] bg-gradient-to-br from-indigo-500/20 to-purple-500/20 border border-indigo-500/20 backdrop-blur-sm mb-4 shadow-2xl shadow-indigo-500/10">
                        <span className="text-3xl select-none">🌀</span>
                    </div>
                    <div>
                        <h1 className="text-4xl font-light tracking-tighter text-white">
                            Vibe<span className="font-bold text-indigo-400">Shift</span>
                        </h1>
                        <p className="text-[10px] font-black text-slate-600 uppercase tracking-[0.4em] mt-1">
                            Escape the Ordinary
                        </p>
                    </div>
                </div>

                {/* Heading */}
                <div className="text-center mb-10 space-y-2">
                    <h2 className="text-2xl md:text-3xl font-light text-white tracking-tight">
                        Who&apos;s{' '}
                        <span className="italic font-serif text-indigo-300">tuning in</span>
                        {' '}today?
                    </h2>
                    <p className="text-slate-500 text-sm leading-relaxed">
                        Your personal escape engine. No passwords&nbsp;— just your name.
                    </p>
                </div>

                {/* Form card */}
                <div className="bg-white/[0.03] border border-white/[0.07] rounded-[2rem] p-8 backdrop-blur-xl shadow-2xl shadow-black/40">

                    {step === 'name' && (
                        <form onSubmit={handleContinue} className="space-y-6">
                            <div className="space-y-2">
                                <label className="text-[10px] font-black text-slate-500 uppercase tracking-[0.3em]">
                                    Your Name
                                </label>
                                <div className={`relative flex items-center rounded-xl border transition-all duration-300 ${focused
                                    ? 'border-indigo-500/60 bg-indigo-500/5 shadow-[0_0_0_3px_rgba(99,102,241,0.1)]'
                                    : 'border-white/10 bg-white/[0.03]'
                                    }`}>
                                    <span className="pl-4 text-slate-500">
                                        <Sparkles className="w-4 h-4" />
                                    </span>
                                    <input
                                        ref={inputRef}
                                        type="text"
                                        value={name}
                                        onChange={(e) => { setName(e.target.value); setError('') }}
                                        onFocus={() => setFocused(true)}
                                        onBlur={() => setFocused(false)}
                                        placeholder="e.g. Alex, Jordan, Tanmay"
                                        maxLength={40}
                                        autoComplete="given-name"
                                        className="flex-1 bg-transparent px-3 py-4 text-white placeholder-slate-600 text-sm font-medium outline-none"
                                    />
                                </div>
                                {error && (
                                    <p className="text-rose-400 text-[11px] font-semibold tracking-wide pl-1">{error}</p>
                                )}
                                <p className="text-[10px] text-slate-600 pl-1">
                                    This becomes your unique profile ID — no sign-up needed.
                                </p>
                            </div>

                            <div className="flex items-start gap-3 px-4 py-3 rounded-xl bg-indigo-500/5 border border-indigo-500/10">
                                <MapPin className="w-4 h-4 text-indigo-400 flex-shrink-0 mt-0.5" />
                                <p className="text-[11px] text-slate-400 leading-relaxed">
                                    We&apos;ll ask for your location to find events nearby. You can allow or skip&nbsp;— recommendations still work either way.
                                </p>
                            </div>

                            <button
                                type="submit"
                                disabled={!canSubmit}
                                className={`w-full flex items-center justify-center gap-3 py-4 rounded-xl font-bold text-sm tracking-wide transition-all duration-500
                                    ${canSubmit
                                        ? 'bg-gradient-to-r from-indigo-500 to-purple-600 text-white shadow-xl shadow-indigo-500/25 hover:from-indigo-400 hover:to-purple-500 hover:scale-[1.02] active:scale-95'
                                        : 'bg-white/5 text-slate-600 border border-white/5 cursor-not-allowed'
                                    }`}
                            >
                                Enter My Frequency
                                <ArrowRight className="w-4 h-4" />
                            </button>
                        </form>
                    )}

                    {(step === 'locating' || step === 'checking' || step === 'done') && (
                        <div className="py-6 flex flex-col items-center gap-4">
                            <div className="w-full space-y-3">
                                <StatusRow
                                    done={true}
                                    label={`Welcome, ${name.trim()}`}
                                    sublabel={`Profile ID: ${slugify(name)}`}
                                />
                                <StatusRow
                                    active={step === 'locating'}
                                    done={step === 'checking' || step === 'done'}
                                    label={
                                        locationStatus === 'granted'
                                            ? `Location locked${cityName ? ` · ${cityName}` : ''}`
                                            : locationStatus === 'denied'
                                                ? 'Location skipped · global mode'
                                                : 'Requesting location…'
                                    }
                                    icon={<MapPin className="w-3.5 h-3.5" />}
                                />
                                <StatusRow
                                    active={step === 'checking'}
                                    done={step === 'done'}
                                    label="Loading your profile…"
                                    icon={<Zap className="w-3.5 h-3.5" />}
                                />
                            </div>
                        </div>
                    )}
                </div>

                <p className="text-center text-[10px] text-slate-700 mt-6 font-medium tracking-wide">
                    Powered by Kafka · Redis · Real-time AI
                </p>
            </div>

            <style jsx>{`
                @keyframes loginFloat {
                    from { transform: translateY(0px) scale(1); opacity: 0.15; }
                    to   { transform: translateY(-22px) scale(1.4); opacity: 0.5; }
                }
            `}</style>
        </div>
    )
}

function StatusRow({ label, sublabel, active, done, icon }) {
    return (
        <div className={`flex items-center gap-3 px-4 py-3 rounded-xl border transition-all duration-500 ${done
            ? 'bg-emerald-500/5 border-emerald-500/20'
            : active
                ? 'bg-indigo-500/5 border-indigo-500/20'
                : 'bg-white/[0.02] border-white/5 opacity-40'
            }`}>
            <div className={`w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 text-[10px] ${done ? 'bg-emerald-500/20 text-emerald-400' : active ? 'bg-indigo-500/20 text-indigo-400' : 'bg-white/5 text-slate-600'}`}>
                {done
                    ? '✓'
                    : active
                        ? <Loader2 className="w-3 h-3 animate-spin" />
                        : (icon || <span className="w-2 h-2 rounded-full bg-slate-600 block" />)
                }
            </div>
            <div>
                <p className={`text-xs font-semibold ${done ? 'text-emerald-300' : active ? 'text-indigo-300' : 'text-slate-600'}`}>
                    {label}
                </p>
                {sublabel && <p className="text-[10px] text-slate-600 mt-0.5">{sublabel}</p>}
            </div>
        </div>
    )
}
