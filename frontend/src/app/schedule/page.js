'use client'

import { useState, useRef, useCallback, useEffect } from 'react'
import { useRouter } from 'next/navigation'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

const HOURS = Array.from({ length: 16 }, (_, i) => i + 6)  // 6 AM → 9 PM
const HOUR_LABELS = HOURS.map(h => (h < 12 ? `${h}am` : h === 12 ? '12pm' : `${h - 12}pm`))
const USER_ID = typeof window !== 'undefined' ? (localStorage.getItem('vs_user_id') || 'demo-user') : 'demo-user'

function getNextDays(n = 14) {
    const days = []
    for (let i = 0; i < n; i++) {
        const d = new Date()
        d.setDate(d.getDate() + i)
        days.push(d)
    }
    return days
}

function dateKey(d) {
    return d.toISOString().split('T')[0]
}

function isoLocal(d, hour) {
    const localDate = new Date(d)
    localDate.setHours(hour, 0, 0, 0)
    return localDate.toISOString()
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export default function SchedulePage() {
    const router = useRouter()
    const DAYS = getNextDays(14)

    // Which days are selected for planning
    const [selectedDays, setSelectedDays] = useState(new Set())
    // Map of dateKey → Set of hour numbers that are "free"
    const [freeBlocks, setFreeBlocks] = useState({})
    // Active day being edited in the time grid
    const [activeDay, setActiveDay] = useState(null)
    // Drag state
    const dragging = useRef(false)
    const dragMode = useRef('add')  // 'add' | 'remove'

    // ICS import state
    const [icsFile, setIcsFile] = useState(null)
    const [icsPreview, setIcsPreview] = useState(null)
    const [icsLoading, setIcsLoading] = useState(false)
    const [icsError, setIcsError] = useState(null)
    const [dragOver, setDragOver] = useState(false)

    const [saving, setSaving] = useState(false)
    const [saved, setSaved] = useState(false)
    const [activeTab, setActiveTab] = useState('manual')  // 'manual' | 'import'

    // ── Hydrate existing schedule ──────────────────────────────────────────────
    useEffect(() => {
        async function loadGaps() {
            try {
                const res = await fetch(`${API_URL}/api/gaps?user_id=${USER_ID}`)
                if (!res.ok) return
                const data = await res.json()
                const gaps = data.free_gaps || []
                if (gaps.length === 0) return

                const nextBlocks = {}
                const nextDays = new Set()

                gaps.forEach(g => {
                    if (g.source === 'mock') return // Ignore mock data
                    const dk = g.date
                    nextDays.add(dk)
                    if (!nextBlocks[dk]) nextBlocks[dk] = new Set()

                    // Extract hours from start/end
                    const startH = new Date(g.start).getHours()
                    const endH = new Date(g.end).getHours()
                    for (let h = startH; h < endH; h++) {
                        if (h >= 6 && h <= 21) nextBlocks[dk].add(h)
                    }
                })

                if (Object.keys(nextBlocks).length > 0) {
                    setFreeBlocks(nextBlocks)
                    setSelectedDays(nextDays)
                }
            } catch (e) { console.error('Failed to load existing gaps:', e) }
        }
        loadGaps()
    }, [])

    // ── Day selection ──────────────────────────────────────────────────────────
    function toggleDay(d) {
        const k = dateKey(d)
        setSelectedDays(prev => {
            const next = new Set(prev)
            if (next.has(k)) {
                next.delete(k)
                if (activeDay === k) setActiveDay(null)
            } else {
                next.add(k)
                setActiveDay(k)   // auto-open time grid
            }
            return next
        })
        if (!selectedDays.has(dateKey(d))) setActiveDay(dateKey(d))
    }

    // ── Drag-to-paint time blocks ───────────────────────────────────────────────
    function toggleBlock(dayKey, hour) {
        setFreeBlocks(prev => {
            const next = { ...prev }
            const blocks = new Set(next[dayKey] || [])
            if (dragMode.current === 'add') blocks.add(hour)
            else blocks.delete(hour)
            next[dayKey] = blocks
            return next
        })
    }

    function onBlockMouseDown(dayKey, hour, e) {
        e.preventDefault()
        dragging.current = true
        const has = (freeBlocks[dayKey] || new Set()).has(hour)
        dragMode.current = has ? 'remove' : 'add'
        toggleBlock(dayKey, hour)
    }

    function onBlockMouseEnter(dayKey, hour) {
        if (dragging.current) toggleBlock(dayKey, hour)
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
            const hoursSorted = [...hoursSet].sort((a, b) => a - b)
            // Merge consecutive hours into single gap slots
            let start = hoursSorted[0]
            let prev = hoursSorted[0]
            for (let i = 1; i <= hoursSorted.length; i++) {
                const cur = hoursSorted[i]
                if (cur !== prev + 1) {
                    gaps.push({ date: dk, start: isoLocal(d, start), end: isoLocal(d, prev + 1), label: 'Free' })
                    start = cur
                }
                prev = cur
            }
        }
        return gaps
    }

    // ── ICS file handling ───────────────────────────────────────────────────────
    async function handleIcsFile(file) {
        if (!file || !file.name.endsWith('.ics')) {
            setIcsError('Please upload a valid .ics calendar file.')
            return
        }
        setIcsFile(file)
        setIcsError(null)
        setIcsPreview(null)
        setIcsLoading(true)
        try {
            const fd = new FormData()
            fd.append('file', file)
            const res = await fetch(`${API_URL}/api/calendar/import?user_id=${USER_ID}&days=14`, {
                method: 'POST',
                body: fd,
            })
            if (!res.ok) {
                const err = await res.json()
                throw new Error(err.detail || 'Parse error')
            }
            const data = await res.json()
            setIcsPreview(data)
        } catch (e) {
            setIcsError(e.message)
        } finally {
            setIcsLoading(false)
        }
    }

    function onDropIcs(e) {
        e.preventDefault()
        setDragOver(false)
        const file = e.dataTransfer.files[0]
        handleIcsFile(file)
    }

    // ── Save ───────────────────────────────────────────────────────────────────
    async function handleSave() {
        let gaps = []
        if (activeTab === 'manual') {
            gaps = buildGapsFromBlocks()
        } else if (icsPreview) {
            gaps = icsPreview.free_gaps
        }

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
        } catch (e) {
            alert('Could not save schedule: ' + e.message)
        } finally {
            setSaving(false)
        }
    }

    const totalBlocks = Object.values(freeBlocks).reduce((s, set) => s + set.size, 0)
    const canSave = activeTab === 'manual' ? totalBlocks > 0 : !!icsPreview

    return (
        <div className="min-h-[calc(100vh-5rem)] flex flex-col items-center px-4 py-10">

            {/* Hero */}
            <div className="text-center mb-8 space-y-2 max-w-2xl">
                <h1 className="text-4xl md:text-5xl font-extrabold gradient-text">Plan Your Escape</h1>
                <p className="text-slate-400">
                    Tell us when you're free — we'll only recommend trips that actually fit your schedule.
                </p>
            </div>

            {/* Tab switcher */}
            <div className="flex gap-2 mb-8 p-1 rounded-xl bg-white/5 border border-white/10">
                {[['manual', '🎨 Draw my schedule'], ['import', '📅 Import calendar (.ics)']].map(([t, label]) => (
                    <button
                        key={t}
                        onClick={() => setActiveTab(t)}
                        className={`px-5 py-2 rounded-lg text-sm font-semibold transition-all duration-200
              ${activeTab === t ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-400 hover:text-white'}`}
                    >
                        {label}
                    </button>
                ))}
            </div>

            {/* ── MANUAL TAB ── */}
            {activeTab === 'manual' && (
                <div className="w-full max-w-4xl space-y-6">

                    {/* Week strip */}
                    <div>
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest mb-3">
                            Select days you want to plan for
                        </p>
                        <div className="grid grid-cols-7 gap-1.5">
                            {DAYS.map(d => {
                                const k = dateKey(d)
                                const sel = selectedDays.has(k)
                                const isToday = k === dateKey(new Date())
                                return (
                                    <button
                                        key={k}
                                        onClick={() => toggleDay(d)}
                                        className={`flex flex-col items-center py-2 rounded-xl border-2 transition-all duration-200 select-none
                      ${sel
                                                ? 'bg-indigo-600/20 border-indigo-500 text-white shadow-lg shadow-indigo-500/20'
                                                : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/30 hover:text-white'}`}
                                    >
                                        <span className="text-[10px] font-medium">{DAY_NAMES[d.getDay()]}</span>
                                        <span className={`text-lg font-bold leading-tight ${sel ? 'text-white' : ''}`}>
                                            {d.getDate()}
                                        </span>
                                        <span className="text-[10px] text-slate-500">{MONTH_NAMES[d.getMonth()]}</span>
                                        {isToday && <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 mt-0.5" />}
                                    </button>
                                )
                            })}
                        </div>
                    </div>

                    {/* Day tabs for time grid */}
                    {selectedDays.size > 0 && (
                        <div>
                            <div className="flex gap-2 flex-wrap mb-4">
                                {[...selectedDays].sort().map(k => {
                                    const d = DAYS.find(x => dateKey(x) === k)
                                    const blockCount = (freeBlocks[k] || new Set()).size
                                    return (
                                        <button
                                            key={k}
                                            onClick={() => setActiveDay(k)}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all
                        ${activeDay === k
                                                    ? 'bg-indigo-600 border-indigo-500 text-white'
                                                    : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'}`}
                                        >
                                            {DAY_NAMES[d.getDay()]} {d.getDate()}
                                            {blockCount > 0 && (
                                                <span className="ml-1.5 bg-emerald-500/30 text-emerald-300 px-1 rounded">
                                                    {blockCount}h
                                                </span>
                                            )}
                                        </button>
                                    )
                                })}
                            </div>

                            {/* Time block grid — for the active day */}
                            {activeDay && (
                                <div className="rounded-2xl border border-white/10 bg-white/5 p-4 select-none">
                                    <p className="text-xs text-slate-500 mb-3 font-medium">
                                        Click or drag to paint your free hours — <span className="text-emerald-400">green = free</span>
                                    </p>
                                    <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${HOURS.length}, 1fr)` }}>
                                        {HOURS.map((h, i) => {
                                            const free = (freeBlocks[activeDay] || new Set()).has(h)
                                            return (
                                                <div key={h} className="flex flex-col items-center gap-1">
                                                    <div
                                                        onMouseDown={e => onBlockMouseDown(activeDay, h, e)}
                                                        onMouseEnter={() => onBlockMouseEnter(activeDay, h)}
                                                        className={`w-full h-12 rounded-lg cursor-pointer transition-all duration-150 border
                              ${free
                                                                ? 'bg-emerald-500/30 border-emerald-400/60 shadow-emerald-500/20 shadow-lg'
                                                                : 'bg-white/5 border-white/10 hover:bg-white/10 hover:border-white/20'}`}
                                                    />
                                                    <span className="text-[9px] text-slate-600 font-medium">{HOUR_LABELS[i]}</span>
                                                </div>
                                            )
                                        })}
                                    </div>
                                    {totalBlocks > 0 && (
                                        <p className="mt-3 text-xs text-emerald-400 font-medium">
                                            ✓ {totalBlocks} free hour{totalBlocks !== 1 ? 's' : ''} selected across {Object.keys(freeBlocks).filter(k => (freeBlocks[k]?.size || 0) > 0).length} day{Object.keys(freeBlocks).filter(k => (freeBlocks[k]?.size || 0) > 0).length !== 1 ? 's' : ''}
                                        </p>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {selectedDays.size === 0 && (
                        <div className="text-center py-12 text-slate-600 text-sm">
                            ↑ Select at least one day above to set your free hours
                        </div>
                    )}
                </div>
            )}

            {/* ── ICS IMPORT TAB ── */}
            {activeTab === 'import' && (
                <div className="w-full max-w-2xl space-y-5">

                    {/* Drop zone */}
                    <div
                        onDragOver={e => { e.preventDefault(); setDragOver(true) }}
                        onDragLeave={() => setDragOver(false)}
                        onDrop={onDropIcs}
                        className={`relative flex flex-col items-center justify-center gap-3 p-10 rounded-2xl border-2 border-dashed
              transition-all duration-200 cursor-pointer
              ${dragOver
                                ? 'border-indigo-400 bg-indigo-500/10'
                                : icsFile
                                    ? 'border-emerald-500/50 bg-emerald-500/5'
                                    : 'border-white/20 bg-white/5 hover:border-white/40 hover:bg-white/8'}`}
                        onClick={() => document.getElementById('ics-input').click()}
                    >
                        <input
                            id="ics-input"
                            type="file"
                            accept=".ics"
                            className="hidden"
                            onChange={e => handleIcsFile(e.target.files[0])}
                        />
                        <span className="text-5xl">{icsFile ? '📅' : '☁️'}</span>
                        {icsFile ? (
                            <div className="text-center">
                                <p className="font-semibold text-white">{icsFile.name}</p>
                                <p className="text-xs text-slate-400 mt-1">Click to choose a different file</p>
                            </div>
                        ) : (
                            <div className="text-center">
                                <p className="font-semibold text-white">Drop your calendar file here</p>
                                <p className="text-xs text-slate-500 mt-1">
                                    Supports Google Calendar, Apple Calendar, Outlook (.ics)
                                </p>
                                <p className="text-xs text-indigo-400 mt-3 font-medium">or click to browse</p>
                            </div>
                        )}
                    </div>

                    {/* How to export hint */}
                    <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-xs text-slate-400 space-y-1">
                        <p className="text-slate-300 font-semibold mb-2">How to export your calendar:</p>
                        <p>🗓 <strong className="text-slate-200">Google Calendar</strong> → Settings → Import &amp; Export → Export</p>
                        <p>🍎 <strong className="text-slate-200">Apple Calendar</strong> → File → Export → Export…</p>
                        <p>📧 <strong className="text-slate-200">Outlook</strong> → File → Open &amp; Export → Import/Export → Export to file</p>
                    </div>

                    {/* Loading */}
                    {icsLoading && (
                        <div className="flex items-center gap-3 text-indigo-400 text-sm font-medium py-4">
                            <div className="w-5 h-5 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
                            Analyzing your calendar…
                        </div>
                    )}

                    {/* Error */}
                    {icsError && (
                        <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-400">
                            ⚠ {icsError}
                        </div>
                    )}

                    {/* Preview */}
                    {icsPreview && (
                        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-5 space-y-3">
                            <div className="flex items-center justify-between">
                                <p className="font-semibold text-emerald-400">
                                    ✓ {icsPreview.gap_count} free slot{icsPreview.gap_count !== 1 ? 's' : ''} found
                                </p>
                                <span className="text-xs text-slate-500">next {icsPreview.days} days</span>
                            </div>
                            <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                                {icsPreview.free_gaps.slice(0, 20).map((g, i) => (
                                    <div key={i}
                                        className="flex items-center justify-between text-xs bg-white/5 rounded-lg px-3 py-2">
                                        <span className="text-slate-300 font-medium">
                                            {new Date(g.start).toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' })}
                                        </span>
                                        <span className="text-slate-400">
                                            {new Date(g.start).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })} –{' '}
                                            {new Date(g.end).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}
                                        </span>
                                        <span className="text-emerald-400 font-semibold">{g.duration_hours}h free</span>
                                    </div>
                                ))}
                                {icsPreview.free_gaps.length > 20 && (
                                    <p className="text-center text-xs text-slate-500 pt-1">
                                        + {icsPreview.free_gaps.length - 20} more slots
                                    </p>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* Save CTA */}
            <div className="mt-10 flex flex-col items-center gap-3">
                {saved ? (
                    <div className="text-center space-y-2 animate-fade-up">
                        <p className="text-2xl font-bold text-white">🗓 Schedule saved!</p>
                        <p className="text-slate-400 text-sm">Redirecting to your dashboard…</p>
                    </div>
                ) : (
                    <button
                        onClick={handleSave}
                        disabled={!canSave || saving}
                        className={`px-10 py-4 rounded-2xl font-bold text-white text-lg transition-all duration-300 shadow-xl
              ${canSave
                                ? 'bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-400 hover:to-purple-500 hover:scale-105 active:scale-95 shadow-indigo-500/30'
                                : 'bg-white/10 text-slate-500 cursor-not-allowed'}`}
                    >
                        {saving
                            ? 'Saving…'
                            : activeTab === 'import' && icsPreview
                                ? `Use these ${icsPreview.gap_count} slots 🚀`
                                : totalBlocks > 0
                                    ? `Save ${totalBlocks} free hour${totalBlocks !== 1 ? 's' : ''} `
                                    : 'Select some free time first'}
                    </button>
                )}
                <button
                    onClick={() => router.push('/dashboard')}
                    className="text-xs text-slate-500 hover:text-slate-300 transition-colors"
                >
                    Skip for now
                </button>
            </div>
        </div>
    )
}
