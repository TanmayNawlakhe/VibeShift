/** @type {import('tailwindcss').Config} */
module.exports = {
    content: [
        './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
        './src/components/**/*.{js,ts,jsx,tsx,mdx}',
        './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    ],
    theme: {
        extend: {
            fontFamily: {
                sans: ['Inter', 'system-ui', 'sans-serif'],
            },
            colors: {
                vibe: {
                    nature: '#22c55e',   // green  — Park, Hiking, Peaceful
                    energy: '#ef4444',   // red    — High Energy, Exhilarating
                    chill: '#6366f1',   // indigo — Relaxing, Chill, Serene
                    romantic: '#ec4899',   // pink   — Romantic, Nostalgic
                    euphoric: '#f59e0b',   // amber  — Euphoric, Adventurous
                    intense: '#8b5cf6',   // violet — Intense, Social
                    neutral: '#64748b',   // slate  — fallback
                },
                surface: {
                    DEFAULT: '#0f0f1a',
                    card: '#1a1a2e',
                    glass: 'rgba(255,255,255,0.05)',
                },
            },
            backdropBlur: {
                xs: '2px',
            },
            animation: {
                'slide-in': 'slideIn 0.4s ease-out',
                'fade-up': 'fadeUp 0.5s ease-out',
                'pulse-glow': 'pulseGlow 2s ease-in-out infinite',
            },
            keyframes: {
                slideIn: {
                    '0%': { transform: 'translateX(60px)', opacity: '0' },
                    '100%': { transform: 'translateX(0)', opacity: '1' },
                },
                fadeUp: {
                    '0%': { transform: 'translateY(20px)', opacity: '0' },
                    '100%': { transform: 'translateY(0)', opacity: '1' },
                },
                pulseGlow: {
                    '0%, 100%': { boxShadow: '0 0 20px rgba(99,102,241,0.3)' },
                    '50%': { boxShadow: '0 0 40px rgba(99,102,241,0.7)' },
                },
            },
        },
    },
    plugins: [],
}
