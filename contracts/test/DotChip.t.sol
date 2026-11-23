// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {DotChip} from "../src/DotChip.sol";
import {Registrar} from "../src/Registrar.sol";
import {Labels} from "../src/lib/Labels.sol";
import {CircuitCall} from "../src/lib/CircuitCall.sol";
import {Netlists} from "./fixtures/Netlists.sol";
import {MockCircuits, MockFactory, MockMarket, MockToken, BombToken, Rejecter} from "./mocks/Mocks.sol";

contract DotChipTest is Test {
    DotChip chip;
    Registrar reg;
    MockCircuits cpu;
    MockFactory factory;
    MockMarket market;
    MockToken gate;

    address owner = makeAddr("owner");
    address payable treasury = payable(makeAddr("treasury"));
    address protocolFees = makeAddr("protocolFees");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol");

    uint256 pricingId;
    uint256 holdersId;
    uint256 allowlistId;
    uint256[4] prices = [uint256(0.001 ether), 0.01 ether, 0.05 ether, 0.2 ether];

    function setUp() public {
        vm.warp(1_800_000_000);
        cpu = new MockCircuits();
        factory = new MockFactory();
        market = new MockMarket();
        gate = new MockToken();
        factory.set(address(cpu), true);
        pricingId = cpu.tapeout(Netlists.PRICING, Netlists.PRICING_IN, Netlists.PRICING_OUT);
        holdersId = cpu.tapeout(Netlists.POLICY_HOLDERS, Netlists.POLICY_HOLDERS_IN, Netlists.POLICY_HOLDERS_OUT);
        allowlistId = cpu.tapeout(Netlists.POLICY_ALLOWLIST, Netlists.POLICY_ALLOWLIST_IN, Netlists.POLICY_ALLOWLIST_OUT);

        // registry needs the controller at construction; predict the registrar address
        address predicted = vm.computeCreateAddress(address(this), vm.getNonce(address(this)) + 1);
        chip = new DotChip(address(factory), address(market), predicted, protocolFees, owner);
        reg = new Registrar(chip, address(cpu), pricingId, prices, 0, treasury, owner);
        assertEq(address(reg), predicted);
        vm.deal(alice, 100 ether);
        vm.deal(bob, 100 ether);
        vm.deal(carol, 100 ether);
    }

    function _register(address who, string memory label, uint256 years_) internal returns (bytes32 node) {
        (uint256 cost,) = reg.price(label, years_);
        vm.prank(who);
        node = reg.register{value: cost}(label, who, years_);
    }

    // ================================================================ pricing circuit

    function test_PricingTiersFromCircuit() public view {
        assertEq(reg.tierOf(3), 3);
        assertEq(reg.tierOf(4), 2);
        assertEq(reg.tierOf(5), 1);
        assertEq(reg.tierOf(6), 0);
        assertEq(reg.tierOf(32), 0);
        (uint256 cost, uint8 tier) = reg.price("abc", 2);
        assertEq(tier, 3);
        assertEq(cost, 0.4 ether);
    }

    function testFuzz_PricingMatchesSpec(uint8 len) public view {
        uint256 l = uint256(len) % 64;
        uint8 expect = l == 3 ? 3 : l == 4 ? 2 : l == 5 ? 1 : 0;
        assertEq(reg.tierOf(l), expect);
    }

    function test_PricingFallbackWhenCircuitBreaks() public {
        cpu.setBroken(true);
        assertEq(reg.tierOf(3), 0); // fallbackTier = 0
        cpu.setBroken(false);
        cpu.setGarbage(true);
        assertEq(reg.tierOf(3), 0);
    }

    function test_PricingNeedsEnoughGas() public {
        vm.expectRevert(CircuitCall.NotEnoughGasForCircuit.selector);
        reg.tierOf{gas: 200_000}(3);
    }

    // ================================================================ registration

    function test_Register() public {
        bytes32 node = _register(alice, "ada", 1);
        assertEq(node, chip.nodeOf("ada"));
        assertEq(chip.ownerOf(uint256(node)), alice);
        assertTrue(chip.isLive(node));
        assertEq(chip.nameOf(node), "ada.chip");
        assertEq(chip.hostLabelOf(node), "ada");
        assertEq(address(reg).balance, 0.2 ether);
        assertFalse(chip.available("ada"));
    }

    function test_NamehashMatchesENS() public view {
        // namehash("chip") per EIP-137
        bytes32 root = keccak256(abi.encodePacked(bytes32(0), keccak256("chip")));
        assertEq(chip.ROOT_NODE(), root);
        assertEq(chip.nodeOf("ada"), keccak256(abi.encodePacked(root, keccak256("ada"))));
    }

    function test_RegisterRefundsExcess() public {
        uint256 before = alice.balance;
        vm.prank(alice);
        reg.register{value: 1 ether}("adam", alice, 1);
        assertEq(before - alice.balance, 0.05 ether);
    }

    function test_RegisterUnderpaid() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Registrar.Underpaid.selector, 0.2 ether));
        reg.register{value: 0.1 ether}("ada", alice, 1);
    }

    function test_RegisterTakenReverts() public {
        _register(alice, "ada", 1);
        vm.prank(bob);
        vm.expectRevert(DotChip.Unavailable.selector);
        reg.register{value: 1 ether}("ada", bob, 1);
    }

    function test_RegisterBadYears() public {
        vm.startPrank(alice);
        vm.expectRevert(Registrar.BadYears.selector);
        reg.register{value: 1 ether}("adam", alice, 0);
        vm.expectRevert(Registrar.BadYears.selector);
        reg.register{value: 100 ether}("adam", alice, 11);
        vm.stopPrank();
    }

    function test_OnlyControllerCanRegister() public {
        vm.prank(alice);
        vm.expectRevert(DotChip.OnlyController.selector);
        chip.register("ada", alice, 365 days);
    }

    function test_RegisterRefundFailureReverts() public {
        Rejecter r = new Rejecter();
        vm.deal(address(r), 1 ether);
        vm.prank(address(r));
        vm.expectRevert(Registrar.RefundFailed.selector);
        reg.register{value: 1 ether}("adam", alice, 1);
    }

    // ================================================================ labels

    function test_LabelRules() public {
        string[9] memory bad = ["ab", "Ada", "-ada", "ada-", "a--b", "ad a", "ada.x", unicode"adé", "abcdefghijklmnopqrstuvwxyz0123456"];
        for (uint256 i; i < bad.length; ++i) {
            vm.prank(alice);
            vm.expectRevert(Labels.InvalidLabel.selector);
            reg.register{value: 1 ether}(bad[i], alice, 1);
        }
        _register(alice, "a-b-c", 1);
        _register(alice, "123", 1);
        _register(alice, "abcdefghijklmnopqrstuvwxyz012345", 1); // 32
    }

    /// Reference implementation of the label rules, compared against the contract on random bytes.
    function _refValid(bytes memory b, uint256 minLen) internal pure returns (bool) {
        if (b.length < minLen || b.length > 32) return false;
        for (uint256 i; i < b.length; ++i) {
            uint8 c = uint8(b[i]);
            bool alnum = (c >= 97 && c <= 122) || (c >= 48 && c <= 57);
            if (alnum) continue;
            if (c != 45) return false;
            if (i == 0 || i == b.length - 1 || uint8(b[i - 1]) == 45) return false;
        }
        return true;
    }

    function labelCheck(string memory s, uint256 minLen) external pure {
        Labels.check(s, minLen);
    }

    function testFuzz_LabelRulesMatchReference(bytes memory raw) public view {
        // bias the alphabet toward interesting characters
        bytes memory alphabet = "ab-9Z.-0z";
        bytes memory b = new bytes(raw.length % 36);
        for (uint256 i; i < b.length; ++i) b[i] = alphabet[uint8(raw[i]) % alphabet.length];
        bool expect = _refValid(b, 3);
        try this.labelCheck(string(b), 3) {
            assertTrue(expect, "accepted invalid");
        } catch {
            assertFalse(expect, "rejected valid");
        }
    }

    // ================================================================ expiry, grace, renewal, re-registration

    function test_ExpiryAndGrace() public {
        bytes32 node = _register(alice, "ada", 1);
        vm.warp(block.timestamp + 365 days); // expires exactly now
        assertFalse(chip.isLive(node));
        assertTrue(chip.isHeld(node)); // grace
        assertFalse(chip.available("ada"));
        vm.prank(bob);
        vm.expectRevert(DotChip.Unavailable.selector);
        reg.register{value: 1 ether}("ada", bob, 1);

        vm.warp(block.timestamp + 90 days);
        assertFalse(chip.isHeld(node));
        assertTrue(chip.available("ada"));
    }

    function test_RenewInGraceByAnyone() public {
        bytes32 node = _register(alice, "ada", 1);
        uint64 firstExpiry = uint64(block.timestamp + 365 days);
        vm.warp(block.timestamp + 365 days + 30 days);
        vm.prank(bob);
        reg.renew{value: 0.2 ether}("ada", 1);
        (,, uint64 expires,,,) = chip.nameInfo(node);
        assertEq(expires, firstExpiry + 365 days);
        assertTrue(chip.isLive(node));
        assertEq(chip.ownerOf(uint256(node)), alice);
    }

    function test_RenewAfterReleaseFails() public {
        _register(alice, "ada", 1);
        vm.warp(block.timestamp + 365 days + 90 days);
        vm.prank(bob);
        vm.expectRevert(DotChip.NotLive.selector);
        reg.renew{value: 1 ether}("ada", 1);
    }

    function test_RenewCappedAtTenYears() public {
        _register(alice, "adam", 10);
        vm.prank(alice);
        vm.expectRevert(DotChip.BadDuration.selector);
        reg.renew{value: 1 ether}("adam", 1);
    }

    function test_ReRegistrationResetsEverything() public {
        bytes32 node = _register(alice, "ada", 1);
        uint256 c = cpu.mintTo(alice);
        vm.startPrank(alice);
        chip.setTarget(node, address(cpu), c);
        chip.setAddr(node, alice);
        chip.setText(node, "url", "https://example.com");
        chip.setPolicy(node, address(cpu), allowlistId, 0, address(0));
        chip.registerSub(node, "blog", alice);
        chip.setPrimary(node);
        vm.stopPrank();
        bytes32 sub = chip.subnodeOf(node, "blog");

        vm.warp(block.timestamp + 365 days + 90 days);
        bytes32 again = _register(bob, "ada", 1);
        assertEq(again, node);
        assertEq(chip.ownerOf(uint256(node)), bob);
        assertEq(chip.targetOf(node).processor, address(0));
        assertEq(chip.addrOf(node), address(0));
        assertEq(chip.text(node, "url"), "");
        assertEq(chip.policyOf(node).processor, address(0));
        assertFalse(chip.isLive(sub)); // old subname died with the old registration
        assertFalse(chip.isHeld(sub));
        assertEq(chip.primaryName(alice), "");
        // new owner can reuse the sub label
        vm.prank(bob);
        chip.registerSub(node, "blog", bob);
        assertEq(chip.ownerOf(uint256(sub)), bob);
        assertTrue(chip.isLive(sub));
    }

    function test_ExpiredNamesCantBeTransferred() public {
        bytes32 node = _register(alice, "ada", 1);
        vm.warp(block.timestamp + 365 days);
        vm.prank(alice);
        vm.expectRevert(DotChip.NotLive.selector);
        chip.transferFrom(alice, bob, uint256(node));
    }

    function test_LiveNamesTransfer() public {
        bytes32 node = _register(alice, "ada", 1);
        vm.prank(alice);
        chip.transferFrom(alice, bob, uint256(node));
        assertEq(chip.ownerOf(uint256(node)), bob);
    }

    function test_EnumerateOwnersNames() public {
        bytes32 ada = _register(alice, "ada", 1);
        bytes32 zed = _register(alice, "zed", 1);
        vm.prank(alice);
        bytes32 blog = chip.registerSub(ada, "blog", alice);
        assertEq(chip.balanceOf(alice), 3);
        assertEq(chip.totalSupply(), 3);
        assertEq(chip.tokenOfOwnerByIndex(alice, 0), uint256(ada));
        assertEq(chip.tokenOfOwnerByIndex(alice, 1), uint256(zed));
        assertEq(chip.tokenOfOwnerByIndex(alice, 2), uint256(blog));

        vm.prank(alice);
        chip.transferFrom(alice, bob, uint256(zed));
        assertEq(chip.balanceOf(alice), 2);
        assertEq(chip.tokenOfOwnerByIndex(bob, 0), uint256(zed));

        // after release, re-registration burns the stale token from alice's list and mints to carol
        vm.warp(block.timestamp + 365 days + 90 days);
        _register(carol, "ada", 1);
        assertEq(chip.ownerOf(uint256(ada)), carol);
        assertEq(chip.tokenOfOwnerByIndex(carol, 0), uint256(ada));
        assertEq(chip.balanceOf(alice), 1); // only the orphaned subname token is left
        assertEq(chip.tokenOfOwnerByIndex(alice, 0), uint256(blog));
        assertFalse(chip.isLive(blog));
        assertEq(chip.totalSupply(), 3);
        assertTrue(chip.supportsInterface(0x780e9d63)); // IERC721Enumerable
    }

    // ================================================================ web-address namespace

    function test_HostCollisionTopThenSub() public {
        bytes32 site = _register(alice, "site", 1);
        _register(bob, "my-site", 1); // owns host "my-site"
        vm.prank(alice);
        vm.expectRevert(DotChip.HostTaken.selector);
        chip.registerSub(site, "my", alice);
    }

    function test_HostCollisionSubThenTop() public {
        bytes32 site = _register(alice, "site", 1);
        vm.prank(alice);
        chip.registerSub(site, "my", alice);
        vm.prank(bob);
        vm.expectRevert(DotChip.HostTaken.selector);
        reg.register{value: 1 ether}("my-site", bob, 1);
        assertFalse(chip.available("my-site"));
    }

    function test_HostFreedWhenOccupantReleased() public {
        bytes32 site = _register(alice, "site", 1);
        vm.prank(alice);
        chip.registerSub(site, "my", alice);
        vm.warp(block.timestamp + 365 days + 90 days); // parent released -> sub dead
        assertTrue(chip.available("my-site"));
        bytes32 n = _register(bob, "my-site", 1);
        DotChip.Resolved memory r = chip.resolveHost("my-site");
        assertEq(r.node, n);
    }

    function test_HostLengthLimit() public {
        bytes32 parent = _register(alice, "abcdefghijklmnopqrstuvwxyz012345", 1); // 32
        vm.startPrank(alice);
        vm.expectRevert(Labels.InvalidLabel.selector);
        chip.registerSub(parent, "abcdefghijklmnopqrstuvwxyz01234", alice); // 31 + 1 + 32 = 64 > 63
        bytes32 sub = chip.registerSub(parent, "abcdefghijklmnopqrstuvwxyz0123", alice); // 30 + 1 + 32 = 63
        vm.stopPrank();
        assertEq(bytes(chip.hostLabelOf(sub)).length, 63);
    }

    // ================================================================ subnames

    function test_ParentOwnerCreatesSubForAnyone() public {
        bytes32 node = _register(alice, "ada", 1);
        vm.prank(alice);
        bytes32 sub = chip.registerSub(node, "blog", bob);
        assertEq(chip.ownerOf(uint256(sub)), bob);
        assertEq(chip.nameOf(sub), "blog.ada.chip");
        assertEq(chip.hostLabelOf(sub), "blog-ada");
        assertEq(chip.resolveHost("blog-ada").node, sub);
    }

    function test_ApprovedOperatorCreatesSub() public {
        bytes32 node = _register(alice, "ada", 1);
        vm.prank(alice);
        chip.setApprovalForAll(carol, true);
        vm.prank(carol);
        chip.registerSub(node, "x", bob);
    }

    function test_SubClosedWithoutPolicy() public {
        bytes32 node = _register(alice, "ada", 1);
        vm.prank(bob);
        vm.expectRevert(DotChip.SubnamesClosed.selector);
        chip.registerSub(node, "bob", bob);
    }

    function test_SubTakenReverts() public {
        bytes32 node = _register(alice, "ada", 1);
        vm.startPrank(alice);
        chip.registerSub(node, "x", alice);
        vm.expectRevert(DotChip.Unavailable.selector);
        chip.registerSub(node, "x", alice);
        vm.stopPrank();
    }

    function test_NoSubOfSub() public {
        bytes32 node = _register(alice, "ada", 1);
        vm.startPrank(alice);
        bytes32 sub = chip.registerSub(node, "x", alice);
        vm.expectRevert(DotChip.NotTopLevel.selector);
        chip.registerSub(sub, "y", alice);
        vm.stopPrank();
    }

    function test_SubFollowsParentExpiry() public {
        bytes32 node = _register(alice, "ada", 1);
        vm.prank(alice);
        bytes32 sub = chip.registerSub(node, "x", bob);
        vm.warp(block.timestamp + 365 days);
        assertFalse(chip.isLive(sub));
        assertTrue(chip.isHeld(sub));
        vm.prank(carol);
        reg.renew{value: 0.2 ether}("ada", 1);
        assertTrue(chip.isLive(sub));
        assertEq(chip.ownerOf(uint256(sub)), bob); // parent can't take it back
    }

    function test_AllowlistPolicy() public {
        bytes32 node = _register(alice, "ada", 1);
        address[] memory list = new address[](1);
        list[0] = bob;
        vm.startPrank(alice);
        chip.setPolicy(node, address(cpu), allowlistId, 0.01 ether, address(0));
        chip.setAllowlist(node, list, true);
        vm.stopPrank();

        assertTrue(chip.checkPolicy(node, "bob", bob));
        assertFalse(chip.checkPolicy(node, "carol", carol));

        vm.prank(carol);
        vm.expectRevert(DotChip.PolicyDenied.selector);
        chip.registerSub{value: 0.01 ether}(node, "carol", carol);

        vm.prank(bob);
        bytes32 sub = chip.registerSub{value: 0.01 ether}(node, "bob", bob);
        assertEq(chip.ownerOf(uint256(sub)), bob);
        // 5% protocol fee, rest to parent owner (pull payments)
        assertEq(chip.owed(protocolFees), 0.0005 ether);
        assertEq(chip.owed(alice), 0.0095 ether);
        uint256 before = alice.balance;
        vm.prank(alice);
        chip.withdraw();
        assertEq(alice.balance - before, 0.0095 ether);
        assertEq(chip.owed(alice), 0);
    }

    function test_PolicyWrongPayment() public {
        bytes32 node = _register(alice, "ada", 1);
        address[] memory list = new address[](1);
        list[0] = bob;
        vm.startPrank(alice);
        chip.setPolicy(node, address(cpu), allowlistId, 0.01 ether, address(0));
        chip.setAllowlist(node, list, true);
        vm.stopPrank();
        vm.prank(bob);
        vm.expectRevert(DotChip.WrongPayment.selector);
        chip.registerSub{value: 0.02 ether}(node, "bob", bob);
    }

    function test_PolicyCallerMustReceive() public {
        bytes32 node = _register(alice, "ada", 1);
        address[] memory list = new address[](1);
        list[0] = bob;
        vm.startPrank(alice);
        chip.setPolicy(node, address(cpu), allowlistId, 0, address(0));
        chip.setAllowlist(node, list, true);
        vm.stopPrank();
        vm.prank(bob);
        vm.expectRevert(DotChip.NotAuthorized.selector);
        chip.registerSub(node, "x", carol);
    }

    function test_HoldersPolicy() public {
        bytes32 node = _register(alice, "game", 1);
        vm.prank(alice);
        chip.setPolicy(node, address(cpu), holdersId, 0, address(gate));
        gate.set(bob, 1);

        assertFalse(chip.checkPolicy(node, "abcd", bob)); // too short
        assertFalse(chip.checkPolicy(node, "12345", bob)); // all digits
        assertFalse(chip.checkPolicy(node, "abcde", carol)); // not a holder
        assertTrue(chip.checkPolicy(node, "abcde", bob));
        assertTrue(chip.checkPolicy(node, "a1-b2", bob));

        vm.prank(bob);
        bytes32 sub = chip.registerSub(node, "player", bob);
        assertEq(chip.nameOf(sub), "player.game.chip");
    }

    function test_PolicyInputsLayout() public {
        bytes32 node = _register(alice, "game", 1);
        address[] memory list = new address[](1);
        list[0] = bob;
        vm.startPrank(alice);
        chip.setPolicy(node, address(cpu), holdersId, 0, address(gate));
        chip.setAllowlist(node, list, true);
        vm.stopPrank();
        gate.set(bob, 7);
        _register(bob, "bobby", 1); // bob owns a name -> pin 8

        // "12-3": len 4, holder, allowlisted, owns, (not all digits), hyphen
        bytes memory inp = chip.policyInputs(node, "12-3", bob);
        uint256 w = uint8(inp[0]) | (uint256(uint8(inp[1])) << 8);
        assertEq(w, 4 | (1 << 6) | (1 << 7) | (1 << 8) | (1 << 10));
        inp = chip.policyInputs(node, "123", carol);
        w = uint8(inp[0]) | (uint256(uint8(inp[1])) << 8);
        assertEq(w, 3 | (1 << 9));
    }

    function test_BrokenPolicyDenies() public {
        bytes32 node = _register(alice, "ada", 1);
        vm.prank(alice);
        chip.setPolicy(node, address(cpu), allowlistId, 0, address(0));
        address[] memory list = new address[](1);
        list[0] = bob;
        vm.prank(alice);
        chip.setAllowlist(node, list, true);
        cpu.setBroken(true);
        vm.prank(bob);
        vm.expectRevert(DotChip.PolicyDenied.selector);
        chip.registerSub(node, "bob", bob);
        cpu.setBroken(false);
        cpu.setGarbage(true);
        vm.prank(bob);
        vm.expectRevert(DotChip.PolicyDenied.selector);
        chip.registerSub(node, "bob", bob);
    }

    function test_ReturnBombGateTokenIsHarmless() public {
        BombToken bomb = new BombToken();
        bytes32 node = _register(alice, "game", 1);
        vm.prank(alice);
        chip.setPolicy(node, address(cpu), holdersId, 0, address(bomb));
        uint256 g = gasleft();
        assertFalse(chip.checkPolicy(node, "abcde", bob));
        assertLt(g - gasleft(), 2_500_000);
    }

    function test_SetPolicyValidation() public {
        bytes32 node = _register(alice, "ada", 1);
        MockCircuits rogue = new MockCircuits();
        uint256 rid = rogue.tapeout(Netlists.POLICY_ALLOWLIST, 16, 1);
        vm.startPrank(alice);
        vm.expectRevert(DotChip.NotACircuit.selector);
        chip.setPolicy(node, address(rogue), rid, 0, address(0));
        uint256 wide = cpu.tapeout(Netlists.POLICY_ALLOWLIST, 17, 1);
        vm.expectRevert(DotChip.BadPolicyCircuit.selector);
        chip.setPolicy(node, address(cpu), wide, 0, address(0));
        vm.expectRevert(DotChip.BadPolicyCircuit.selector);
        chip.setPolicy(node, address(cpu), 999, 0, address(0)); // doesn't exist: nOut 0
        vm.stopPrank();
        vm.prank(bob);
        vm.expectRevert(DotChip.NotAuthorized.selector);
        chip.setPolicy(node, address(cpu), allowlistId, 0, address(0));
    }

    // ================================================================ targets (D6)

    function test_TargetLifecycle() public {
        bytes32 node = _register(alice, "ada", 1);
        uint256 c = cpu.mintTo(alice);
        vm.prank(alice);
        chip.setTarget(node, address(cpu), c);
        assertEq(uint8(chip.targetStatus(node)), uint8(DotChip.TargetStatus.Ok));

        market.setListed(address(cpu), c, true);
        assertEq(uint8(chip.targetStatus(node)), uint8(DotChip.TargetStatus.Listed));
        market.setListed(address(cpu), c, false);

        cpu.transfer(c, bob); // circuit sold
        assertEq(uint8(chip.targetStatus(node)), uint8(DotChip.TargetStatus.Stale));

        vm.prank(alice);
        chip.transferFrom(alice, bob, uint256(node)); // name follows -> ok again
        assertEq(uint8(chip.targetStatus(node)), uint8(DotChip.TargetStatus.Ok));

        cpu.burn(c);
        assertEq(uint8(chip.targetStatus(node)), uint8(DotChip.TargetStatus.Missing));
    }

    function test_CantTargetSomeoneElsesCircuit() public {
        bytes32 node = _register(alice, "ada", 1);
        uint256 c = cpu.mintTo(bob);
        vm.prank(alice);
        vm.expectRevert(DotChip.NotCircuitHolder.selector);
        chip.setTarget(node, address(cpu), c);
    }

    function test_CantTargetNonCPU() public {
        bytes32 node = _register(alice, "ada", 1);
        MockCircuits rogue = new MockCircuits();
        uint256 c = rogue.mintTo(alice);
        vm.prank(alice);
        vm.expectRevert(DotChip.NotACircuit.selector);
        chip.setTarget(node, address(rogue), c);
        vm.prank(alice);
        vm.expectRevert(DotChip.NotACircuit.selector);
        chip.setTarget(node, address(cpu), 12345); // nonexistent
    }

    function test_RecordsNeedOwnerAndLive() public {
        bytes32 node = _register(alice, "ada", 1);
        vm.prank(bob);
        vm.expectRevert(DotChip.NotAuthorized.selector);
        chip.setAddr(node, bob);
        vm.warp(block.timestamp + 365 days);
        vm.prank(alice);
        vm.expectRevert(DotChip.NotLive.selector);
        chip.setAddr(node, alice);
    }

    function test_ResolveHost() public {
        bytes32 node = _register(alice, "ada", 1);
        uint256 c = cpu.mintTo(alice);
        vm.startPrank(alice);
        chip.setTarget(node, address(cpu), c);
        chip.setAddr(node, alice);
        vm.stopPrank();
        DotChip.Resolved memory r = chip.resolveHost("ada");
        assertEq(r.node, node);
        assertTrue(r.live);
        assertEq(r.owner, alice);
        assertEq(r.name, "ada.chip");
        assertEq(r.processor, address(cpu));
        assertEq(r.tokenId, c);
        assertEq(uint8(r.status), uint8(DotChip.TargetStatus.Ok));
        assertEq(r.addr, alice);
        assertEq(chip.resolveHost("nobody").node, bytes32(0));
        vm.warp(block.timestamp + 365 days + 90 days);
        assertEq(chip.resolveHost("ada").node, bytes32(0));
    }

    // ================================================================ reverse names

    function test_PrimaryName() public {
        bytes32 node = _register(alice, "ada", 1);
        vm.prank(alice);
        chip.setPrimary(node);
        assertEq(chip.primaryName(alice), "ada.chip");
        vm.prank(alice);
        chip.transferFrom(alice, bob, uint256(node));
        assertEq(chip.primaryName(alice), ""); // no longer owned
        vm.prank(alice);
        vm.expectRevert(DotChip.NotAuthorized.selector);
        chip.setPrimary(node);
        vm.prank(bob);
        chip.setPrimary(node);
        assertEq(chip.primaryName(bob), "ada.chip");
        vm.prank(bob);
        chip.setPrimary(bytes32(0));
        assertEq(chip.primaryName(bob), "");
    }

    // ================================================================ admin

    function test_ControllerTimelock() public {
        address next = makeAddr("next");
        vm.prank(bob);
        vm.expectRevert();
        chip.proposeController(next);
        vm.prank(owner);
        chip.proposeController(next);
        vm.expectRevert(DotChip.TimelockActive.selector);
        chip.applyController();
        vm.warp(block.timestamp + 48 hours - 1);
        vm.expectRevert(DotChip.TimelockActive.selector);
        chip.applyController();
        vm.warp(block.timestamp + 1);
        chip.applyController();
        assertEq(chip.controller(), next);
        vm.prank(alice);
        vm.expectRevert(DotChip.OnlyController.selector);
        reg.register{value: 1 ether}("zzz", alice, 1); // old registrar is cut off
    }

    function test_ControllerCancel() public {
        vm.startPrank(owner);
        chip.proposeController(makeAddr("next"));
        chip.cancelController();
        vm.stopPrank();
        vm.warp(block.timestamp + 3 days);
        vm.expectRevert(DotChip.NoPendingController.selector);
        chip.applyController();
    }

    function test_ReservedNames() public {
        string[] memory labels = new string[](2);
        labels[0] = "okx";
        labels[1] = "tapeout";
        vm.prank(owner);
        reg.setReserved(labels, true);
        vm.prank(alice);
        vm.expectRevert(Registrar.IsReserved.selector);
        reg.register{value: 1 ether}("okx", alice, 1);

        vm.prank(owner);
        bytes32 node = reg.grantReserved("okx", bob);
        assertEq(chip.ownerOf(uint256(node)), bob);
        vm.prank(owner);
        vm.expectRevert(Registrar.NotReserved.selector);
        reg.grantReserved("okx", bob);

        vm.prank(owner);
        reg.freezeReservedList();
        vm.prank(owner);
        vm.expectRevert(Registrar.ListFrozen.selector);
        reg.setReserved(labels, true);
        vm.prank(alice);
        vm.expectRevert();
        reg.setReserved(labels, false);
    }

    function test_WithdrawToTreasury() public {
        _register(alice, "ada", 1);
        reg.withdraw();
        assertEq(treasury.balance, 0.2 ether);
        assertEq(address(reg).balance, 0);
    }
}
