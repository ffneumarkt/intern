import { FileText, GearSix, House, Info, Wrench, type Icon as PhosphorIcon } from '@phosphor-icons/react'
import { useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { BrowserRouter, Link, MemoryRouter, Navigate, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import AdminLogPage from './pages/AdminLogPage'
import AdminUseKindsPage from './pages/AdminUseKindsPage'
import AdminPage from './pages/AdminPage'
import CategoriesPage from './pages/CategoriesPage'
import CategoryEditPage from './pages/CategoryEditPage'
import BulkCheckPage from './pages/BulkCheckPage'
import CategoryPage from './pages/CategoryPage'
import CorrectionPage from './pages/CorrectionPage'
import DuePage from './pages/DuePage'
import MaterialStart from './pages/MaterialStart'
import StockPage from './pages/StockPage'
import TimelinePage from './pages/TimelinePage'
import VehicleStockPage from './pages/VehicleStockPage'
import ImprintPage from './pages/ImprintPage'
import InfoPage from './pages/InfoPage'
import CheckTypeEditPage from './pages/CheckTypeEditPage'
import ItemEditPage from './pages/ItemEditPage'
import ItemPage from './pages/ItemPage'
import LoginPage from './pages/LoginPage'
import NotFoundPage from './pages/NotFoundPage'
import AdminCheckTypesPage from './pages/AdminCheckTypesPage'
import AdminContactPage from './pages/AdminContactPage'
import AdminGoalsPage from './pages/AdminGoalsPage'
import AdminItemsPage from './pages/AdminItemsPage'
import AdminLocationsPage from './pages/AdminLocationsPage'
import MemberEditPage from './pages/MemberEditPage'
import MembersPage from './pages/MembersPage'
import PrivacyPage from './pages/PrivacyPage'
import RecordCheckPage from './pages/RecordCheckPage'
import RecordUsePage from './pages/RecordUsePage'
import SettingsPage from './pages/SettingsPage'
import SetupPage from './pages/SetupPage'
import StartPage from './pages/StartPage'
import TransportSettingsPage from './pages/TransportSettingsPage'
import TransportDocumentPage from './pages/TransportDocumentPage'
import { DialogProvider } from './components/useDialogs'
import { useSwipeBack } from './components/useSwipeBack'
import { content } from './content'
import { paths, requiresLogin } from './routes'
import { SessionProvider, useSession } from './session'

// Pages render nothing without a login; the redirect itself happens once, in LoginRedirect.
function RequireLogin({ children }: { children: ReactElement }) {
  const { user } = useSession()
  return user ? children : null
}

// The single redirect for a logged-out user on a page that needs a login.
function LoginRedirect() {
  const { user } = useSession()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  useEffect(() => {
    if (!user && requiresLogin(pathname)) navigate(paths.login, { replace: true })
  }, [user, pathname, navigate])
  return null
}

interface Tab {
  // Shown under the symbol; `label` names the link where it differs.
  name: string
  label?: string
  to: string
  icon: PhosphorIcon
  // Whether the tab covers the page at this address.
  covers(pathname: string): boolean
}

const { tabs: tabCopy, mainMenuAria } = content.site.nav
const startTab: Tab = { name: tabCopy.start.name, to: paths.start, icon: House, covers: (p) => p === paths.start || p === paths.login || p === paths.setup }
const documentTab: Tab = { name: tabCopy.document.name, label: tabCopy.document.label, to: paths.transportDocument, icon: FileText, covers: (p) => p === paths.transportDocument }
const infoTab: Tab = { name: tabCopy.info.name, to: paths.info, icon: Info, covers: (p) => p === paths.info || p.startsWith(`${paths.info}/`) }
const materialTab: Tab = { name: tabCopy.material.name, to: paths.dueList, icon: Wrench, covers: (p) => p === paths.dueList || p.startsWith(`${paths.dueList}/`) }
const settingsTab: Tab = { name: tabCopy.settings.name, to: paths.settings, icon: GearSix, covers: (p) => p === paths.settings || p === paths.admin || p.startsWith(`${paths.admin}/`) }

function TabBar({ onReselect }: { onReselect(): void }) {
  const { user } = useSession()
  const { pathname } = useLocation()
  const tabs = user ? [startTab, documentTab, materialTab, settingsTab] : [startTab, documentTab, infoTab]
  return (
    <nav className="app-tabs" aria-label={mainMenuAria}>
      {tabs.map(({ name, label, to, icon: Icon, covers }) => {
        const active = covers(pathname)
        return (
          <Link
            key={to}
            to={to}
            data-slot="tab"
            aria-label={label ?? name}
            aria-current={active ? 'page' : undefined}
            onClick={(e) => {
              // Tapping the active tab at its root scrolls back to top, as in iOS.
              if (pathname === to) {
                e.preventDefault()
                onReselect()
              }
            }}
          >
            {/* iOS shows the selected tab with the filled symbol. */}
            <Icon aria-hidden="true" weight={active ? 'fill' : 'regular'} />
            <span>{name}</span>
          </Link>
        )
      })}
    </nav>
  )
}

// A bookmark of the former Verwalten page, with its tab and category.
function OldManage() {
  const query = new URLSearchParams(useLocation().search)
  const category = query.get('kategorie') ?? undefined
  const tab = query.get('tab')
  const to = tab === 'standorte' ? paths.adminLocations : tab === 'pruefarten' ? paths.adminCheckTypes(category) : paths.adminItems(category)
  return <Navigate to={to} replace />
}

function Shell() {
  const material = (path: string, element: ReactElement) => <Route path={path} element={<RequireLogin>{element}</RequireLogin>} />
  const shell = useRef<HTMLDivElement>(null)
  const view = useRef<HTMLDivElement>(null)
  // Saved scroll positions per history entry, so going back lands where the user left off.
  const scrollPositions = useRef(new Map<string, number>())
  // Set by a committed swipe-back so the incoming page does not also play the pop slide animation.
  const swipedBack = useRef(false)
  // While a field has the focus the keyboard covers half the screen: the tab bar steps aside.
  const [typing, setTyping] = useState(false)
  useEffect(() => {
    const isField = (el: EventTarget | null) => el instanceof HTMLElement && el.matches('input:not([type=checkbox]):not([type=radio]), textarea, select')
    // Showing the bar again on blur must wait: a tap on a button blurs the field first, and a bar that reappears at
    // once would move the button from under the finger before the tap ends.
    let timer: ReturnType<typeof setTimeout> | undefined
    const on = (e: FocusEvent) => {
      if (isField(e.target)) {
        clearTimeout(timer)
        setTyping(true)
      }
    }
    const off = () => {
      clearTimeout(timer)
      timer = setTimeout(() => setTyping(false), 400)
    }
    document.addEventListener('focusin', on)
    document.addEventListener('focusout', off)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('focusin', on)
      document.removeEventListener('focusout', off)
    }
  }, [])
  // On iOS Safari/PWA, 100dvh stays full height when the software keyboard opens; visualViewport reports the real
  // visible height so the scroll container and sticky action bar stay above the keyboard.
  useEffect(() => {
    const vv = window.visualViewport
    const el = shell.current
    if (!vv || !el) return
    const sync = () => {
      // Only shrink when the viewport is actually narrower vertically than the layout viewport (software keyboard open).
      const keyboardOpen = window.innerHeight - vv.height > 100
      el.style.setProperty('--app-height', keyboardOpen ? `${Math.round(vv.height)}px` : '')
      if (keyboardOpen) el.setAttribute('data-keyboard', 'true')
      else el.removeAttribute('data-keyboard')
    }
    vv.addEventListener('resize', sync)
    vv.addEventListener('scroll', sync)
    sync()
    return () => {
      vv.removeEventListener('resize', sync)
      vv.removeEventListener('scroll', sync)
      el.style.removeProperty('--app-height')
      el.removeAttribute('data-keyboard')
    }
  }, [])
  const { pathname, key } = useLocation()
  const navigate = useNavigate()
  const navigationType = useNavigationType()
  // Going deeper slides the page in from the right, going back from the left; the tab roots just appear.
  const roots: string[] = [paths.start, paths.transportDocument, paths.info, paths.dueList, paths.materialDue, paths.materialTimeline, paths.materialStock, paths.settings]
  const skipPop = swipedBack.current && navigationType === 'POP'
  const motion =
    key === 'default' || roots.includes(pathname) || skipPop ? '' : navigationType === 'PUSH' ? 'push' : navigationType === 'POP' ? 'pop' : ''
  useEffect(() => {
    swipedBack.current = false
  }, [key, pathname])
  const handleSwipeCommit = useCallback(() => {
    swipedBack.current = true
  }, [])
  const handleSwipeBack = useCallback(() => {
    navigate(-1)
  }, [navigate])
  useSwipeBack(view, handleSwipeBack, key !== 'default', { onCommit: handleSwipeCommit })
  // Record the current scroll position for this history entry as the user scrolls.
  useEffect(() => {
    const el = view.current
    if (!el) return
    const onScroll = () => {
      scrollPositions.current.set(key, el.scrollTop)
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [key])
  // New pages start at the top; going back (POP) restores the saved scroll offset, retrying while async list data loads.
  useEffect(() => {
    const el = view.current
    if (!el) return
    if (navigationType !== 'POP') {
      el.scrollTop = 0
      return
    }
    const saved = scrollPositions.current.get(key) ?? 0
    if (saved <= 0) {
      el.scrollTop = 0
      return
    }
    let cancelled = false
    const cancel = () => {
      cancelled = true
    }
    const apply = () => {
      if (cancelled) return
      el.scrollTop = saved
    }
    apply()
    el.addEventListener('touchstart', cancel, { passive: true, once: true })
    el.addEventListener('wheel', cancel, { passive: true, once: true })
    const page = el.querySelector('.app-page')
    let observer: ResizeObserver | undefined
    if (page && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        apply()
        if (el.scrollTop >= saved - 2) {
          observer?.disconnect()
        }
      })
      observer.observe(page)
    }
    const timeout = setTimeout(() => observer?.disconnect(), 1500)
    return () => {
      cancelled = true
      clearTimeout(timeout)
      observer?.disconnect()
      el.removeEventListener('touchstart', cancel)
      el.removeEventListener('wheel', cancel)
    }
  }, [key, pathname, navigationType])
  const scrollToTop = useCallback(() => {
    const el = view.current
    if (!el) return
    if (typeof el.scrollTo === 'function') el.scrollTo({ top: 0, behavior: 'smooth' })
    else el.scrollTop = 0
  }, [])
  return (
    <div className="app-shell" ref={shell} data-typing={typing}>
      <div className="app-view" ref={view} data-motion={motion}>
        <Routes>
          <Route path={paths.start} element={<StartPage />} />
          <Route path={paths.login} element={<LoginPage />} />
          <Route path={paths.setup} element={<SetupPage />} />
          <Route path={paths.transportDocument} element={<TransportDocumentPage />} />
          <Route path={paths.info} element={<InfoPage />} />
          <Route path={paths.imprint} element={<ImprintPage />} />
          <Route path={paths.privacy} element={<PrivacyPage />} />
          {material(paths.dueList, <MaterialStart />)}
          {material(paths.materialDue, <DuePage />)}
          {material(paths.materialTimeline, <TimelinePage />)}
          {material(paths.materialStock, <StockPage />)}
          {material(paths.vehicleStock(), <VehicleStockPage />)}
          {material(paths.category(), <CategoryPage />)}
          {material(paths.bulkCheck(), <BulkCheckPage />)}
          {material(paths.item(), <ItemPage />)}
          {material(paths.itemEdit(), <ItemEditPage />)}
          {material(paths.itemNew(), <ItemEditPage />)}
          {material(paths.checkTypeEdit(), <CheckTypeEditPage />)}
          {material(paths.checkTypeNew(), <CheckTypeEditPage />)}
          {material(paths.recordUse, <RecordUsePage />)}
          {material(paths.recordCheck(), <RecordCheckPage />)}
          {material(paths.oldManage, <OldManage />)}
          {material(paths.settings, <SettingsPage />)}
          {material(paths.correction(), <CorrectionPage />)}
          {material(paths.admin, <AdminPage />)}
          {material(paths.adminMembers, <MembersPage />)}
          {material(paths.adminMemberNew, <MemberEditPage />)}
          {material(paths.adminMember(), <MemberEditPage />)}
          {material(paths.adminLog, <AdminLogPage />)}
          {material(paths.adminCategories, <CategoriesPage />)}
          {material(paths.adminCategoryNew, <CategoryEditPage />)}
          {material(paths.adminCategory(), <CategoryEditPage />)}
          {material(paths.adminItems(), <AdminItemsPage />)}
          {material(paths.adminCheckTypes(), <AdminCheckTypesPage />)}
          {material(paths.adminUseKinds, <AdminUseKindsPage />)}
          {material(paths.adminLocations, <AdminLocationsPage />)}
          {material(paths.adminGoals(), <AdminGoalsPage />)}
          {material(paths.adminContact, <AdminContactPage />)}
          {material(paths.adminTransport, <TransportSettingsPage />)}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </div>
      <TabBar onReselect={scrollToTop} />
    </div>
  )
}

function Router({ initialPath, children }: { initialPath?: string; children: ReactNode }) {
  if (initialPath) return <MemoryRouter initialEntries={[initialPath]}>{children}</MemoryRouter>
  return <BrowserRouter>{children}</BrowserRouter>
}

export default function App({ initialPath }: { initialPath?: string }) {
  return (
    <SessionProvider>
      <DialogProvider>
        <Router initialPath={initialPath}>
          <LoginRedirect />
          <Shell />
        </Router>
      </DialogProvider>
    </SessionProvider>
  )
}
