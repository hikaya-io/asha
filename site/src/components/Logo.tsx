import Link from 'next/link'
import { SITE_NAME } from '@/lib/site'

/**
 * The Asha icon and the lowercase wordmark, linking home. The icon is inline (a copy of
 * src/app/icon.svg), so the header needs no extra request and no base path.
 */
export function Logo() {
  return (
    <Link href="/" className="logo-link" aria-label={SITE_NAME}>
      <svg
        className="logo"
        viewBox="0 0 100 100"
        width={32}
        height={32}
        aria-hidden="true"
        focusable="false"
      >
        <rect width="100" height="100" rx="22.37" fill="#6D28D9" />
        <path
          fill="none"
          stroke="#fff"
          strokeWidth="13"
          strokeLinecap="round"
          d="M16 20 C48 16 70 30 70 52"
        />
        <path
          fill="none"
          stroke="#fff"
          strokeOpacity=".4"
          strokeWidth="4.5"
          strokeLinecap="round"
          d="M12 74 H88"
        />
        <circle cx="70" cy="74" r="6.5" fill="#fff" />
        <circle
          cx="70"
          cy="74"
          r="13"
          fill="none"
          stroke="#fff"
          strokeOpacity=".55"
          strokeWidth="3.5"
        />
        <circle
          cx="70"
          cy="74"
          r="20"
          fill="none"
          stroke="#fff"
          strokeOpacity=".28"
          strokeWidth="3.5"
        />
      </svg>
      <span className="logo-name">{SITE_NAME}</span>
    </Link>
  )
}
