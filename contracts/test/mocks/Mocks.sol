// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @notice Stand-in for a TapeOut processor: an ERC-721-ish circuit registry whose `eval` simulates NAND
/// netlists with the same encoding and bit order as the real processors (fork tests check the real ones).
contract MockCircuits {
    struct Info {
        uint32 nIn;
        uint32 nOut;
        bytes nl;
    }

    mapping(uint256 => address) internal _owner;
    mapping(uint256 => Info) internal _info;
    uint256 public nextId = 1;
    bool public broken; // eval reverts
    bool public garbage; // eval returns malformed data

    function tapeout(bytes calldata nl, uint32 nIn, uint32 nOut) external payable returns (uint256 id) {
        id = nextId++;
        _owner[id] = msg.sender;
        _info[id] = Info(nIn, nOut, nl);
    }

    function mintTo(address to) external returns (uint256 id) {
        id = nextId++;
        _owner[id] = to;
        _info[id] = Info(1, 1, hex"00000002000002");
    }

    function transfer(uint256 id, address to) external {
        _owner[id] = to;
    }

    function burn(uint256 id) external {
        delete _owner[id];
    }

    function setBroken(bool b) external {
        broken = b;
    }

    function setGarbage(bool g) external {
        garbage = g;
    }

    function ownerOf(uint256 id) external view returns (address o) {
        o = _owner[id];
        require(o != address(0), "ERC721NonexistentToken");
    }

    function circuitInfo(uint256 id) external view returns (uint32, uint32, uint32, uint32) {
        Info storage i = _info[id];
        return (i.nIn, i.nOut, 0, uint32(i.nl.length / 7));
    }

    function eval(uint256 id, bytes calldata inputs) external view returns (bytes memory out) {
        require(!broken, "broken");
        if (garbage) {
            assembly {
                mstore(0, 0xdeadbeef)
                return(0, 3)
            }
        }
        Info storage info = _info[id];
        require(info.nOut != 0, "no circuit");
        uint256 nGates = info.nl.length / 7;
        uint256 total = 2 + info.nIn + nGates;
        uint8[] memory sig = new uint8[](total);
        sig[1] = 1;
        for (uint256 i; i < info.nIn; ++i) {
            uint256 byteIdx = i >> 3;
            sig[2 + i] = byteIdx < inputs.length ? uint8(inputs[byteIdx] >> (i & 7)) & 1 : 0;
        }
        bytes memory nl = info.nl;
        for (uint256 g; g < nGates; ++g) {
            uint256 p = g * 7;
            uint256 a = (uint256(uint8(nl[p + 1])) << 16) | (uint256(uint8(nl[p + 2])) << 8) | uint8(nl[p + 3]);
            uint256 b = (uint256(uint8(nl[p + 4])) << 16) | (uint256(uint8(nl[p + 5])) << 8) | uint8(nl[p + 6]);
            sig[2 + info.nIn + g] = (sig[a] & sig[b]) == 1 ? 0 : 1;
        }
        out = new bytes((info.nOut + 7) / 8);
        for (uint256 o; o < info.nOut; ++o) {
            if (sig[total - info.nOut + o] == 1) out[o >> 3] |= bytes1(uint8(1 << (o & 7)));
        }
    }
}

contract MockFactory {
    mapping(address => bool) public isCPU;

    function set(address cpu, bool ok) external {
        isCPU[cpu] = ok;
    }
}

contract MockMarket {
    mapping(address => mapping(uint256 => bool)) public listed;

    function setListed(address c, uint256 id, bool v) external {
        listed[c][id] = v;
    }

    function listingFor(address c, uint256 id) external view returns (uint256, address, uint96, bool) {
        return (0, address(0), 0, listed[c][id]);
    }
}

contract MockToken {
    mapping(address => uint256) public balanceOf;

    function set(address a, uint256 v) external {
        balanceOf[a] = v;
    }
}

/// @notice A gate token that tries to blow up the caller with return data.
contract BombToken {
    fallback() external {
        assembly {
            return(0, 1000000)
        }
    }
}

/// @notice Rejects ETH so refunds/withdrawals to it fail.
contract Rejecter {
    receive() external payable {
        revert("no");
    }
}
