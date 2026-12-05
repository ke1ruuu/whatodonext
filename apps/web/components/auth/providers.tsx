'use client';

import { LoaderCircle } from 'lucide-react';

/* Provider marks are identity, not interface icons, so they are not Lucide's
   to supply (and Lucide no longer ships brand marks). They are drawn in
   `currentColor` like everything else here: this world has no hue to spend on
   someone else's logo. */

export function GitHubMark(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M12 .3a12 12 0 0 0-3.8 23.38c.6.12.83-.26.83-.57L9 21.07c-3.34.72-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.08-.74.09-.73.09-.73 1.2.09 1.83 1.24 1.83 1.24 1.07 1.83 2.8 1.3 3.49 1 .1-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.14-.3-.54-1.52.1-3.18 0 0 1-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.28-1.55 3.29-1.23 3.29-1.23.64 1.66.24 2.88.12 3.18a4.65 4.65 0 0 1 1.23 3.22c0 4.61-2.8 5.63-5.48 5.92.42.36.81 1.1.81 2.22l-.01 3.29c0 .31.2.69.82.57A12 12 0 0 0 12 .3" />
    </svg>
  );
}

export function GoogleMark(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M12.48 10.92v3.28h7.84c-.24 1.84-.85 3.19-1.79 4.13-1.14 1.15-2.93 2.4-6.05 2.4-4.83 0-8.6-3.89-8.6-8.72s3.77-8.72 8.6-8.72c2.6 0 4.5 1.03 5.9 2.35l2.31-2.31C18.75 1.44 16.13 0 12.48 0 5.87 0 .31 5.39.31 12s5.56 12 12.17 12c3.57 0 6.27-1.17 8.37-3.36 2.16-2.16 2.84-5.21 2.84-7.67 0-.76-.05-1.47-.17-2.05H12.48z" />
    </svg>
  );
}

export interface ProviderOption {
  id: string;
  label: string;
  mark: React.ReactNode;
  onSelect: () => void;
}

export function ProviderRow({ options, busy }: { options: ProviderOption[]; busy: string | null }) {
  return (
    <div className="au-alt" role="group" aria-label="Other ways to continue">
      <span className="au-alt-label">Or continue with</span>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className="btn btn-outline btn-sm"
          onClick={option.onSelect}
          aria-busy={busy === option.id}
          disabled={busy !== null && busy !== option.id}
        >
          {busy === option.id ? <LoaderCircle className="au-spin" aria-hidden="true" /> : option.mark}
          {option.label}
        </button>
      ))}
    </div>
  );
}
