import type { Sponsor } from "@/lib/sponsors";

/* Small, labeled sponsor text. It never covers content, never opens by itself
   and never pushes the layout around: the space is part of the normal flow. */

export function SponsorLine({ sponsor, className = "" }: { sponsor: Sponsor | null; className?: string }) {
  if (!sponsor) return null;
  return (
    <div className={`sponsor-line ${className}`.trim()} aria-label="Sponsor">
      <span className="sponsor-tag">Sponsored</span>
      <a href={sponsor.url} target="_blank" rel="noopener noreferrer sponsored">
        {sponsor.text}
      </a>
      <span className="sponsor-by">· {sponsor.name}</span>
    </div>
  );
}

export function SponsorCard({ sponsor }: { sponsor: Sponsor | null }) {
  if (!sponsor) return null;
  return (
    <div className="panel sponsor-card">
      <div className="panel-head">
        <h2>Sponsored</h2>
        <span className="pill">{sponsor.name}</span>
      </div>
      <div className="panel-body">
        <a href={sponsor.url} target="_blank" rel="noopener noreferrer sponsored" className="sponsor-link">
          {sponsor.text}
        </a>
        <p className="note" style={{ marginTop: 6 }}>
          Sponsored text. It comes from this server, loads no tracker and never opens by itself.
        </p>
      </div>
    </div>
  );
}
