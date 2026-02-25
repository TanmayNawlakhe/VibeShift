'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { User, Phone, MapPin, Bell, Save, ArrowLeft, ShieldCheck, Heart } from 'lucide-react'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

export default function ProfilePage() {
    const router = useRouter()
    const [userId, setUserId] = useState('demo-user')
    const [profile, setProfile] = useState(null)
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [saved, setSaved] = useState(false)
    const [locating, setLocating] = useState(false)
    const [error, setError] = useState(null)

    useEffect(() => {
        const uid = localStorage.getItem('vs_user_id') || 'demo-user'
        setUserId(uid)
        async function fetchProfile() {
            try {
                const res = await fetch(`${API_URL}/api/profile?user_id=${encodeURIComponent(uid)}`)
                if (!res.ok) throw new Error('Failed to load profile')
                const data = await res.json()
                setProfile(data)
            } catch (err) {
                setError(err.message)
            } finally {
                setLoading(false)
            }
        }
        fetchProfile()
    }, [])

    const detectLocation = async () => {
        setLocating(true)
        try {
            const pos = await new Promise((resolve, reject) =>
                navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000 })
            )
            const { latitude: lat, longitude: lon } = pos.coords
            const geo = await fetch(
                `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=10`
            )
            if (geo.ok) {
                const geoData = await geo.json()
                const a = geoData.address || {}
                const city = a.city || a.town || a.municipality || a.city_district
                    || a.county || a.state_district || a.suburb || a.village || ''
                setProfile(p => ({ ...p, city }))
            }
        } catch (_) {
            // silently fail — user can type manually
        } finally {
            setLocating(false)
        }
    }

    const handleSave = async (e) => {
        e.preventDefault()
        setSaving(true)
        try {
            const res = await fetch(`${API_URL}/api/profile`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...profile, user_id: userId }),
            })
            if (!res.ok) throw new Error('Save failed')
            setSaved(true)
            setTimeout(() => setSaved(false), 2500)
        } catch (err) {
            alert(err.message)
        } finally {
            setSaving(false)
        }
    }

    if (loading) return (
        <div className="min-h-screen flex items-center justify-center">
            <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
        </div>
    )

    return (
        <div className="max-w-4xl mx-auto px-4 py-12">
            {/* Header */}
            <div className="mb-12 flex items-center justify-between">
                <button
                    onClick={() => router.push('/dashboard')}
                    className="flex items-center gap-2 text-slate-500 hover:text-white transition-colors group"
                >
                    <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
                    <span className="text-sm font-bold uppercase tracking-widest">Back to Feed</span>
                </button>
                <div className="flex items-center gap-2 text-emerald-400 bg-emerald-400/10 px-3 py-1 rounded-full border border-emerald-400/20">
                    <ShieldCheck className="w-4 h-4" />
                    <span className="text-[10px] font-black uppercase tracking-widest">Verified Account</span>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                {/* Left Col: Summary */}
                <div className="md:col-span-1 space-y-6">
                    <div className="glass rounded-3xl p-8 border-white/5 text-center space-y-4">
                        <div className="w-24 h-24 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 mx-auto flex items-center justify-center shadow-2xl shadow-indigo-500/20">
                            <User className="text-white w-10 h-10" />
                        </div>
                        <div>
                            <h2 className="text-2xl font-black text-white">{localStorage.getItem('vs_display_name') || profile?.user_id || 'Traveler'}</h2>
                            <p className="text-slate-500 text-xs font-mono mt-0.5 opacity-50">{profile?.user_id}</p>
                            <p className="text-slate-500 text-sm font-medium">Member since Feb 2026</p>
                        </div>
                    </div>

                    <div className="glass rounded-3xl p-6 border-white/5 space-y-4">
                        <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest flex items-center gap-2">
                            <Heart className="w-3 h-3 text-pink-500" />
                            Vibe Explorer
                        </h3>
                        <div className="flex flex-wrap gap-2">
                            {profile?.liked_moods?.length > 0 ? (
                                profile.liked_moods.map((m, i) => (
                                    <span key={i} className="px-3 py-1 rounded-md bg-white/5 border border-white/10 text-[10px] font-bold text-slate-300">
                                        {m}
                                    </span>
                                ))
                            ) : (
                                <p className="text-slate-600 text-[10px] italic">No moods liked yet</p>
                            )}
                        </div>
                    </div>
                </div>

                {/* Right Col: Details */}
                <div className="md:col-span-2">
                    <form onSubmit={handleSave} className="glass rounded-3xl p-8 border-white/5 space-y-8">
                        <div className="space-y-6">
                            <h3 className="text-xl font-bold text-white border-b border-white/5 pb-4">Personal Details</h3>

                            {/* Phone */}
                            <div className="space-y-2">
                                <label className="text-xs font-bold text-slate-500 uppercase tracking-widest flex items-center gap-2">
                                    <Phone className="w-3 h-3" />
                                    Mobile Number
                                </label>
                                <input
                                    type="tel"
                                    value={profile?.phone || ''}
                                    onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                                    placeholder="+1 (555) 000-0000"
                                    className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white focus:border-indigo-500 outline-none transition-all font-medium"
                                />
                            </div>

                            {/* City */}
                            <div className="space-y-2">
                                <label className="text-xs font-bold text-slate-500 uppercase tracking-widest flex items-center gap-2">
                                    <MapPin className="w-3 h-3" />
                                    Home Base (City)
                                </label>
                                <div className="flex gap-2">
                                    <input
                                        type="text"
                                        value={profile?.city || ''}
                                        onChange={(e) => setProfile({ ...profile, city: e.target.value })}
                                        placeholder="e.g. Mumbai, New York"
                                        className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white focus:border-indigo-500 outline-none transition-all font-medium"
                                    />
                                    <button
                                        type="button"
                                        onClick={detectLocation}
                                        disabled={locating}
                                        className="flex items-center gap-2 px-4 py-3 rounded-xl bg-white/5 border border-white/10 hover:border-indigo-500/40 hover:bg-white/10 text-slate-400 hover:text-indigo-400 transition-all text-xs font-bold uppercase tracking-wider whitespace-nowrap"
                                        title="Auto-detect from browser"
                                    >
                                        <MapPin className={`w-3.5 h-3.5 ${locating ? 'animate-pulse text-indigo-400' : ''}`} />
                                        {locating ? 'Locating…' : 'Detect'}
                                    </button>
                                </div>
                            </div>

                            {/* Notifications */}
                            <div className="pt-4 border-t border-white/5">
                                <div className="flex items-center justify-between">
                                    <div className="space-y-1">
                                        <div className="text-sm font-bold text-white flex items-center gap-2">
                                            <Bell className="w-4 h-4 text-amber-400" />
                                            Smart Notifications
                                        </div>
                                        <p className="text-xs text-slate-500">Get alerts for micro-escapes that match your vibe.</p>
                                    </div>
                                    <label className="relative inline-flex items-center cursor-pointer">
                                        <input
                                            type="checkbox"
                                            className="sr-only peer"
                                            checked={profile?.notifications_enabled !== false}
                                            onChange={(e) => setProfile({ ...profile, notifications_enabled: e.target.checked })}
                                        />
                                        <div className="w-11 h-6 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                                    </label>
                                </div>
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={saving}
                            className="w-full btn-primary flex items-center justify-center gap-2 py-4 h-auto text-base"
                        >
                            <Save className={`w-5 h-5 ${saving ? 'animate-pulse' : ''}`} />
                            {saving ? 'Saving...' : saved ? '✓ Saved!' : 'Save Profile Settings'}
                        </button>
                    </form>
                </div>
            </div>
        </div>
    )
}
