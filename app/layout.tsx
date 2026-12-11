 import './globals.css'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'PRAESIDIUM',
  description: 'PRAESIDIUM — Piattaforma Operativa • Observatio • Defensio • Ligio',
  icons: {
    icon: '/praesidium-logo.png',
    apple: '/praesidium-logo.png',
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="it">
      <body>{children}</body>
    </html>
  )
}
