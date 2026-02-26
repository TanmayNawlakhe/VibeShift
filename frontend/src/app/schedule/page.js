'use client'

import { useState, useRef, useCallback, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Calendar, Upload, Clock, CheckCircle2, ChevronRight, Zap } from 'lucide-react'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

const HOURS = Array.from({ length: 16 }, (_, i) => i + 6)  // 6 AM → 9 PM
const HOUR_LABELS = HOURS.map(h => (h < 12 ? `${h}am` : h === 12 ? '12pm' : `${h - 12}pm`))
const DAY_NAMES   = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function getNextDays(n = 14) {
    const days = []
    for (let i = 0; i < n; i++) {
        const d = new Date()
        d.setDate(d.getDate() + i)
        days.push(d)
    }
    return days
}

function dateKey(d) { return d.toISOString().split('T')[0] }

function isoLocal(d, hour) {
    const local = new Date(d)
    local.setHours(hour, 0, 0, 0)
    return local.toISOString()
}

function TabButton({ active, onClick, icon: Icon, label }) {
    return (
        <button
            onClick={onClick}
            className={`flex items-center gap-2.5 px-5 py-2.5 rounded-xl text-xs font-bold uppercase tracking-widest transition-all duration-300
                ${active
                    ? 'bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 shadow-[0_0_16px_rgba(99,102,241,0.2)]'
                    : 'bg-white/[0.03] border border-white/[0.06] text-slate-500 hover:text-slate-300 hover:border-white/20'
                }`}
        >
            <Icon className="w-3.5 h-3.5" />
            {label}
        </button>
    )
}

