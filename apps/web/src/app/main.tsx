import '@fontsource/silkscreen/400.css';
import '../styles/dashboard.css';
import '../styles/app.css';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './AppShell.tsx';
import { Measurement } from './components/Measurement.tsx';
import { AppProvider } from './state.tsx';
import { Landing } from './pages/Landing.tsx';
import { Login } from './pages/Login.tsx';
import { Home } from './pages/Home.tsx';
import { Games } from './pages/Games.tsx';
import { BossPage } from './pages/BossPage.tsx';
import { OverlayPage } from './pages/OverlayPage.tsx';
import { Connections } from './pages/Connections.tsx';
import { TestPage } from './pages/TestPage.tsx';
import { PlanPage } from './pages/PlanPage.tsx';
import { Account } from './pages/Account.tsx';
import { Admin } from './pages/Admin.tsx';
import { AdminAudit } from './pages/AdminAudit.tsx';
import { RacePage } from './pages/RacePage.tsx';
import { DuelPage } from './pages/DuelPage.tsx';
import { RoyalePage } from './pages/RoyalePage.tsx';
import { KitePage } from './pages/KitePage.tsx';
import { PenaltyPage } from './pages/PenaltyPage.tsx';
import { FishingPage } from './pages/FishingPage.tsx';
import { LoopPage } from './pages/LoopPage.tsx';
import { DefensePage } from './pages/DefensePage.tsx';
import { TermoPage } from './pages/TermoPage.tsx';
import { ChallengePage } from './pages/ChallengePage.tsx';
import { OnboardingPage } from './pages/Onboarding.tsx';
import { AvatarsPage } from './pages/AvatarsPage.tsx';
import { ExpeditionPage } from './pages/ExpeditionPage.tsx';
import { ShopPage } from './pages/ShopPage.tsx';
import { GiveawayPage } from './pages/GiveawayPage.tsx';
import { PublicShopPage } from './pages/PublicShop.tsx';
import { PublicFishingPage } from './pages/PublicFishing.tsx';
import { PublicRankingPage } from './pages/PublicRanking.tsx';
import { PartnerLinkPage } from './pages/PartnerLink.tsx';
import { RankingsPage } from './pages/RankingsPage.tsx';
import { PrivacyPage, TermsPage } from './pages/Legal.tsx';

// a área do parceiro traz o gerador de artes e vídeos: só carrega para quem abre
const PartnerPage = lazy(() => import('./pages/PartnerPage.tsx').then((m) => ({ default: m.PartnerPage })));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/entrar" element={<Login />} />
        <Route path="/loja/:login" element={<PublicShopPage />} />
        <Route path="/pesca/:login" element={<PublicFishingPage />} />
        <Route path="/ranking/:login" element={<PublicRankingPage />} />
        <Route path="/p/:code" element={<PartnerLinkPage />} />
        <Route path="/privacidade" element={<PrivacyPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/termos" element={<TermsPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route
          path="/app"
          element={
            <AppProvider>
              <AppShell />
            </AppProvider>
          }
        >
          <Route index element={<Home />} />
          <Route path="jogos" element={<Games />} />
          <Route path="loop" element={<LoopPage />} />
          <Route path="automatico" element={<LoopPage />} />
          <Route path="jogos/boss" element={<BossPage />} />
          <Route path="jogos/race" element={<RacePage />} />
          <Route path="jogos/corrida" element={<RacePage />} />
          <Route path="jogos/duel" element={<DuelPage />} />
          <Route path="jogos/duelo" element={<DuelPage />} />
          <Route path="jogos/royale" element={<RoyalePage />} />
          <Route path="jogos/kite" element={<KitePage />} />
          <Route path="jogos/pipa" element={<KitePage />} />
          <Route path="jogos/penalty" element={<PenaltyPage />} />
          <Route path="jogos/penaltis" element={<PenaltyPage />} />
          <Route path="jogos/termo" element={<TermoPage />} />
          <Route path="jogos/challenge" element={<ChallengePage />} />
          <Route path="comecar" element={<OnboardingPage />} />
          <Route path="jogos/avatars" element={<AvatarsPage />} />
          <Route path="avatares" element={<AvatarsPage />} />
          <Route path="jogos/expedition" element={<ExpeditionPage />} />
          <Route path="jogos/expedicao" element={<ExpeditionPage />} />
          <Route path="expedicao" element={<ExpeditionPage />} />
          <Route path="jogos/shop" element={<ShopPage />} />
          <Route path="jogos/giveaway" element={<GiveawayPage />} />
          <Route path="sorteio" element={<GiveawayPage />} />
          <Route path="loja" element={<ShopPage />} />
          <Route path="jogos/desafios" element={<ChallengePage />} />
          <Route path="jogos/defense" element={<DefensePage />} />
          <Route path="jogos/defesa" element={<DefensePage />} />
          <Route path="jogos/fishing" element={<FishingPage />} />
          <Route path="jogos/pescaria" element={<FishingPage />} />
          <Route path="overlay" element={<OverlayPage />} />
          <Route path="conexoes" element={<Connections />} />
          <Route path="testar" element={<TestPage />} />
          <Route path="plano" element={<PlanPage />} />
          <Route path="conta" element={<Account />} />
          <Route path="rankings" element={<RankingsPage />} />
          <Route
            path="parceiros"
            element={
              <Suspense fallback={<div className="loading">Carregando…</div>}>
                <PartnerPage />
              </Suspense>
            }
          />
          <Route path="admin" element={<Admin />} />
          <Route path="admin/canal/:id" element={<AdminAudit />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Measurement />
    </BrowserRouter>
  </StrictMode>,
);
