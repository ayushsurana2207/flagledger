// Small presentational pieces shared by the app pages.

export function HealthChip({ status }: { status: string }) {
  const map: Record<string, [string, string]> = { unhealthy: ['pill-bad', 'Unhealthy'], healthy: ['pill-ok', 'Healthy'], unknown: ['', 'Not measured'] };
  const [cls, label] = map[status] ?? map.unknown;
  return <span className={`pill ${cls}`} style={{ height: 24, color: status === 'unhealthy' ? 'var(--pink)' : status === 'healthy' ? 'var(--lime)' : 'var(--faint)' }}>{label}</span>;
}