export default function SchedulePage() {
    const router = useRouter()
    const DAYS = getNextDays(14)
    const USER_ID = typeof window !== 'undefined'
        ? (localStorage.getItem('vs_user_id') || 'demo-user') : 'demo-user'

    const [selectedDays, setSelectedDays] = useState(new Set())
    const [freeBlocks, setFreeBlocks]     = useState({})
    const [activeDay, setActiveDay]       = useState(null)
    const dragging  = useRef(false)
    const dragMode  = useRef('add')

    const [icsFile, setIcsFile]       = useState(null)
    const [icsPreview, setIcsPreview] = useState(null)
    const [icsLoading, setIcsLoading] = useState(false)
    const [icsError, setIcsError]     = useState(null)
    const [dragOver, setDragOver]     = useState(false)

    const [saving, setSaving] = useState(false)
    const [saved, setSaved]   = useState(false)
    const [activeTab, setActiveTab] = useState('manual')

    useEffect(() => {
        async function load() {
            try {
                const res = await fetch(`${API_URL}/api/gaps?user_id=${USER_ID}`)
                if (!res.ok) return
                const data = await res.json()
                const gaps = (data.free_gaps || []).filter(g => g.source !== 'mock')
                if (!gaps.length) return
                const blocks = {}
                const days   = new Set()
                gaps.forEach(g => {
                    const dk = g.date
                    const s  = new Date(g.start).getHours()
                    const e  = new Date(g.end).getHours()
                    days.add(dk)
                    if (!blocks[dk]) blocks[dk] = new Set()
                    for (let h = s; h < e; h++) if (h >= 6 && h <= 21) blocks[dk].add(h)
                })
                setFreeBlocks(blocks)
                setSelectedDays(days)
            } catch (_) {}
        }
        load()
    }, [])

    function toggleDay(d) {
        const k = dateKey(d)
        setSelectedDays(prev => {
            const next = new Set(prev)
            if (next.has(k)) { next.delete(k); if (activeDay === k) setActiveDay(null) }
            else { next.add(k); setActiveDay(k) }
            return next
        })
        if (!selectedDays.has(dateKey(d))) setActiveDay(dateKey(d))
    }

    function toggleBlock(dk, hour) {
        setFreeBlocks(prev => {
            const next   = { ...prev }
            const blocks = new Set(next[dk] || [])
            if (dragMode.current === 'add') blocks.add(hour)
            else blocks.delete(hour)
            next[dk] = blocks
            return next
        })
    }

    function onBlockMouseDown(dk, hour, e) {
        e.preventDefault()
        dragging.current = true
        dragMode.current = (freeBlocks[dk] || new Set()).has(hour) ? 'remove' : 'add'
        toggleBlock(dk, hour)
    }

    function onBlockMouseEnter(dk, hour) {
        if (dragging.current) toggleBlock(dk, hour)
    }

    useEffect(() => {
        const up = () => { dragging.current = false }
        window.addEventListener('mouseup', up)
        return () => window.removeEventListener('mouseup', up)
    }, [])

    // ── Build gaps from painted blocks ──────────────────────────────────────────
    function buildGapsFromBlocks() {
        const gaps = []
        for (const [dk, hoursSet] of Object.entries(freeBlocks)) {
            if (!hoursSet.size) continue
            const d = DAYS.find(x => dateKey(x) === dk)
            if (!d) continue
            const sorted = [...hoursSet].sort((a, b) => a - b)
            let start = sorted[0], prev = sorted[0]
            for (let i = 1; i <= sorted.length; i++) {
                const cur = sorted[i]
                if (cur !== prev + 1) {
                    gaps.push({ date: dk, start: isoLocal(d, start), end: isoLocal(d, prev + 1), label: 'Free' })
                    start = cur
                }
                prev = cur
            }
        }
        return gaps
    }

    async function handleIcsFile(file) {
        if (!file?.name?.endsWith('.ics')) { setIcsError('Please upload a valid .ics file.'); return }
        setIcsFile(file); setIcsError(null); setIcsPreview(null); setIcsLoading(true)
        try {
            const fd = new FormData()
            fd.append('file', file)
            const res = await fetch(`${API_URL}/api/calendar/import?user_id=${USER_ID}&days=14`, { method: 'POST', body: fd })
            if (!res.ok) { const e = await res.json(); throw new Error(e.detail || 'Parse error') }
            setIcsPreview(await res.json())
        } catch (e) { setIcsError(e.message) }
        finally { setIcsLoading(false) }
    }

    function onDropIcs(e) {
        e.preventDefault(); setDragOver(false)
        handleIcsFile(e.dataTransfer.files[0])
    }

    async function handleSave() {
        const gaps = activeTab === 'manual' ? buildGapsFromBlocks() : icsPreview?.free_gaps || []
        if (!gaps.length) return
        setSaving(true)
        try {
            const res = await fetch(`${API_URL}/api/gaps`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: USER_ID, gaps }),
            })
            if (!res.ok) throw new Error('Save failed')
            setSaved(true)
            setTimeout(() => router.push('/dashboard'), 1500)
        } catch (e) { alert('Could not save: ' + e.message) }
        finally { setSaving(false) }
    }

    const totalBlocks = Object.values(freeBlocks).reduce((s, set) => s + set.size, 0)
    const canSave = activeTab === 'manual' ? totalBlocks > 0 : !!icsPreview

    return (
        <div className="min-h-screen">
            <div className="max-w-4xl mx-auto px-4 py-10 space-y-10">

                {/* Top nav */}
                <div className="flex items-center justify-between">
                    <button onClick={() => router.push('/dashboard')}
                        className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-slate-600 hover:text-white transition-colors group">
                        <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
                        Dashboard
                    </button>
                    <span className="text-[9px] font-black uppercase tracking-[0.3em] text-slate-700">Availability</span>
                </div>

                {/* Hero */}
                <div className="space-y-3 pb-6 border-b border-white/[0.05]">
                    <h1 className="text-4xl md:text-5xl font-light text-white tracking-tighter">
                        When are you{' '}
                        <span className="font-semibold italic text-indigo-400">free?</span>
                    </h1>
                    <p className="text-slate-500 text-base font-medium max-w-md">
                        Paint your open hours and we'll only surface plans that actually fit your week.
                    </p>
                </div>

                {/* Tab switcher */}
                <div className="flex gap-3">
                    <TabButton active={activeTab === 'manual'} onClick={() => setActiveTab('manual')} icon={Clock} label="Draw schedule" />
                    <TabButton active={activeTab === 'import'} onClick={() => setActiveTab('import')} icon={Upload} label="Import .ics" />
                </div>

                {/* ── MANUAL TAB ── */}
                {activeTab === 'manual' && (
                    <div className="space-y-8">
                        {/* Day picker */}
                        <div className="space-y-3">
                            <p className="text-[9px] font-black uppercase tracking-[0.25em] text-slate-600">Select days</p>
                            <div className="grid grid-cols-7 gap-2">
                                {DAYS.map(d => {
                                    const k = dateKey(d)
                                    const sel = selectedDays.has(k)
                                    const isToday = k === dateKey(new Date())
                                    const hours = (freeBlocks[k] || new Set()).size
                                    return (
                                        <button key={k} onClick={() => toggleDay(d)}
                                            className={`relative flex flex-col items-center py-3 rounded-2xl border transition-all duration-300 select-none
                                                ${sel
                                                    ? 'bg-indigo-500/15 border-indigo-500/40 text-white shadow-[0_0_20px_rgba(99,102,241,0.15)]'
                                                    : 'bg-white/[0.02] border-white/[0.06] text-slate-500 hover:border-white/20 hover:text-slate-300'}`}>
                                            <span className="text-[9px] font-black uppercase tracking-widest opacity-60">{DAY_NAMES[d.getDay()]}</span>
                                            <span className={`text-xl font-bold leading-tight mt-0.5 ${sel ? 'text-white' : ''}`}>{d.getDate()}</span>
                                            <span className="text-[9px] opacity-40 mt-0.5">{MONTH_NAMES[d.getMonth()]}</span>
                                            {isToday && <span className="absolute bottom-2 w-1 h-1 rounded-full bg-indigo-400" />}
                                            {hours > 0 && (
                                                <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-emerald-500 text-[8px] font-black text-white flex items-center justify-center">{hours}</span>
                                            )}
                                        </button>
                                    )
                                })}
                            </div>
                        </div>

                        {/* Day tabs + time grid */}
                        {selectedDays.size > 0 && (
                            <div className="space-y-5">
                                <div className="flex gap-2 flex-wrap">
                                    {[...selectedDays].sort().map(k => {
                                        const d = DAYS.find(x => dateKey(x) === k)
                                        const cnt = (freeBlocks[k] || new Set()).size
                                        return (
                                            <button key={k} onClick={() => setActiveDay(k)}
                                                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider border transition-all duration-200
                                                    ${activeDay === k
                                                        ? 'bg-white/10 border-white/20 text-white'
                                                        : 'bg-transparent border-white/[0.06] text-slate-500 hover:text-white hover:border-white/15'}`}>
                                                {DAY_NAMES[d.getDay()]} {d.getDate()}
                                                {cnt > 0 && <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-400">{cnt}h</span>}
                                            </button>
                                        )
                                    })}
                                </div>

                                {activeDay && (
                                    <div className="rounded-3xl border border-white/[0.07] bg-white/[0.02] p-6 select-none">
                                        <div className="flex items-center justify-between mb-5">
                                            <p className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-600">Paint free hours</p>
                                            <p className="text-[9px] text-slate-700 font-medium">click · drag to select</p>
                                        </div>
                                        <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${HOURS.length}, 1fr)` }}>
                                            {HOURS.map((h, i) => {
                                                const free = (freeBlocks[activeDay] || new Set()).has(h)
                                                return (
                                                    <div key={h} className="flex flex-col items-center gap-1.5">
                                                        <div
                                                            onMouseDown={e => onBlockMouseDown(activeDay, h, e)}
                                                            onMouseEnter={() => onBlockMouseEnter(activeDay, h)}
                                                            className={`w-full h-14 rounded-xl cursor-pointer transition-all duration-150 border
                                                                ${free
                                                                    ? 'bg-emerald-500/25 border-emerald-400/50 shadow-[0_0_10px_rgba(52,211,153,0.15)]'
                                                                    : 'bg-white/[0.03] border-white/[0.05] hover:bg-white/[0.07] hover:border-white/15'}`}
                                                        />
                                                        <span className="text-[8px] text-slate-700 font-bold tracking-tight">{HOUR_LABELS[i]}</span>
                                                    </div>
                                                )
                                            })}
                                        </div>
                                        {totalBlocks > 0 && (
                                            <div className="mt-5 flex items-center gap-2 text-[10px] text-emerald-400 font-bold">
                                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                                {totalBlocks} free hour{totalBlocks !== 1 ? 's' : ''} across {Object.keys(freeBlocks).filter(k => (freeBlocks[k]?.size || 0) > 0).length} day{Object.keys(freeBlocks).filter(k => (freeBlocks[k]?.size || 0) > 0).length !== 1 ? 's' : ''}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        {selectedDays.size === 0 && (
                            <div className="py-16 text-center space-y-2 opacity-30">
                                <Calendar className="w-8 h-8 text-slate-600 mx-auto" />
                                <p className="text-slate-600 text-sm font-medium">Select a day above to paint your free hours</p>
                            </div>
                        )}
                    </div>
                )}

                {/* ── ICS IMPORT TAB ── */}
                {activeTab === 'import' && (
                    <div className="space-y-5 max-w-2xl">
                        {/* Drop zone */}
                        <div
                            onDragOver={e => { e.preventDefault(); setDragOver(true) }}
                            onDragLeave={() => setDragOver(false)}
                            onDrop={onDropIcs}
                            onClick={() => document.getElementById('ics-input').click()}
                            className={`relative flex flex-col items-center justify-center gap-4 p-12 rounded-3xl border-2 border-dashed cursor-pointer transition-all duration-300
                                ${dragOver
                                    ? 'border-indigo-500/60 bg-indigo-500/10'
                                    : icsFile
                                        ? 'border-emerald-500/40 bg-emerald-500/5'
                                        : 'border-white/10 bg-white/[0.02] hover:border-white/25 hover:bg-white/[0.04]'}`}>
                            <input id="ics-input" type="file" accept=".ics" className="hidden" onChange={e => handleIcsFile(e.target.files[0])} />
                            <div className={`w-14 h-14 rounded-2xl flex items-center justify-center border transition-colors
                                ${icsFile ? 'bg-emerald-500/15 border-emerald-500/30' : 'bg-white/[0.04] border-white/10'}`}>
                                {icsFile ? <CheckCircle2 className="w-7 h-7 text-emerald-400" /> : <Upload className="w-6 h-6 text-slate-500" />}
                            </div>
                            {icsFile ? (
                                <div className="text-center">
                                    <p className="font-bold text-white text-sm">{icsFile.name}</p>
                                    <p className="text-[10px] text-slate-500 mt-1 uppercase tracking-widest">Click to swap file</p>
                                </div>
                            ) : (
                                <div className="text-center space-y-1">
                                    <p className="font-bold text-white text-sm">Drop calendar file here</p>
                                    <p className="text-[10px] text-slate-600 uppercase tracking-widest">or click to browse</p>
                                    <p className="text-[10px] text-slate-700 mt-2">Google · Apple · Outlook (.ics)</p>
                                </div>
                            )}
                        </div>

                        {/* How to export */}
                        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 space-y-2.5">
                            <p className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-600 mb-3">How to export</p>
                            {[
                                ['Google Calendar', 'Settings → Import & Export → Export'],
                                ['Apple Calendar',  'File → Export → Export…'],
                                ['Outlook',         'File → Open & Export → Import/Export → Export to file'],
                            ].map(([app, steps]) => (
                                <div key={app} className="flex items-baseline gap-3">
                                    <span className="text-[10px] font-black text-slate-400 w-28 flex-shrink-0">{app}</span>
                                    <span className="text-[10px] text-slate-600">{steps}</span>
                                </div>
                            ))}
                        </div>

                        {icsLoading && (
                            <div className="flex items-center gap-3 text-indigo-400 text-xs font-bold uppercase tracking-widest py-2">
                                <div className="w-4 h-4 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
                                Parsing calendar…
                            </div>
                        )}
                        {icsError && (
                            <div className="rounded-2xl bg-rose-500/10 border border-rose-500/20 px-4 py-3 text-xs text-rose-400 font-medium">{icsError}</div>
                        )}
                        {icsPreview && (
                            <div className="rounded-3xl border border-emerald-500/20 bg-emerald-500/[0.04] p-5 space-y-4">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                        <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
                                            {icsPreview.gap_count} free slot{icsPreview.gap_count !== 1 ? 's' : ''} found
                                        </span>
                                    </div>
                                    <span className="text-[9px] text-slate-600 uppercase tracking-widest">next {icsPreview.days} days</span>
                                </div>
                                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                                    {icsPreview.free_gaps.slice(0, 20).map((g, i) => (
                                        <div key={i} className="flex items-center justify-between text-[10px] bg-white/[0.03] rounded-xl px-3 py-2 border border-white/[0.05]">
                                            <span className="text-slate-300 font-bold">
                                                {new Date(g.start).toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' })}
                                            </span>
                                            <span className="text-slate-500">
                                                {new Date(g.start).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })} – {new Date(g.end).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}
                                            </span>
                                            <span className="text-emerald-400 font-black">{g.duration_hours}h</span>
                                        </div>
                                    ))}
                                    {icsPreview.free_gaps.length > 20 && (
                                        <p className="text-center text-[9px] text-slate-600 pt-1">+ {icsPreview.free_gaps.length - 20} more</p>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* Save footer */}
                <div className="pt-4 border-t border-white/[0.04] flex items-center justify-between">
                    <button onClick={() => router.push('/dashboard')}
                        className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-700 hover:text-slate-400 transition-colors">
                        Skip for now
                    </button>
                    {saved ? (
                        <div className="flex items-center gap-2 text-emerald-400 text-sm font-bold">
                            <CheckCircle2 className="w-4 h-4" />
                            Saved — heading to your feed…
                        </div>
                    ) : (
                        <button onClick={handleSave} disabled={!canSave || saving}
                            className={`flex items-center gap-2.5 px-6 py-3 rounded-2xl text-sm font-bold tracking-wide transition-all duration-300
                                ${canSave
                                    ? 'bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 hover:bg-indigo-500/30 hover:text-white hover:shadow-[0_0_20px_rgba(99,102,241,0.3)]'
                                    : 'bg-white/[0.03] border border-white/[0.06] text-slate-600 cursor-not-allowed'}`}>
                            {saving
                                ? <span className="animate-pulse text-xs tracking-widest uppercase">Saving…</span>
                                : activeTab === 'import' && icsPreview
                                    ? <><Zap className="w-4 h-4" />Use {icsPreview.gap_count} slots<ChevronRight className="w-3.5 h-3.5 opacity-60" /></>
                                    : totalBlocks > 0
                                        ? <><Zap className="w-4 h-4" />Save {totalBlocks} hour{totalBlocks !== 1 ? 's' : ''}<ChevronRight className="w-3.5 h-3.5 opacity-60" /></>
                                        : 'Select free time first'}
                        </button>
                    )}
                </div>

            </div>
        </div>
    )
}
