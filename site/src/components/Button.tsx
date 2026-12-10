import Link from 'next/link'
import clsx from 'clsx'

// The classes are the legacy page's (globals.css): .btn is the bordered mono button, .link-btn the
// bare underlined one. Disha's utility classes come back with the restyle.
const variants = {
  outline: 'btn',
  link: 'link-btn',
}

type Common = { variant?: keyof typeof variants; className?: string; children: React.ReactNode }

/** A link styled as a button when `href` is set, otherwise a <button>. */
export function Button({
  variant = 'outline',
  className,
  children,
  ...props
}: Common &
  (
    | ({ href: string } & Omit<React.ComponentProps<typeof Link>, 'className' | 'children'>)
    | ({ href?: undefined } & Omit<React.ComponentProps<'button'>, 'className' | 'children'>)
  )) {
  const classes = clsx(variants[variant], className)
  if (props.href !== undefined) {
    return (
      <Link {...(props as React.ComponentProps<typeof Link>)} className={classes}>
        {children}
      </Link>
    )
  }
  return (
    <button type="button" {...(props as React.ComponentProps<'button'>)} className={classes}>
      {children}
    </button>
  )
}
