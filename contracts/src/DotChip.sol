// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC721Enumerable} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721Enumerable.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {ICircuits, ICPUFactory, ICircuitMarket} from "./interfaces/ITapeOut.sol";
import {CircuitCall} from "./lib/CircuitCall.sol";
import {Labels} from "./lib/Labels.sol";

/// @title DotChip — human-readable `.chip` names for TapeOut circuits and their DeWEB sites on X Layer.
/// @notice One non-upgradeable contract holds names (ERC-721), records, subnames, reverse names and the
/// web-address namespace. Registration and renewal of top-level names go through a replaceable
/// controller (the Registrar) that can only be swapped after a 48-hour timelock.
///
/// Names:      `ada.chip` (top-level, 3–32 chars, expires, 90-day grace)
///             `blog.ada.chip` (subname, 1–32 chars, lives and dies with its parent registration)
/// Web address: `ada.dotchip.xyz`, `blog-ada.dotchip.xyz` — one flat namespace, unique on-chain.
/// Node ids follow ENS namehash, so `node("ada.chip") = keccak256(namehash("chip"), keccak256("ada"))`.
contract DotChip is ERC721Enumerable, Ownable2Step, ReentrancyGuardTransient {
    // ------------------------------------------------------------------ constants

    bytes32 public constant ROOT_NODE = keccak256(abi.encodePacked(bytes32(0), keccak256("chip")));
    uint256 public constant GRACE_PERIOD = 90 days;
    uint256 public constant MIN_DURATION = 28 days;
    uint256 public constant MAX_TERM = 10 * 365 days; // a name can never be paid up further ahead than this
    uint256 public constant CONTROLLER_DELAY = 48 hours;
    uint256 public constant POLICY_GAS = 2_000_000; // ≈ 900 NAND gates at ~2.2k gas each
    uint256 public constant SUB_FEE_BPS = 500; // protocol share of paid subnames (5%)
    uint256 public constant POLICY_INPUT_BITS = 16;

    ICPUFactory public immutable factory;
    ICircuitMarket public immutable market;

    // ------------------------------------------------------------------ storage

    struct Name {
        bytes32 parent; // ROOT_NODE for top-level names
        uint64 expires; // top-level only
        uint64 version; // bumps on every (re-)registration; records are keyed by (node, version)
        uint64 parentVersion; // subnames: the parent's version they were created under
        string label;
    }

    struct Target {
        address processor;
        uint256 tokenId;
    }

    struct Policy {
        address processor; // address(0) = only the parent owner can create subnames
        uint256 circuitId;
        uint96 price; // OKB (wei) per subname, paid to the parent owner minus SUB_FEE_BPS
        address gateToken; // ERC-20/721 whose balanceOf(caller) > 0 sets input bit 6; may be 0
    }

    enum TargetStatus {
        None, // no target set
        Ok, // circuit held by the name owner
        Stale, // circuit now held by someone else (sold or transferred)
        Missing, // circuit doesn't exist / processor no longer answers
        Listed // ok, but listed for sale on the official market
    }

    struct Resolved {
        bytes32 node;
        bool live;
        address owner;
        string name;
        uint64 expires;
        address processor;
        uint256 tokenId;
        TargetStatus status;
        address addr;
    }

    mapping(bytes32 node => Name) internal _names;
    mapping(bytes32 hostHash => bytes32 node) public hostNode;

    mapping(bytes32 recordKey => Target) internal _target;
    mapping(bytes32 recordKey => address) internal _addr;
    mapping(bytes32 recordKey => mapping(string key => string)) internal _text;
    mapping(bytes32 recordKey => Policy) internal _policy;
    mapping(bytes32 recordKey => mapping(address => bool)) internal _allowed;

    mapping(address account => bytes32 node) internal _primary;
    mapping(address payee => uint256) public owed;

    address public controller;
    address public pendingController;
    uint256 public pendingControllerEta;
    address public feeRecipient;

    // ------------------------------------------------------------------ events & errors

    event NameRegistered(bytes32 indexed node, string label, address indexed owner, uint64 expires);
    event NameRenewed(bytes32 indexed node, uint64 expires);
    event SubnameRegistered(bytes32 indexed node, bytes32 indexed parent, string label, address indexed owner, uint256 paid);
    event PolicySet(bytes32 indexed parent, address processor, uint256 circuitId, uint96 price, address gateToken);
    event AllowlistSet(bytes32 indexed parent, address indexed account, bool allowed);
    event TargetSet(bytes32 indexed node, address processor, uint256 tokenId);
    event AddrSet(bytes32 indexed node, address addr);
    event TextSet(bytes32 indexed node, string indexed indexedKey, string key, string value);
    event PrimarySet(address indexed account, bytes32 indexed node);
    event ControllerProposed(address controller, uint256 eta);
    event ControllerChanged(address controller);
    event FeeRecipientSet(address recipient);
    event Withdrawn(address indexed payee, uint256 amount);

    error OnlyController();
    error Unavailable();
    error NotLive();
    error HostTaken();
    error NotAuthorized();
    error BadDuration();
    error NotTopLevel();
    error SubnamesClosed();
    error PolicyDenied();
    error WrongPayment();
    error NotACircuit();
    error NotCircuitHolder();
    error BadPolicyCircuit();
    error TimelockActive();
    error NoPendingController();
    error ZeroAddress();
    error TransferFailed();

    constructor(address factory_, address market_, address controller_, address feeRecipient_, address owner_)
        ERC721("DotChip", "CHIP")
        Ownable(owner_)
    {
        if (factory_ == address(0) || controller_ == address(0) || feeRecipient_ == address(0)) revert ZeroAddress();
        factory = ICPUFactory(factory_);
        market = ICircuitMarket(market_); // may be 0: listing checks are then skipped
        controller = controller_;
        feeRecipient = feeRecipient_;
        emit ControllerChanged(controller_);
        emit FeeRecipientSet(feeRecipient_);
    }

    // ------------------------------------------------------------------ name math

    function nodeOf(string calldata label) public pure returns (bytes32) {
        return keccak256(abi.encodePacked(ROOT_NODE, keccak256(bytes(label))));
    }

    function subnodeOf(bytes32 parent, string calldata label) public pure returns (bytes32) {
        return keccak256(abi.encodePacked(parent, keccak256(bytes(label))));
    }

    // ------------------------------------------------------------------ state predicates

    function _isTop(Name storage n) private view returns (bool) {
        return n.parent == ROOT_NODE;
    }

    /// @dev Top-level name not yet released (live or in grace).
    function _topHeld(Name storage n) private view returns (bool) {
        return n.version != 0 && block.timestamp < uint256(n.expires) + GRACE_PERIOD;
    }

    function _subValid(Name storage n) private view returns (bool) {
        if (n.version == 0) return false;
        Name storage p = _names[n.parent];
        return p.version == n.parentVersion && _topHeld(p);
    }

    /// @notice True while the name resolves: top-level before expiry; subname while its parent registration is live.
    function isLive(bytes32 node) public view returns (bool) {
        Name storage n = _names[node];
        if (n.version == 0) return false;
        if (_isTop(n)) return block.timestamp < n.expires;
        return _subValid(n) && block.timestamp < _names[n.parent].expires;
    }

    /// @notice True while nobody else can take the name (live, in grace, or a valid subname of such a parent).
    function isHeld(bytes32 node) public view returns (bool) {
        Name storage n = _names[node];
        if (n.version == 0) return false;
        return _isTop(n) ? _topHeld(n) : _subValid(n);
    }

    function available(string calldata label) external view returns (bool) {
        bytes32 node = nodeOf(label);
        if (isHeld(node)) return false;
        bytes32 occupant = hostNode[keccak256(bytes(label))];
        return occupant == bytes32(0) || occupant == node || !isHeld(occupant);
    }

    function _rk(bytes32 node) private view returns (bytes32) {
        return keccak256(abi.encode(node, _names[node].version));
    }

    function _claimHost(bytes memory hostLabel, bytes32 node) private {
        if (hostLabel.length > Labels.MAX_HOST_LEN) revert Labels.InvalidLabel();
        bytes32 h = keccak256(hostLabel);
        bytes32 occupant = hostNode[h];
        if (occupant != bytes32(0) && occupant != node && isHeld(occupant)) revert HostTaken();
        hostNode[h] = node;
    }

    /// @dev Removes a stale token (expired registration or orphaned subname) before re-minting.
    function _clearStale(bytes32 node) private {
        if (_ownerOf(uint256(node)) != address(0)) _update(address(0), uint256(node), address(0));
    }

    // ------------------------------------------------------------------ controller: top-level names

    modifier onlyController() {
        if (msg.sender != controller) revert OnlyController();
        _;
    }

    function register(string calldata label, address to, uint256 duration)
        external
        onlyController
        returns (bytes32 node, uint64 expires)
    {
        Labels.check(label, 3);
        if (duration < MIN_DURATION || duration > MAX_TERM) revert BadDuration();
        node = nodeOf(label);
        Name storage n = _names[node];
        if (_topHeld(n)) revert Unavailable();
        _claimHost(bytes(label), node);
        _clearStale(node);
        expires = uint64(block.timestamp + duration);
        n.parent = ROOT_NODE;
        n.expires = expires;
        n.version += 1;
        if (bytes(n.label).length == 0) n.label = label;
        _safeMint(to, uint256(node));
        emit NameRegistered(node, label, to, expires);
    }

    function renew(string calldata label, uint256 duration) external onlyController returns (uint64 expires) {
        bytes32 node = nodeOf(label);
        Name storage n = _names[node];
        if (!_topHeld(n)) revert NotLive();
        uint256 next = uint256(n.expires) + duration;
        if (duration == 0 || next > block.timestamp + MAX_TERM) revert BadDuration();
        expires = uint64(next);
        n.expires = expires;
        emit NameRenewed(node, expires);
    }

    // ------------------------------------------------------------------ subnames (policy circuits)

    /// @notice Create `<label>.<parent>`. The parent owner (or an approved operator) can always do so, free,
    /// for anyone. Everyone else needs the parent's policy circuit to answer "allow" for them and pays its price.
    function registerSub(bytes32 parent, string calldata label, address to)
        external
        payable
        nonReentrant
        returns (bytes32 node)
    {
        Name storage p = _names[parent];
        if (!_isTop(p)) revert NotTopLevel();
        if (!isLive(parent)) revert NotLive();
        Labels.check(label, 1);
        node = subnodeOf(parent, label);
        Name storage n = _names[node];
        if (_subValid(n)) revert Unavailable();

        address parentOwner = _ownerOf(uint256(parent));
        uint256 paid;
        if (_isAuthorized(parentOwner, msg.sender, uint256(parent))) {
            if (msg.value != 0) revert WrongPayment();
        } else {
            bytes32 prk = _rk(parent);
            Policy storage pol = _policy[prk];
            if (pol.processor == address(0)) revert SubnamesClosed();
            if (to != msg.sender) revert NotAuthorized(); // the policy judged the caller, so the caller receives it
            if (!_policyAllows(pol, prk, label, msg.sender)) revert PolicyDenied();
            if (msg.value != pol.price) revert WrongPayment();
            paid = msg.value;
            if (paid != 0) {
                uint256 fee = (paid * SUB_FEE_BPS) / 10_000;
                owed[feeRecipient] += fee;
                owed[parentOwner] += paid - fee;
            }
        }

        _claimHost(abi.encodePacked(label, "-", p.label), node);
        _clearStale(node);
        n.parent = parent;
        n.parentVersion = p.version;
        n.version += 1;
        if (bytes(n.label).length == 0) n.label = label;
        _safeMint(to, uint256(node));
        emit SubnameRegistered(node, parent, label, to, paid);
    }

    /// @notice Attach a policy circuit to a top-level name (processor 0 closes public subname creation).
    /// The circuit must be combinational, read at most 16 input bits and produce at least one output.
    function setPolicy(bytes32 parent, address processor, uint256 circuitId, uint96 price, address gateToken) external {
        _requireNameAuth(parent);
        if (!_isTop(_names[parent])) revert NotTopLevel();
        if (processor != address(0)) {
            if (!factory.isCPU(processor)) revert NotACircuit();
            (uint32 nIn, uint32 nOut, uint32 nState,) = ICircuits(processor).circuitInfo(circuitId);
            if (nIn == 0 || nIn > POLICY_INPUT_BITS || nOut == 0 || nState != 0) revert BadPolicyCircuit();
        }
        _policy[_rk(parent)] = Policy(processor, circuitId, price, gateToken);
        emit PolicySet(parent, processor, circuitId, price, gateToken);
    }

    function setAllowlist(bytes32 parent, address[] calldata accounts, bool allowed) external {
        _requireNameAuth(parent);
        bytes32 prk = _rk(parent);
        for (uint256 i; i < accounts.length; ++i) {
            _allowed[prk][accounts[i]] = allowed;
            emit AllowlistSet(parent, accounts[i], allowed);
        }
    }

    function policyOf(bytes32 parent) external view returns (Policy memory) {
        return _policy[_rk(parent)];
    }

    function isAllowlisted(bytes32 parent, address account) external view returns (bool) {
        return _allowed[_rk(parent)][account];
    }

    /// @notice The 16 input bits a policy circuit sees (2 bytes, pin i = bit i&7 of byte i>>3):
    ///   pins 0–5  child label length (1–32)
    ///   pin  6    caller holds the parent's gate token (balanceOf > 0)
    ///   pin  7    caller is on the parent's allowlist
    ///   pin  8    caller already owns at least one DotChip name
    ///   pin  9    label is all digits
    ///   pin  10   label contains a hyphen
    ///   pins 11–15 reserved, always 0
    function policyInputs(bytes32 parent, string calldata label, address caller) public view returns (bytes memory) {
        bytes32 prk = _rk(parent);
        return _inputs(_policy[prk], prk, label, caller);
    }

    /// @notice Would the parent's policy let `caller` create `label`? (Ignores payment and availability.)
    function checkPolicy(bytes32 parent, string calldata label, address caller) external view returns (bool) {
        bytes32 prk = _rk(parent);
        Policy storage pol = _policy[prk];
        return pol.processor != address(0) && _policyAllows(pol, prk, label, caller);
    }

    function _inputs(Policy storage pol, bytes32 prk, string calldata label, address caller)
        private
        view
        returns (bytes memory)
    {
        uint256 bits = bytes(label).length & 0x3f;
        if (pol.gateToken != address(0) && _holds(pol.gateToken, caller)) bits |= 1 << 6;
        if (_allowed[prk][caller]) bits |= 1 << 7;
        if (balanceOf(caller) > 0) bits |= 1 << 8;
        if (Labels.allDigits(label)) bits |= 1 << 9;
        if (Labels.hasHyphen(label)) bits |= 1 << 10;
        return abi.encodePacked(uint8(bits), uint8(bits >> 8));
    }

    function _policyAllows(Policy storage pol, bytes32 prk, string calldata label, address caller)
        private
        view
        returns (bool)
    {
        (bool ok, uint8 out) = CircuitCall.firstByte(pol.processor, pol.circuitId, _inputs(pol, prk, label, caller), POLICY_GAS);
        return ok && (out & 1) == 1; // output pin 0 = allow; anything else (or any failure) = deny
    }

    function _holds(address token, address account) private view returns (bool held) {
        bytes memory data = abi.encodeWithSignature("balanceOf(address)", account);
        assembly {
            // 50k gas, 32 bytes of return data copied at most: a hostile token can only make this bit 0.
            let ptr := mload(0x40)
            let ok := staticcall(50000, token, add(data, 32), mload(data), ptr, 32)
            held := and(and(ok, gt(returndatasize(), 31)), gt(mload(ptr), 0))
        }
    }

    // ------------------------------------------------------------------ records

    function _requireNameAuth(bytes32 node) private view {
        if (!isLive(node)) revert NotLive();
        if (!_isAuthorized(_ownerOf(uint256(node)), msg.sender, uint256(node))) revert NotAuthorized();
    }

    /// @notice Point a name at a TapeOut circuit (and so at its DeWEB site). The name's owner must hold the circuit.
    function setTarget(bytes32 node, address processor, uint256 tokenId) external {
        _requireNameAuth(node);
        if (!factory.isCPU(processor)) revert NotACircuit();
        address holder;
        try ICircuits(processor).ownerOf(tokenId) returns (address h) {
            holder = h;
        } catch {
            revert NotACircuit();
        }
        if (holder != _ownerOf(uint256(node))) revert NotCircuitHolder();
        _target[_rk(node)] = Target(processor, tokenId);
        emit TargetSet(node, processor, tokenId);
    }

    function clearTarget(bytes32 node) external {
        _requireNameAuth(node);
        delete _target[_rk(node)];
        emit TargetSet(node, address(0), 0);
    }

    function setAddr(bytes32 node, address a) external {
        _requireNameAuth(node);
        _addr[_rk(node)] = a;
        emit AddrSet(node, a);
    }

    function setText(bytes32 node, string calldata key, string calldata value) external {
        _requireNameAuth(node);
        _text[_rk(node)][key] = value;
        emit TextSet(node, key, key, value);
    }

    function targetOf(bytes32 node) external view returns (Target memory) {
        return _target[_rk(node)];
    }

    function addrOf(bytes32 node) external view returns (address) {
        return _addr[_rk(node)];
    }

    function text(bytes32 node, string calldata key) external view returns (string memory) {
        return _text[_rk(node)][key];
    }

    /// @notice Whether the target is still controlled by the name's owner (D6). Re-checked on every read.
    function targetStatus(bytes32 node) public view returns (TargetStatus) {
        Target storage t = _target[_rk(node)];
        if (t.processor == address(0)) return TargetStatus.None;
        address holder;
        try ICircuits(t.processor).ownerOf(t.tokenId) returns (address h) {
            holder = h;
        } catch {
            return TargetStatus.Missing;
        }
        if (holder != _ownerOf(uint256(node))) return TargetStatus.Stale;
        if (address(market) != address(0)) {
            try market.listingFor(t.processor, t.tokenId) returns (uint256, address, uint96, bool valid) {
                if (valid) return TargetStatus.Listed;
            } catch {}
        }
        return TargetStatus.Ok;
    }

    // ------------------------------------------------------------------ reverse names

    /// @notice Choose the name shown for your address (bytes32(0) clears it).
    function setPrimary(bytes32 node) external {
        if (node != bytes32(0) && (!isLive(node) || _ownerOf(uint256(node)) != msg.sender)) revert NotAuthorized();
        _primary[msg.sender] = node;
        emit PrimarySet(msg.sender, node);
    }

    /// @notice The primary name of `account`, or "" if unset, expired or no longer owned by it.
    function primaryName(address account) external view returns (string memory) {
        bytes32 node = _primary[account];
        if (node == bytes32(0) || !isLive(node) || _ownerOf(uint256(node)) != account) return "";
        return nameOf(node);
    }

    // ------------------------------------------------------------------ views

    /// @notice "ada.chip" / "blog.ada.chip"
    function nameOf(bytes32 node) public view returns (string memory) {
        Name storage n = _names[node];
        if (n.version == 0) return "";
        if (_isTop(n)) return string.concat(n.label, ".chip");
        return string.concat(n.label, ".", _names[n.parent].label, ".chip");
    }

    /// @notice "ada" / "blog-ada" — the label used under dotchip.xyz
    function hostLabelOf(bytes32 node) public view returns (string memory) {
        Name storage n = _names[node];
        if (n.version == 0) return "";
        if (_isTop(n)) return n.label;
        return string.concat(n.label, "-", _names[n.parent].label);
    }

    function nameInfo(bytes32 node)
        external
        view
        returns (bytes32 parent, string memory label, uint64 expires, uint64 version, bool live, bool held)
    {
        Name storage n = _names[node];
        parent = n.parent;
        label = n.label;
        version = n.version;
        expires = n.version == 0 ? 0 : (_isTop(n) ? n.expires : _names[n.parent].expires);
        live = isLive(node);
        held = isHeld(node);
    }

    /// @notice Everything the gateway needs for one web address, in one call.
    function resolveHost(string calldata hostLabel) external view returns (Resolved memory r) {
        bytes32 node = hostNode[keccak256(bytes(hostLabel))];
        if (node == bytes32(0) || !isHeld(node)) return r;
        Name storage n = _names[node];
        bytes32 rk = _rk(node);
        r.node = node;
        r.live = isLive(node);
        r.owner = _ownerOf(uint256(node));
        r.name = nameOf(node);
        r.expires = _isTop(n) ? n.expires : _names[n.parent].expires;
        r.processor = _target[rk].processor;
        r.tokenId = _target[rk].tokenId;
        r.status = targetStatus(node);
        r.addr = _addr[rk];
    }

    // ------------------------------------------------------------------ transfers

    /// @dev Enumerable so wallets and the app can list an owner's names on-chain (no indexer; public RPCs cap log queries).
    /// Names that don't resolve can't be transferred (no selling dead names). Mint and burn pass.
    function _update(address to, uint256 tokenId, address auth) internal override(ERC721Enumerable) returns (address from) {
        from = super._update(to, tokenId, auth);
        if (from != address(0) && to != address(0) && !isLive(bytes32(tokenId))) revert NotLive();
    }

    // ------------------------------------------------------------------ payments

    function withdraw() external nonReentrant {
        uint256 amount = owed[msg.sender];
        owed[msg.sender] = 0;
        (bool ok,) = msg.sender.call{value: amount}("");
        if (!ok) revert TransferFailed();
        emit Withdrawn(msg.sender, amount);
    }

    // ------------------------------------------------------------------ admin (owner)

    function proposeController(address next) external onlyOwner {
        if (next == address(0)) revert ZeroAddress();
        pendingController = next;
        pendingControllerEta = block.timestamp + CONTROLLER_DELAY;
        emit ControllerProposed(next, pendingControllerEta);
    }

    function cancelController() external onlyOwner {
        pendingController = address(0);
        pendingControllerEta = 0;
        emit ControllerProposed(address(0), 0);
    }

    /// @notice Anyone can apply a proposed controller once its 48-hour delay has passed.
    function applyController() external {
        if (pendingController == address(0)) revert NoPendingController();
        if (block.timestamp < pendingControllerEta) revert TimelockActive();
        controller = pendingController;
        pendingController = address(0);
        pendingControllerEta = 0;
        emit ControllerChanged(controller);
    }

    function setFeeRecipient(address recipient) external onlyOwner {
        if (recipient == address(0)) revert ZeroAddress();
        feeRecipient = recipient;
        emit FeeRecipientSet(recipient);
    }
}
