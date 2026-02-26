'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import {
  ArrowLeft, Plus, Trash2, Pencil, Check, X, Users, FileText,
  DollarSign, ImageIcon, LayoutGrid, CalendarDays, Flame,
  ChevronDown, ChevronRight, UploadCloud, UserPlus, Send
} from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
const API = API_URL // alias used by sub-components

// Lazy-load DnD (SSR incompatible)
const DragDropContext = dynamic(
  () => import('@hello-pangea/dnd').then(m => m.DragDropContext),
  { ssr: false }
);
const Droppable = dynamic(
  () => import('@hello-pangea/dnd').then(m => m.Droppable),
  { ssr: false }
);
const Draggable = dynamic(
  () => import('@hello-pangea/dnd').then(m => m.Draggable),
  { ssr: false }
);

// ── helpers ──────────────────────────────────────────────────────────────────

const TABS = [
  { id: 'overview',  label: 'Overview',  icon: <LayoutGrid className="w-3.5 h-3.5" /> },
  { id: 'notes',     label: 'Notes',     icon: <FileText    className="w-3.5 h-3.5" /> },
  { id: 'expenses',  label: 'Expenses',  icon: <DollarSign  className="w-3.5 h-3.5" /> },
  { id: 'photos',    label: 'Photos',    icon: <ImageIcon   className="w-3.5 h-3.5" /> },
  { id: 'board',     label: 'Board',     icon: <Flame       className="w-3.5 h-3.5" /> },
];

const BOARD_COLS = [
  { id: 'to_plan',     label: 'To Plan',     color: 'text-slate-400',   border: 'border-slate-700/40' },
  { id: 'confirmed',   label: 'Confirmed',   color: 'text-emerald-400', border: 'border-emerald-500/20' },
  { id: 'in_progress', label: 'In Progress', color: 'text-amber-400',   border: 'border-amber-500/20' },
  { id: 'done',        label: 'Done',        color: 'text-purple-400',  border: 'border-purple-500/20' },
];

const PRIORITY = {
  low:    { label: 'Low',    color: 'text-slate-500' },
  medium: { label: 'Medium', color: 'text-amber-400' },
  high:   { label: 'High',   color: 'text-red-400'   },
};

