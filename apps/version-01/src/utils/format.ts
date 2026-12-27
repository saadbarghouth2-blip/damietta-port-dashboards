export const nf = new Intl.NumberFormat('en-US');
export const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
export const nf1 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
export const nf2 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

export function asNumber(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function asText(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'number') return Number.isFinite(value) ? nf2.format(value) : '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
}

export function area(value: unknown): string {
  const v = asNumber(value);
  if (!v) return '—';
  if (Math.abs(v) >= 1_000_000) return `${nf2.format(v / 1_000_000)} كم²`;
  return `${nf0.format(v)} م²`;
}

export function length(value: unknown): string {
  const v = asNumber(value);
  if (!v) return '—';
  if (Math.abs(v) >= 1000) return `${nf2.format(v / 1000)} كم`;
  return `${nf0.format(v)} م`;
}

export function delta(value: number): string {
  if (value > 0) return `+${nf0.format(value)}`;
  if (value < 0) return nf0.format(value);
  return '0';
}

export function pct(part: number, total: number): string {
  if (!total) return '0%';
  return `${Math.max(2, Math.min(100, (part / total) * 100))}%`;
}

export function ratio(part: number, total: number): number {
  if (!total) return 0;
  return Math.max(0, Math.min(1, part / total));
}

export function createFormatters(locale = 'en-US', labels = { none: '—', yes: 'Yes', no: 'No' }) {
  const n0 = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const n2 = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  return {
    number(value: unknown, digits = 0) {
      const n = Number(value);
      if (!Number.isFinite(n)) return labels.none;
      return new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(n);
    },
    text(value: unknown) {
      if (value === null || value === undefined || value === '') return labels.none;
      if (typeof value === 'number') return Number.isFinite(value) ? n2.format(value) : labels.none;
      if (typeof value === 'boolean') return value ? labels.yes : labels.no;
      return String(value);
    },
    area(value: unknown) {
      const v = asNumber(value);
      if (!v) return labels.none;
      if (Math.abs(v) >= 1_000_000) return `${n2.format(v / 1_000_000)} km²`;
      return `${n0.format(v)} m²`;
    },
    length(value: unknown) {
      const v = asNumber(value);
      if (!v) return labels.none;
      if (Math.abs(v) >= 1000) return `${n2.format(v / 1000)} km`;
      return `${n0.format(v)} m`;
    },
    delta(value: number) {
      if (value > 0) return `+${n0.format(value)}`;
      if (value < 0) return n0.format(value);
      return '0';
    }
  };
}
