import './globals.css'
import FooterWrapper from '@/components/FooterWrapper'

export const metadata = {
    title: 'VibeShift — Your Mood-Powered Escape Engine',
    description: 'AI-powered activity recommendations based on your mood and calendar.',
}

export default function RootLayout({ children }) {
    return (
        <html lang="en">
            <body className="bg-[#0f0f1a] text-slate-100 min-h-screen antialiased flex flex-col">
                <main className="flex-1 page-enter">
                    {children}
                </main>
                <FooterWrapper />
            </body>
        </html>
    )
}
