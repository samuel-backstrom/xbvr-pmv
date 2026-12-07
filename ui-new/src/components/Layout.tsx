import { DashboardPreview } from './LoadingPreview'
import { Outlet } from 'react-router-dom'
import { Suspense } from 'react'
import Sidebar from './Sidebar'
import CommandPalette from './CommandPalette'
import SceneDetailModal from './SceneDetailModal'
import ActorDetailModal from './ActorDetailModal'
import SocketBridge from './SocketBridge'
import { useAppStore } from '../store'
import { useNarrowScreen } from '../lib/use-narrow-screen'

export default function Layout() {
  const savedCollapsed = useAppStore((s) => s.sidebarCollapsed)
  const collapsed = useNarrowScreen() || savedCollapsed

  return (
    <div className="flex h-screen overflow-hidden">
      <SocketBridge />
      <Sidebar />
      <main
        className={`flex-1 overflow-y-auto transition-all duration-300
          ${collapsed ? 'ml-16' : 'ml-56'}`}
      >
        <div className="p-6 min-h-screen">
          <Suspense fallback={<DashboardPreview label="Loading page" />}>
            <Outlet />
          </Suspense>
        </div>
      </main>
      <CommandPalette />
      <SceneDetailModal />
      <ActorDetailModal />
    </div>
  )
}
