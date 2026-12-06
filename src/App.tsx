import { lazy, Suspense, useCallback, useMemo, type ReactNode } from 'react';
import { Navigate, Routes, Route, useParams } from 'react-router-dom';
import { Toaster } from '@/components/ui/toaster';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletAdapterNetwork, WalletReadyState, type Adapter, type WalletError } from '@solana/wallet-adapter-base';
import { SolflareWalletAdapter } from '@solana/wallet-adapter-solflare';
import { clusterApiUrl } from '@solana/web3.js';
import AppShell from './components/AppShell';
import { HELIUS_RPC_DEVNET } from './lib/rips/rpc';
import ErrorBoundary from './components/ErrorBoundary';
import HitzStoreProvider from './components/HitzStoreProvider';
import HitzWalletProvider, { MWA, SOLFLARE } from './components/HitzWalletProvider';
import { walletErrorBus } from './lib/hitzWalletContext';
import RouteFallback, { ListSkeleton, MarketSkeleton, PortfolioSkeleton, ReceiptSkeleton, RipperSkeleton } from './components/RouteFallback';
import Index from './pages/Index';
import NotFound from './pages/NotFound';

// Everything except the lobby loads on demand, each with a skeleton that matches its layout.
const DevRips = lazy(() => import('./pages/DevRips'));
const LiveMarket = lazy(() => import('./pages/LiveMarket'));
const Overlay = lazy(() => import('./pages/Overlay'));
const Portfolio = lazy(() => import('./pages/Portfolio'));
const RipperDashboard = lazy(() => import('./pages/RipperDashboard'));
const SettlementReceipt = lazy(() => import('./pages/SettlementReceipt'));
const Profile = lazy(() => import('./pages/Profile'));
const Leaders = lazy(() => import('./pages/Leaders'));

const page = (node: ReactNode, fallback: ReactNode) => <Suspense fallback={fallback}>{node}</Suspense>;

/** Old /live/:id links keep working. */
const LegacyLiveRedirect = () => {
    const { id } = useParams();
    return <Navigate to={`/market/${id}`} replace />;
};

const App = () => {
    const network = WalletAdapterNetwork.Devnet;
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
                        <ErrorBoundary>
                            <Suspense fallback={<RouteFallback />}>
                                <Routes>
                                    {/* Chrome-less, transparent: OBS browser source */}
                                    <Route path="/overlay/:ripId" element={page(<Overlay />, null)} />
                                    <Route element={<AppShell />}>
                                        <Route path="/" element={<Index />} />
                                        <Route path="/market/:id" element={page(<LiveMarket />, <MarketSkeleton />)} />
                                        <Route path="/market/:sessionId/result" element={page(<SettlementReceipt />, <ReceiptSkeleton />)} />
                                        <Route path="/me" element={page(<Portfolio />, <PortfolioSkeleton />)} />
                                        <Route path="/u/:handle" element={page(<Profile />, <PortfolioSkeleton />)} />
                                        <Route path="/leaders" element={page(<Leaders />, <ListSkeleton />)} />
                                        <Route path="/ripper" element={page(<RipperDashboard />, <RipperSkeleton />)} />
                                        <Route path="/dev/rips" element={page(<DevRips />, <ListSkeleton />)} />
                                        <Route path="/rip" element={<Navigate to="/ripper" replace />} />
                                        <Route path="/rip/select" element={<Navigate to="/ripper" replace />} />
                                        <Route path="/live/:id" element={<LegacyLiveRedirect />} />
                                        <Route path="/portfolio" element={<Navigate to="/me" replace />} />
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
