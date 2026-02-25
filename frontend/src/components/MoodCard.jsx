'use client'

import { useState } from 'react'

/**
 * MoodCard — full-width swipeable mood card stack.
 * Uses CSS transforms for the stack effect (no Swiper dep for the stack visuals).
 * Swiper CSS is still imported globally for any future use.
 */

export default function MoodCard({ moods, activeIndex, onChangeIndex, onSelect, loading, confirmed }) {

    const [dragState, setDragState] = useState({ dragging: false, startX: 0, deltaX: 0 })

    function handlePointerDown(e) {
        if (confirmed || loading) return
        setDragState({ dragging: true, startX: e.clientX ?? e.touches?.[0]?.clientX ?? 0, deltaX: 0 })
    }

    function handlePointerMove(e) {
        if (!dragState.dragging) return
        const clientX = e.clientX ?? e.touches?.[0]?.clientX ?? 0
        setDragState((s) => ({ ...s, deltaX: clientX - s.startX }))
    }

    function handlePointerUp() {
        if (!dragState.dragging) return
        const { deltaX } = dragState
        setDragState({ dragging: false, startX: 0, deltaX: 0 })
        if (deltaX < -60 && activeIndex < moods.length - 1) onChangeIndex(activeIndex + 1)
        if (deltaX > 60 && activeIndex > 0) onChangeIndex(activeIndex - 1)
    }

    const mood = moods[activeIndex]

    return (
        <div
            className="relative select-none"
            style={{ height: 420 }}
            onMouseDown={handlePointerDown}
            onMouseMove={handlePointerMove}
            onMouseUp={handlePointerUp}
            onMouseLeave={handlePointerUp}
            onTouchStart={handlePointerDown}
            onTouchMove={handlePointerMove}
            onTouchEnd={handlePointerUp}
        >
            {/* Background stack cards */}
            {[2, 1].map((offset) => {
                const idx = activeIndex + offset
                if (idx >= moods.length) return null
                const m = moods[idx]
                return (
                    <div
                        key={m.id}
                        className={`absolute inset-0 rounded-3xl bg-gradient-to-br ${m.gradient} opacity-30`}
                        style={{
                            transform: `translateY(${offset * 12}px) scale(${1 - offset * 0.05})`,
                            zIndex: 10 - offset,
                        }}
                    />
                )
            })}

            {/* Active card */}
            <div
                className={`absolute inset-0 rounded-3xl bg-gradient-to-br ${mood.gradient}
                    shadow-2xl ${mood.glow} cursor-grab active:cursor-grabbing
                    flex flex-col items-center justify-center gap-4 p-8
                    transition-transform duration-200 select-none`}
                style={{
                    zIndex: 20,
                    transform: `translateX(${dragState.deltaX * 0.4}px) rotate(${dragState.deltaX * 0.03}deg)`,
                }}
            >
                {/* Decorative blobs */}
                <div className="absolute top-6 right-6 w-24 h-24 rounded-full bg-white/10 blur-2xl" />
                <div className="absolute bottom-10 left-4 w-16 h-16 rounded-full bg-black/10 blur-xl" />

                <div className="relative z-10 text-center space-y-3">
                    <span className="text-8xl drop-shadow-lg" role="img" aria-label={mood.label}>
                        {mood.emoji}
                    </span>
                    <h2 className="text-3xl font-extrabold text-white drop-shadow">{mood.label}</h2>
                    <p className="text-white/75 text-sm font-medium">{mood.subtitle}</p>

                    {/* Vibe hint */}
                    <div className="flex items-center justify-center gap-1.5 mt-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-white/60" />
                        <p className="text-white/60 text-xs">{mood.wants}</p>
                    </div>
                </div>

                {/* Swipe hint */}
                <div className="absolute bottom-8 left-0 right-0 flex justify-center gap-6 text-white/40 text-xs font-medium">
                    {activeIndex > 0 && <span>← Swipe back</span>}
                    {activeIndex < moods.length - 1 && <span>Swipe next →</span>}
                </div>
            </div>

            {/* Select button — lives below the card stack */}
            <button
                onClick={() => !loading && !confirmed && onSelect(mood)}
                disabled={loading || confirmed}
                className={`absolute -bottom-16 left-1/2 -translate-x-1/2 z-30
                    px-8 py-3 rounded-2xl font-bold text-white text-base
                    bg-gradient-to-r ${mood.gradient}
                    shadow-xl transition-all duration-200
                    hover:scale-105 active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed
                    whitespace-nowrap`}
            >
                {loading ? 'Setting vibe…' : confirmed ? '✓ Vibe set!' : `This is my vibe ✨`}
            </button>
        </div>
    )
}
