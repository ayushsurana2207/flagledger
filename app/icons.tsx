import Link from 'next/link';

type P = { size?: number; color?: string };
const svg = (size: number, children: React.ReactNode, color = 'currentColor', sw = 2.2) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{children}</svg>
);

export const Check = ({ size = 13, color = 'var(--lime)' }: P) => svg(size, <path d="M5 12l5 5L20 7" />, color, 2.6);
export const Arrow = ({ size = 14 }: P) => svg(size, <path d="M5 12h14M13 6l6 6-6 6" />);
export const External = ({ size = 11 }: P) => svg(size, <path d="M7 17 17 7M8 7h9v9" />);
export const Warn = ({ size = 13 }: P) => svg(size, <path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />);
export const Shield = ({ size = 14, color = 'var(--lime)' }: P) => svg(size, <path d="M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6z" />, color, 2);
export const Play = ({ size = 12 }: P) => <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M7 4v16l13-8z" /></svg>;
export const Reset = ({ size = 13 }: P) => svg(size, <path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" />, 'currentColor', 2);

export function Logo({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--fg)', fontWeight: 600, fontSize: 17, letterSpacing: '-0.01em' }}>
      <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden>
        <rect x="1" y="1" width="24" height="24" rx="7" fill="#141414" stroke="rgba(255,255,255,0.14)" />
        <path d="M7 10h7M7 13.5h12M7 17h5" stroke="#fafafa" strokeWidth="1.7" strokeLinecap="round" />
        <circle cx="18" cy="10" r="2" fill="#a3e635" />
      </svg>
      FlagLedger
    </Link>
  );
}
