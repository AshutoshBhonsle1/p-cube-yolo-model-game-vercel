import type { Metadata } from 'next'
import { Caveat, Black_Ops_One, Inter } from 'next/font/google'
import './globals.css'

const caveat = Caveat({ subsets: ['latin'], variable: '--font-caveat' })
const stencil = Black_Ops_One({ weight: '400', subsets: ['latin'], variable: '--font-stencil' })
const sans = Inter({ subsets: ['latin'], variable: '--font-sans' })

export const metadata: Metadata = {
  title: 'Human vs Machine: Fire Rescue',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${caveat.variable} ${stencil.variable} ${sans.variable} font-sans`}>
        {children}
      </body>
    </html>
  )
}