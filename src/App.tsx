import { lazy, Suspense, useCallback, useEffect, useMemo, type ReactNode } from 'react';
import { Navigate, Routes, Route, useLocation, useParams } from 'react-router-dom';
import { Toaster } from '@/components/ui/toaster';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletAdapterNetwork, WalletReadyState, type Adapter, type WalletError } from '@solana/wallet-adapter-base';
import { SolflareWalletAdapter } from '@solana/wallet-adapter-solflare';
import { clusterApiUrl } from '@solana/web3.js';
import AppShell from './components/AppShell';
import { HELIUS_RPC_DEVNET } from './lib/rips/rpc';
import ErrorBoundary from './components/ErrorBoundary';
import { debugEnabled } from './components/RipDebug';
import HitzStoreProvider from './components/HitzStoreProvider';
import HitzWalletProvider, { MWA, SOLFLARE } from './components/HitzWalletProvider';
import { walletErrorBus } from './lib/hitzWalletContext';
import { syncClock } from './lib/clock';
import RouteFallback, { ListSkeleton, MarketSkeleton, PortfolioSkeleton, ReceiptSkeleton, RipperSkeleton } from './components/RouteFallback';
import Index from './pages/Index';
import NotFound from './pages/NotFound';

// Everything except the lobby loads on demand, each with a skeleton that matches its layout.
const DevRips = lazy(() => import('./pages/DevRips'));
const LiveMarket = lazy(() => import('./pages/LiveMarket'));
const Overlay = lazy(() => import('./pages/Overlay'));
const RipperDashboard = lazy(() => import('./pages/RipperDashboard'));
const SettlementReceipt = lazy(() => import('./pages/SettlementReceipt'));
const Profile = lazy(() => import('./pages/Profile'));
const Funds = lazy(() => import('./pages/Funds'));

const page = (node: ReactNode, fallback: ReactNode) => <Suspense fallback={fallback}>{node}</Suspense>;

/** Old /live/:id links keep working. */
const LegacyLiveRedirect = () => {
    const { id } = useParams();
    return <Navigate to={`/market/${id}`} replace />;
};

/** /s/:id is the link-preview share URL (served by a Netlify function on hitz.rip). Anywhere else it just opens the market. */
const ShareRedirect = () => {
    const { id } = useParams();
    return <Navigate to={`/market/${id}`} replace />;
};

const App = () => {
    const { pathname } = useLocation();
    const network = WalletAdapterNetwork.Devnet;

    // Countdowns run on the server's clock: measure the device clock error once on load, and again when the tab comes back.
    useEffect(() => {
        void syncClock();
        const again = () => !document.hidden && void syncClock();
        document.addEventListener('visibilitychange', again);
        return () => document.removeEventListener('visibilitychange', again);
    }, []);
    // Helius devnet for the HITZ program; public devnet if the env var is missing.
    const endpoint = useMemo(() => HELIUS_RPC_DEVNET ?? clusterApiUrl(network), [network]);

    // HITZ is Solflare-only. Wallet Standard still registers the Solflare extension / in-app wallet;
    // Mobile Wallet Adapter is added by the provider on Android.
    const wallets = useMemo(() => [new SolflareWalletAdapter({ network })], [network]);

    // Auto-connect only when Solflare is injected (extension / in-app browser) or via MWA on Android.
    // Never via the Solflare SDK redirect: that is what reloaded the page in iPhone Safari.
    const autoConnect = useCallback(
        async (adapter: Adapter) =>
            adapter.name === MWA || (adapter.name === SOLFLARE && adapter.readyState === WalletReadyState.Installed),
        [],
    );
    const onError = useCallback((error: WalletError) => walletErrorBus.emit(error), []);

    return (
        <ConnectionProvider endpoint={endpoint}>
            <WalletProvider wallets={wallets} autoConnect={autoConnect} onError={onError}>
                <HitzWalletProvider>
                    <HitzStoreProvider>
                        <ErrorBoundary resetKey={pathname}>
                            <Suspense fallback={<RouteFallback />}>
                                <Routes>
                                    {/* Chrome-less, transparent: OBS browser source */}
                                    <Route path="/overlay/:ripId" element={page(<Overlay />, null)} />
                                    <Route path="/m/:ripId/overlay" element={page(<Overlay />, null)} />
                                    <Route path="/s/:id" element={<ShareRedirect />} />
                                    <Route element={<AppShell />}>
                                        <Route path="/" element={<Index />} />
                                        <Route path="/market/:id" element={page(<LiveMarket />, <MarketSkeleton />)} />
                                        <Route path="/m/:id" element={page(<LiveMarket />, <MarketSkeleton />)} />
                                        <Route path="/m/:sessionId/result" element={page(<SettlementReceipt />, <ReceiptSkeleton />)} />
                                        <Route path="/market/:sessionId/result" element={page(<SettlementReceipt />, <ReceiptSkeleton />)} />
                                        <Route path="/me" element={<Navigate to="/u/me" replace />} />
                                        <Route path="/u/:handle" element={page(<Profile />, <PortfolioSkeleton />)} />
                                        <Route path="/leaders" element={<Navigate to="/#leaders" replace />} />
                                        <Route path="/funds" element={page(<Funds />, <ListSkeleton />)} />
                                        <Route path="/ripper" element={page(<RipperDashboard />, <RipperSkeleton />)} />
                                        {/* Developer tools: hidden unless the URL has ?debug=1 */}
                                        <Route path="/dev/rips" element={debugEnabled() ? page(<DevRips />, <ListSkeleton />) : <Navigate to="/" replace />} />
                                        <Route path="/rip" element={<Navigate to="/ripper" replace />} />
                                        <Route path="/rip/select" element={<Navigate to="/ripper" replace />} />
                                        <Route path="/live/:id" element={<LegacyLiveRedirect />} />
                                        <Route path="/portfolio" element={<Navigate to="/u/me" replace />} />
                                        <Route path="*" element={<NotFound />} />
                                    </Route>
                                </Routes>
                            </Suspense>
                        </ErrorBoundary>
                        <Toaster />
                    </HitzStoreProvider>
                </HitzWalletProvider>
            </WalletProvider>
        </ConnectionProvider>
    );
};

export default App;
