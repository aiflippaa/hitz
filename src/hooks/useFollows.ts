import { useWallet } from '@solana/wallet-adapter-react';
import { useCallback, useEffect, useState } from 'react';
import { bumpFollow } from '@/lib/followStats';
import { supabase } from '@/lib/supabase';

/** Rippers the connected wallet follows. Follow state lives in Supabase. */
export function useFollows() {
  const { publicKey } = useWallet();
  const me = publicKey?.toBase58();
  const [following, setFollowing] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!me) {
      setFollowing(new Set());
      return;
    }
    let live = true;
    supabase
      .from('follows')
      .select('ripper')
      .eq('follower', me)
      .then(({ data }) => live && setFollowing(new Set((data ?? []).map((r: { ripper: string }) => r.ripper))));
    return () => {
      live = false;
    };
  }, [me]);

  const toggle = useCallback(
    async (ripper: string): Promise<{ ok: boolean; error?: string }> => {
      if (!me) return { ok: false, error: 'Connect your wallet to follow.' };
      const was = following.has(ripper);
      setFollowing((s) => {
        const n = new Set(s);
        if (was) n.delete(ripper);
        else n.add(ripper);
        return n;
      });
      // Followers / Following counts on every open profile change right now, not after a reload.
      bumpFollow(me, ripper, !was);
      const { error } = was
        ? await supabase.from('follows').delete().eq('follower', me).eq('ripper', ripper)
        : await supabase.from('follows').insert({ follower: me, ripper });
      if (error) {
        setFollowing((s) => {
          const n = new Set(s);
          if (was) n.add(ripper);
          else n.delete(ripper);
          return n;
        });
        bumpFollow(me, ripper, was);
        return { ok: false, error: error.message };
      }
      return { ok: true };
    },
    [me, following],
  );

  return { me, following, toggle };
}
