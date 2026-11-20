// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @notice A TapeOut processor ("circuits" contract): an ERC-721 of taped-out circuits that can evaluate them.
/// Verified on X Layer processor #323 (0x87BF…9a6), 20 Nov 2026.
interface ICircuits {
    function ownerOf(uint256 circuitId) external view returns (address);
    function circuitInfo(uint256 circuitId) external view returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount);
    /// @dev Input pin i is bit (i & 7) of byte (i >> 3), least significant bit first; outputs packed the same way.
    function eval(uint256 circuitId, bytes calldata inputs) external view returns (bytes memory outputs);
    function tapeout(bytes calldata nl, uint32 nIn, uint32 nOut) external payable returns (uint256 circuitId);
    function TAPEOUT_FEE() external view returns (uint256);
    function transistors() external view returns (address);
}

/// @notice TapeOut processor factory (0x1f09…0761 on X Layer).
interface ICPUFactory {
    function isCPU(address circuits) external view returns (bool);
}

/// @notice Official circuit market (0x0BC3…7a1 on X Layer). Listed circuits stay with the seller.
interface ICircuitMarket {
    function listingFor(address circuits, uint256 tokenId) external view returns (uint256 id, address seller, uint96 price, bool valid);
}
