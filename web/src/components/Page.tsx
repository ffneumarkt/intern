import { ChevronLeft } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { content } from '../content'
import { backLabel } from './backLabel'
import { Spinner } from './Spinner'
import { useGoBack } from './useGoBack'
import { usePullToRefresh } from './usePullToRefresh'

// Common page frame, as in iOS: a navigation bar (back button, the title once it scrolled away, an action on the
// right), optional rubber-band pull-to-refresh, and the content on the grey page in a centred column with a large
// title on top (see theme/ui.css).
// `grouped` is for pages of inset lists, as in the iOS settings: the column has no side padding, the lists bring
// their own margins. `fab` is an icon button for the right of the navigation bar.
export default function Page({
  title,
  back,
  grouped,
  fab,
  titleAction,
  onRefresh,
  children,
}: {
  title: string
  back?: string
  grouped?: boolean
  fab?: ReactNode
  titleAction?: ReactNode
  onRefresh?: () => Promise<void> | void
  children?: ReactNode
}) {
  const pageRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [collapsed, setCollapsed] = useState(false)
  const ptr = usePullToRefresh(pageRef, onRefresh)

  // The bar shows its own title once the large one scrolls behind the actual navigation bar height
  // (including env(safe-area-inset-top) on notched / Dynamic Island iPhones).
  useEffect(() => {
    const el = heading.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const scroller = pageRef.current?.closest<HTMLElement>('.app-view') ?? null
    const headerHeight = Math.round(headerRef.current?.getBoundingClientRect().height || 44)
    const observer = new IntersectionObserver(([entry]) => setCollapsed(!entry.isIntersecting), {
      root: scroller,
      rootMargin: `-${headerHeight}px 0px 0px 0px`,
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <div className="app-page" ref={pageRef}>
      <header className="app-header" ref={headerRef} data-collapsed={collapsed}>
        {back && <BackButton fallback={back} />}
        <div className="app-title" aria-hidden="true">
          {title}
        </div>
        {fab && <div className="app-actions">{fab}</div>}
      </header>
      {onRefresh && (
        <div
          className="app-ptr"
          data-dragging={ptr.dragging ? 'true' : undefined}
          data-refreshing={ptr.refreshing ? 'true' : undefined}
          style={{ height: ptr.pull }}
        >
          {ptr.pull > 6 && (
            <Spinner spinning={ptr.refreshing} progress={Math.min(1, ptr.pull / 56)} label={content.site.common.status.refreshing} />
          )}
        </div>
      )}
      <main>
        <div className={grouped ? 'ui-page ui-page--flat' : 'ui-page'}>
          <div className="page-heading-row">
            <h1 className="page-heading" ref={heading}>
              {title}
            </h1>
            {titleAction}
          </div>
          {children}
        </div>
      </main>
    </div>
  )
}

function BackButton({ fallback }: { fallback: string }) {
  const goBack = useGoBack(fallback)
  return (
    <button type="button" className="app-back" aria-label={content.site.nav.back.ariaLabel} onClick={goBack}>
      <ChevronLeft aria-hidden="true" />
      <span aria-hidden="true">{backLabel(fallback)}</span>
    </button>
  )
}
