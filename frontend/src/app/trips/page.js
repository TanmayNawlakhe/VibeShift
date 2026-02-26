'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import {
    Map, Plus, CalendarDays, Users, DollarSign,
    Plane, CheckCircle2, Clock, XCircle, ArrowLeft, ChevronRight
} from 'lucide-react'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

const STATUS_META = {
  planning:   { label: 'Planning',   color: 'text-indigo-400',  bg: 'bg-indigo-500/10 border-indigo-500/20' },
  confirmed:  { label: 'Confirmed',  color: 'text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/20' },
  completed:  { label: 'Completed',  color: 'text-purple-400',  bg: 'bg-purple-500/10 border-purple-500/20' },
  cancelled:  { label: 'Cancelled',  color: 'text-red-400',     bg: 'bg-red-500/10 border-red-500/20' },
};

const STATUS_ICON = {
  planning:  <Clock className="w-3 h-3" />,
  confirmed: <CheckCircle2 className="w-3 h-3" />,
  completed: <Plane className="w-3 h-3" />,
  cancelled: <XCircle className="w-3 h-3" />,
};

export default function TripsPage() {
  const router = useRouter();
  const [trips,   setTrips]   = useState([]);
  const [loading, setLoading] = useState(true);
  const [userId,  setUserId]  = useState('');

    async function fetchTrips(uid) {
        if (!uid) { setLoading(false); return }
        setLoading(true)
        try {
            const res  = await fetch(`${API_URL}/api/trips?user_id=${encodeURIComponent(uid)}`)
            const data = await res.json()
            setTrips(data.trips || [])
        } catch {}
        setLoading(false)
    }

    // Always fetch fresh on every mount (handles back-navigation correctly)
    useEffect(() => {
        const uid = localStorage.getItem('vs_user_id') || ''
        setUserId(uid)
        fetchTrips(uid)

        // Also re-fetch when tab regains focus (e.g. user switches back)
        function onFocus() {
            const u = localStorage.getItem('vs_user_id') || ''
            fetchTrips(u)
        }
        window.addEventListener('focus', onFocus)
        return () => window.removeEventListener('focus', onFocus)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    return (
        <div className="max-w-6xl mx-auto px-4 py-8">

            {/* ── top nav matching schedule page ── */}
            <div className="mb-8 flex items-center justify-between">
                <button
                    onClick={() => router.push('/dashboard')}
                    className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-slate-600 hover:text-white transition-colors group">
                    <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
                    Dashboard
                </button>
                <span className="text-[9px] font-black uppercase tracking-[0.3em] text-slate-700">Trip Plans</span>
            </div>

            {/* ── hero matching dashboard heading style ── */}
            <div className="mb-10 flex flex-col md:flex-row md:items-end justify-between gap-6 py-4 border-b border-white/[0.05]">
                <div className="space-y-3">
                    <h1 className="text-5xl md:text-6xl font-light text-white tracking-tighter leading-[1.1]">
                        My <span className="font-semibold italic text-indigo-400">Trips</span>
                    </h1>
                    <p className="text-slate-500 text-base font-medium italic opacity-80">
                        Every great adventure starts with a plan.
                    </p>
                </div>
                <button
                    onClick={() => router.push('/trips/new')}
                    className="flex items-center gap-2.5 px-6 py-3 rounded-2xl bg-purple-500/20 border border-purple-500/40 text-purple-300 text-sm font-bold tracking-wide hover:bg-purple-500/30 hover:text-white hover:shadow-[0_0_20px_rgba(168,85,247,0.25)] transition-all duration-300 flex-shrink-0">
                    <Plus className="w-4 h-4" />
                    New Trip
                    <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                </button>
            </div>

            {/* ── content ── */}
            {loading ? (
                <div className="flex items-center justify-center py-32">
                    <div className="w-8 h-8 border-4 border-purple-500 border-t-transparent rounded-full animate-spin" />
                </div>
            ) : trips.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-32 text-center space-y-5 opacity-50">
                    <Map className="w-12 h-12 text-slate-700" />
                    <div className="space-y-1">
                        <p className="text-slate-400 font-medium">No trips yet</p>
                        <p className="text-xs text-slate-700 max-w-xs">
                            Pin an event and hit &quot;Plan This Trip&quot; to start building your first adventure.
                        </p>
                    </div>
                    <button
                        onClick={() => router.push('/trips/new')}
                        className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-300 text-[10px] font-black uppercase tracking-widest hover:bg-purple-500/20 hover:text-white transition-all">
                        <Plus className="w-3.5 h-3.5" /> Create a Trip
                    </button>
                </div>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                    {trips.map(trip => {
                        const sm = STATUS_META[trip.status] || STATUS_META.planning
                        return (
                            <button
                                key={trip.trip_id}
                                onClick={() => router.push(`/trips/${trip.trip_id}`)}
                                className="text-left bg-white/[0.02] border border-white/[0.05] rounded-2xl p-5 hover:border-purple-500/20 hover:bg-white/[0.04] hover:shadow-[0_0_20px_rgba(168,85,247,0.06)] transition-all duration-300 group">

                                {/* status + event badge */}
                                <div className="flex items-center justify-between mb-4">
                                    <span className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[9px] font-black uppercase tracking-widest ${sm.bg} ${sm.color}`}>
                                        {STATUS_ICON[trip.status]}
                                        {sm.label}
                                    </span>
                                    {trip.event_name && (
                                        <span className="text-[9px] font-black uppercase tracking-widest text-slate-700 truncate max-w-[120px]">
                                            {trip.event_name}
                                        </span>
                                    )}
                                </div>

                                {/* title */}
                                <h3 className="text-base font-semibold text-slate-200 leading-snug mb-1 group-hover:text-white transition-colors line-clamp-2">
                                    {trip.title}
                                </h3>
                                {trip.description && (
                                    <p className="text-[11px] text-slate-600 line-clamp-2 mb-4">{trip.description}</p>
                                )}

                                {/* meta row */}
                                <div className="flex items-center gap-4 mt-auto pt-3 border-t border-white/[0.04]">
                                    {trip.trip_date && (
                                        <span className="flex items-center gap-1.5 text-[10px] text-slate-600">
                                            <CalendarDays className="w-3 h-3" />
                                            {new Date(trip.trip_date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                        </span>
                                    )}
                                    <span className="flex items-center gap-1.5 text-[10px] text-slate-600">
                                        <Users className="w-3 h-3" />
                                        {trip.member_count}
                                    </span>
                                    {trip.total_expense > 0 && (
                                        <span className="flex items-center gap-1.5 text-[10px] text-slate-600 ml-auto">
                                            <DollarSign className="w-3 h-3" />
                                            {trip.total_expense.toFixed(0)}
                                        </span>
                                    )}
                                </div>
                            </button>
                        )
                    })}
                </div>
            )}
        </div>
    )
}
