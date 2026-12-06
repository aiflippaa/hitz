import { useWallet } from '@solana/wallet-adapter-react';
import { useState } from 'react';
import ActionButton from './ActionButton';
import { useToast } from '@/hooks/use-toast';
import { claimUsername, USERNAME_RE } from '@/lib/profiles';

/** Claim (or change) a unique username by signing a free message in Solflare. No transaction, no fee. */
export default function UsernameClaim({ current, onClaimed }: { current?: string | null; onClaimed?: (username: string) => void }) {
  const { publicKey, signMessage } = useWallet();
  const { toast } = useToast();
  const [value, setValue] = useState(current ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wallet = publicKey?.toBase58();
  const valid = USERNAME_RE.test(value);

  const submit = async () => {
    if (!wallet || !valid || busy) return;
    if (!signMessage) {
      setError('This wallet cannot sign messages. Use Solflare to claim a username.');
      return;
    }
    setBusy(true);
    setError(null);
    const res = await claimUsername({ wallet, username: value, signMessage });
    setBusy(false);
    if (res.ok) {
      toast({ title: `You are @${res.username}`, description: 'Shown on your markets, bets, leaderboard rows and share cards.' });
      onClaimed?.(res.username);
    } else {
      setError(res.error);
    }
  };

  return (
    <section className="hitz-card flex flex-col gap-3 p-4">
      <div>
        <p className="kicker">{current ? 'Change username' : 'Claim a username'}</p>
        <p className="mt-1 text-xs text-muted-foreground">3 to 15 letters, numbers or underscores. Unique. You sign a free message in Solflare: no transaction, no fee.</p>
      </div>
      <label className="flex items-baseline gap-1 rounded-2xl border border-hairline bg-surface-sunken px-4 py-3 focus-within:border-foreground/60">
        <span className="font-display text-2xl text-muted-foreground">@</span>
        <input
          value={value}
          maxLength={15}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => {
            setError(null);
            setValue(e.target.value.replace(/[^A-Za-z0-9_]/g, ''));
          }}
          className="w-full bg-transparent font-display text-3xl leading-none outline-none"
          aria-label="Username"
          placeholder="yourname"
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-brick">
          {error}
        </p>
      )}
      <ActionButton tone="primary" size="lg" block disabled={!valid || busy || value === current} onClick={() => void submit()}>
        {busy ? 'Confirm in Solflare…' : current ? 'Change username' : 'Claim username'}
      </ActionButton>
    </section>
  );
}
