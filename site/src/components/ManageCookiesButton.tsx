'use client'
import { useState } from 'react'
import dynamic from 'next/dynamic'
import { Button } from '@/components/Button'

// Loaded only when first opened.
const CookieDialog = dynamic(
  () => import('@/components/CookieDialog').then((m) => m.CookieDialog),
  {
    ssr: false,
  },
)

export function ManageCookiesButton({
  children = 'manage cookies',
}: {
  children?: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="link" onClick={() => setOpen(true)}>
        {children}
      </Button>
      {open && <CookieDialog onClose={() => setOpen(false)} />}
    </>
  )
}
