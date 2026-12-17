import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Menu } from 'lucide-react'
import { Button, Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger, ThemeToggle } from '@/components/ui'
import { cn } from '@/lib/utils'
import { BrandLogo } from './brand-logo'

export const NAV_LINKS = [
  { href: '#tinh-nang', label: 'Tính năng' },
  { href: '#cach-hoat-dong', label: 'Cách hoạt động' },
  { href: '#an-toan', label: 'An toàn' },
] as const

function scrollToHash(href: string): void {
  const el = document.getElementById(href.slice(1))
  if (!el) return
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  history.replaceState(null, '', href)
}

/** Sticky translucent nav. On small screens the links move into a Sheet. */
export function LandingNav() {
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <header
      className={cn(
        'sticky top-0 z-40 border-b backdrop-blur-sm transition-colors duration-200',
        scrolled ? 'border-border-subtle bg-surface-raised/90' : 'border-transparent bg-surface-raised/70',
      )}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
        <BrandLogo />
        <nav aria-label="Điều hướng chính" className="ml-6 hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((l) => (
            <a key={l.href} href={l.href} className="rounded-input px-3 py-2.5 text-sm font-medium text-fg-muted transition-colors duration-150 hover:bg-surface-sunken hover:text-fg">
              {l.label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle className="hidden sm:inline-flex" />
          <Button asChild variant="ghost" size="md" className="hidden sm:inline-flex">
            <Link to="/login">Đăng nhập</Link>
          </Button>
          <Button asChild size="md" className="hidden sm:inline-flex">
            <Link to="/login">Dùng thử demo</Link>
          </Button>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="outline" size="icon" className="size-11 md:hidden" aria-label="Mở menu">
                <Menu aria-hidden />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-[min(20rem,90vw)]">
              <SheetHeader>
                <SheetTitle>Menu</SheetTitle>
                <SheetDescription>Đi tới một phần của trang hoặc vào bản demo.</SheetDescription>
              </SheetHeader>
              <nav aria-label="Điều hướng trên di động" className="mt-6 flex flex-col gap-1">
                {NAV_LINKS.map((l) => (
                  <SheetClose asChild key={l.href}>
                    <a
                      href={l.href}
                      onClick={(e) => {
                        e.preventDefault()
                        setOpen(false)
                        window.setTimeout(() => scrollToHash(l.href), 320)
                      }}
                      className="rounded-input flex min-h-11 items-center px-3 py-2.5 text-base font-medium text-fg hover:bg-surface-sunken"
                    >
                      {l.label}
                    </a>
                  </SheetClose>
                ))}
              </nav>
              <div className="mt-6 flex flex-col gap-2">
                <Button asChild size="lg">
                  <Link to="/login">Dùng thử demo</Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <Link to="/login">Đăng nhập</Link>
                </Button>
              </div>
              <div className="mt-auto pt-6">
                <ThemeToggle />
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  )
}
