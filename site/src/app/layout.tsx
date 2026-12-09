import type { Metadata } from 'next'
import { ThemeProvider } from '@/components/ThemeProvider'
import { SITE_NAME } from '@/lib/site'
import './globals.css'
export const metadata: Metadata = {
  title: `${SITE_NAME}: airport immigration queues`,
  description:
    'Enter your landing time and see how crowded immigration is likely to be, and whether fast track is worth booking.',
}
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  )
}
