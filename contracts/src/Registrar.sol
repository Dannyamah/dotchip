// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {DotChip} from "./DotChip.sol";
import {CircuitCall} from "./lib/CircuitCall.sol";
import {Labels} from "./lib/Labels.sol";

/// @title DotChip registrar — sells and renews top-level `.chip` names.
/// @notice Prices are yearly, in OKB, by length tier. The tier comes from an on-chain TapeOut pricing circuit
/// (6 input bits = label length, 2 output bits = tier). The price table is fixed at deployment; changing it
/// means deploying a new registrar, which the registry only accepts after its 48-hour timelock.
/// First come, first served (no commit–reveal: D-cut list).
contract Registrar is Ownable2Step, ReentrancyGuardTransient {
    uint256 public constant YEAR = 365 days;
    uint256 public constant MAX_YEARS = 10;
    uint256 public constant PRICING_GAS = 300_000;

    DotChip public immutable registry;
    address public immutable pricingProcessor;
    uint256 public immutable pricingCircuit;
    uint8 public immutable fallbackTier; // used if the circuit call fails
    address payable public immutable treasury;
    uint256 internal immutable _price0;
    uint256 internal immutable _price1;
    uint256 internal immutable _price2;
    uint256 internal immutable _price3;

    mapping(bytes32 labelHash => bool) public reserved;
    bool public reservedListFrozen;

    event Registered(string label, bytes32 indexed node, address indexed owner, uint256 years_, uint256 paid, uint8 tier);
    event Renewed(string label, bytes32 indexed node, uint256 years_, uint256 paid);
    event Reserved(string label, bool reserved);
    event ReservedListFrozen();
    event ReservedGranted(string label, address indexed to);

    error BadYears();
    error IsReserved();
    error NotReserved();
    error Underpaid(uint256 need);
    error RefundFailed();
    error ListFrozen();

    constructor(
        DotChip registry_,
        address pricingProcessor_,
        uint256 pricingCircuit_,
        uint256[4] memory yearlyPrices, // by tier 0..3
        uint8 fallbackTier_,
        address payable treasury_,
        address owner_
    ) Ownable(owner_) {
        require(fallbackTier_ < 4 && treasury_ != address(0), "config");
        registry = registry_;
        pricingProcessor = pricingProcessor_;
        pricingCircuit = pricingCircuit_;
        fallbackTier = fallbackTier_;
        treasury = treasury_;
        _price0 = yearlyPrices[0];
        _price1 = yearlyPrices[1];
        _price2 = yearlyPrices[2];
        _price3 = yearlyPrices[3];
    }

    // ------------------------------------------------------------------ pricing

    function yearlyPrice(uint8 tier) public view returns (uint256) {
        if (tier == 0) return _price0;
        if (tier == 1) return _price1;
        if (tier == 2) return _price2;
        return _price3;
    }

    /// @notice Tier for a label length, from the pricing circuit. Output bits 0–1 → tier 0–3 (clamped by masking);
    /// any failure → fallbackTier.
    function tierOf(uint256 length) public view returns (uint8) {
        if (pricingProcessor == address(0)) return fallbackTier;
        (bool ok, uint8 out) =
            CircuitCall.firstByte(pricingProcessor, pricingCircuit, abi.encodePacked(uint8(length & 0x3f)), PRICING_GAS);
        return ok ? out & 3 : fallbackTier;
    }

    function price(string calldata label, uint256 years_) public view returns (uint256 total, uint8 tier) {
        tier = tierOf(bytes(label).length);
        total = yearlyPrice(tier) * years_;
    }

    // ------------------------------------------------------------------ register / renew

    function register(string calldata label, address owner_, uint256 years_)
        external
        payable
        nonReentrant
        returns (bytes32 node)
    {
        if (years_ == 0 || years_ > MAX_YEARS) revert BadYears();
        if (reserved[keccak256(bytes(label))]) revert IsReserved();
        Labels.check(label, 3);
        (uint256 cost, uint8 tier) = price(label, years_);
        if (msg.value < cost) revert Underpaid(cost);
        (node,) = registry.register(label, owner_, years_ * YEAR);
        emit Registered(label, node, owner_, years_, cost, tier);
        _refund(cost);
    }

    /// @notice Anyone can renew any name, for any owner.
    function renew(string calldata label, uint256 years_) external payable nonReentrant {
        if (years_ == 0 || years_ > MAX_YEARS) revert BadYears();
        (uint256 cost,) = price(label, years_);
        if (msg.value < cost) revert Underpaid(cost);
        registry.renew(label, years_ * YEAR);
        emit Renewed(label, registry.nodeOf(label), years_, cost);
        _refund(cost);
    }

    function _refund(uint256 cost) private {
        uint256 extra = msg.value - cost;
        if (extra != 0) {
            (bool ok,) = msg.sender.call{value: extra}("");
            if (!ok) revert RefundFailed();
        }
    }

    /// @notice Sends collected fees to the fixed treasury. Anyone can call.
    function withdraw() external nonReentrant {
        (bool ok,) = treasury.call{value: address(this).balance}("");
        require(ok, "withdraw");
    }

    // ------------------------------------------------------------------ reserved names (D16)

    /// @notice Brands and system labels nobody can register. Adding stops forever once the list is frozen.
    function setReserved(string[] calldata labels, bool isReserved) external onlyOwner {
        if (isReserved && reservedListFrozen) revert ListFrozen();
        for (uint256 i; i < labels.length; ++i) {
            reserved[keccak256(bytes(labels[i]))] = isReserved;
            emit Reserved(labels[i], isReserved);
        }
    }

    function freezeReservedList() external onlyOwner {
        reservedListFrozen = true;
        emit ReservedListFrozen();
    }

    /// @notice Hand a reserved name to its rightful owner (e.g. the brand's own wallet) for one free year.
    function grantReserved(string calldata label, address to) external onlyOwner nonReentrant returns (bytes32 node) {
        bytes32 h = keccak256(bytes(label));
        if (!reserved[h]) revert NotReserved();
        reserved[h] = false;
        (node,) = registry.register(label, to, YEAR);
        emit ReservedGranted(label, to);
    }
}
