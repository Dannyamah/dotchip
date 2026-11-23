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
