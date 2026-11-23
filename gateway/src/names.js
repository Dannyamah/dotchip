// Gateway constants that don't come from the chain.

// Labels that never resolve to a site, whatever the registry says. All of them are also reserved in the
// Registrar, so nobody can buy one by accident. `www` serves the app; `app` is left out on purpose so the
// on-chain copy of the app can live at app.dotchip.xyz once app.chip is granted.
export const RESERVED = new Set(['www', 'api', 'admin', 'mail', 'status', 'docs', 'help', 'support']);

/** FabX's own gateway for a container: the address without 0x, lowercase. */
export function fabxUrl(container) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(container)) throw new Error('bad container');
  return `https://r1-${container.slice(2).toLowerCase()}-deweb.fabx.tech`;
}
