import { useState } from 'react';
import { useToast } from '@/hooks/use-toast';
import { useFollows } from '@/hooks/useFollows';
import { actionButtonVariants } from '@/lib/buttonVariants';

/** Follow / unfollow a ripper. Hidden on your own profile. */
export default function FollowButton({ ripper }: { ripper: string }) {
  const { me, following, toggle } = useFollows();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  if (me === ripper) return null;
  const on = following.has(ripper);

  return (
    <button
      type="button"
      disabled={busy}
      aria-pressed={on}
      onClick={async () => {
        setBusy(true);
        const r = await toggle(ripper);
        setBusy(false);
        if (!r.ok) toast({ title: 'Could not update follow', description: r.error, variant: 'destructive' });
      }}
      className={actionButtonVariants({ tone: on ? 'ghost' : 'primary', size: 'sm' })}
    >
      {on ? 'Following' : 'Follow'}
    </button>
  );
}
