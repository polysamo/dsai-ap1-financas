import { lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useOutletContext } from 'react-router-dom';
import { FluxoPage } from './pages/FluxoPage';
import { FalhaCarregamento } from './components/FalhaCarregamento';
import { Layout } from './components/Layout';
import { DashboardPage } from './pages/DashboardPage';
import { FechamentoPage } from './pages/FechamentoPage';
import { RevisarCategoriasPage } from './pages/RevisarCategoriasPage';
import { AssinaturasPage } from './pages/AssinaturasPage';
import { CalculadorasPage } from './pages/CalculadorasPage';
import { SaudePage } from './pages/SaudePage';
import { DesejosPage } from './pages/DesejosPage';
import { EventosPage } from './pages/EventosPage';
import { BeneficiariosPage } from './pages/BeneficiariosPage';
import { DesafiosPage } from './pages/DesafiosPage';
import { AtalhosPage } from './pages/AtalhosPage';
import { NaoEncontradaPage } from './pages/NaoEncontradaPage';

const DesignPage = lazy(() => import('./pages/DesignPage').then((m) => ({ default: m.DesignPage })));

/** 404 com o botão de busca ligado ao casco. */
function NaoEncontrada() {
  const { abrirBusca } = useOutletContext<{ abrirBusca: () => void }>();
  return <NaoEncontradaPage aoBuscar={abrirBusca} />;
}
import { AlertasPage } from './pages/AlertasPage';
import { CalendarioPage } from './pages/CalendarioPage';
import { CartoesPage } from './pages/CartoesPage';
import { ConciliacaoPage } from './pages/ConciliacaoPage';
import { ContasPage } from './pages/ContasPage';
import { ConfiguracoesPage } from './pages/ConfiguracoesPage';
import { DividasPage } from './pages/DividasPage';
import { DivisaoPage } from './pages/DivisaoPage';
import { ImportarCsvPage } from './pages/ImportarCsvPage';
import { ImportarOfxPage } from './pages/ImportarOfxPage';
import { InvestimentosPage } from './pages/InvestimentosPage';
import { IndependenciaPage } from './pages/IndependenciaPage';
import { MetasPage } from './pages/MetasPage';
import { AjudaPage } from './pages/AjudaPage';
import { OrcamentoPage } from './pages/OrcamentoPage';
import { OrcamentoAnualPage } from './pages/OrcamentoAnualPage';
import { RelatoriosPage } from './pages/RelatoriosPage';
import { RegrasPage } from './pages/RegrasPage';
import { TransacoesPage } from './pages/TransacoesPage';
import { TransferenciasPage } from './pages/TransferenciasPage';
import { RevisarTransferenciasPage } from './pages/RevisarTransferenciasPage';
import { PatrimonioPage } from './pages/PatrimonioPage';
import { useSnapshot } from './state/store';
import { ArmazenamentoPersistenteProvider } from './state/armazenamentoPersistente';

/** Rotas do app; separadas do roteador para poderem ser testadas com MemoryRouter. */
export function AppRoutes() {
  const { problema } = useSnapshot();
  if (problema) {
    return (
      <ArmazenamentoPersistenteProvider>
        <FalhaCarregamento problema={problema} />
      </ArmazenamentoPersistenteProvider>
    );
  }
  return (
    <ArmazenamentoPersistenteProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<DashboardPage />} />
          <Route path="/fechamento" element={<FechamentoPage />} />
          <Route path="/revisar-categorias" element={<RevisarCategoriasPage />} />
          <Route path="/transacoes" element={<TransacoesPage />} />
          <Route path="/contas" element={<ContasPage />} />
          <Route path="/conciliacao" element={<ConciliacaoPage />} />
          <Route path="/cartoes" element={<CartoesPage />} />
          <Route path="/transferencias" element={<TransferenciasPage />} />
          <Route path="/revisar-transferencias" element={<RevisarTransferenciasPage />} />
          <Route path="/assinaturas" element={<AssinaturasPage />} />
          <Route path="/calendario" element={<CalendarioPage />} />
          <Route path="/fluxo" element={<FluxoPage />} />
          <Route path="/saude" element={<SaudePage />} />
          <Route path="/beneficiarios" element={<BeneficiariosPage />} />
          <Route path="/alertas" element={<AlertasPage />} />
          <Route path="/orcamento" element={<OrcamentoPage />} />
          <Route path="/orcamento-anual" element={<OrcamentoAnualPage />} />
          <Route path="/metas" element={<MetasPage />} />
          <Route path="/desejos" element={<DesejosPage />} />
          <Route path="/eventos" element={<EventosPage />} />
          <Route path="/desafios" element={<DesafiosPage />} />
          <Route path="/regras" element={<RegrasPage />} />
          <Route path="/investimentos" element={<InvestimentosPage />} />
          <Route path="/independencia" element={<IndependenciaPage />} />
          <Route path="/calculadoras" element={<CalculadorasPage />} />
          <Route path="/dividas" element={<DividasPage />} />
          <Route path="/divisao" element={<DivisaoPage />} />
          <Route path="/patrimonio" element={<PatrimonioPage />} />
          <Route path="/importar" element={<ImportarCsvPage />} />
          <Route path="/importar-ofx" element={<ImportarOfxPage />} />
          <Route path="/relatorios" element={<RelatoriosPage />} />
          <Route path="/configuracoes" element={<ConfiguracoesPage />} />
          <Route path="/dados" element={<Navigate to="/configuracoes" replace />} />
          <Route path="/ajuda" element={<AjudaPage />} />
          <Route path="/design" element={<DesignPage />} />
          <Route path="/atalhos" element={<AtalhosPage />} />
          <Route path="*" element={<NaoEncontrada />} />
        </Route>
      </Routes>
    </ArmazenamentoPersistenteProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
