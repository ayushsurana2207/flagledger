// Money and percent formatting shared by every screen (minus sign is U+2212).
export const usd = (x: number, sign = false) =>
  `${x < 0 ? '−' : sign ? '+' : ''}$${Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const usd0 = (x: number, sign = false) => `${x < 0 ? '−' : sign ? '+' : ''}$${Math.round(Math.abs(x)).toLocaleString('en-US')}`;
export const pct = (x: number, digits = 0) => `${x >= 0 ? '+' : '−'}${(Math.abs(x) * 100).toFixed(digits)}%`;
export const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
