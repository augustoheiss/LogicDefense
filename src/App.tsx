import { Component, lazy, Suspense, type ErrorInfo, type ReactNode } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { Layout } from './components/Layout'
import { Home } from './pages/Home'
import { GamesMenu } from './pages/GamesMenu'
import { LogicDefensePage } from './pages/LogicDefensePage'
const LogicAscensionPage = lazy(() =>
  import('./pages/LogicAscensionPage').then((m) => ({ default: m.LogicAscensionPage })),
)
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

const CHUNK_RELOAD_KEY = 'heisslab_chunk_reload_at'

function isDynamicImportError(error: unknown): boolean {
  const msg = error instanceof Error ? `${error.name}: ${error.message}` : String(error ?? '')
  return /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(msg)
}

interface RouteErrorBoundaryState {
  hasError: boolean
  isChunkError: boolean
}

class RouteErrorBoundary extends Component<{ children: ReactNode }, RouteErrorBoundaryState> {
  state: RouteErrorBoundaryState = { hasError: false, isChunkError: false }

  static getDerivedStateFromError(error: unknown): RouteErrorBoundaryState {
    return { hasError: true, isChunkError: isDynamicImportError(error) }
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    if (isDynamicImportError(error)) {
      try {
        const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0')
        if (Date.now() - lastReload > 15_000) {
          sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()))
          window.location.reload()
          return
        }
      } catch {
        // Fallback to manual retry UI below
      }
    }
    console.error('[RouteErrorBoundary]', error)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#07070f] text-slate-100 flex flex-col items-center justify-center p-6 text-center gap-4">
          <h2 className="text-lg font-bold">
            {this.state.isChunkError
              ? 'Nova versão do portal disponível'
              : 'Não foi possível carregar esta página'}
          </h2>
          <p className="text-sm text-slate-400 max-w-md">
            {this.state.isChunkError
              ? 'Atualizamos os arquivos desta ferramenta em segundo plano. Clique abaixo para recarregar a versão mais recente.'
              : 'Ocorreu um erro inesperado ao renderizar este módulo.'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-lg bg-sky-500 text-slate-950 font-semibold text-sm cursor-pointer hover:bg-sky-400"
          >
            Recarregar página
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

export default function App() {
  return (
    <BrowserRouter>
      <RouteErrorBoundary>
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
          <Route
            path="/jogos/logic-ascension"
            element={
              <Suspense fallback={<div className="min-h-screen bg-[#060714] flex items-center justify-center text-amber-300 font-mono text-sm">Despertando Cidadela do Oráculo 3D...</div>}>
                <LogicAscensionPage />
              </Suspense>
            }
          />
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
            path="/repositorio/enem/:prova"
            element={
              <Suspense fallback={<div className="min-h-screen bg-[#07070f] flex items-center justify-center text-sky-300 text-sm">Carregando Repositório ENEM...</div>}>
                <ExamRepositoryPage key="enem" exame="enem" />
              </Suspense>
            }
          />
          <Route
            path="/repositorio/enem/:prova/:itemId"
            element={
              <Suspense fallback={<div className="min-h-screen bg-[#07070f] flex items-center justify-center text-sky-300 text-sm">Carregando Questão ENEM...</div>}>
                <ExamRepositoryPage key="enem" exame="enem" />
              </Suspense>
            }
          />
          <Route
            path="/repositorio/enem/:prova/:itemId/aula"
            element={
              <Suspense fallback={<div className="min-h-screen bg-[#07070f] flex items-center justify-center text-sky-300 text-sm">Carregando Aula Comentada ENEM...</div>}>
                <ExamRepositoryPage key="enem-aula" exame="enem" abrirAulaInicial />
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
            path="/repositorio/senai/:prova"
            element={
              <Suspense fallback={<div className="min-h-screen bg-[#07070f] flex items-center justify-center text-amber-300 text-sm">Carregando Repositório SENAI...</div>}>
                <ExamRepositoryPage key="senai" exame="senai" />
              </Suspense>
            }
          />
          <Route
            path="/repositorio/senai/:prova/:itemId"
            element={
              <Suspense fallback={<div className="min-h-screen bg-[#07070f] flex items-center justify-center text-amber-300 text-sm">Carregando Questão SENAI...</div>}>
                <ExamRepositoryPage key="senai" exame="senai" />
              </Suspense>
            }
          />
          <Route
            path="/repositorio/senai/:prova/:itemId/aula"
            element={
              <Suspense fallback={<div className="min-h-screen bg-[#07070f] flex items-center justify-center text-amber-300 text-sm">Carregando Aula Comentada SENAI...</div>}>
                <ExamRepositoryPage key="senai-aula" exame="senai" abrirAulaInicial />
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
          <Route
            path="/repositorio/etec/:prova"
            element={
              <Suspense fallback={<div className="min-h-screen bg-[#07070f] flex items-center justify-center text-emerald-300 text-sm">Carregando Repositório ETEC...</div>}>
                <ExamRepositoryPage key="etec" exame="etec" />
              </Suspense>
            }
          />
          <Route
            path="/repositorio/etec/:prova/:itemId"
            element={
              <Suspense fallback={<div className="min-h-screen bg-[#07070f] flex items-center justify-center text-emerald-300 text-sm">Carregando Questão ETEC...</div>}>
                <ExamRepositoryPage key="etec" exame="etec" />
              </Suspense>
            }
          />
          <Route
            path="/repositorio/etec/:prova/:itemId/aula"
            element={
              <Suspense fallback={<div className="min-h-screen bg-[#07070f] flex items-center justify-center text-emerald-300 text-sm">Carregando Aula Comentada ETEC...</div>}>
                <ExamRepositoryPage key="etec-aula" exame="etec" abrirAulaInicial />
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
      </RouteErrorBoundary>
    </BrowserRouter>
  )
}
