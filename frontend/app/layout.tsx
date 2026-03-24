import type { Metadata } from 'next'
import './globals.css'
import { NakamaProvider } from '../lib/NakamaContext'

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
      <body>
        <NakamaProvider>
          {children}
        </NakamaProvider>
      </body>
    </html>
  )
}
