import { useWallet } from '@solana/wallet-adapter-react';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '@/hooks/use-toast';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { cleanStreamUrl, saveStream } from '@/lib/streams';
import { cn } from '@/lib/utils';

interface Props {
  rip: string;
  current: string | null;
  onDone?: () => void;
  className?: string;
}

/** Creator-only: add, change or remove the market's stream link. One free wallet signature, no transaction. */
export default function StreamLinkEditor({ rip, current, onDone, className }: Props) {
  const { publicKey, signMessage } = useWallet();
  const { toast } = useToast();
  const [value, setValue] = useState(current ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (url: string | null) => {
    if (!publicKey || !signMessage) {
      setError('Connect the wallet that created this market. It needs to sign a free message.');
      return;
    }
    if (url !== null && !cleanStreamUrl(url)) {
      setError('Paste a full link, for example https://twitch.tv/yourname');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await saveStream({ rip, url, wallet: publicKey.toBase58(), signMessage });
      toast({ title: url ? 'Stream link saved' : 'Stream link removed' });
      onDone?.();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(/reject|cancel|denied/i.test(msg) ? 'Signature cancelled. Nothing was saved.' : msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className={cn('flex flex-col gap-2', className)}
      onSubmit={(e) => {
        e.preventDefault();
        void save(value.trim() ? value : null);
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="kicker">Stream link</span>
        <input
          type="url"
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="https://twitch.tv/yourname"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          // 16px keeps iOS Safari from zooming on focus.
          className="w-full rounded-2xl border border-hairline bg-surface-sunken px-4 py-3 text-base outline-none focus:border-hit/60"
        />
      </label>
      <p className="text-xs text-muted-foreground">X, Twitch, YouTube, Kick, TikTok or any https link. Twitch, YouTube and Kick play right on the market page.</p>
      {error && (
        <p role="alert" className="text-sm font-semibold text-brick">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={busy || !value.trim()} className={cn(actionButtonVariants({ tone: 'hit', size: 'md' }), 'flex-1')}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Save link
        </button>
        {current && (
          <button type="button" disabled={busy} onClick={() => void save(null)} className={actionButtonVariants({ tone: 'ghost', size: 'md' })}>
            Remove
          </button>
        )}
      </div>
    </form>
  );
}
