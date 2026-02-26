'use client'

import { usePathname } from 'next/navigation'

// Pages where the footer should be hidden (full-screen standalone pages)
const HIDDEN_ON = ['/']

// Prefix patterns where footer should also be hidden
const HIDDEN_PREFIXES = ['/event/']

export default function FooterWrapper() {
    const pathname = usePathname()
    if (HIDDEN_ON.includes(pathname) || HIDDEN_PREFIXES.some(p => pathname.startsWith(p))) return null

    return (
        <footer className="py-12 px-8 border-t border-white/5 bg-black/20">
            <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-8">
                <a href="/dashboard" className="flex items-center gap-3 opacity-50 hover:opacity-100 transition-opacity">
                    <span className="text-2xl">🌀</span>
                    <div className="flex flex-col items-start translate-y-0.5">
                        <span className="font-bold text-xl tracking-tighter text-white leading-none">VibeShift</span>
                        <span className="text-[8px] uppercase tracking-[0.3em] font-bold text-slate-500 mt-1">Escape the Ordinary</span>
                    </div>
                </a>
                <nav className="flex items-center gap-6">
                    <a href="/dashboard" className="text-[10px] font-black uppercase tracking-widest text-slate-600 hover:text-slate-300 transition-colors">Dashboard</a>
                    <a href="/trips" className="text-[10px] font-black uppercase tracking-widest text-slate-600 hover:text-purple-400 transition-colors flex items-center gap-1.5">
                        <span>🗺️</span> Trips
                    </a>
                    <a href="/mood" className="text-[10px] font-black uppercase tracking-widest text-slate-600 hover:text-slate-300 transition-colors">Mood</a>
                    <a href="/profile" className="text-[10px] font-black uppercase tracking-widest text-slate-600 hover:text-slate-300 transition-colors">Profile</a>
                </nav>
                <p className="text-[10px] text-slate-600 font-bold tracking-widest uppercase">
                    Built with precision &bull; KRaft Kafka &amp; AI
                </p>
            </div>
        </footer>
    )
}
