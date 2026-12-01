import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import './index.css'
import './App.css'
import { Layout } from './components/Layout.tsx'
import DealNaoEncontrado from './pages/DealNaoEncontrado.tsx'
import Novo from './pages/Novo.tsx'
import Painel from './pages/Painel.tsx'
import Recibos from './pages/Recibos.tsx'
import Reputacao from './pages/Reputacao.tsx'
import Tribunal from './pages/Tribunal.tsx'
import { WalletProviderComponent } from './lib/WalletProvider.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <WalletProviderComponent>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Painel />} />
            <Route path="novo" element={<Novo />} />
            <Route path="tribunal" element={<Tribunal />} />
            <Route path="recibos" element={<Recibos />} />
            <Route path="reputacao" element={<Reputacao />} />
            <Route path="deals/:id" element={<DealNaoEncontrado />} />
          </Route>
        </Routes>
      </WalletProviderComponent>
    </BrowserRouter>
  </StrictMode>,
)
