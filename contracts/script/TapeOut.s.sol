// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {ICircuits} from "../src/interfaces/ITapeOut.sol";
import {Netlists} from "../test/fixtures/Netlists.sol";

interface ITransistorsMint {
    function mint(uint256 id, uint256 amount) external payable;
    function mintPrice() external view returns (uint256);
    function protocolFee() external view returns (uint256);
    function balanceOf(address account, uint256 id) external view returns (uint256);
}

/// Step 1: mint NAND and tape out DotChip's three circuits on an existing processor (the factory is frozen).
///   forge script script/TapeOut.s.sol --rpc-url xlayer --account dotchip-deployer --sender <deployer> --broadcast
/// Then read the circuit ids from the TapedOut events / console output and pass them to Deploy.s.sol.
/// Cost on processor #344 (20 Nov 2026): 48 NAND × 0.00132 + 3 × 0.0013 = 0.067 OKB.
contract TapeOut is Script {
    address constant DEFAULT_CPU = 0x5FE2caeccED2f8c31Ef73BbB0f0cee03F9bEd279; // #344

    function run() external {
        ICircuits cpu = ICircuits(vm.envOr("PROCESSOR", DEFAULT_CPU));
        ITransistorsMint tr = ITransistorsMint(cpu.transistors());
        uint256 gates = (Netlists.PRICING.length + Netlists.POLICY_HOLDERS.length + Netlists.POLICY_ALLOWLIST.length) / 7;
        uint256 perNand = tr.mintPrice() + tr.protocolFee();
        uint256 fee = cpu.TAPEOUT_FEE();
        console.log("processor", address(cpu));
        console.log("NAND needed", gates, "total cost (wei)", perNand * gates + 3 * fee);

        vm.startBroadcast();
        uint256 have = tr.balanceOf(msg.sender, 0);
        if (have < gates) tr.mint{value: perNand * (gates - have)}(0, gates - have);
        uint256 pricing = cpu.tapeout{value: fee}(Netlists.PRICING, Netlists.PRICING_IN, Netlists.PRICING_OUT);
        uint256 holders = cpu.tapeout{value: fee}(Netlists.POLICY_HOLDERS, Netlists.POLICY_HOLDERS_IN, Netlists.POLICY_HOLDERS_OUT);
        uint256 allow = cpu.tapeout{value: fee}(Netlists.POLICY_ALLOWLIST, Netlists.POLICY_ALLOWLIST_IN, Netlists.POLICY_ALLOWLIST_OUT);
        vm.stopBroadcast();

        console.log("simulated ids (confirm against the TapedOut events!)");
        console.log("PRICING_ID", pricing);
        console.log("HOLDERS_ID", holders);
        console.log("ALLOWLIST_ID", allow);
    }
}
