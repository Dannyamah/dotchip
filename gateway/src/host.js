export const ROOT_DOMAIN = 'dotchip.xyz';

/** Splits a host into its DotChip label. '' = root domain, null = foreign host, undefined = malformed or nested. */
export function labelOf(hostname, root = ROOT_DOMAIN) {
  const host = hostname.toLowerCase();
  if (host === root) return '';
  if (!host.endsWith('.' + root)) return null;
  const label = host.slice(0, -(root.length + 1));
  // One level only: the free certificate covers *.dotchip.xyz, not *.*.dotchip.xyz. Subnames use child-parent.
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) return undefined;
  return label;
}
