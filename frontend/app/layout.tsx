import type { Metadata } from 'next'
import './globals.css'
import { NakamaProvider } from '../lib/NakamaContext'
import SiteHeader from '../components/SiteHeader'
import SiteFooter from '../components/SiteFooter'

export const metadata: Metadata = {
  title: 'Lila - Tic Tac Toe',
  description: 'Multiplayer Tic Tac Toe with Nakama',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
        <NakamaProvider>
          <SiteHeader />
          <div style={{ flex: 1 }}>
            {children}
          </div>
          <SiteFooter />
        </NakamaProvider>
      </body>
    </html>
  )
}
