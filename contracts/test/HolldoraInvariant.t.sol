// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {HolldoraLedger, IStockFactory} from "../src/HolldoraLedger.sol";
import {MockStock, MockFactory, MockArbSys, Tree} from "./Helpers.sol";

/// Drives the ledger with an honest publisher and arbitrary outsiders. Ghost state mirrors what must hold.
contract Handler is Test {
    HolldoraLedger public ledger;
    MockFactory public factory;
    address public publisher;
    MockStock[] public pool;
    address constant MAX = address(type(uint160).max);

    uint32 public day = 20_000;
    uint32 public ghostDays;
    uint256 public ghostClaims;
    uint256 public ghostListed;
    uint32 public lastDay;
    uint64 public lastSnap;
    HolldoraLedger.Leaf[] internal leaves;
    bytes32[][] internal layers;
    bool public havePublished;

    constructor(HolldoraLedger l, MockFactory f, address pub, MockStock[] memory p) {
        ledger = l;
        factory = f;
        publisher = pub;
        for (uint256 i = 0; i < p.length; i++) pool.push(p[i]);
    }

    function list(uint256 i) external {
        MockStock s = pool[i % pool.length];
        if (ledger.listedAt(address(s)) != 0) return;
        ledger.listStock(address(s));
        ghostListed++;
    }

    function listFake(uint256 salt) external {
        MockStock fake = new MockStock(bytes32(salt | (1 << 200)));
        try ledger.listStock(address(fake)) {
            revert("fake listed");
        } catch {}
    }

    /// Publishes an honest census of every listed stock with `n` holders each, the next day.
    function publish(uint8 n, uint256 seed) external {
        uint256 holders = bound(n, 0, 6);
        vm.warp((uint256(day) + 1) * 86_400 + 10);
        vm.roll(block.number + 50);
        uint256 count = ledger.stockCount();
        address[] memory toks = new address[](count);
        for (uint256 i = 0; i < count; i++) toks[i] = ledger.stocks(i);
        // sort tokens
        for (uint256 i = 0; i < count; i++) {
            for (uint256 j = i + 1; j < count; j++) {
                if (toks[j] < toks[i]) (toks[i], toks[j]) = (toks[j], toks[i]);
            }
        }
        delete leaves;
        leaves.push(HolldoraLedger.Leaf(address(0), address(0), 0));
        for (uint256 i = 0; i < count; i++) {
            uint256 supply;
            leaves.push(HolldoraLedger.Leaf(toks[i], address(0), holders));
            for (uint256 j = 0; j < holders; j++) {
                uint256 bal = uint256(keccak256(abi.encode(seed, i, j))) % 1e20 + 1;
                supply += bal;
                leaves.push(HolldoraLedger.Leaf(toks[i], address(uint160(0x100 + j * 0x10)), bal));
            }
            leaves.push(HolldoraLedger.Leaf(toks[i], MAX, supply));
        }
        leaves.push(HolldoraLedger.Leaf(MAX, MAX, 0));
        HolldoraLedger.Leaf[] memory mem = leaves;
        bytes32[][] memory ls = Tree.layers(mem);
        delete layers;
        for (uint256 k = 0; k < ls.length; k++) layers.push(ls[k]);
        uint64 snap = uint64(block.number - 1);
        vm.prank(publisher);
        ledger.publishDay(day, snap, Tree.root(ls), uint32(mem.length), uint32(count), uint64(count * holders), keccak256(abi.encode(day)));
        lastDay = day;
        lastSnap = snap;
        day++;
        ghostDays++;
        havePublished = true;
    }

    function claim(uint256 idx, uint256 observed) external {
        if (!havePublished) return;
        uint256 i = idx % leaves.length;
        HolldoraLedger.Leaf memory l = leaves[i];
        if (l.holder == address(0) || l.holder == MAX) return;
        if (observed == l.value) observed++;
        HolldoraLedger.Leaf[] memory mem = leaves;
        bytes32[][] memory ls = _layers();
        (uint32 v,) = ledger.latest(lastDay);
        bytes32 key = keccak256(abi.encode(uint8(1), lastDay, v, Tree.leafHash(l), observed));
        bool before = ledger.claimed(key);
        try ledger.claimBalance(lastDay, v, Tree.proved(mem, ls, i), observed) {
            assertFalse(before);
            ghostClaims++;
        } catch {
            assertTrue(before);
        }
    }

    /// Outsiders try every fault proof on adjacent pairs of the honest list: all must fail.
    function tryFaults(uint256 idx) external {
        if (!havePublished || leaves.length < 2) return;
        uint256 i = idx % (leaves.length - 1);
        HolldoraLedger.Leaf[] memory mem = leaves;
        bytes32[][] memory ls = _layers();
        (uint32 v,) = ledger.latest(lastDay);
        try ledger.proveOrderFault(lastDay, v, Tree.proved(mem, ls, i), Tree.proved(mem, ls, i + 1)) {
            revert("order fault on honest list");
        } catch {}
        try ledger.proveZeroBalance(lastDay, v, Tree.proved(mem, ls, i)) {
            revert("zero fault on honest list");
        } catch {}
        try ledger.proveFrameFault(lastDay, v, Tree.proved(mem, ls, i)) {
            revert("frame fault on honest list");
        } catch {}
    }

    function _layers() internal view returns (bytes32[][] memory out) {
        out = new bytes32[][](layers.length);
        for (uint256 k = 0; k < layers.length; k++) out[k] = layers[k];
    }
}

contract HolldoraInvariantTest is Test {
    HolldoraLedger ledger;
    Handler handler;

    function setUp() public {
        vm.etch(address(0x64), address(new MockArbSys()).code);
        MockFactory f = new MockFactory();
        MockStock[] memory p = new MockStock[](5);
        for (uint256 i = 0; i < 5; i++) {
            p[i] = new MockStock(bytes32(i + 1));
            f.set(p[i].uid(), address(p[i]));
        }
        address pub = makeAddr("publisher");
        ledger = new HolldoraLedger(pub, IStockFactory(address(f)), address(p[0]).codehash);
        vm.warp(20_000 * 86_400);
        vm.roll(100);
        handler = new Handler(ledger, f, pub, p);
        targetContract(address(handler));
    }

    function invariant_claimsCountDistinctRecords() public view {
        assertEq(ledger.claimCount(), handler.ghostClaims());
    }

    function invariant_daysCountedAndMonotonic() public view {
        assertEq(ledger.publishedDays(), handler.ghostDays());
        if (handler.ghostDays() > 0) {
            assertEq(ledger.latestDay(), handler.lastDay());
            (, HolldoraLedger.Version memory v) = ledger.latest(handler.lastDay());
            assertEq(v.snapshotBlock, handler.lastSnap());
        }
    }

    function invariant_onlyOfficialListed() public view {
        assertEq(ledger.stockCount(), handler.ghostListed());
        assertLe(ledger.stockCount(), 5);
    }

    function invariant_honestListNeverFaulty() public view {
        if (handler.ghostDays() == 0) return;
        (uint32 v,) = ledger.latest(handler.lastDay());
        assertEq(ledger.faultOf(handler.lastDay(), v), 0);
    }
}