const STATUS_META = {
  planning:  { label: 'Planning',  bg: 'bg-indigo-500/10 border-indigo-500/20 text-indigo-400' },
  confirmed: { label: 'Confirmed', bg: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' },
  completed: { label: 'Completed', bg: 'bg-purple-500/10 border-purple-500/20 text-purple-400' },
  cancelled: { label: 'Cancelled', bg: 'bg-red-500/10 border-red-500/20 text-red-400' },
};

function initials(name = '') {
  return name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() || '?';
}

function Avatar({ name }) {
  return (
    <div className="w-8 h-8 rounded-xl bg-purple-500/15 border border-purple-500/20 flex items-center justify-center text-[10px] font-black text-purple-300 flex-shrink-0">
      {initials(name)}
    </div>
  );
}

// ── main page ────────────────────────────────────────────────────────────────

export default function TripDetailPage() {
  const router   = useRouter();
  const { trip_id } = useParams();

  const [trip,    setTrip]    = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab,     setTab]     = useState('overview');
  const [userId,  setUserId]  = useState('');
  const [userName, setUserName] = useState('');

  // board state
  const [board, setBoard] = useState({ to_plan: [], confirmed: [], in_progress: [], done: [] });

  useEffect(() => {
    // ✅ correct keys matching dashboard/schedule/event pages
    const uid  = localStorage.getItem('vs_user_id')      || ''
    const name = localStorage.getItem('vs_display_name') || uid
    setUserId(uid)
    setUserName(name)
  }, [])

  const fetchTrip = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/trips/${trip_id}`);
      if (!res.ok) { setLoading(false); return; }
      const data = await res.json();
      setTrip(data);
    } catch {}
    setLoading(false);
  }, [trip_id]);

  const fetchBoard = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/trips/${trip_id}/board`);
      const data = await res.json();
      setBoard(data);
    } catch {}
  }, [trip_id]);

  useEffect(() => { fetchTrip(); fetchBoard(); }, [fetchTrip, fetchBoard]);

  if (loading) return (
    <div className="max-w-4xl mx-auto px-4 py-20 flex flex-col items-center gap-4">
      <div className="w-8 h-8 border-4 border-purple-500 border-t-transparent rounded-full animate-spin" />
      <p className="text-slate-600 text-xs font-bold uppercase tracking-widest animate-pulse">Loading trip…</p>
    </div>
  )

  if (!trip) return (
    <div className="max-w-4xl mx-auto px-4 py-20 flex flex-col items-center gap-4">
      <p className="text-slate-500 font-medium">Trip not found.</p>
      <button onClick={() => router.push('/trips')}
        className="text-[10px] font-black uppercase tracking-widest text-purple-400 hover:text-purple-300 transition-colors">
        ← Back to Trips
      </button>
    </div>
  )

  const isOwner = trip.owner_id === userId;

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 pb-24">

      {/* ── top nav matching schedule page exactly ── */}
      <div className="mb-8 flex items-center justify-between">
        <button
          onClick={() => router.push('/trips')}
          className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-slate-600 hover:text-white transition-colors group">
          <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
          Trips
        </button>
        <span className="text-[9px] font-black uppercase tracking-[0.3em] text-slate-700">Trip Detail</span>
      </div>

      {/* ── hero section matching dashboard heading style ── */}
      <div className="mb-8 pb-6 border-b border-white/[0.05]">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0 space-y-2">
            {trip.event_name && (
              <button
                onClick={() => router.push(`/event/${trip.event_id}`)}
                className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-[0.2em] text-slate-600 hover:text-purple-400 transition-colors group">
                {trip.event_name}
                <ChevronRight className="w-3 h-3 opacity-0 group-hover:opacity-100 -translate-x-1 group-hover:translate-x-0 transition-all" />
              </button>
            )}
            <h1 className="text-4xl md:text-5xl font-light text-white tracking-tighter leading-tight break-words">
              {trip.title.split(' ').slice(0, -1).join(' ')}{' '}
              <span className="font-semibold italic text-purple-400">
                {trip.title.split(' ').slice(-1)}
              </span>
            </h1>
            {trip.description && (
              <p className="text-slate-500 text-sm font-medium italic opacity-80">{trip.description}</p>
            )}
          </div>

          {/* status badge (aligned right, matching dashboard mood pills style) */}
          {(() => {
            const sm = STATUS_META[trip.status] || STATUS_META.planning
            return (
              <span className={`flex-shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[9px] font-black uppercase tracking-widest ${sm.bg}`}>
                {sm.label}
              </span>
            )
          })()}
        </div>

        {/* meta strip */}
        <div className="flex items-center gap-6 mt-4">
          {trip.trip_date && (
            <span className="flex items-center gap-1.5 text-[10px] text-slate-600">
              <CalendarDays className="w-3.5 h-3.5" />
              {new Date(trip.trip_date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' })}
            </span>
          )}
          <span className="flex items-center gap-1.5 text-[10px] text-slate-600">
            <Users className="w-3.5 h-3.5" />
            {trip.members?.length || 0} member{(trip.members?.length || 0) !== 1 ? 's' : ''}
          </span>
        </div>
      </div>

      {/* ── tabs matching dashboard tab style ── */}
      <div className="flex border-b border-white/[0.05] mb-8 overflow-x-auto">
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-2 px-6 py-4 text-xs font-bold uppercase tracking-widest transition-all relative whitespace-nowrap
              ${tab === t.id ? 'text-white' : 'text-slate-500 hover:text-slate-300'}`}>
            {t.icon}
            {t.label}
            {tab === t.id && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-purple-500 to-indigo-500 rounded-full" />
            )}
          </button>
        ))}
      </div>

      {/* ── tab content ── */}
      <div>
        {tab === 'overview' && (
          <OverviewTab trip={trip} isOwner={isOwner} userId={userId} userName={userName} onRefresh={fetchTrip} />
        )}
        {tab === 'notes' && (
          <NotesTab trip={trip} userId={userId} userName={userName} onRefresh={fetchTrip} />
        )}
        {tab === 'expenses' && (
          <ExpensesTab key={trip.members?.length} trip={trip} userId={userId} userName={userName} onRefresh={fetchTrip} />
        )}
        {tab === 'photos' && (
          <PhotosTab trip={trip} userId={userId} userName={userName} onRefresh={fetchTrip} />
        )}
        {tab === 'board' && (
          <BoardTab tripId={trip_id} board={board} userId={userId} userName={userName} onRefresh={fetchBoard}
            DragDropContext={DragDropContext} Droppable={Droppable} Draggable={Draggable} />
        )}
      </div>
    </div>
  )
}

// ════════════════════════════════════════════════════════════════════════════
// OVERVIEW TAB
// ════════════════════════════════════════════════════════════════════════════

function OverviewTab({ trip, isOwner, userId, userName, onRefresh }) {
  const [addingMember, setAddingMember] = useState(false);
  const [memberInput,  setMemberInput]  = useState('');
  const [memberError,  setMemberError]  = useState('');
  const [busy, setBusy] = useState(false);

  async function handleAddMember() {
    const uid = memberInput.trim();
    if (!uid) return;
    setBusy(true);
    setMemberError('');

    // 1. Check the user exists in user_profiles
    try {
      const chk = await fetch(`${API}/api/users/exists?user_id=${encodeURIComponent(uid)}`);
      const chkData = await chk.json();
      if (!chkData.exists) {
        setMemberError(`No user found with ID "${uid}". They must log in to VibeShift first.`);
        setBusy(false);
        return;
      }
      // Use their real display_name from the profile
      await fetch(`${API}/api/trips/${trip.trip_id}/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: chkData.user_id, display_name: chkData.display_name }),
      });
    } catch {
      setMemberError('Something went wrong. Try again.');
      setBusy(false);
      return;
    }

    setBusy(false);
    setMemberInput('');
    setMemberError('');
    setAddingMember(false);
    onRefresh();
  }

  async function handleRemoveMember(uid) {
    await fetch(`${API}/api/trips/${trip.trip_id}/members/${uid}?requester_id=${userId}`, { method: 'DELETE' });
    onRefresh();
  }

  return (
    <div className="space-y-5 max-w-2xl">
      {/* description */}
      {trip.description && (
        <div className="bg-white/[0.02] border border-white/[0.05] rounded-2xl p-5">
          <p className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-600 mb-3">About</p>
          <p className="text-sm text-slate-400 leading-relaxed">{trip.description}</p>
        </div>
      )}

      {/* members */}
      <div className="bg-white/[0.02] border border-white/[0.05] rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <p className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-600">Members</p>
          {isOwner && (
            <button
              onClick={() => { setAddingMember(v => !v); setMemberError(''); setMemberInput(''); }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400 text-[9px] font-black uppercase tracking-widest hover:bg-purple-500/20 transition-all">
              <UserPlus className="w-3 h-3" /> Invite
            </button>
          )}
        </div>

        {addingMember && (
          <div className="mb-4 space-y-2">
            <div className="flex items-center gap-2">
              <input
                className={`flex-1 bg-white/[0.03] border rounded-xl px-3 py-2 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-all
                  ${memberError ? 'border-rose-500/40 focus:border-rose-500/60' : 'border-white/[0.07] focus:border-purple-500/40'}`}
                placeholder="Enter their user ID (e.g. alex)"
                value={memberInput}
                onChange={e => { setMemberInput(e.target.value); setMemberError(''); }}
                onKeyDown={e => e.key === 'Enter' && handleAddMember()}
              />
              <button disabled={busy || !memberInput.trim()} onClick={handleAddMember}
                className="px-3 py-2 rounded-xl bg-purple-500/15 border border-purple-500/25 text-purple-300 text-[10px] font-black uppercase tracking-widest hover:bg-purple-500/25 transition-all disabled:opacity-40">
                {busy ? <span className="w-3.5 h-3.5 border-2 border-purple-400 border-t-transparent rounded-full animate-spin inline-block" /> : <Check className="w-3.5 h-3.5" />}
              </button>
              <button onClick={() => { setAddingMember(false); setMemberError(''); setMemberInput(''); }}
                className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-slate-500 hover:text-slate-300 transition-all">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {memberError && (
              <p className="text-[10px] text-rose-400 font-medium px-1">{memberError}</p>
            )}
            <p className="text-[9px] text-slate-700 px-1">The person must have logged into VibeShift at least once.</p>
          </div>
        )}

        <div className="space-y-2">
          {(trip.members || []).map(m => (
            <div key={m.user_id} className="flex items-center gap-3">
              <Avatar name={m.display_name} />
              <div className="flex-1 min-w-0">
                <p className="text-sm text-slate-300 font-medium truncate">{m.display_name}</p>
                <p className="text-[9px] font-black uppercase tracking-widest text-slate-600">{m.role}</p>
              </div>
              {isOwner && m.role !== 'owner' && (
                <button onClick={() => handleRemoveMember(m.user_id)}
                  className="text-slate-700 hover:text-red-400 transition-colors p-1 rounded-lg hover:bg-red-500/10">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// NOTES TAB
// ════════════════════════════════════════════════════════════════════════════

function NotesTab({ trip, userId, userName, onRefresh }) {
  const [draft,    setDraft]    = useState('');
  const [editing,  setEditing]  = useState(null); // { id, content }
  const [editText, setEditText] = useState('');
  const [busy, setBusy] = useState(false);

  async function postNote() {
    if (!draft.trim()) return;
    setBusy(true);
    await fetch(`${API}/api/trips/${trip.trip_id}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ author_id: userId, author_name: userName, content: draft.trim() }),
    });
    setDraft(''); setBusy(false); onRefresh();
  }

  async function saveEdit() {
    if (!editText.trim()) return;
    await fetch(`${API}/api/trips/${trip.trip_id}/notes/${editing.id}?user_id=${userId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: editText.trim() }),
    });
    setEditing(null); onRefresh();
  }

  async function deleteNote(id) {
    await fetch(`${API}/api/trips/${trip.trip_id}/notes/${id}?user_id=${userId}`, { method: 'DELETE' });
    onRefresh();
  }

  return (
    <div className="space-y-5 max-w-2xl">
      {/* compose */}
      <div className="bg-white/[0.02] border border-white/[0.05] rounded-2xl p-5">
        <p className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-600 mb-3">Add a note</p>
        <textarea
          className="w-full bg-white/[0.03] border border-white/[0.07] rounded-xl px-4 py-3 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-purple-500/40 transition-all resize-none h-24"
          placeholder="Anything the crew should know…"
          value={draft}
          onChange={e => setDraft(e.target.value)}
        />
        <div className="flex justify-end mt-3">
          <button disabled={busy || !draft.trim()} onClick={postNote}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-300 text-[9px] font-black uppercase tracking-widest hover:bg-purple-500/20 hover:text-white transition-all disabled:opacity-40">
            <Send className="w-3 h-3" /> Post
          </button>
        </div>
      </div>

      {/* notes list */}
      {(trip.notes || []).length === 0 ? (
        <p className="text-xs text-slate-700 text-center py-8">No notes yet. Be the first to add one.</p>
      ) : (
        <div className="bg-white/[0.02] border border-white/[0.05] rounded-2xl divide-y divide-white/[0.04]">
          {(trip.notes || []).map(n => (
            <div key={n.id} className="p-5">
              <div className="flex items-start gap-3">
                <Avatar name={n.author_name} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1.5">
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">{n.author_name}</p>
                    <p className="text-[9px] text-slate-700">
                      {new Date(n.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </p>
                  </div>

                  {editing?.id === n.id ? (
                    <div>
                      <textarea
                        className="w-full bg-white/[0.04] border border-purple-500/30 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none resize-none h-20"
                        value={editText}
                        onChange={e => setEditText(e.target.value)}
                      />
                      <div className="flex gap-2 mt-2">
                        <button onClick={saveEdit} className="text-[9px] font-black uppercase tracking-widest text-emerald-400 hover:text-emerald-300 transition-colors flex items-center gap-1">
                          <Check className="w-3 h-3" /> Save
                        </button>
                        <button onClick={() => setEditing(null)} className="text-[9px] font-black uppercase tracking-widest text-slate-600 hover:text-slate-400 transition-colors flex items-center gap-1">
                          <X className="w-3 h-3" /> Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-400 leading-relaxed whitespace-pre-wrap">{n.content}</p>
                  )}
                </div>
                {n.author_id === userId && editing?.id !== n.id && (
                  <div className="flex items-center gap-1">
                    <button onClick={() => { setEditing(n); setEditText(n.content); }}
                      className="text-slate-700 hover:text-purple-400 transition-colors p-1 rounded-lg hover:bg-purple-500/10">
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => deleteNote(n.id)}
                      className="text-slate-700 hover:text-red-400 transition-colors p-1 rounded-lg hover:bg-red-500/10">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// EXPENSES TAB
// ════════════════════════════════════════════════════════════════════════════

function ExpensesTab({ trip, userId, userName, onRefresh }) {
  const members = trip.members || [];
  const memberIds = members.map(m => m.user_id);

  // Default: all members selected
  const [form, setForm] = useState({ description: '', amount: '', split_among: memberIds });
  const [summary, setSummary] = useState(null);
  const [showSummary, setShowSummary] = useState(false);
  const [busy, setBusy] = useState(false);

  // When members list changes, ensure split_among only contains valid member IDs
  // (adds new members automatically, keeps existing selections)
  useEffect(() => {
    setForm(f => ({
      ...f,
      split_among: memberIds.length > 0 ? memberIds : f.split_among,
    }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [members.length]);

  const total = (trip.expenses || []).reduce((s, e) => s + e.amount, 0);

  async function addExpense(e) {
    e.preventDefault();
    if (!form.description.trim() || !form.amount) return;
    // Always use current members as fallback if nothing explicitly selected
    const currentMemberIds = (trip.members || []).map(m => m.user_id);
    const split = form.split_among.length > 0 ? form.split_among : currentMemberIds;
    if (split.length === 0) return; // no members yet
    setBusy(true);
    try {
      const res = await fetch(`${API}/api/trips/${trip.trip_id}/expenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paid_by: userId, paid_by_name: userName,
          description: form.description.trim(), amount: parseFloat(form.amount),
          split_among: split,
        }),
      });
      if (!res.ok) { setBusy(false); return; }
    } catch { setBusy(false); return; }
    setForm({ description: '', amount: '', split_among: currentMemberIds });
    setBusy(false); onRefresh();
  }

  async function loadSummary() {
    const res = await fetch(`${API}/api/trips/${trip.trip_id}/expenses/summary`);
    const data = await res.json();
    setSummary(data.settlements);
    setShowSummary(true);
  }

  async function deleteExpense(id) {
    await fetch(`${API}/api/trips/${trip.trip_id}/expenses/${id}`, { method: 'DELETE' });
    onRefresh();
  }

  function toggleSplit(uid) {
    setForm(f => ({
      ...f,
      split_among: f.split_among.includes(uid)
        ? f.split_among.filter(x => x !== uid)
        : [...f.split_among, uid],
    }));
  }

  const input = 'w-full bg-white/[0.03] border border-white/[0.07] rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-purple-500/40 transition-all';

  return (
    <div className="space-y-5 max-w-2xl">
      {/* add form */}
      <form onSubmit={addExpense} className="bg-white/[0.02] border border-white/[0.05] rounded-2xl p-5 space-y-4">
        <p className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-600">Add Expense</p>
        <div className="grid grid-cols-2 gap-3">
          <input className={input} placeholder="Description" value={form.description}
            onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
          <input className={input} type="number" min="0" step="0.01" placeholder="Amount ($)"
            value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} />
        </div>

        {/* split selector */}
        <div>
          <p className="text-[9px] font-black uppercase tracking-[0.15em] text-slate-700 mb-2">
            Split among {form.split_among.length === 0 ? '(all members)' : `(${form.split_among.length} selected)`}
          </p>
          <div className="flex flex-wrap gap-2">
            {(trip.members || []).map(m => {
              const sel = form.split_among.includes(m.user_id);
              return (
                <button type="button" key={m.user_id} onClick={() => toggleSplit(m.user_id)}
                  className={`px-2.5 py-1 rounded-lg border text-[9px] font-black uppercase tracking-widest transition-all
                    ${sel ? 'bg-purple-500/15 border-purple-500/30 text-purple-300' : 'bg-white/[0.02] border-white/[0.06] text-slate-600 hover:text-slate-400'}`}>
                  {m.display_name}
                </button>
              );
            })}
          </div>
        </div>

        <button type="submit" disabled={busy}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-300 text-[9px] font-black uppercase tracking-widest hover:bg-purple-500/20 hover:text-white transition-all disabled:opacity-40">
          <Plus className="w-3 h-3" /> Add
        </button>
      </form>

      {/* total + settle */}
      {(trip.expenses || []).length > 0 && (
        <div className="flex items-center justify-between px-5 py-4 bg-white/[0.02] border border-white/[0.05] rounded-2xl">
          <div>
            <p className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-600 mb-1">Total Spent</p>
            <p className="text-2xl font-semibold text-white">${total.toFixed(2)}</p>
          </div>
          <button onClick={loadSummary}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[9px] font-black uppercase tracking-widest hover:bg-emerald-500/20 transition-all">
            <ChevronDown className="w-3 h-3" /> Settle Up
          </button>
        </div>
      )}

      {/* settlement */}
      {showSummary && summary && (
        <div className="bg-white/[0.02] border border-white/[0.05] rounded-2xl p-5">
          <p className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-600 mb-4">Who Owes Who</p>
          {summary.length === 0 ? (
            <p className="text-xs text-slate-600">All settled up! 🎉</p>
          ) : (
            <div className="space-y-2">
              {summary.map((s, i) => (
                <div key={i} className="flex items-center gap-3 text-sm">
                  <span className="font-medium text-slate-300">{s.from_name}</span>
                  <span className="text-slate-600">owes</span>
                  <span className="font-medium text-slate-300">{s.to_name}</span>
                  <span className="ml-auto text-emerald-400 font-semibold">${s.amount.toFixed(2)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* expenses list */}
      {(trip.expenses || []).length > 0 && (
        <div className="bg-white/[0.02] border border-white/[0.05] rounded-2xl divide-y divide-white/[0.04]">
          {(trip.expenses || []).map(exp => (
            <div key={exp.id} className="flex items-center gap-4 px-5 py-4">
              <div className="flex-1 min-w-0">
                <p className="text-sm text-slate-200 font-medium truncate">{exp.description}</p>
                <p className="text-[10px] text-slate-600 mt-0.5">
                  Paid by <span className="text-slate-500">{exp.paid_by_name}</span>
                  {' · '}split {exp.split_among.length} ways
                </p>
              </div>
              <span className="text-base font-semibold text-white">${exp.amount.toFixed(2)}</span>
              <button onClick={() => deleteExpense(exp.id)}
                className="text-slate-700 hover:text-red-400 transition-colors p-1 rounded-lg hover:bg-red-500/10">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// PHOTOS TAB
// ════════════════════════════════════════════════════════════════════════════

function PhotosTab({ trip, userId, userName, onRefresh }) {
  const [urlInput,     setUrlInput]     = useState('');
  const [captionInput, setCaptionInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null); // base64 or url preview
  const [uploadMode, setUploadMode] = useState('file'); // 'file' | 'url'
  const fileRef = useRef(null);

  function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { alert('Max file size is 5 MB'); return; }
    const reader = new FileReader();
    reader.onload = ev => setPreview(ev.target.result);
    reader.readAsDataURL(file);
  }

  async function addPhoto(e) {
    e.preventDefault();
    const finalUrl = uploadMode === 'file' ? preview : urlInput.trim();
    if (!finalUrl) return;
    setBusy(true);
    try {
      await fetch(`${API}/api/trips/${trip.trip_id}/photos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uploaded_by: userId, uploader_name: userName,
          caption: captionInput.trim() || null, url: finalUrl,
        }),
      });
    } catch {}
    setUrlInput(''); setCaptionInput(''); setPreview(null);
    if (fileRef.current) fileRef.current.value = '';
    setBusy(false); onRefresh();
  }

  async function deletePhoto(id) {
    await fetch(`${API}/api/trips/${trip.trip_id}/photos/${id}?user_id=${userId}`, { method: 'DELETE' });
    onRefresh();
  }

  const input = 'w-full bg-white/[0.03] border border-white/[0.07] rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-purple-500/40 transition-all';
  const canSubmit = uploadMode === 'file' ? !!preview : !!urlInput.trim();

  return (
    <div className="space-y-5 max-w-4xl">
      {/* add */}
      <form onSubmit={addPhoto} className="bg-white/[0.02] border border-white/[0.05] rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <p className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-600">Add Photo</p>
          {/* mode toggle */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-white/[0.03] border border-white/[0.06]">
            {['file', 'url'].map(m => (
              <button key={m} type="button" onClick={() => { setUploadMode(m); setPreview(null); setUrlInput(''); }}
                className={`px-3 py-1 rounded-md text-[9px] font-black uppercase tracking-widest transition-all
                  ${uploadMode === m ? 'bg-purple-500/15 text-purple-300 border border-purple-500/25' : 'text-slate-600 hover:text-slate-400'}`}>
                {m === 'file' ? '📁 File' : '🔗 URL'}
              </button>
            ))}
          </div>
        </div>

        {uploadMode === 'file' ? (
          <div>
            <label className="block w-full cursor-pointer">
              <div className={`flex flex-col items-center justify-center gap-3 py-8 rounded-xl border-2 border-dashed transition-all
                ${preview ? 'border-purple-500/30 bg-purple-500/5' : 'border-white/[0.08] hover:border-purple-500/20 hover:bg-white/[0.02]'}`}>
                {preview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={preview} alt="preview" className="max-h-40 max-w-full rounded-lg object-contain" />
                ) : (
                  <>
                    <UploadCloud className="w-8 h-8 text-slate-700" />
                    <p className="text-xs text-slate-600">Click to choose an image <span className="text-slate-700">(max 5 MB)</span></p>
                  </>
                )}
              </div>
              <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={handleFileChange} />
            </label>
          </div>
        ) : (
          <input className={input} placeholder="Image URL (https://…)" value={urlInput}
            onChange={e => setUrlInput(e.target.value)} />
        )}

        <input className={input} placeholder="Caption (optional)" value={captionInput}
          onChange={e => setCaptionInput(e.target.value)} />

        <button type="submit" disabled={busy || !canSubmit}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-300 text-[9px] font-black uppercase tracking-widest hover:bg-purple-500/20 hover:text-white transition-all disabled:opacity-40">
          <UploadCloud className="w-3.5 h-3.5" /> {busy ? 'Uploading…' : 'Upload'}
        </button>
      </form>

      {/* grid */}
      {(trip.photos || []).length === 0 ? (
        <div className="flex flex-col items-center py-16 gap-3 text-center">
          <ImageIcon className="w-10 h-10 text-slate-800" />
          <p className="text-xs text-slate-700">No photos yet. Upload a file or paste an image URL above.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {(trip.photos || []).map(p => (
            <div key={p.id} className="relative group rounded-2xl overflow-hidden aspect-square bg-white/[0.03]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={p.caption || ''} className="w-full h-full object-cover" />
              <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-3">
                {p.caption && <p className="text-[11px] text-white leading-snug mb-2 line-clamp-2">{p.caption}</p>}
                <div className="flex items-center justify-end gap-2">
                  {/* download */}
                  <a
                    href={p.url}
                    download
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={e => e.stopPropagation()}
                    className="text-slate-300 hover:text-white transition-colors p-1.5 rounded-lg hover:bg-white/10"
                    title="Download">
                    <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                      <polyline points="7 10 12 15 17 10"/>
                      <line x1="12" y1="15" x2="12" y2="3"/>
                    </svg>
                  </a>
                  {/* delete (own photos only) */}
                  {p.uploaded_by === userId && (
                    <button onClick={() => deletePhoto(p.id)}
                      className="text-red-400 hover:text-red-300 transition-colors p-1.5 rounded-lg hover:bg-red-500/10"
                      title="Delete">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// BOARD TAB
// ════════════════════════════════════════════════════════════════════════════

function BoardTab({ tripId, board: initialBoard, userId, userName, onRefresh, DragDropContext, Droppable, Draggable }) {
  const [board, setBoard] = useState(initialBoard);
  const [newItem, setNewItem] = useState({}); // { [col]: { open, title, priority } }

  useEffect(() => { setBoard(initialBoard); }, [initialBoard]);

  async function handleDragEnd(result) {
    const { destination, source, draggableId } = result;
    if (!destination) return;
    if (destination.droppableId === source.droppableId && destination.index === source.index) return;

    // Optimistically update
    const next = JSON.parse(JSON.stringify(board));
    const [moved] = next[source.droppableId].splice(source.index, 1);
    moved.status = destination.droppableId;
    next[destination.droppableId].splice(destination.index, 0, moved);
    setBoard(next);

    // Build reorder payload
    const updates = [];
    Object.entries(next).forEach(([col, items]) => {
      items.forEach((item, idx) => updates.push({ item_id: item.item_id, status: col, position: idx }));
    });

    await fetch(`${API}/api/trips/${tripId}/board/reorder`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ updates }),
    });
    onRefresh();
  }

  async function addItem(col) {
    const n = newItem[col];
    if (!n?.title?.trim()) return;
    await fetch(`${API}/api/trips/${tripId}/board`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: n.title.trim(),
        status: col,
        priority: n.priority || 'medium',
        created_by: userId,
        assigned_to: userId,
        assigned_name: userName,
      }),
    });
    setNewItem(ni => ({ ...ni, [col]: { open: false, title: '', priority: 'medium' } }));
    onRefresh();
  }

  async function deleteItem(col, itemId) {
    await fetch(`${API}/api/trips/${tripId}/board/${itemId}`, { method: 'DELETE' });
    onRefresh();
  }

  return (
    <div className="overflow-x-auto pb-4">
      {DragDropContext && Droppable && Draggable ? (
        <DragDropContext onDragEnd={handleDragEnd}>
          <div className="flex gap-4 min-w-max">
            {BOARD_COLS.map(col => (
              <div key={col.id} className="w-64 flex-shrink-0">
                {/* column header */}
                <div className={`flex items-center justify-between px-1 mb-3`}>
                  <span className={`text-[10px] font-black uppercase tracking-widest ${col.color}`}>
                    {col.label}
                  </span>
                  <span className="text-[10px] text-slate-700 font-black">
                    {(board[col.id] || []).length}
                  </span>
                </div>

                <Droppable droppableId={col.id}>
                  {(provided, snapshot) => (
                    <div
                      ref={provided.innerRef}
                      {...provided.droppableProps}
                      className={`min-h-[120px] space-y-2 rounded-2xl p-2 transition-colors
                        ${snapshot.isDraggingOver ? 'bg-white/[0.03]' : ''}`}>

                      {(board[col.id] || []).map((item, idx) => (
                        <Draggable key={item.item_id} draggableId={item.item_id} index={idx}>
                          {(prov, snap) => (
                            <div
                              ref={prov.innerRef}
                              {...prov.draggableProps}
                              {...prov.dragHandleProps}
                              className={`group bg-white/[0.03] border rounded-xl p-3 transition-all cursor-grab active:cursor-grabbing
                                ${snap.isDragging ? 'border-purple-500/30 shadow-lg shadow-purple-900/20 rotate-1' : `border-white/[0.06] ${col.border}`}`}>
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-[12px] text-slate-200 font-medium leading-snug flex-1">{item.title}</p>
                                <button
                                  onClick={() => deleteItem(col.id, item.item_id)}
                                  className="opacity-0 group-hover:opacity-100 text-slate-700 hover:text-red-400 transition-all flex-shrink-0">
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                              {item.description && (
                                <p className="text-[10px] text-slate-600 mt-1 leading-snug line-clamp-2">{item.description}</p>
                              )}
                              <div className="flex items-center gap-2 mt-2.5">
                                <span className={`text-[9px] font-black uppercase tracking-widest ${PRIORITY[item.priority]?.color || 'text-slate-600'}`}>
                                  {item.priority}
                                </span>
                                {item.due_date && (
                                  <span className="flex items-center gap-1 text-[9px] text-slate-700 ml-auto">
                                    <CalendarDays className="w-2.5 h-2.5" />
                                    {new Date(item.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                                  </span>
                                )}
                              </div>
                            </div>
                          )}
                        </Draggable>
                      ))}
                      {provided.placeholder}
                    </div>
                  )}
                </Droppable>

                {/* add card */}
                {newItem[col.id]?.open ? (
                  <div className="mt-2 bg-white/[0.03] border border-white/[0.07] rounded-xl p-3 space-y-2">
                    <input
                      autoFocus
                      className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 py-2 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-purple-500/40 transition-all"
                      placeholder="Card title…"
                      value={newItem[col.id]?.title || ''}
                      onChange={e => setNewItem(ni => ({ ...ni, [col.id]: { ...ni[col.id], title: e.target.value } }))}
                      onKeyDown={e => { if (e.key === 'Enter') addItem(col.id); if (e.key === 'Escape') setNewItem(ni => ({ ...ni, [col.id]: { open: false } })); }}
                    />
                    <select
                      className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 py-1.5 text-[11px] text-slate-400 focus:outline-none [color-scheme:dark]"
                      value={newItem[col.id]?.priority || 'medium'}
                      onChange={e => setNewItem(ni => ({ ...ni, [col.id]: { ...ni[col.id], priority: e.target.value } }))}>
                      <option value="low">Low priority</option>
                      <option value="medium">Medium priority</option>
                      <option value="high">High priority</option>
                    </select>
                    <div className="flex gap-2">
                      <button onClick={() => addItem(col.id)}
                        className="flex-1 py-1.5 rounded-lg bg-purple-500/15 border border-purple-500/25 text-[9px] font-black uppercase tracking-widest text-purple-300 hover:bg-purple-500/25 transition-all">
                        Add
                      </button>
                      <button onClick={() => setNewItem(ni => ({ ...ni, [col.id]: { open: false } }))}
                        className="px-3 py-1.5 rounded-lg bg-white/[0.03] border border-white/[0.06] text-slate-600 hover:text-slate-400 transition-all">
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => setNewItem(ni => ({ ...ni, [col.id]: { open: true, title: '', priority: 'medium' } }))}
                    className="mt-2 w-full flex items-center justify-center gap-2 py-2 rounded-xl border border-dashed border-white/[0.06] text-[9px] font-black uppercase tracking-widest text-slate-700 hover:border-purple-500/20 hover:text-purple-500 transition-all">
                    <Plus className="w-3 h-3" /> Add Card
                  </button>
                )}
              </div>
            ))}
          </div>
        </DragDropContext>
      ) : (
        <div className="flex items-center justify-center py-20">
          <div className="w-6 h-6 border-4 border-purple-500 border-t-transparent rounded-full animate-spin" />
        </div>
      )}
    </div>
  );
}
