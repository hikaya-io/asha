import { Container } from '@/components/Container'
import { ThemeToggle } from '@/components/ThemeToggle'
import { SITE_NAME } from '@/lib/site'
/** Placeholder. The dashboard is ported from legacy/ in later steps (see AGENTS.md, "Port map"). */
export default function Home() {
  return (
    <>
      <header className="border-b border-line">
        <Container className="flex min-h-15 items-center justify-between">
          <span className="text-xl font-extrabold tracking-[-0.04em]">{SITE_NAME}</span>
          <ThemeToggle />
        </Container>
      </header>
      <main id="main">
        <Container className="py-12">
          <h1 className="text-3xl font-bold">Helping you navigate flight arrivals</h1>
          <p className="mt-4 text-muted">
            The page is being moved to Next.js. The current version is in legacy/.
          </p>
        </Container>
      </main>
    </>
  )
}
