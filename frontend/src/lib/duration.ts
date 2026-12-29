const seconds = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/** A time as people read it: "47 ms", "1,2 s". */
export function formatDuration(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${seconds.format(ms / 1000)} s`;
}
