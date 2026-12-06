import FundsPanel from '@/components/FundsPanel';

/** Always-available "Get test funds" screen (also reached from every low-balance message). */
export default function Funds() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-4xl uppercase leading-none">Get test funds</h1>
      <FundsPanel />
    </div>
  );
}
