// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {DotChip} from "../src/DotChip.sol";
import {Registrar} from "../src/Registrar.sol";
import {ICircuits} from "../src/interfaces/ITapeOut.sol";
import {Netlists} from "../test/fixtures/Netlists.sol";

/// Step 2: deploy DotChip + Registrar on X Layer.
///   PRICING_ID=… HOLDERS_ID=… ALLOWLIST_ID=… OWNER=0x… TREASURY=0x… \
///   forge script script/Deploy.s.sol --rpc-url xlayer --account dotchip-deployer --sender <deployer> --broadcast
/// Refuses to run unless every circuit id holds exactly the netlist this repo built.
contract Deploy is Script {
    address constant FACTORY = 0x1f09DAeFA827f02CBb40967cc91b259763760761;
    address constant MARKET = 0x0BC37F95aE57bb20e995D425d46D6df9f22Bd7a1;
    address constant DEFAULT_CPU = 0x5FE2caeccED2f8c31Ef73BbB0f0cee03F9bEd279; // #344

    function _checkCircuit(ICircuits cpu, uint256 id, bytes memory nl, uint32 nIn, uint32 nOut, string memory what) internal view {
        (uint32 i, uint32 o, uint32 s,) = cpu.circuitInfo(id);
        require(i == nIn && o == nOut && s == 0, string.concat(what, ": circuitInfo mismatch"));
        (bool ok, bytes memory ret) = address(cpu).staticcall(abi.encodeWithSignature("netlist(uint256)", id));
        require(ok && keccak256(abi.decode(ret, (bytes))) == keccak256(nl), string.concat(what, ": netlist mismatch"));
    }

    function reservedLabels() public pure returns (string[] memory l) {
        l = new string[](24);
        (l[0], l[1], l[2], l[3], l[4], l[5]) = ("okx", "okb", "xlayer", "x-layer", "okxwallet", "okx-wallet");
        (l[6], l[7], l[8], l[9], l[10], l[11]) = ("tapeout", "tape-out", "tapekit", "tapesend", "fabx", "deweb");
        (l[12], l[13], l[14], l[15], l[16], l[17]) = ("hashport", "dotchip", "app", "api", "www", "docs");
        (l[18], l[19], l[20], l[21], l[22], l[23]) = ("status", "admin", "mail", "support", "help", "wallet");
    }

    function run() external returns (DotChip chip, Registrar reg) {
        ICircuits cpu = ICircuits(vm.envOr("PROCESSOR", DEFAULT_CPU));
        uint256 pricingId = vm.envUint("PRICING_ID");
        _checkCircuit(cpu, pricingId, Netlists.PRICING, Netlists.PRICING_IN, Netlists.PRICING_OUT, "pricing");
        _checkCircuit(cpu, vm.envUint("HOLDERS_ID"), Netlists.POLICY_HOLDERS, 16, 1, "holders policy");
        _checkCircuit(cpu, vm.envUint("ALLOWLIST_ID"), Netlists.POLICY_ALLOWLIST, 16, 1, "allowlist policy");
        address owner = vm.envAddress("OWNER");
        address payable treasury = payable(vm.envAddress("TREASURY"));

        // Yearly prices by tier (OKB ≈ $77.5 on 20 Nov 2026): 6+ chars $0.50, 5 $5, 4 $20, 3 $77.
        uint256[4] memory prices = [uint256(0.0065 ether), 0.065 ether, 0.26 ether, 1 ether];

        vm.startBroadcast();
        address deployer = msg.sender;
        address predicted = vm.computeCreateAddress(deployer, vm.getNonce(deployer) + 1);
        // The deployer owns both at first so it can set the reserved list; ownership then moves to OWNER (2-step).
        chip = new DotChip(FACTORY, MARKET, predicted, treasury, deployer);
        reg = new Registrar(chip, address(cpu), pricingId, prices, 0, treasury, deployer);
        require(address(reg) == predicted, "registrar address prediction failed");
        reg.setReserved(reservedLabels(), true);
        if (owner != deployer) {
            chip.transferOwnership(owner);
            reg.transferOwnership(owner);
        }
        vm.stopBroadcast();

        require(reg.tierOf(3) == 3 && reg.tierOf(6) == 0, "pricing circuit sanity check failed");
        console.log("DotChip  ", address(chip));
        console.log("Registrar", address(reg));
        console.log("processor", address(cpu));
        if (owner != deployer) console.log("OWNER must call acceptOwnership() on both contracts");
    }
}
