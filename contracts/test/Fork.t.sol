// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test, console} from "forge-std/Test.sol";
import {DotChip} from "../src/DotChip.sol";
import {Registrar} from "../src/Registrar.sol";
import {ICircuits} from "../src/interfaces/ITapeOut.sol";
import {Netlists} from "./fixtures/Netlists.sol";

interface IFactoryFull {
    function createCPU(string calldata name, string calldata symbol, string calldata story, uint256 transistorSupply, uint256 mintPrice)
        external
        payable
        returns (address transistorsAddr, address circuitsAddr);
    function deployFee() external view returns (uint256);
    function protocolFee() external view returns (uint256);
    function isCPU(address) external view returns (bool);
    function cpuCount() external view returns (uint256);
}

interface ITransistors {
    function mint(uint256 id, uint256 amount) external payable;
    function balanceOf(address account, uint256 id) external view returns (uint256);
    function mintPrice() external view returns (uint256);
    function protocolFee() external view returns (uint256);
    function supplyCap() external view returns (uint256);
    function setTypeCaps(uint256 nandCap, uint256 latchCap) external;
}

/// Runs against live X Layer state: FOUNDRY_PROFILE=default forge test --match-path test/Fork.t.sol --fork-url xlayer
contract ForkTest is Test {
    address constant FACTORY = 0x1f09DAeFA827f02CBb40967cc91b259763760761;
    address constant MARKET = 0x0BC37F95aE57bb20e995D425d46D6df9f22Bd7a1;
    address constant FAB_CPU = 0x87BFCa3494Aa228fF589ab9B642143A5e8c8F9a6; // processor #323

    address deployer = makeAddr("deployer");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    function setUp() public {
        vm.createSelectFork("xlayer");
        vm.deal(deployer, 10 ether);
        vm.deal(alice, 10 ether);
        vm.deal(bob, 10 ether);
    }

    function _spent(address who, uint256 before) internal view returns (uint256) {
        return before - who.balance;
    }

    DotChip chip;
    Registrar reg;
    ICircuits cpu;
    ITransistors tr;
    address cpuAddr;
    uint256 pricingId;
    uint256 holdersId;
    uint256 allowId;
    uint256 fee;

    /// Processor #344 (TapeKit's own, hosts the 1.2.344 sample site). The factory is frozen, so DotChip
    /// tapes out on an existing processor. Override with PROCESSOR=0x… to try another one.
    address constant DEFAULT_CPU = 0x5FE2caeccED2f8c31Ef73BbB0f0cee03F9bEd279;

    function _setupProcessor() internal {
        cpuAddr = vm.envOr("PROCESSOR", DEFAULT_CPU);
        assertTrue(IFactoryFull(FACTORY).isCPU(cpuAddr));
        cpu = ICircuits(cpuAddr);
        tr = ITransistors(cpu.transistors());
        uint256 perNand = tr.mintPrice() + tr.protocolFee();
        console.log("processor", cpuAddr);
        console.log("NAND price per gate (wei)", perNand);

        uint256 gates = (Netlists.PRICING.length + Netlists.POLICY_HOLDERS.length + Netlists.POLICY_ALLOWLIST.length) / 7;
        vm.startPrank(deployer);
        uint256 b0 = deployer.balance;
        tr.mint{value: perNand * gates}(0, gates);
        console.log("minted NAND", tr.balanceOf(deployer, 0), "cost (wei)", _spent(deployer, b0));
        assertEq(tr.balanceOf(deployer, 0), gates);

        fee = cpu.TAPEOUT_FEE();
        b0 = deployer.balance;
        pricingId = cpu.tapeout{value: fee}(Netlists.PRICING, Netlists.PRICING_IN, Netlists.PRICING_OUT);
        holdersId = cpu.tapeout{value: fee}(Netlists.POLICY_HOLDERS, Netlists.POLICY_HOLDERS_IN, Netlists.POLICY_HOLDERS_OUT);
        allowId = cpu.tapeout{value: fee}(Netlists.POLICY_ALLOWLIST, Netlists.POLICY_ALLOWLIST_IN, Netlists.POLICY_ALLOWLIST_OUT);
        console.log("3 tape-outs cost (wei)", _spent(deployer, b0));
        console.log("circuit ids", pricingId, holdersId, allowId);
        assertEq(tr.balanceOf(deployer, 0), 0, "every NAND burned");
        vm.stopPrank();
    }

    function _deploy() internal {
        vm.startPrank(deployer);
        address predicted = vm.computeCreateAddress(deployer, vm.getNonce(deployer) + 1);
        chip = new DotChip(FACTORY, MARKET, predicted, deployer, deployer);
        uint256[4] memory prices = [uint256(0.001 ether), 0.01 ether, 0.05 ether, 0.2 ether];
        reg = new Registrar(chip, cpuAddr, pricingId, prices, 0, payable(deployer), deployer);
        assertEq(address(reg), predicted);
        vm.stopPrank();
    }

    function test_Fork_FullLifecycle() public {
        _setupProcessor();

        // The real processor agrees with our simulator on every pricing input
        for (uint256 len; len < 64; ++len) {
            uint8 expect = len == 3 ? 3 : len == 4 ? 2 : len == 5 ? 1 : 0;
            assertEq(uint8(cpu.eval(pricingId, abi.encodePacked(uint8(len)))[0]), expect, "pricing eval");
        }

        _deploy();

        vm.prank(alice);
        uint256 g = gasleft();
        bytes32 node = reg.register{value: 0.001 ether}("alice-site", alice, 1);
        console.log("register gas", g - gasleft());
        (uint256 cost, uint8 tier) = reg.price("ada", 1);
        assertEq(tier, 3);
        assertEq(cost, 0.2 ether);

        // Target a circuit alice really holds on the live network
        vm.startPrank(deployer);
        tr.mint{value: (tr.mintPrice() + tr.protocolFee()) * 2}(0, 2);
        uint256 aliceCircuit = cpu.tapeout{value: fee}(Netlists.POLICY_ALLOWLIST, 16, 1);
        IERC721Min(cpuAddr).transferFrom(deployer, alice, aliceCircuit);
        vm.stopPrank();
        vm.startPrank(alice);
        g = gasleft();
        chip.setTarget(node, cpuAddr, aliceCircuit);
        console.log("setTarget gas", g - gasleft());
        assertEq(uint8(chip.targetStatus(node)), uint8(DotChip.TargetStatus.Ok));

        // Subname policies evaluated by the real processor
        g = gasleft();
        chip.setPolicy(node, cpuAddr, allowId, 0.001 ether, address(0));
        console.log("setPolicy gas", g - gasleft());
        address[] memory list = new address[](1);
        list[0] = bob;
        chip.setAllowlist(node, list, true);
        vm.stopPrank();

        assertFalse(chip.checkPolicy(node, "eve", makeAddr("eve")));
        vm.prank(bob);
        g = gasleft();
        bytes32 sub = chip.registerSub{value: 0.001 ether}(node, "bob", bob);
        console.log("registerSub via policy gas", g - gasleft());
        assertEq(chip.nameOf(sub), "bob.alice-site.chip");
        assertEq(chip.resolveHost("bob-alice-site").node, sub);

        // holders policy with a real ERC-721 gate (the FabX processor's circuits)
        vm.prank(alice);
        chip.setPolicy(node, cpuAddr, holdersId, 0, FAB_CPU);
        assertFalse(chip.checkPolicy(node, "player", bob));
        address fabHolder = ICircuits(FAB_CPU).ownerOf(1);
        assertTrue(chip.checkPolicy(node, "player", fabHolder));
        assertFalse(chip.checkPolicy(node, "1234567", fabHolder));
        assertFalse(chip.checkPolicy(node, "abcd", fabHolder));

        // Selling the circuit makes the record stale
        vm.prank(alice);
        IERC721Min(cpuAddr).transferFrom(alice, bob, aliceCircuit);
        assertEq(uint8(chip.targetStatus(node)), uint8(DotChip.TargetStatus.Stale));

        DotChip.Resolved memory r = chip.resolveHost("alice-site");
        assertTrue(r.live);
        assertEq(r.name, "alice-site.chip");
    }

    /// Existing FabX site owners can point names at their real circuits.
    function test_Fork_TargetExistingFabCircuit() public {
        address holder = ICircuits(FAB_CPU).ownerOf(2180); // owner of the 像素小跳跳 game's circuit
        DotChip c = new DotChip(FACTORY, MARKET, address(this), address(this), address(this));
        vm.deal(holder, 1 ether);
        (bytes32 node,) = c.register("jump", holder, 365 days);
        vm.prank(holder);
        c.setTarget(node, FAB_CPU, 2180);
        DotChip.Resolved memory r = c.resolveHost("jump");
        assertEq(r.processor, FAB_CPU);
        assertEq(r.tokenId, 2180);
        assertTrue(r.status == DotChip.TargetStatus.Ok || r.status == DotChip.TargetStatus.Listed);
    }
}

interface IERC721Min {
    function transferFrom(address from, address to, uint256 id) external;
}
