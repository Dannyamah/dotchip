// Phase 0 name map, hardcoded. Phase 1 replaces this with a read of the DotChip registry on X Layer.
//
// kind 'tapekit': the gateway reads the site's files from TapeKit's SiteRegistry, checks each file's
//   SHA-256 against the on-chain hash and serves it, so the visitor stays on <label>.dotchip.xyz.
// kind 'fabx': the gateway answers with a 302 to FabX's own gateway. FabX only counts traffic rewards
//   for visits through r1-<container>-deweb.fabx.tech, so proxying would cost the owner their rewards.

export const NAMES = Object.freeze({
  // 1.2.344.tape (processor #344 "testtheWho" on X Layer, token #1): TapeKit's own live sample site, 15 files.
  // Note: 1858.2.323 is NOT a TapeKit site. Its TapeKit container was never opened; it lives on FabX.
  ada: { kind: 'tapekit', tape: '1.2.344' },
  // A FabX-hosted game ("像素小跳跳"), container of token #2180 on processor #323.
  jump: { kind: 'fabx', container: '0x017e2217550C323483F06d37E385767f209d3259' },
});

// Labels that never resolve to a site. www goes to the landing page.
export const RESERVED = new Set(['www', 'api', 'app', 'admin', 'mail', 'status', 'docs', 'help', 'support']);

export function fabxUrl(container) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(container)) throw new Error('bad container');
  // FabX's own template: container without 0x, lowercase.
  return `https://r1-${container.slice(2).toLowerCase()}-deweb.fabx.tech`;
}
