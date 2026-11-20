// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {DotChip} from "../src/DotChip.sol";
import {Netlists} from "./fixtures/Netlists.sol";
import {MockCircuits, MockFactory, MockMarket} from "./mocks/Mocks.sol";

/// Random sequences of registrations, subnames, renewals and time jumps over a small label set chosen to
/// collide ("my" + "site" vs "my-site").
contract Handler is Test {
    DotChip public chip;
    string[] public tops = ["site", "my-site", "abc", "my-abc", "x-y-z", "z-x-y", "zzz"];
    string[] public subs = ["my", "x", "y-z", "x-y", "z"];
    bytes32[] public nodes;
    uint256 public subsCreated;
    uint256 public collisionsRejected;
    mapping(bytes32 => bool) seen;
    address[3] actors = [address(0xA11CE), address(0xB0B), address(0xCA401)];

    constructor(DotChip c) {
        chip = c;
    }

    function _track(bytes32 n) internal {
        if (!seen[n]) {
            seen[n] = true;
            nodes.push(n);
        }
    }

    function nodeCount() external view returns (uint256) {
        return nodes.length;
    }

    function register(uint256 t, uint256 a, uint256 years_) external {
        string memory label = tops[t % tops.length];
        try chip.register(label, actors[a % 3], (1 + years_ % 3) * 365 days) returns (bytes32 n, uint64) {
            _track(n);
        } catch (bytes memory err) {
            if (bytes4(err) == DotChip.HostTaken.selector) collisionsRejected++;
        }
    }

    function registerSub(uint256 p, uint256 s, uint256 a) external {
        bytes32 parent = chip.nodeOf(tops[p % tops.length]);
        if (!chip.isLive(parent)) return;
        address parentOwner = chip.ownerOf(uint256(parent));
        vm.prank(parentOwner);
        try chip.registerSub(parent, subs[s % subs.length], actors[a % 3]) returns (bytes32 n) {
            _track(n);
            subsCreated++;
        } catch (bytes memory err) {
            if (bytes4(err) == DotChip.HostTaken.selector) collisionsRejected++;
        }
    }

    function renew(uint256 t, uint256 years_) external {
        try chip.renew(tops[t % tops.length], (1 + years_ % 2) * 365 days) returns (uint64) {} catch {}
    }

    function warp(uint256 dt) external {
        vm.warp(block.timestamp + (dt % (120 days)));
    }
}

contract InvariantsTest is Test {
    DotChip chip;
    Handler handler;

    function setUp() public {
        vm.warp(1_800_000_000);
        MockFactory f = new MockFactory();
        MockMarket m = new MockMarket();
        // this test contract acts as controller, then hands control to the handler via the timelock
        chip = new DotChip(address(f), address(m), address(this), address(this), address(this));
        handler = new Handler(chip);
        chip.proposeController(address(handler));
        vm.warp(block.timestamp + 48 hours);
        chip.applyController();
        targetContract(address(handler));
        bytes4[] memory sel = new bytes4[](4);
        sel[0] = Handler.register.selector;
        sel[1] = Handler.registerSub.selector;
        sel[2] = Handler.renew.selector;
        sel[3] = Handler.warp.selector;
        targetSelector(FuzzSelector({addr: address(handler), selectors: sel}));
    }

    /// Non-vacuity: the handler's label set really produces a host collision that the registry rejects.
    function test_CollisionPathIsReachable() public {
        handler.register(0, 0, 0); // site
        handler.registerSub(0, 0, 1); // my.site -> host "my-site"
        handler.register(1, 2, 0); // my-site: must be rejected
        assertEq(handler.collisionsRejected(), 1);
        assertEq(handler.subsCreated(), 1);
    }

    /// Every held name owns its web address, and no two held names share one.
    function invariant_HostNamespaceIsUnique() public view {
        uint256 n = handler.nodeCount();
        for (uint256 i; i < n; ++i) {
            bytes32 a = handler.nodes(i);
            if (!chip.isHeld(a)) continue;
            string memory host = chip.hostLabelOf(a);
            assertEq(chip.hostNode(keccak256(bytes(host))), a, "held name lost its host label");
            for (uint256 j = i + 1; j < n; ++j) {
                bytes32 b = handler.nodes(j);
                if (!chip.isHeld(b)) continue;
                assertTrue(keccak256(bytes(host)) != keccak256(bytes(chip.hostLabelOf(b))), "two held names share a host");
            }
        }
    }

    /// Live implies held, and a live subname's parent is live.
    function invariant_LivenessConsistent() public view {
        uint256 n = handler.nodeCount();
        for (uint256 i; i < n; ++i) {
            bytes32 a = handler.nodes(i);
            if (chip.isLive(a)) {
                assertTrue(chip.isHeld(a), "live but not held");
                (bytes32 parent,,,,,) = chip.nameInfo(a);
                if (parent != chip.ROOT_NODE()) assertTrue(chip.isLive(parent), "live sub of dead parent");
            }
        }
    }

    /// resolveHost never returns a name that isn't held, and always returns the host's held owner.
    function invariant_ResolveHostAgrees() public view {
        uint256 n = handler.nodeCount();
        for (uint256 i; i < n; ++i) {
            bytes32 a = handler.nodes(i);
            DotChip.Resolved memory r = chip.resolveHost(chip.hostLabelOf(a));
            if (r.node != bytes32(0)) assertTrue(chip.isHeld(r.node));
            if (chip.isHeld(a)) assertEq(r.node, a);
        }
    }
}
