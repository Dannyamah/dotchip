// Reads DeWEB sites from X Layer with TapeKit's kernel (MIT, vendored): resolve, pin a block, read each file and
// check its SHA-256 against the chain. Kept apart from worker.js so tests exercise the production node list.
import { createKernel, createMemoryCache, XLAYER_MAINNET } from '../vendor/tapekit-kernel/index.js';

export const rpcsOf = (env) => (env?.XLAYER_RPCS ? String(env.XLAYER_RPCS).split(',').map((s) => s.trim()).filter(Boolean) : null);

// Site files must match on two independent node operators. The kernel's default X Layer list has only two
// (OKX and dRPC), so one outage stops every site; TapeKit's own gateway added TapeTape's rate-limited proxy as
// a third on 23 Nov 2026, and so do we.
export const SITE_RPCS = [...XLAYER_MAINNET.rpcs, 'https://tapetape.org/rpc/196'];

// One kernel per isolate. With XLAYER_RPCS set, the site reader uses the same nodes as the registry reads
// (otherwise a fork or private node would resolve names on one chain and read sites from another).
let kernel = null;
export const getKernel = (env) => {
  if (kernel) return kernel;
  const rpcs = rpcsOf(env);
  return (kernel = createKernel({
    networks: [XLAYER_MAINNET], cache: createMemoryCache({ maxBytes: 32 * 1024 * 1024 }), locale: 'en',
    ...(rpcs ? { rpcUrls: { 196: rpcs }, quorum: 1 } : { rpcUrls: { 196: SITE_RPCS } }),
  }));
};

// The kernel can only turn a processor address into its number by scanning the TapeOut factory one index at a
// time (about 1,700 reads for #344), which no Worker request survives. For processors we know, ask by number
// instead ("5.2.344"): two reads. Checked on-chain with cpuAt() on 3 Dec 2026; serveTapekit still compares the
// processor the kernel resolved with the one in the name's record, so a wrong entry can't serve another site.
export const KNOWN_CPUS = new Map([
  ['0x5fe2caecced2f8c31ef73bbb0f0cee03f9bed279', 344], // TapeKit sites (DotChip publishes here)
  ['0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6', 323], // FabX
]);

/** Kernel input for a circuit: its short name when the processor is known, otherwise "0xProcessor#id". */
export function siteInput(processor, tokenId) {
  const cpu = KNOWN_CPUS.get(String(processor).toLowerCase());
  return cpu == null ? `${processor}#${tokenId}` : `${tokenId}.2.${cpu}`;
}
