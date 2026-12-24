import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { Layout } from './components/Layout'
import { Home } from './pages/Home'
import { GamesMenu } from './pages/GamesMenu'
import { LogicDefensePage } from './pages/LogicDefensePage'
import { LogicAscensionPage } from './pages/LogicAscensionPage'
import { LogicInvadersLanding } from './pages/LogicInvadersLanding'
import { LogicFrictionPage } from './pages/LogicFrictionPage'
const LogicTetrisPage = lazy(() => import('./pages/LogicTetrisPage'))
const LogicBattlePage = lazy(() => import('./pages/LogicBattlePage'))
import { LabPage } from './pages/LabPage'
import { MaterialsPage } from './pages/MaterialsPage'
import { LessonPage } from './pages/LessonPage'
const ExamRepositoryPage = lazy(() => import('./pages/ExamRepositoryPage'))
const CVPrintHeadlessPage = lazy(() => import('./pages/CVPrintHeadlessPage'))
import { SobrePage } from './pages/SobrePage'
import { DiarioIndexPage } from './pages/DiarioIndexPage'
import { DiarioPostPage } from './pages/DiarioPostPage'
import { CVMaker } from './pages/CVMaker'
import { OcorrenciasPage } from './pages/OcorrenciasPage'
import { ApiPortPage } from './pages/ApiPortPage'
import PrivacyPolicy from './pages/PrivacyPolicy'
import TermsOfUse from './pages/TermsOfUse'
import { NotFoundPage } from './pages/NotFoundPage'
import './styles/game.css'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Dedicated Headless Print Shell (Zero Portal Chrome — used by API v3 / CLI / MCP PDF Engine) */}
        <Route
          path="/__cv_print"
          element={
            <Suspense fallback={null}>
              <CVPrintHeadlessPage />
            </Suspense>
          }
        />

        {/* All portal routes share the Layout (Navbar + Footer) */}
        <Route element={<Layout />}>
          <Route path="/"                          element={<Home />} />
          <Route path="/jogos"                     element={<GamesMenu />} />
          <Route path="/jogos/logic-defense"       element={<LogicDefensePage />} />
          <Route path="/jogos/logic-ascension"     element={<LogicAscensionPage />} />
          <Route path="/jogos/logic-invaders"      element={<LogicInvadersLanding />} />
          <Route path="/jogos/logic-friction"      element={<LogicFrictionPage />} />
          <Route
            path="/jogos/logic-tetris"
            element={
              <Suspense fallback={<div className="min-h-screen bg-[#040711] flex items-center justify-center text-cyan-300 font-mono text-sm">Carregando Logic Tetris (Genesis Edition)...</div>}>
                <LogicTetrisPage />
              </Suspense>
            }
          />
          <Route
            path="/jogos/logic-battle"
            element={
              <Suspense fallback={<div className="min-h-screen bg-[#040711] flex items-center justify-center text-cyan-300 font-mono text-sm">Carregando Logic Battle (Genesis Edition)...</div>}>
                <LogicBattlePage />
              </Suspense>
            }
          />
          <Route path="/laboratorio"               element={<LabPage />} />
          <Route path="/cv-maker"                  element={<CVMaker />} />
          <Route path="/laboratorio/cv-maker"      element={<CVMaker />} />
          <Route path="/laboratorio/ocorrencias"   element={<OcorrenciasPage />} />
          <Route path="/laboratorio/api-port"      element={<ApiPortPage />} />
          <Route path="/repositorio"               element={<MaterialsPage />} />
          <Route
            path="/repositorio/enem"
            element={
              <Suspense fallback={<div className="min-h-screen bg-[#07070f] flex items-center justify-center text-sky-300 text-sm">Carregando Repositório ENEM...</div>}>
                <ExamRepositoryPage key="enem" exame="enem" />
              </Suspense>
            }
          />
          <Route
            path="/repositorio/senai"
            element={
              <Suspense fallback={<div className="min-h-screen bg-[#07070f] flex items-center justify-center text-amber-300 text-sm">Carregando Repositório SENAI...</div>}>
                <ExamRepositoryPage key="senai" exame="senai" />
              </Suspense>
            }
          />
          <Route
            path="/repositorio/etec"
            element={
              <Suspense fallback={<div className="min-h-screen bg-[#07070f] flex items-center justify-center text-emerald-300 text-sm">Carregando Repositório ETEC...</div>}>
                <ExamRepositoryPage key="etec" exame="etec" />
              </Suspense>
            }
          />
          {/* Dynamic lesson reading page — /repositorio/equacao-balanca etc. */}
          <Route path="/repositorio/:slug"         element={<LessonPage />} />
          <Route path="/diario"                    element={<DiarioIndexPage />} />
          <Route path="/diario/:slug"              element={<DiarioPostPage />} />
          <Route path="/sobre"                     element={<SobrePage />} />
          <Route path="/privacidade"               element={<PrivacyPolicy />} />
          <Route path="/termos"                    element={<TermsOfUse />} />
          <Route path="*"                          element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
