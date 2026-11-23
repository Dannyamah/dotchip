// DotChip documentation (EN / 中文). Every fact here is checked against contracts/src, gateway/src and app/src.
// Live values (addresses, prices, fees) are not written here: the docs view reads them from config and the chain.
// Inline markup: `code` and **bold**. Block types: p, ul, ol, table, code, note, live.

export const DOCS = {
  en: [
    { group: 'Get started' },
    {
      id: 'overview', title: 'What is DotChip',
      blocks: [
        { p: 'DotChip gives websites on X Layer\'s on-chain web (DeWEB) human-readable names. A site stored on-chain is normally reached through a numeric address like `1858-2-323.tapekit.org`. With DotChip it gets a name like `ada.chip` and opens at `ada.dotchip.xyz` in any browser.' },
        { ul: [
          '**The name** (`ada.chip`) is an NFT in your wallet: an ERC-721 token in the "DotChip" collection (symbol CHIP).',
          '**The link** (`ada.dotchip.xyz`) is what you share. Browsers don\'t understand `.chip`, so the gateway at dotchip.xyz looks the name up on X Layer and serves the site.',
          '**The site** is stored either on X Layer itself, in TapeKit\'s on-chain storage inside a TapeOut circuit you hold, or on FabX, which keeps the files on IPFS and records them on X Layer.',
        ] },
        { p: 'Ownership, prices and rules live in two contracts on X Layer: **DotChip** (the registry of names and their records) and the **Registrar** (registration and renewal). The website and gateway only read them.' },
      ],
    },
    {
      id: 'quickstart', title: 'Create your first site',
      blocks: [
        { ol: [
          'Open **Create a site**. Choose **Use a template** (a title, an about text, up to 6 links and a colour) or **Upload files** (a folder that contains an `index.html`).',
          'Choose a name of 3–32 characters and how long to register it (1–10 years).',
          'Check the cost and press **Publish my site**, then confirm each step in your wallet.',
        ] },
        { table: { head: ['Step', 'What happens on-chain', 'Cost'], rows: [
          ['Register the name', '`Registrar.register`. It comes first, so the name is yours before the costlier steps.', 'Yearly price × years'],
          ['Get a gate', 'Mints 1 NAND gate on processor #344. Skipped if you already hold one.', 'NAND price'],
          ['Create your site circuit', 'Tapes out a 1-gate circuit that you own. Your site lives in its container.', 'Tape-out fee'],
          ['Set up storage', 'Opens the circuit\'s container on TapeKit. Once per circuit.', 'Container fee'],
          ['Switch the site on', '`DomainBinding.bind` for 120 months.', 'Free on X Layer'],
          ['Save files', 'One transaction per 24,000 bytes of file data.', 'Network fee'],
          ['Link the name', '`DotChip.setTarget` points the name at your circuit.', 'Network fee'],
        ] } },
        { note: 'A one-page template site needs about 7 wallet confirmations and roughly 0.09 OKB in total. See **Costs** for live numbers. If anything stops, press **Try again**: each step checks the chain first, so finished steps are skipped and never paid twice. Files already stored with the same SHA-256 are skipped too.' },
        { p: '**Uploading your own files**' },
        { ul: [
          'Each file can be up to 8.4 MB (350 × 24,000 bytes).',
          'A shared top folder is removed: `my-site/index.html` is stored as `index.html`. `.DS_Store`, `.git` and `Thumbs.db` are skipped.',
          '`index.html` is written last, so the home page only appears once everything else is stored.',
          'Scripts must be part of your site. Scripts loaded from other websites are blocked; images, styles, fonts and requests to other `https` sites are allowed.',
          'Links can be relative (`about.html`) or start with `/` (`/about.html`). Never link to your own files with a full `https://` address.',
          'Tick **Single-page app** if your app routes in the browser: unknown paths without a file extension then load `index.html`.',
        ] },
      ],
    },
    {
      id: 'existing', title: 'Name a site you already have',
      blocks: [
        { p: 'If your site is already on TapeKit or FabX, you only pay for the name.' },
        { ol: [
          'Open **Name my site** and enter the site\'s TapeKit name, such as `1.2.344` (circuit #1 on processor #344 on X Layer), its `tapekit.org` address, or `0xProcessorAddress#id`.',
          'DotChip reads the chain and shows who holds the circuit, whether it has a TapeKit site (and how many files), whether that site is switched on, and whether it has a FabX site.',
          'Connect the wallet that holds the circuit, pick a name and confirm. That\'s one transaction to register (skipped if you already own the name) and one to link.',
        ] },
        { note: 'Only the circuit\'s holder can link a name to it: `DotChip.setTarget` requires the name\'s owner to hold the circuit.' },
        { p: 'TapeKit sites are served under your name. FabX sites are redirected to FabX\'s own address (`r1-<container>-deweb.fabx.tech`), so FabX keeps counting your traffic rewards. A TapeKit site is only shown once it\'s switched on (activated on TapeKit).' },
      ],
    },
    { group: 'Names' },
    {
      id: 'names', title: 'Name rules, prices and expiry',
      blocks: [
        { table: { head: ['Rule', 'Value'], rows: [
          ['Top-level names', '3–32 characters'],
          ['Subnames', '1–32 characters'],
          ['Allowed characters', 'a–z, 0–9 and `-`. No hyphen at the start or end, and no two hyphens in a row.'],
          ['Web address of a subname', '`<sub>-<parent>.dotchip.xyz`, at most 63 characters'],
          ['Registration length', '1–10 years per purchase. A name can never be paid up more than 10 years ahead.'],
          ['Grace period', '90 days after expiry'],
        ] } },
        { live: 'prices' },
        { p: 'The price tier is decided on-chain by pricing circuit #2 on processor #344. The Registrar sends it the name\'s length as 6 bits and reads back a 2-bit tier. If that call ever fails, the Registrar uses tier 0. Any OKB you send above the price is refunded in the same transaction.' },
        { p: '**Life of a name**' },
        { ul: [
          '**Live** until its expiry date: it resolves, can be edited and can be transferred.',
          '**Grace** for 90 days after expiry: visitors see an "expired" page (HTTP 410) and records can\'t be edited or transferred, but anyone can renew it and nobody else can register it.',
          '**Released** after the grace period: anyone can register it. The new registration starts clean: website link, payment address, profile, subname rule and all old subnames are reset.',
        ] },
        { p: '**One web address per name.** Top-level names and subnames share a single address space: the subname `my.site.chip` would use `my-site.dotchip.xyz`, the same address as the name `my-site.chip`. Only one of them can exist; whoever registers first gets it.' },
        { p: '**Transfers.** Names are standard ERC-721 tokens (token ID = the name\'s namehash as a number). A transfer keeps the name\'s records, but the website is only shown if the new owner also holds the linked circuit. Names that aren\'t live can\'t be transferred.' },
        { p: '**Reserved names.** 24 names are reserved and can\'t be registered: okx, okb, xlayer, x-layer, okxwallet, okx-wallet, tapeout, tape-out, tapekit, tapesend, fabx, deweb, hashport, dotchip, app, api, www, docs, status, admin, mail, support, help, wallet. The contract owner can grant a reserved name to an address of its choosing, meant for the brand the name protects, for one free year. It can also freeze the list permanently, after which no new names can be reserved.' },
      ],
    },
    {
      id: 'manage', title: 'Managing a name',
      blocks: [
        { p: 'Open a name from **My names**. The tabs below are shown to its owner while the name is live.' },
        { table: { head: ['Tab', 'What you can do'], rows: [
          ['Website', 'Create a new site for the name, or connect a circuit you hold (TapeKit name or `0xProcessor#id`). You can also disconnect the site.'],
          ['Profile', 'Public text records: About (`description`), Website (`url`), X (`com.twitter`), GitHub (`com.github`). Plus a payment address (`addr`), where people should send OKB.'],
          ['Subnames', 'Choose who can claim subnames and at what price, and give subnames away for free.'],
          ['Settings', 'Renew for 1–10 years. **Use as my name** sets your primary (reverse) name, which apps show instead of your address. It\'s only shown while the name is live and still owned by you.'],
        ] } },
        { p: '**Website status.** The status is re-checked on every read, so it can never claim a site you no longer control.' },
        { table: { head: ['Status', 'Meaning', 'Visitors see'], rows: [
          ['Live', 'The name\'s owner holds the linked circuit.', 'The site'],
          ['Live (listed for sale)', 'As above, but the circuit is listed on the official TapeOut market.', 'The site'],
          ['Site hidden: circuit moved', 'The circuit now belongs to someone else.', 'The name\'s profile'],
          ['Site missing', 'The circuit no longer exists.', 'The name\'s profile'],
          ['No website yet', 'No circuit linked.', 'The name\'s profile'],
        ] } },
        { p: 'Anyone can renew any name, for example to gift it time or keep a community name alive.' },
      ],
    },
    {
      id: 'subnames', title: 'Subnames and claim rules',
      blocks: [
        { p: 'The owner of a top-level name can always create subnames for anyone, for free (**Subnames → Give a subname to someone**). To let other people claim subnames themselves, choose a rule:' },
        { table: { head: ['Rule', 'Who can claim', 'Circuit'], rows: [
          ['Only me', 'Nobody else', '—'],
          ['People on my list', 'Wallets you add to the list', '#4 on processor #344 (passes when pin 7 is on)'],
          ['Holders of a token', 'Wallets holding the token you set (ERC-20 or ERC-721 balance above 0), for subnames of 5+ characters that aren\'t all digits', '#3 on processor #344'],
          ['Custom circuit', 'Whoever your circuit allows', 'Any TapeOut circuit (see **Write your own rule circuit**)'],
        ] } },
        { ul: [
          'People claiming pay exactly your price. 95% is credited to you and 5% to the protocol. Your share builds up in the contract until you press **Withdraw** on **My names**.',
          'The person claiming always receives the subname: the rule judged their wallet, so it can\'t be claimed for someone else.',
          'Subnames live and die with the parent\'s registration. They stop working when the parent expires, and if the parent is ever released and registered again, the old subnames become invalid.',
          'There are no sub-subnames: `a.b.ada.chip` isn\'t possible.',
          'Share `dotchip.xyz/#/claim/<name>`. Visitors type a subname and see, live, what the rule reads for their wallet and whether it says Allowed or Denied.',
        ] },
        { note: 'The token-holders rule needs a token address: without one, nobody passes. The app won\'t save it without one.' },
      ],
    },
    { group: 'How it works' },
    {
      id: 'serving', title: 'How your site is served',
      blocks: [
        { p: '`dotchip.xyz` runs a gateway (a Cloudflare Worker). For each `<label>.dotchip.xyz` it calls `DotChip.resolveHost(label)` on X Layer, then:' },
        { table: { head: ['Situation', 'Visitor sees'], rows: [
          ['Name not registered, or released', 'A "not registered" page (404)'],
          ['Name expired (in grace)', 'An "expired" page (410)'],
          ['No website, circuit moved or circuit gone', 'The name\'s profile page'],
          ['TapeKit site', 'The site itself, under the name. Every file is checked against its on-chain SHA-256 before it\'s sent.'],
          ['FabX site', 'A redirect (302) to FabX\'s gateway'],
          ['System labels: www, api, admin, mail, status, docs, help, support', 'Never resolve to a site'],
        ] } },
        { ul: [
          '**Paths.** `/` loads `index.html`. A path without a file extension tries `<path>/index.html`, then the single-page-app fallback if one is set. Anything else is a 404.',
          '**Tamper check.** If a file\'s bytes don\'t match the hash stored with it on-chain, the gateway refuses to serve it (502).',
          '**Caching.** Pages are served from cache for up to 60 seconds. After that, the next visit gets the cached page while a fresh copy is fetched in the background. After you update a site, it usually shows up within a couple of minutes.',
          '**Isolation.** Site pages can only run their own scripts and can\'t be embedded in frames by other websites.',
        ] },
        { note: 'The gateway does the checking on its own server. To check a TapeKit site in your own browser instead, open it on tapekit.org (for example `1-2-344.tapekit.org`): TapeKit reads and verifies the chain directly in your browser.' },
      ],
    },
    {
      id: 'costs', title: 'Costs',
      blocks: [
        { p: 'Read live from X Layer just now:' },
        { live: 'costs' },
        { ul: [
          '**New site:** gate + tape-out + container + name. The container is a one-time TapeKit fee and is most of the cost.',
          '**Existing site:** only the name and network fees.',
          '**Network fees** on X Layer are tiny: usually well under 0.001 OKB per transaction, even when storing a full 24 KB chunk of a file.',
          '**Subname sales:** you set the price; DotChip keeps 5%.',
        ] },
      ],
    },
    {
      id: 'wallets', title: 'Wallets',
      blocks: [
        { ul: [
          'Any browser wallet that supports X Layer (chain ID 196) works. OKX Wallet is shown first. The app asks your wallet to switch to X Layer, or to add it if needed.',
          'Every transaction is simulated first. If it would fail, you see the reason in plain words before your wallet opens.',
          'Smart accounts work if they accept NFTs (ERC-721) and, to create a new site circuit, ERC-1155 tokens. OKX Wallet\'s smart account accepts both. The app checks your wallet before you pay for a new site.',
          'To get OKB on X Layer, withdraw it from an exchange and choose the **X Layer** network.',
        ] },
      ],
    },
    {
      id: 'trust', title: 'Ownership, security and trust',
      blocks: [
        { table: { head: ['Who', 'Can', 'Can\'t'], rows: [
          ['You, the name\'s owner', 'Link a site, edit the profile and payment address, set subname rules, transfer, renew', '—'],
          ['Anyone', 'Renew any name', 'Change anything else'],
          ['The contract owner', 'Reserve labels (until the list is frozen), grant a reserved name to an address for one free year, change where the 5% protocol fee goes, propose a new Registrar (it only takes effect after a public 48-hour delay)', 'Take, transfer or edit your name, change your records, or touch your site'],
        ] } },
        { ul: [
          'The DotChip registry contract can\'t be upgraded.',
          'This Registrar\'s prices are fixed. A replacement Registrar could set different prices for future registrations and renewals, but it can only register names that are free and renew existing ones.',
          'Name fees go to a treasury address fixed in the Registrar.',
          'Both contracts\' source code is published and verified on Sourcify (see **Contracts and addresses**).',
          'The gateway can\'t alter your site, because it verifies every file against the chain, but it can be unavailable. Your name and site stay on-chain and readable by any DeWEB client.',
          'Report abuse to `abuse@dotchip.xyz`.',
        ] },
      ],
    },
    { group: 'Developers' },
    {
      id: 'contracts', title: 'Contracts and addresses',
      blocks: [
        { p: 'X Layer mainnet, chain ID 196. Public RPC: `https://rpc.xlayer.tech`.' },
        { live: 'contracts' },
      ],
    },
    {
      id: 'resolve', title: 'Resolve names in your app',
      blocks: [
        { p: 'Node IDs follow ENS namehash: `node = namehash("ada.chip")`, and a name\'s token ID is that value as a uint256. For a web address, call `resolveHost` with its label (`ada`, or `blog-ada` for `blog.ada.chip`). It returns everything in one call.' },
        { code: 'cast call 0xEb3736825608665376A5824b180B9028F57D82Dc \\\n  "resolveHost(string)((bytes32,bool,address,string,uint64,address,uint256,uint8,address))" \\\n  ada --rpc-url https://rpc.xlayer.tech' },
        { p: 'The tuple is `(node, live, owner, name, expires, processor, tokenId, status, addr)`. Status: 0 none, 1 ok, 2 stale, 3 missing, 4 listed. A zero `node` means the address isn\'t held by any name.' },
        { code: "import { Contract, JsonRpcProvider } from 'ethers';\n\nconst provider = new JsonRpcProvider('https://rpc.xlayer.tech');\nconst dotchip = new Contract('0xEb3736825608665376A5824b180B9028F57D82Dc', [\n  'function resolveHost(string) view returns (tuple(bytes32 node, bool live, address owner, string name, uint64 expires, address processor, uint256 tokenId, uint8 status, address addr))',\n  'function primaryName(address) view returns (string)',\n], provider);\n\nconst r = await dotchip.resolveHost('ada');\nconsole.log(r.name, r.owner, r.status); // status 1 = live site\nconsole.log(await dotchip.primaryName('0x…')); // '' if none" },
        { table: { head: ['Read', 'Returns'], rows: [
          ['`nodeOf(label)`, `subnodeOf(parent, label)`', 'Node IDs'],
          ['`nameOf(node)`, `hostLabelOf(node)`', '`ada.chip`, `ada`'],
          ['`nameInfo(node)`', 'parent, label, expires, version, live, held'],
          ['`targetOf(node)`, `targetStatus(node)`', 'Linked circuit and its status'],
          ['`addrOf(node)`, `text(node, key)`', 'Payment address and text records'],
          ['`primaryName(address)`', 'Reverse name, or `""`'],
          ['`available(label)`', 'Whether a top-level name is free (reserved names: check Registrar `reserved(keccak256(label))`)'],
          ['`balanceOf(owner)`, `tokenOfOwnerByIndex(owner, i)`', 'An owner\'s names (ERC-721 Enumerable)'],
          ['Registrar `price(label, years)`', '(total in wei, tier)'],
        ] } },
      ],
    },
    {
      id: 'policy', title: 'Write your own rule circuit',
      blocks: [
        { p: 'A subname rule is a TapeOut circuit. When someone claims, DotChip computes the circuit\'s inputs itself, so callers can\'t fake them, and runs the circuit with `eval`.' },
        { table: { head: ['Pins', 'Input'], rows: [
          ['0–5', 'Length of the requested subname (1–32)'],
          ['6', 'Caller holds the gate token (its `balanceOf(caller)` is above 0)'],
          ['7', 'Caller is on the parent\'s allowlist'],
          ['8', 'Caller already owns at least one DotChip name'],
          ['9', 'Subname is all digits'],
          ['10', 'Subname contains a hyphen'],
          ['11–15', 'Always 0'],
        ] } },
        { ul: [
          '**Packing.** 16 input bits in 2 bytes: pin *i* is bit (*i* mod 8) of byte ⌊*i*/8⌋, least-significant bit first.',
          '**Decision.** Bit 0 of the first output byte: 1 allows, 0 denies.',
          '**Accepted circuits.** The processor must come from the TapeOut factory, and the circuit must have 1–16 inputs, at least 1 output and no state bits (checked by `setPolicy`).',
          '**Budget.** 2,000,000 gas, roughly 900 NAND gates. A revert, running out of gas or a malformed result all count as deny.',
          '**Netlist format.** 7 bytes per NAND gate: `00 | a (3 bytes) | b (3 bytes)`. Signal 0 is constant 0 and signal 1 is constant 1; inputs start at signal 2; each gate adds one new signal; the outputs are the last `nOut` signals.',
          '**Tape-out.** Mint one NAND gate per gate on the processor, then call `tapeout(netlist, nIn, nOut)` with its `TAPEOUT_FEE`.',
          '**Test.** Before attaching a circuit, call `policyInputs(parent, label, caller)` and `checkPolicy(parent, label, caller)` to see exactly what it will decide.',
        ] },
        { p: 'Reference: the built-in allowlist rule is 2 gates (output = pin 7), and the token-holders rule is 19. Both were checked on every possible input by `circuits/build.py` in the source repository.' },
      ],
    },
    { group: 'Help' },
    {
      id: 'troubleshooting', title: 'Troubleshooting',
      blocks: [
        { table: { head: ['You see', 'What it means'], rows: [
          ['"That name is already taken"', 'Someone holds it, or it\'s in its 90-day grace period.'],
          ['"Its web address is already used by another name"', 'A name with the same web address exists, e.g. `my.site.chip` blocks `my-site.chip`.'],
          ['"The name\'s owner must hold the circuit"', 'You can only link a circuit held by the wallet that owns the name.'],
          ['"This address can\'t receive gate tokens"', 'Your wallet is a contract that doesn\'t accept ERC-1155 tokens. Use another wallet, or link a circuit you already hold.'],
          ['"Not enough OKB…"', 'Top up OKB on X Layer. The review screen shows the total before you pay.'],
          ['Site shows "No website yet"', 'No circuit is linked yet. Open the name\'s Website tab.'],
          ['Site shows "circuit moved"', 'The linked circuit was sold or transferred. Link a circuit you hold.'],
          ['Old version still showing', 'Pages are cached for up to a minute. Reload after a short wait.'],
          ['"Couldn\'t reach X Layer"', 'The public nodes didn\'t answer in time, or didn\'t agree on a file. Try again in a few seconds.'],
          ['A step failed while publishing', 'Press **Try again**. Finished steps are skipped and never paid twice.'],
        ] } },
      ],
    },
  ],

  zh: [
    { group: '入门' },
    {
      id: 'overview', title: '什么是 DotChip',
      blocks: [
        { p: 'DotChip 为 X Layer 链上网络（DeWEB）中的网站提供好记的名字。链上网站通常只能通过 `1858-2-323.tapekit.org` 这样的数字地址访问；有了 DotChip，它会得到 `ada.chip` 这样的名字，在任何浏览器里打开 `ada.dotchip.xyz` 即可访问。' },
        { ul: [
          '**名字**（`ada.chip`）是你钱包里的 NFT：「DotChip」合集中的 ERC-721 代币（代号 CHIP）。',
          '**链接**（`ada.dotchip.xyz`）用来分享。浏览器不认识 `.chip`，所以 dotchip.xyz 的网关会在 X Layer 上查找这个名字，然后提供网站内容。',
          '**网站**要么直接存放在 X Layer 上（TapeKit 的链上存储里，位于你持有的 TapeOut 电路中），要么在 FabX 上（文件存在 IPFS，并在 X Layer 上登记）。',
        ] },
        { p: '所有权、价格和规则都在 X Layer 上的两个合约里：**DotChip**（名字及其记录的注册表）和 **Registrar**（注册与续费）。网站和网关只读取它们。' },
      ],
    },
    {
      id: 'quickstart', title: '创建你的第一个网站',
      blocks: [
        { ol: [
          '打开「**创建网站**」。选择「**用模板**」（标题、简介、最多 6 个链接和一种颜色）或「**上传文件**」（包含 `index.html` 的文件夹）。',
          '选择 3–32 个字符的名字和注册时长（1–10 年）。',
          '确认费用后点「**发布我的网站**」，然后在钱包里逐步确认。',
        ] },
        { table: { head: ['步骤', '链上发生了什么', '费用'], rows: [
          ['注册名字', '`Registrar.register`。放在第一步，先拿到名字再做花费更多的步骤。', '年费 × 年数'],
          ['准备一个门', '在 344 号处理器上铸造 1 个 NAND 门。已持有则跳过。', 'NAND 价格'],
          ['创建网站电路', '流片一个归你所有的单门电路，你的网站存放在它的容器里。', '流片费'],
          ['开通存储', '在 TapeKit 上开通电路的容器。每个电路一次。', '容器费'],
          ['启用网站', '`DomainBinding.bind`，120 个月。', 'X Layer 上免费'],
          ['保存文件', '每 24,000 字节文件数据一笔交易。', '网络费'],
          ['连接名字', '`DotChip.setTarget` 把名字指向你的电路。', '网络费'],
        ] } },
        { note: '单页模板网站大约需要在钱包里确认 7 次，总计约 0.09 OKB（实时数字见「**费用**」）。如果中途停了，点「**重试**」：每一步都会先查链，已完成的步骤会跳过，绝不重复收费。链上已有相同 SHA-256 的文件也会跳过。' },
        { p: '**上传自己的文件**' },
        { ul: [
          '每个文件最大 8.4 MB（350 × 24,000 字节）。',
          '共同的顶层文件夹会被去掉：`my-site/index.html` 存为 `index.html`。`.DS_Store`、`.git` 和 `Thumbs.db` 会被跳过。',
          '`index.html` 最后写入，所以首页会在其他文件都存好之后才出现。',
          '脚本必须是网站自己的。从其他网站加载的脚本会被拦截；图片、样式、字体以及对其他 `https` 网站的请求是允许的。',
          '链接可以是相对路径（`about.html`），也可以以 `/` 开头（`/about.html`）。不要用完整的 `https://` 地址链接自己的文件。',
          '如果你的应用在浏览器里做路由，勾选「**单页应用**」：没有扩展名的未知路径都会加载 `index.html`。',
        ] },
      ],
    },
    {
      id: 'existing', title: '为已有网站取名',
      blocks: [
        { p: '如果你的网站已经在 TapeKit 或 FabX 上，只需支付名字的费用。' },
        { ol: [
          '打开「**为我的网站取名**」，输入网站的 TapeKit 名字（如 `1.2.344`，即 X Layer 上 344 号处理器的 1 号电路）、它的 `tapekit.org` 地址，或 `0x处理器地址#编号`。',
          'DotChip 读取链上数据，显示谁持有这个电路、是否有 TapeKit 网站（有多少文件）、网站是否已启用，以及是否有 FabX 网站。',
          '连接持有该电路的钱包，选个名字并确认：一笔注册（如果你已持有这个名字则跳过），一笔连接。',
        ] },
        { note: '只有电路的持有人能把名字连到它：`DotChip.setTarget` 要求名字的持有人持有这个电路。' },
        { p: 'TapeKit 网站会在你的名字下直接显示。FabX 网站会跳转到 FabX 自己的地址（`r1-<container>-deweb.fabx.tech`），这样 FabX 会继续统计你的流量奖励。TapeKit 网站需要先启用（在 TapeKit 上开通）才会显示。' },
      ],
    },
    { group: '名字' },
    {
      id: 'names', title: '名字规则、价格与到期',
      blocks: [
        { table: { head: ['规则', '值'], rows: [
          ['顶级名字', '3–32 个字符'],
          ['子名', '1–32 个字符'],
          ['允许的字符', 'a–z、0–9 和 `-`。不能以连字符开头或结尾，也不能连续两个连字符。'],
          ['子名的网址', '`<子名>-<父名>.dotchip.xyz`，最多 63 个字符'],
          ['注册时长', '每次 1–10 年。名字最多只能预付到 10 年后。'],
          ['宽限期', '到期后 90 天'],
        ] } },
        { live: 'prices' },
        { p: '价格档位由 344 号处理器上的 2 号定价电路在链上决定：注册合约把名字长度以 6 位二进制发给它，读回 2 位档位。如果调用失败，注册合约使用 0 档。多付的 OKB 会在同一笔交易里退回。' },
        { p: '**名字的生命周期**' },
        { ul: [
          '**有效**：到期日之前。可以解析、编辑和转让。',
          '**宽限期**：到期后 90 天。访客看到「已到期」页面（HTTP 410），记录不能编辑、名字不能转让，但任何人都可以续费，别人也不能注册。',
          '**释放**：宽限期结束后任何人都可以注册。新的注册从零开始：网站连接、收款地址、资料、子名规则和所有旧子名都会被重置。',
        ] },
        { p: '**一个网址只属于一个名字。** 顶级名字和子名共用同一个地址空间：子名 `my.site.chip` 会用到 `my-site.dotchip.xyz`，和名字 `my-site.chip` 的网址相同。两者只能存在一个，先注册者得。' },
        { p: '**转让。** 名字是标准 ERC-721 代币（代币 ID = 名字的 namehash 数值）。转让后记录保留，但只有新持有人也持有所连接的电路时，网站才会显示。不在有效期内的名字不能转让。' },
        { p: '**保留名。** 有 24 个名字被保留、不能注册：okx、okb、xlayer、x-layer、okxwallet、okx-wallet、tapeout、tape-out、tapekit、tapesend、fabx、deweb、hashport、dotchip、app、api、www、docs、status、admin、mail、support、help、wallet。合约所有者可以把保留名授予它选定的地址（用于名字所保护的品牌），免费一年；也可以永久冻结名单，冻结后不能再新增保留名。' },
      ],
    },
    {
      id: 'manage', title: '管理名字',
      blocks: [
        { p: '从「**我的名字**」打开一个名字。名字有效期内，持有人会看到以下标签页。' },
        { table: { head: ['标签页', '能做什么'], rows: [
          ['网站', '为名字创建新网站，或连接你持有的电路（TapeKit 名字或 `0x处理器#编号`）。也可以断开网站。'],
          ['资料', '公开的文本记录：简介（`description`）、网站（`url`）、X（`com.twitter`）、GitHub（`com.github`）；以及收款地址（`addr`），即别人应当把 OKB 付到哪里。'],
          ['子名', '决定谁能以什么价格领取子名，也可以免费送出子名。'],
          ['设置', '续费 1–10 年。「**设为我的名字**」设置你的主名字（反向解析），应用会显示它而不是你的地址；仅在名字有效且仍归你所有时显示。'],
        ] } },
        { p: '**网站状态。** 每次读取都会重新检查，所以它永远不会显示一个你已不再控制的网站。' },
        { table: { head: ['状态', '含义', '访客看到'], rows: [
          ['在线', '名字的持有人持有所连接的电路。', '网站'],
          ['在线（正在挂单出售）', '同上，但电路正在官方 TapeOut 市场挂单。', '网站'],
          ['网站已隐藏：电路已转走', '电路现在属于别人。', '名字的资料页'],
          ['网站不存在', '电路已不存在。', '名字的资料页'],
          ['还没有网站', '没有连接电路。', '名字的资料页'],
        ] } },
        { p: '任何人都可以为任何名字续费，比如为朋友延长时间，或让社区名字保持有效。' },
      ],
    },
    {
      id: 'subnames', title: '子名与领取规则',
      blocks: [
        { p: '顶级名字的持有人随时可以免费为任何人创建子名（「**子名 → 送别人一个子名**」）。要让别人自己领取，请选择一条规则：' },
        { table: { head: ['规则', '谁能领取', '电路'], rows: [
          ['只有我', '其他人都不能', '—'],
          ['名单上的人', '你加进名单的钱包', '344 号处理器上的 4 号（引脚 7 为 1 时通过）'],
          ['某个代币的持有人', '持有你指定代币（ERC-20 或 ERC-721 余额大于 0）的钱包，子名需 5 个字符以上且不能全是数字', '344 号处理器上的 3 号'],
          ['自定义电路', '你的电路允许的人', '任意 TapeOut 电路（见「**编写自己的规则电路**」）'],
        ] } },
        { ul: [
          '领取者支付的金额必须正好等于你设定的价格：95% 记给你，5% 归协议。你的收入累积在合约里，直到你在「**我的名字**」点「**提取**」。',
          '领取者总是自己收到子名：规则判定的是他的钱包，所以不能替别人领取。',
          '子名与父名的注册共存亡：父名到期时子名停止工作；父名一旦被释放并重新注册，旧子名就失效。',
          '没有多级子名：`a.b.ada.chip` 不可行。',
          '分享 `dotchip.xyz/#/claim/<名字>`：访客输入子名，就能实时看到规则读到的信息，以及「允许」或「拒绝」。',
        ] },
        { note: '代币持有人规则需要代币地址：没有它，任何人都不能通过。没有地址时应用不会保存这条规则。' },
      ],
    },
    { group: '工作原理' },
    {
      id: 'serving', title: '网站如何被访问',
      blocks: [
        { p: '`dotchip.xyz` 运行一个网关（Cloudflare Worker）。对每个 `<标签>.dotchip.xyz`，它在 X Layer 上调用 `DotChip.resolveHost(标签)`，然后：' },
        { table: { head: ['情况', '访客看到'], rows: [
          ['名字未注册或已释放', '「未注册」页面（404）'],
          ['名字已到期（宽限期内）', '「已到期」页面（410）'],
          ['没有网站、电路已转走或已不存在', '名字的资料页'],
          ['TapeKit 网站', '网站本身，在名字下显示。每个文件发出前都会按链上 SHA-256 核对。'],
          ['FabX 网站', '跳转（302）到 FabX 的网关'],
          ['系统标签：www、api、admin、mail、status、docs、help、support', '永不解析到网站'],
        ] } },
        { ul: [
          '**路径。** `/` 加载 `index.html`。没有扩展名的路径会先试 `<路径>/index.html`，再试单页应用回退（如已设置）。其他情况返回 404。',
          '**防篡改。** 如果文件内容与链上存的哈希不一致，网关拒绝提供（502）。',
          '**缓存。** 页面最多从缓存提供 60 秒；之后的访问会先拿到缓存页面，同时在后台获取新版本。更新网站后，通常几分钟内就能看到。',
          '**隔离。** 网站页面只能运行自己的脚本，也不能被其他网站嵌入框架。',
        ] },
        { note: '核对是在网关自己的服务器上完成的。如果想在你自己的浏览器里核对 TapeKit 网站，可以在 tapekit.org 上打开它（例如 `1-2-344.tapekit.org`）：TapeKit 会直接在你的浏览器里读取并核对链上数据。' },
      ],
    },
    {
      id: 'costs', title: '费用',
      blocks: [
        { p: '刚刚从 X Layer 实时读取：' },
        { live: 'costs' },
        { ul: [
          '**新网站：** 门 + 流片 + 容器 + 名字。容器费是 TapeKit 的一次性费用，占了大部分成本。',
          '**已有网站：** 只需名字费用和网络费。',
          '**网络费：** X Layer 上的网络费很低：通常每笔远低于 0.001 OKB，即使存一整块 24 KB 的文件也是如此。',
          '**子名销售：** 价格由你定，DotChip 收取 5%。',
        ] },
      ],
    },
    {
      id: 'wallets', title: '钱包',
      blocks: [
        { ul: [
          '任何支持 X Layer（链 ID 196）的浏览器钱包都可以，OKX Wallet 排在第一位。应用会请钱包切换到 X Layer，必要时先添加它。',
          '每笔交易都会先模拟。如果会失败，你会在钱包打开之前看到用平实语言写的原因。',
          '智能账户只要能接收 NFT（ERC-721）即可使用；创建新网站电路时，还需要能接收 ERC-1155 代币。OKX Wallet 的智能账户两者都支持。为新网站付款前，应用会先检查你的钱包。',
          '要在 X Layer 上获得 OKB，可以从交易所提币并选择 **X Layer** 网络。',
        ] },
      ],
    },
    {
      id: 'trust', title: '所有权、安全与信任',
      blocks: [
        { table: { head: ['谁', '能', '不能'], rows: [
          ['你（名字持有人）', '连接网站、编辑资料和收款地址、设置子名规则、转让、续费', '—'],
          ['任何人', '为任何名字续费', '修改其他任何东西'],
          ['合约所有者', '保留标签（直到名单冻结）、把保留名授予某个地址（免费一年）、更改 5% 协议费的收款地址、提议新的注册合约（公开延时 48 小时后才生效）', '拿走、转让或编辑你的名字，修改你的记录，或动你的网站'],
        ] } },
        { ul: [
          'DotChip 注册表合约不可升级。',
          '本注册合约的价格固定。替换后的注册合约可以为将来的注册和续费设定不同价格，但它只能注册空闲名字和为已有名字续费。',
          '名字费用进入注册合约里固定的金库地址。',
          '两个合约的源代码都已公开，并在 Sourcify 上验证（见「**合约与地址**」）。',
          '网关无法篡改你的网站，因为它会按链上数据核对每个文件，但它可能暂时不可用。你的名字和网站始终在链上，任何 DeWEB 客户端都能读取。',
          '举报滥用请发邮件到 `abuse@dotchip.xyz`。',
        ] },
      ],
    },
    { group: '开发者' },
    {
      id: 'contracts', title: '合约与地址',
      blocks: [
        { p: 'X Layer 主网，链 ID 196。公共 RPC：`https://rpc.xlayer.tech`。' },
        { live: 'contracts' },
      ],
    },
    {
      id: 'resolve', title: '在你的应用里解析名字',
      blocks: [
        { p: '节点 ID 采用 ENS namehash：`node = namehash("ada.chip")`；名字的代币 ID 就是这个值（uint256）。对于网址，用它的标签（`ada`，或 `blog.ada.chip` 对应的 `blog-ada`）调用 `resolveHost`，一次调用即可拿到全部信息。' },
        { code: 'cast call 0xEb3736825608665376A5824b180B9028F57D82Dc \\\n  "resolveHost(string)((bytes32,bool,address,string,uint64,address,uint256,uint8,address))" \\\n  ada --rpc-url https://rpc.xlayer.tech' },
        { p: '返回的元组是 `(node, live, owner, name, expires, processor, tokenId, status, addr)`。状态：0 无、1 正常、2 已转走、3 不存在、4 挂单中。`node` 为零表示这个网址不属于任何名字。' },
        { code: "import { Contract, JsonRpcProvider } from 'ethers';\n\nconst provider = new JsonRpcProvider('https://rpc.xlayer.tech');\nconst dotchip = new Contract('0xEb3736825608665376A5824b180B9028F57D82Dc', [\n  'function resolveHost(string) view returns (tuple(bytes32 node, bool live, address owner, string name, uint64 expires, address processor, uint256 tokenId, uint8 status, address addr))',\n  'function primaryName(address) view returns (string)',\n], provider);\n\nconst r = await dotchip.resolveHost('ada');\nconsole.log(r.name, r.owner, r.status); // status 1 = 网站在线\nconsole.log(await dotchip.primaryName('0x…')); // 没有则为 ''" },
        { table: { head: ['读取', '返回'], rows: [
          ['`nodeOf(label)`、`subnodeOf(parent, label)`', '节点 ID'],
          ['`nameOf(node)`、`hostLabelOf(node)`', '`ada.chip`、`ada`'],
          ['`nameInfo(node)`', 'parent、label、expires、version、live、held'],
          ['`targetOf(node)`、`targetStatus(node)`', '所连接的电路及其状态'],
          ['`addrOf(node)`、`text(node, key)`', '收款地址和文本记录'],
          ['`primaryName(address)`', '反向名字，没有则为 `""`'],
          ['`available(label)`', '顶级名字是否空闲（保留名请查注册合约 `reserved(keccak256(label))`）'],
          ['`balanceOf(owner)`、`tokenOfOwnerByIndex(owner, i)`', '某个持有人的名字（ERC-721 Enumerable）'],
          ['注册合约 `price(label, years)`', '（总价，单位 wei；档位）'],
        ] } },
      ],
    },
    {
      id: 'policy', title: '编写自己的规则电路',
      blocks: [
        { p: '子名规则就是一个 TapeOut 电路。有人领取时，DotChip 自己计算电路的输入（调用者无法伪造），再用 `eval` 运行电路。' },
        { table: { head: ['引脚', '输入'], rows: [
          ['0–5', '所领取子名的长度（1–32）'],
          ['6', '调用者持有门槛代币（其 `balanceOf(调用者)` 大于 0）'],
          ['7', '调用者在父名的名单上'],
          ['8', '调用者已持有至少一个 DotChip 名字'],
          ['9', '子名全是数字'],
          ['10', '子名含连字符'],
          ['11–15', '始终为 0'],
        ] } },
        { ul: [
          '**打包。** 16 个输入位放在 2 个字节里：引脚 *i* 是第 ⌊*i*/8⌋ 个字节的第 (*i* mod 8) 位，低位在前。',
          '**判定。** 第一个输出字节的第 0 位：1 表示允许，0 表示拒绝。',
          '**接受的电路。** 处理器必须来自 TapeOut 工厂；电路需要 1–16 个输入、至少 1 个输出、没有状态位（由 `setPolicy` 检查）。',
          '**预算。** 2,000,000 gas，大约 900 个 NAND 门。回滚、gas 耗尽或返回格式不对，一律视为拒绝。',
          '**网表格式。** 每个 NAND 门 7 字节：`00 | a（3 字节）| b（3 字节）`。信号 0 是常量 0，信号 1 是常量 1；输入从信号 2 开始；每个门新增一个信号；输出是最后 `nOut` 个信号。',
          '**流片。** 先在该处理器上为每个门铸造一个 NAND 门，再附上它的 `TAPEOUT_FEE` 调用 `tapeout(netlist, nIn, nOut)`。',
          '**测试。** 挂上电路之前，调用 `policyInputs(parent, label, caller)` 和 `checkPolicy(parent, label, caller)`，确切看到它会怎么判定。',
        ] },
        { p: '参考：内置的名单规则是 2 个门（输出 = 引脚 7），代币持有人规则是 19 个门。两者都由源代码仓库里的 `circuits/build.py` 在所有可能的输入上逐一验证过。' },
      ],
    },
    { group: '帮助' },
    {
      id: 'troubleshooting', title: '常见问题排查',
      blocks: [
        { table: { head: ['你看到', '含义'], rows: [
          ['「这个名字已被注册」', '有人持有它，或者它正处于 90 天宽限期。'],
          ['「它的网址已被别的名字占用」', '已有名字使用了相同网址，例如 `my.site.chip` 会挡住 `my-site.chip`。'],
          ['「名字的持有人必须持有这个电路」', '只能连接由名字持有人的钱包所持有的电路。'],
          ['「这个地址收不了门代币」', '你的钱包是不接受 ERC-1155 代币的合约。请换个钱包，或连接你已持有的电路。'],
          ['「OKB 不够……」', '在 X Layer 上充值 OKB。确认页面会在付款前显示总价。'],
          ['网站显示「还没有网站」', '还没有连接电路。打开名字的「网站」标签页。'],
          ['网站显示「电路已转走」', '所连接的电路已被出售或转让。请连接你持有的电路。'],
          ['还显示旧版本', '页面最多缓存约一分钟。稍等后刷新。'],
          ['「无法连接 X Layer」', '公共节点没有及时响应，或对文件内容没有一致的答案。几秒后再试。'],
          ['发布时某一步失败', '点「**重试**」。已完成的步骤会跳过，绝不重复收费。'],
        ] } },
      ],
    },
  ],
};
