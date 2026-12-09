'use client'
import { ThemeProvider as NextThemesProvider } from 'next-themes'

/**
 * Follows the system theme until the visitor picks one; the choice is kept in localStorage under
 * the legacy page's key, so a saved choice carries over. next-themes' inline script sets the
 * .light or .dark class on <html> before first paint (the job of the old inline script in <head>).
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      storageKey="asha-theme"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  )
}
