import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ChevronDown, Copy, ExternalLink, Loader2, LogOut, RotateCw, Wallet } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import WalletName from './WalletName';
import QrCode from './QrCode';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useHitz } from '@/hooks/useHitz';
import { useHitzWallet } from '@/hooks/useHitzWallet';
import { useUsdcDevBalance } from '@/hooks/useUsdcDevBalance';
import { useToast } from '@/hooks/use-toast';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { amount } from '@/lib/format';
import { playConnect } from '@/lib/sound';
import { copyText } from '@/lib/share';
import { currentPhoneUrl, SOLFLARE_DOWNLOAD, solflareBrowseLink } from '@/lib/walletEnv';
import { cn } from '@/lib/utils';

interface Props {
  size?: 'sm' | 'lg';
  block?: boolean;
  className?: string;
  /** Show the connect error / cancelled message under the button. */
  showMessage?: boolean;
}

/** Solflare-only connect button and connected pill (.sol name or short address + test USDC). */
export default function SolflareConnectButton({ size = 'sm', block = false, className, showMessage = size === 'lg' }: Props) {
  const { status, message, address, env, connect, disconnect } = useHitzWallet();
  const { balance } = useHitz();
  const devBalance = useUsdcDevBalance(address ?? undefined);
  const { toast } = useToast();
  const icon = size === 'lg' ? 'h-5 w-5' : 'h-4 w-4';
  const [installOpen, setInstallOpen] = useState(false);

  // Chime once when a wallet goes from not connected to connected. Not on a page load that restores an old session:
  // that happens before the first tap, and the sound layer ignores everything until then.
  const prevAddress = useRef<string | null | undefined>(address);
  useEffect(() => {
    if (!prevAddress.current && address) playConnect();
    prevAddress.current = address;
  }, [address]);

  if (status === 'unavailable') {
    // Desktop without the extension: install it, or carry on from a phone via QR code. Never a dead end.
    return (
      <>
        <button type="button" onClick={() => setInstallOpen(true)} className={cn(actionButtonVariants({ tone: 'primary', size, block }), className)}>
          <Wallet className={icon} strokeWidth={2.5} /> Install Solflare
        </button>
        <Dialog open={installOpen} onOpenChange={setInstallOpen}>
          <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-md overflow-y-auto rounded-3xl border-hairline bg-surface p-5">
            <DialogHeader className="text-left">
              <DialogTitle className="font-display text-2xl uppercase">Connect Solflare</DialogTitle>
              <DialogDescription className="text-sm text-muted-foreground">
                HITZ works with the Solflare wallet. Install the browser extension, then reload this page. Or use your phone.
              </DialogDescription>
            </DialogHeader>
            <a href={SOLFLARE_DOWNLOAD} target="_blank" rel="noreferrer" className={actionButtonVariants({ tone: 'hit', size: 'md', block: true })}>
              <ExternalLink className="h-4 w-4" /> Install the extension
            </a>
            <div className="flex items-center gap-4 rounded-2xl border border-hairline bg-surface-sunken p-4">
              <QrCode value={currentPhoneUrl()} size={132} className="shrink-0" />
              <p className="min-w-0 text-xs text-muted-foreground">
                <span className="block text-sm font-semibold text-foreground">Open hitz.rip on your phone</span>
                Scan with your camera. On iPhone or Android you can then connect with the Solflare app.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void copyText(currentPhoneUrl()).then((ok) => toast(ok ? { title: 'Link copied' } : { title: 'Copy failed', variant: 'destructive' }))}
              className={actionButtonVariants({ tone: 'ghost', size: 'md', block: true })}
            >
              <Copy className="h-4 w-4" /> Copy link
            </button>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  if (!address) {
    const failed = status === 'rejected' || status === 'error';
    return (
      <div className={cn('flex flex-col gap-2', block && 'w-full')}>
        <button
          type="button"
          onClick={connect}
          disabled={status === 'connecting'}
          className={cn(actionButtonVariants({ tone: 'primary', size, block }), className)}
        >
          {status === 'connecting' ? (
            <Loader2 className={cn(icon, 'animate-spin')} />
          ) : failed ? (
            <RotateCw className={icon} strokeWidth={2.5} />
          ) : (
            <Wallet className={icon} strokeWidth={2.5} />
          )}
          {status === 'connecting' ? 'Connecting…' : failed ? 'Retry Solflare' : env === 'ios' ? 'Open in Solflare' : 'Connect Solflare'}
        </button>
        {showMessage && failed && message && (
          <p role="alert" className={cn('text-xs', status === 'rejected' ? 'text-muted-foreground' : 'text-brick')}>
            {message}
            {status === 'error' && env === 'desktop' ? (
              <>
                {' '}
                <a href={SOLFLARE_DOWNLOAD} target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-4">
                  Install Solflare
                </a>
              </>
            ) : null}
          </p>
        )}
        {/* Android: signing normally opens the Solflare app through Mobile Wallet Adapter. This is the way out when it doesn't. */}
        {env === 'android' && (
          <a
            href={solflareBrowseLink()}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Open in Solflare
          </a>
        )}
      </div>
    );
  }

  const wrong = status === 'wrong-network';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            'inline-flex h-11 min-w-0 items-center gap-1.5 rounded-full border bg-surface-raised px-2.5 text-sm font-semibold tabular-nums transition-colors duration-200 ease-hitz hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-[400px]:gap-2 min-[400px]:px-3',
            wrong ? 'border-brick/60' : 'border-hairline',
            className,
          )}
        >
          {wrong ? <AlertTriangle className="h-4 w-4 shrink-0 text-brick" /> : <Wallet className="hidden h-4 w-4 shrink-0 text-muted-foreground min-[400px]:block" />}
          <WalletName address={address} className="max-w-[5.5rem] truncate min-[400px]:max-w-[8rem]" streak={false} />
          {/* The USDC balance lives only here, at every width. */}
          <span className="inline-flex shrink-0 items-baseline gap-1 border-l border-hairline pl-1.5 min-[400px]:pl-2">
            {amount(balance)}
            <span className="text-[10px] font-bold text-muted-foreground">USDC</span>
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 rounded-2xl border-hairline bg-surface p-1.5">
        <DropdownMenuLabel className="kicker px-2 py-1.5">Solflare · Devnet</DropdownMenuLabel>
        {wrong && <p className="px-2 pb-2 text-xs text-brick">{message}</p>}
        <div className="flex flex-col gap-1 px-2 pb-2 text-sm tabular-nums">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-muted-foreground">Test USDC (bets)</span>
            <span className="font-semibold">{amount(balance)}</span>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-muted-foreground">USDC-Dev (packs)</span>
            <span className="font-semibold">{devBalance == null ? '—' : amount(devBalance)}</span>
          </div>
        </div>
        <DropdownMenuItem
          className="rounded-xl"
          onSelect={() => {
            void copyText(address).then((ok) => toast(ok ? { title: 'Address copied' } : { title: 'Copy failed', description: address, variant: 'destructive' }));
          }}
        >
          <Copy className="mr-2 h-4 w-4" /> Copy address
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="rounded-xl">
          <a href={`https://solscan.io/account/${address}?cluster=devnet`} target="_blank" rel="noreferrer">
            <ExternalLink className="mr-2 h-4 w-4" /> View on Solscan
          </a>
        </DropdownMenuItem>
        <DropdownMenuSeparator className="bg-hairline" />
        <DropdownMenuItem className="rounded-xl text-brick focus:text-brick" onSelect={() => void disconnect()}>
          <LogOut className="mr-2 h-4 w-4" /> Disconnect
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
