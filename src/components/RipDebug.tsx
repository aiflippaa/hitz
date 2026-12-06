import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

/** Debug panels are for developers only: they show when the URL has ?debug=1. */
export const debugEnabled = (): boolean => {
  try {
    return new URLSearchParams(window.location.search).get('debug') === '1';
  } catch {
    return false;
  }
};

/** Raw trace of the last Test/Real rip attempt: generatePack request and response, and each step's result. */
export default function RipDebug({ debug }: { debug: unknown }) {
  const [copied, setCopied] = useState(false);
  if (!debugEnabled()) return null;
  const text = JSON.stringify(debug, null, 2);
  return (
    <details className="mt-3 rounded-2xl border border-hairline bg-surface-sunken p-3 text-left" open>
      <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground">Rip debug</summary>
      <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-all font-mono text-[10px] leading-relaxed text-foreground">{text}</pre>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard.writeText(text).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
        className="mt-2 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-muted-foreground hover:text-foreground"
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </details>
  );
}
