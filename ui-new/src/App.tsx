import { Routes, Route, Navigate } from 'react-router-dom'
import { lazy } from 'react'
import Layout from './components/Layout'
const Scenes = lazy(() => import('./pages/Scenes'))
const Actors = lazy(() => import('./pages/Actors'))
const Sites = lazy(() => import('./pages/Studios'))
const Files = lazy(() => import('./pages/Files'))
const PMV = lazy(() => import('./pages/PMV'))
const Settings = lazy(() => import('./pages/Settings'))
const Logs = lazy(() => import('./pages/Logs'))
const WatchHistory = lazy(() => import('./pages/WatchHistory'))
const Statistics = lazy(() => import('./pages/Statistics'))
const Achievements = lazy(() => import('./pages/Achievements'))
const Library = lazy(() => import('./pages/Library'))
const Dashboard2 = lazy(() => import('./pages/Dashboard2'))
const Discovery = lazy(() => import('./pages/Discovery'))
const MonthlyReview = lazy(() => import('./pages/MonthlyReview'))

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="home" replace />} />
        <Route path="home" element={<Discovery />} />
        <Route path="dashboard" element={<Dashboard2 />} />
        <Route path="dashboard2" element={<Navigate to="/dashboard" replace />} />
        <Route path="discovery" element={<Navigate to="/home" replace />} />
        <Route path="scenes" element={<Scenes />} />
        <Route path="sites" element={<Sites />} />
        <Route path="studios" element={<Navigate to="/sites" replace />} />
        <Route path="actors" element={<Actors />} />
        <Route path="files" element={<Files />} />
        <Route path="pmv" element={<PMV />} />
        <Route path="history" element={<WatchHistory />} />
        <Route path="library" element={<Library />} />
        <Route path="monthly-review" element={<MonthlyReview />} />
        <Route path="statistics" element={<Statistics />} />
        <Route path="achievements" element={<Achievements />} />
        <Route path="settings" element={<Settings />} />
        <Route path="logs" element={<Logs />} />
      </Route>
    </Routes>
  )
}
