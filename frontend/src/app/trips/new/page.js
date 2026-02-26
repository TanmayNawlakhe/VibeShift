'use client'

import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, Map, CalendarDays, AlignLeft, Sparkles, ChevronRight } from 'lucide-react'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

const LBL  = 'block text-[9px] font-black uppercase tracking-[0.2em] text-slate-600 mb-2'
const INP  = 'w-full bg-white/[0.02] border border-white/[0.06] rounded-xl px-4 py-3 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-purple-500/40 focus:bg-white/[0.04] transition-all'
const TINP = `${INP} resize-none h-24`

// Unused alias kept to avoid renaming internally
const API = API_URL

function NewTripForm() {
  const router = useRouter();
  const params = useSearchParams();

  const eventId   = params.get('event_id')   || '';
  const eventName = params.get('event_name') || '';
  const eventDate = params.get('event_date') || ''; // YYYY-MM-DD from event.time

  const [form, setForm] = useState({
    title:       eventName ? `Trip to ${eventName}` : '',
    description: '',
    trip_date:   eventDate, // pre-fill from event's start date
  });
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState('');

  // ✅ correct localStorage keys matching dashboard/schedule/event pages
  const [userId,      setUserId]      = useState('')
  const [displayName, setDisplayName] = useState('')
  useEffect(() => {
    const uid  = localStorage.getItem('vs_user_id')      || ''
    const name = localStorage.getItem('vs_display_name') || uid
    setUserId(uid)
    setDisplayName(name)
  }, [])

  async function handleCreate(e) {
    e.preventDefault();
    if (!form.title.trim()) { setError('Please enter a trip title.'); return; }
    if (!userId)             { setError('You need to be logged in.'); return; }
    setLoading(true); setError('');

    try {
      const res = await fetch(`${API}/api/trips`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          owner_id:     userId,
          event_id:     eventId,
          event_name:   eventName,
          event_payload: {},
          title:        form.title.trim(),
          description:  form.description.trim() || null,
          trip_date:    form.trip_date || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Failed to create trip');
      router.push(`/trips/${data.trip_id}`);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  }

  const label = 'block text-[9px] font-black uppercase tracking-[0.2em] text-slate-500 mb-2';
  const input =
    'w-full bg-white/[0.03] border border-white/[0.07] rounded-xl px-4 py-3 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-purple-500/40 focus:bg-white/[0.05] transition-all';

  return (
    <div className="max-w-4xl mx-auto px-4 py-10 space-y-10">

      {/* ── top nav matching schedule page ── */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => router.push('/trips')}
          className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-slate-600 hover:text-white transition-colors group">
          <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
          Trips
        </button>
        <span className="text-[9px] font-black uppercase tracking-[0.3em] text-slate-700">New Trip</span>
      </div>

      {/* ── hero matching schedule/dashboard heading ── */}
      <div className="space-y-3 pb-6 border-b border-white/[0.05]">
        <h1 className="text-4xl md:text-5xl font-light text-white tracking-tighter">
          Let&apos;s{' '}
          <span className="font-semibold italic text-purple-400">plan it</span>
        </h1>
        {eventName ? (
          <p className="text-slate-500 text-base font-medium">
            Building a trip around{' '}
            <span className="text-purple-300 font-semibold">{eventName}</span>
          </p>
        ) : (
          <p className="text-slate-500 text-base font-medium max-w-md">
            Fill in the details and start organising your perfect escape.
          </p>
        )}
      </div>

      {/* ── form ── */}
      <form onSubmit={handleCreate} className="max-w-xl space-y-6">
        <div className="rounded-2xl bg-white/[0.02] border border-white/[0.05] p-5 space-y-5">
          <p className="text-[9px] font-black uppercase tracking-[0.25em] text-slate-600">Trip details</p>

          {/* title */}
          <div>
            <label className={LBL}>Trip Title</label>
            <input
              className={INP}
              placeholder="e.g. Weekend at Coachella"
              value={form.title}
              onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
            />
          </div>

          {/* description */}
          <div>
            <label className={LBL}>
              <AlignLeft className="inline w-3 h-3 mr-1 opacity-60" />
              Description
            </label>
            <textarea
              className={TINP}
              placeholder="What's the vibe? Any notes for the crew…"
              value={form.description}
              onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
            />
          </div>

          {/* date */}
          <div>
            <label className={LBL}>
              <CalendarDays className="inline w-3 h-3 mr-1 opacity-60" />
              Trip Date
            </label>
            <input
              type="date"
              className={`${INP} [color-scheme:dark]`}
              value={form.trip_date}
              onChange={e => setForm(f => ({ ...f, trip_date: e.target.value }))}
            />
          </div>

        </div>

        {/* linked event badge */}
        {eventId && (
          <div className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-purple-500/[0.06] border border-purple-500/20">
            <Map className="w-3.5 h-3.5 text-purple-400 flex-shrink-0" />
            <span className="text-[9px] font-black uppercase tracking-widest text-purple-500">Linked event</span>
            <span className="ml-auto text-[11px] text-slate-400 truncate max-w-[200px]">
              {eventName || eventId}
            </span>
          </div>
        )}

        {/* error */}
        {error && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/20 px-4 py-3 text-xs text-rose-400 font-medium">
            {error}
          </div>
        )}

        {/* save footer matching schedule page */}
        <div className="pt-4 border-t border-white/[0.04] flex items-center justify-between">
          <button
            type="button"
            onClick={() => router.push('/trips')}
            className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-700 hover:text-slate-400 transition-colors">
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading || !form.title.trim()}
            className={`flex items-center gap-2.5 px-6 py-3 rounded-2xl text-sm font-bold tracking-wide transition-all duration-300
              ${form.title.trim()
                ? 'bg-purple-500/20 border border-purple-500/40 text-purple-300 hover:bg-purple-500/30 hover:text-white hover:shadow-[0_0_20px_rgba(168,85,247,0.25)]'
                : 'bg-white/[0.03] border border-white/[0.06] text-slate-600 cursor-not-allowed'}`}>
            {loading
              ? <span className="animate-pulse text-xs tracking-widest uppercase">Creating…</span>
              : <><Sparkles className="w-4 h-4" />Create Trip<ChevronRight className="w-3.5 h-3.5 opacity-60" /></>}
          </button>
        </div>
      </form>
    </div>
  )
}

export default function NewTripPage() {
  return (
    <Suspense fallback={
      <div className="max-w-4xl mx-auto px-4 py-20 flex justify-center">
        <div className="w-8 h-8 border-4 border-purple-500 border-t-transparent rounded-full animate-spin" />
      </div>
    }>
      <NewTripForm />
    </Suspense>
  )
}
