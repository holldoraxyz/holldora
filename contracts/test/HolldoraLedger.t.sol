// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {HolldoraLedger, IStockFactory} from "../src/HolldoraLedger.sol";
import {MockStock, MockFactory, MockArbSys, SlowFactory, GasBurnerStock, Tree} from "./Helpers.sol";

contract Base is Test {
    HolldoraLedger ledger;
    MockFactory factory;
    MockStock a;
    MockStock b;
    MockStock c;
    address publisher = makeAddr("publisher");
    address alice = makeAddr("alice");
    address MAX = address(type(uint160).max);
    uint32 constant D = 20_400; // a UTC day number

    function setUp() public virtual {
        vm.etch(address(0x64), address(new MockArbSys()).code);
        factory = new MockFactory();
        a = new MockStock(bytes32(uint256(0xa)));
        b = new MockStock(bytes32(uint256(0xb)));
        c = new MockStock(bytes32(uint256(0xc)));
        factory.set(a.uid(), address(a));
        factory.set(b.uid(), address(b));
        factory.set(c.uid(), address(c));
        ledger = new HolldoraLedger(publisher, IStockFactory(address(factory)), address(a).codehash);
        vm.warp((uint256(D) + 1) * 86_400 + 60);
        vm.roll(1_000);
    }

    // ---- census builder: tokens sorted, holders sorted, sentinels, head and tail
    function sorted2(address x, address y) internal pure returns (address, address) {
        return x < y ? (x, y) : (y, x);
    }

    function census(address[] memory tokens, address[][] memory holders, uint256[][] memory bals)
        internal
        pure
        returns (HolldoraLedger.Leaf[] memory leaves)
    {
        uint256 n = 2;
        for (uint256 i = 0; i < tokens.length; i++) {
            n += 2 + holders[i].length;
        }
        leaves = new HolldoraLedger.Leaf[](n);
        uint256 k = 0;
        leaves[k++] = HolldoraLedger.Leaf(address(0), address(0), 0);
        for (uint256 i = 0; i < tokens.length; i++) {
            uint256 supply;
            for (uint256 j = 0; j < bals[i].length; j++) {
                supply += bals[i][j];
            }
            leaves[k++] = HolldoraLedger.Leaf(tokens[i], address(0), holders[i].length);
            for (uint256 j = 0; j < holders[i].length; j++) {
                leaves[k++] = HolldoraLedger.Leaf(tokens[i], holders[i][j], bals[i][j]);
            }
            leaves[k++] = HolldoraLedger.Leaf(tokens[i], address(type(uint160).max), supply);
        }
        leaves[k++] = HolldoraLedger.Leaf(address(type(uint160).max), address(type(uint160).max), 0);
    }

    /// Two listed tokens with 3 and 2 holders. Leaf indices: 0 head, 1 start(t0), 2..4 holders, 5 end(t0), 6 start(t1),
    /// 7..8 holders, 9 end(t1), 10 tail.
    function standard() internal view returns (HolldoraLedger.Leaf[] memory leaves, address t0, address t1) {
        (t0, t1) = sorted2(address(a), address(b));
        address[] memory toks = new address[](2);
        toks[0] = t0;
        toks[1] = t1;
        address[][] memory hs = new address[][](2);
        uint256[][] memory bs = new uint256[][](2);
        hs[0] = new address[](3);
        hs[0][0] = address(0x1000);
        hs[0][1] = address(0x2000);
        hs[0][2] = address(0x3000);
        bs[0] = new uint256[](3);
        bs[0][0] = 5e18;
        bs[0][1] = 7e18;
        bs[0][2] = 1;
        hs[1] = new address[](2);
        hs[1][0] = address(0x1000);
        hs[1][1] = address(0x9000);
        bs[1] = new uint256[](2);
        bs[1][0] = 3e18;
        bs[1][1] = 4e18;
        leaves = census(toks, hs, bs);
    }

    function publish(uint32 day, uint64 snap, HolldoraLedger.Leaf[] memory leaves, uint32 tokens) internal returns (bytes32[][] memory ls) {
        ls = Tree.layers(leaves);
        vm.prank(publisher);
        ledger.publishDay(day, snap, Tree.root(ls), uint32(leaves.length), tokens, uint64(leaves.length - 2 - 2 * tokens), keccak256("file"));
    }

    function listAB() internal {
        ledger.listStock(address(a));
        ledger.listStock(address(b));
    }
}

contract HolldoraLedgerTest is Base {
    // ------------------------------------------------------------ listing
    function test_listStock_official() public {
        ledger.listStock(address(a));
        assertEq(ledger.stockCount(), 1);
        assertEq(ledger.listedAt(address(a)), 1_000);
        vm.expectRevert(HolldoraLedger.AlreadyListed.selector);
        ledger.listStock(address(a));
    }

    function test_listStock_rejects_lookalike_with_same_code() public {
        // Same proxy code, its own uid, but the factory never named it: not official, and nothing recorded.
        MockStock fake = new MockStock(bytes32(uint256(0xf)));
        vm.expectRevert(HolldoraLedger.NotOfficial.selector);
        ledger.listStock(address(fake));
        assertEq(ledger.listedAt(address(fake)), 0);
        // Copying an official uid does not help either: the factory names the real token.
        MockStock copy = new MockStock(a.uid());
        vm.expectRevert(HolldoraLedger.NotOfficial.selector);
        ledger.listStock(address(copy));
    }

    function test_listStock_rejects_other_code_and_eoa() public {
        vm.expectRevert(HolldoraLedger.NotOfficial.selector);
        ledger.listStock(alice);
        vm.expectRevert(HolldoraLedger.NotOfficial.selector);
        ledger.listStock(address(factory));
    }

    /// HOSTILE: a caller starves the reads; the call reverts instead of recording "not official", and the token can be
    /// listed afterwards by anyone with enough gas.
    function test_hostile_starvedListingNeverRecordsAbsent() public {
        SlowFactory slow = new SlowFactory();
        HolldoraLedger l2 = new HolldoraLedger(publisher, IStockFactory(address(slow)), address(a).codehash);
        slow.set(a.uid(), address(a));
        for (uint256 g = 30_000; g <= 110_000; g += 8_000) {
            (bool ok, bytes memory ret) = address(l2).call{gas: g}(abi.encodeCall(HolldoraLedger.listStock, (address(a))));
            if (ok) break; // enough gas: listed for real
            assertTrue(bytes4(ret) != HolldoraLedger.NotOfficial.selector, "an official token read as not official");
            assertEq(l2.listedAt(address(a)), 0, "a starved call recorded something");
        }
        if (l2.listedAt(address(a)) == 0) l2.listStock(address(a));
        assertEq(l2.stockCount(), 1);
    }

    function test_hostile_starvedCallRevertsWithStarved() public {
        // Every gas amount from far too little to plenty: each attempt either lists the token for real or reverts (never
        // with "not official"), and at least one attempt hits the starvation guard itself.
        SlowFactory slow = new SlowFactory();
        HolldoraLedger l2 = new HolldoraLedger(publisher, IStockFactory(address(slow)), address(a).codehash);
        slow.set(a.uid(), address(a));
        bool sawStarved;
        for (uint256 g = 20_000; g <= 200_000; g += 1_000) {
            uint256 snap = vm.snapshotState();
            (bool ok, bytes memory ret) = address(l2).call{gas: g}(abi.encodeCall(HolldoraLedger.listStock, (address(a))));
            if (ok) {
                assertEq(l2.stockCount(), 1);
            } else {
                assertEq(l2.stockCount(), 0);
                assertTrue(ret.length < 4 || bytes4(ret) != HolldoraLedger.NotOfficial.selector, "official read as absent");
                if (ret.length >= 4 && bytes4(ret) == HolldoraLedger.StarvedCall.selector) sawStarved = true;
            }
            vm.revertToState(snap);
        }
        assertTrue(sawStarved);
    }

    function test_hostile_gasBurnerTokenCannotList() public {
        GasBurnerStock burner = new GasBurnerStock();
        HolldoraLedger l2 = new HolldoraLedger(publisher, IStockFactory(address(factory)), address(burner).codehash);
        vm.expectRevert(HolldoraLedger.NotOfficial.selector);
        l2.listStock(address(burner));
    }

    // ------------------------------------------------------------ publishing
    function test_publish_and_read() public {
        listAB();
        (HolldoraLedger.Leaf[] memory leaves,,) = standard();
        bytes32[][] memory ls = publish(D, 900, leaves, 2);
        (uint32 v, HolldoraLedger.Version memory info) = ledger.latest(D);
        assertEq(v, 1);
        assertEq(info.root, Tree.root(ls));
        assertEq(info.leafCount, 11);
        assertEq(info.holderTotal, 5);
        assertEq(ledger.latestDay(), D);
        assertEq(ledger.publishedDays(), 1);
    }

    function test_publish_onlyPublisher() public {
        (HolldoraLedger.Leaf[] memory leaves,,) = standard();
        bytes32[][] memory ls = Tree.layers(leaves);
        vm.expectRevert(HolldoraLedger.NotPublisher.selector);
        ledger.publishDay(D, 900, Tree.root(ls), 11, 2, 5, keccak256("f"));
    }

    function test_publish_rules() public {
        (HolldoraLedger.Leaf[] memory leaves,,) = standard();
        bytes32 r = Tree.root(Tree.layers(leaves));
        vm.startPrank(publisher);
        vm.expectRevert(HolldoraLedger.DayNotOver.selector);
        ledger.publishDay(D + 1, 900, r, 11, 2, 5, keccak256("f"));
        vm.expectRevert(HolldoraLedger.BadSnapshot.selector);
        ledger.publishDay(D, 1_000, r, 11, 2, 5, keccak256("f"));
        vm.expectRevert(HolldoraLedger.BadCounts.selector);
        ledger.publishDay(D, 900, r, 12, 2, 5, keccak256("f"));
        vm.expectRevert(HolldoraLedger.BadCounts.selector);
        ledger.publishDay(D, 900, bytes32(0), 11, 2, 5, keccak256("f"));
        ledger.publishDay(D, 900, r, 11, 2, 5, keccak256("f"));
        vm.warp(block.timestamp + 86_400);
        vm.expectRevert(HolldoraLedger.DayOrder.selector);
        ledger.publishDay(D - 1, 800, r, 11, 2, 5, keccak256("f"));
        vm.expectRevert(HolldoraLedger.DayOrder.selector);
        ledger.publishDay(D + 1, 900, r, 11, 2, 5, keccak256("f"));
        ledger.publishDay(D + 1, 950, r, 11, 2, 5, keccak256("f"));
        vm.stopPrank();
    }

    /// HOSTILE (caller-chosen partial input): the publisher cannot leave out a stock listed before the snapshot.
    function test_hostile_publisherCannotOmitListedStock() public {
        listAB();
        ledger.listStock(address(c)); // three listed at block 1000
        vm.roll(2_000);
        (HolldoraLedger.Leaf[] memory leaves,,) = standard(); // only two tokens
        bytes32 r = Tree.root(Tree.layers(leaves));
        vm.prank(publisher);
        vm.expectRevert(abi.encodeWithSelector(HolldoraLedger.TooFewTokens.selector, 3, 2));
        ledger.publishDay(D, 1_500, r, 11, 2, 5, keccak256("f"));
        // a snapshot before the listings needs none of them
        vm.prank(publisher);
        ledger.publishDay(D, 999, r, 11, 2, 5, keccak256("f"));
    }

    /// HOSTILE (a minor record must not block a real change): a stock listed AFTER the snapshot block does not make the
    /// day's publication revert.
    function test_hostile_lateListingDoesNotBlockPublish() public {
        vm.roll(500);
        listAB(); // listed at 500
        vm.roll(1_000);
        ledger.listStock(address(c)); // listed at 1000, after the snapshot below
        (HolldoraLedger.Leaf[] memory leaves,,) = standard();
        publish(D, 900, leaves, 2);
        assertEq(ledger.listedBefore(900), 2);
        assertEq(ledger.listedBefore(1_000), 3);
    }

    function test_revision_window_and_history() public {
        listAB();
        (HolldoraLedger.Leaf[] memory leaves,,) = standard();
        bytes32[][] memory ls1 = publish(D, 900, leaves, 2);
        leaves[3].value = 8e18;
        leaves[5].value += 1e18; // keep the supply sentinel consistent
        bytes32[][] memory ls2 = publish(D, 900, leaves, 2);
        assertEq(ledger.getVersion(D, 1).root, Tree.root(ls1));
        assertEq(ledger.getVersion(D, 2).root, Tree.root(ls2));
        vm.prank(publisher);
        vm.expectRevert(HolldoraLedger.BadSnapshot.selector);
        ledger.publishDay(D, 901, Tree.root(ls2), 11, 2, 5, keccak256("f"));
        vm.warp(block.timestamp + 7 days + 1);
        vm.prank(publisher);
        vm.expectRevert(HolldoraLedger.RevisionClosed.selector);
        ledger.publishDay(D, 900, Tree.root(ls2), 11, 2, 5, keccak256("f"));
    }

    /// HOSTILE (rate window): a recorded claim or proven fault never blocks the publisher's correction.
    function test_hostile_claimDoesNotBlockRevision() public {
        listAB();
        (HolldoraLedger.Leaf[] memory leaves,,) = standard();
        bytes32[][] memory ls = publish(D, 900, leaves, 2);
        vm.prank(alice);
        ledger.claimBalance(D, 1, Tree.proved(leaves, ls, 2), 1);
        leaves[2].value = 1;
        leaves[5].value = leaves[5].value - 5e18 + 1;
        publish(D, 900, leaves, 2);
        (uint32 v,) = ledger.latest(D);
        assertEq(v, 2);
    }

    // ------------------------------------------------------------ proofs
    function test_claimBalance_records_distinct_claims() public {
        listAB();
        (HolldoraLedger.Leaf[] memory leaves, address t0,) = standard();
        bytes32[][] memory ls = publish(D, 900, leaves, 2);
        HolldoraLedger.Proved memory p = Tree.proved(leaves, ls, 3);
        vm.expectEmit(true, true, true, true);
        emit HolldoraLedger.BalanceClaim(D, 1, t0, address(0x2000), 7e18, 6e18, alice);
        vm.prank(alice);
        ledger.claimBalance(D, 1, p, 6e18);
        vm.expectRevert(HolldoraLedger.AlreadyClaimed.selector);
        ledger.claimBalance(D, 1, p, 6e18);
        vm.expectRevert(HolldoraLedger.SameValue.selector);
        ledger.claimBalance(D, 1, p, 7e18);
        assertEq(ledger.claimCount(), 1);
    }

    /// HOSTILE (squatting): a griefer files a wrong value first; the right value can still be filed.
    function test_hostile_wrongClaimDoesNotBlockRightClaim() public {
        listAB();
        (HolldoraLedger.Leaf[] memory leaves,,) = standard();
        bytes32[][] memory ls = publish(D, 900, leaves, 2);
        HolldoraLedger.Proved memory p = Tree.proved(leaves, ls, 2);
        vm.prank(makeAddr("griefer"));
        ledger.claimBalance(D, 1, p, 123);
        vm.prank(alice);
        ledger.claimBalance(D, 1, p, 4e18);
        assertEq(ledger.claimCount(), 2);
    }

    function test_claimBalance_rejects_sentinels() public {
        listAB();
        (HolldoraLedger.Leaf[] memory leaves,,) = standard();
        bytes32[][] memory ls = publish(D, 900, leaves, 2);
        for (uint256 i = 0; i < leaves.length; i++) {
            if (leaves[i].holder != address(0) && leaves[i].holder != MAX) continue;
            vm.expectRevert(HolldoraLedger.NotAHolderLeaf.selector);
            ledger.claimBalance(D, 1, Tree.proved(leaves, ls, i), 42);
        }
    }

    /// HOSTILE (stale proof): once a day is revised, a proof against the old root is refused.
    function test_hostile_staleProofRefused() public {
        listAB();
        (HolldoraLedger.Leaf[] memory leaves,,) = standard();
        bytes32[][] memory ls1 = publish(D, 900, leaves, 2);
        HolldoraLedger.Proved memory old = Tree.proved(leaves, ls1, 2);
        leaves[2].value = 6e18;
        leaves[5].value += 1e18;
        publish(D, 900, leaves, 2);
        vm.expectRevert(abi.encodeWithSelector(HolldoraLedger.StaleVersion.selector, 2));
        ledger.claimBalance(D, 1, old, 9);
        // the old proof does not verify against the new version either
        vm.expectRevert(HolldoraLedger.BadProof.selector);
        ledger.claimBalance(D, 2, old, 9);
    }

    /// HOSTILE (caller-chosen partial input): short proofs (an inner node passed as a leaf), out-of-range indices and wrong
    /// positions are refused.
    function test_hostile_partialProofsRefused() public {
        listAB();
        (HolldoraLedger.Leaf[] memory leaves,,) = standard();
        bytes32[][] memory ls = publish(D, 900, leaves, 2);
        HolldoraLedger.Proved memory p = Tree.proved(leaves, ls, 3);
        bytes32[] memory short = new bytes32[](p.proof.length - 1);
        for (uint256 i = 0; i < short.length; i++) {
            short[i] = p.proof[i + 1];
        }
        HolldoraLedger.Proved memory q = HolldoraLedger.Proved(p.leaf, 1, short);
        vm.expectRevert(HolldoraLedger.BadProof.selector);
        ledger.claimBalance(D, 1, q, 1);
        // index beyond leafCount, inside the padded tree (padding slots are zero, never a leaf hash)
        HolldoraLedger.Proved memory pad = HolldoraLedger.Proved(p.leaf, 12, p.proof);
        vm.expectRevert(HolldoraLedger.BadProof.selector);
        ledger.claimBalance(D, 1, pad, 1);
        // right leaf, wrong index
        HolldoraLedger.Proved memory moved = HolldoraLedger.Proved(p.leaf, 4, p.proof);
        vm.expectRevert(HolldoraLedger.BadProof.selector);
        ledger.claimBalance(D, 1, moved, 1);
        vm.expectRevert(HolldoraLedger.NotPublished.selector);
        ledger.claimBalance(D + 5, 1, p, 1);
    }

    function test_claimMissingHolder() public {
        listAB();
        (HolldoraLedger.Leaf[] memory leaves, address t0,) = standard();
        bytes32[][] memory ls = publish(D, 900, leaves, 2);
        // 0x2500 sits between 0x2000 (index 3) and 0x3000 (index 4)
        vm.expectEmit(true, true, true, true);
        emit HolldoraLedger.MissingHolderClaim(D, 1, t0, address(0x2500), 9, alice);
        vm.prank(alice);
        ledger.claimMissingHolder(D, 1, address(0x2500), 9, Tree.proved(leaves, ls, 3), Tree.proved(leaves, ls, 4));
        // not between
        vm.expectRevert(HolldoraLedger.NotBetween.selector);
        ledger.claimMissingHolder(D, 1, address(0x3000), 9, Tree.proved(leaves, ls, 3), Tree.proved(leaves, ls, 4));
        // not adjacent
        vm.expectRevert(HolldoraLedger.NotAdjacent.selector);
        ledger.claimMissingHolder(D, 1, address(0x2500), 9, Tree.proved(leaves, ls, 2), Tree.proved(leaves, ls, 4));
        // across two tokens (end sentinel of t0 and start of t1): refused
        vm.expectRevert(HolldoraLedger.NotBetween.selector);
        ledger.claimMissingHolder(D, 1, address(0x2500), 9, Tree.proved(leaves, ls, 5), Tree.proved(leaves, ls, 6));
        // zero balance is not a holder
        vm.expectRevert(HolldoraLedger.SameValue.selector);
        ledger.claimMissingHolder(D, 1, address(0x2600), 0, Tree.proved(leaves, ls, 3), Tree.proved(leaves, ls, 4));
        // sentinels frame the run: an address below every holder is provable with the start sentinel
        ledger.claimMissingHolder(D, 1, address(0x10), 1, Tree.proved(leaves, ls, 1), Tree.proved(leaves, ls, 2));
    }

    function test_claimMissingToken() public {
        listAB();
        ledger.listStock(address(c));
        (HolldoraLedger.Leaf[] memory leaves, address t0, address t1) = standard();
        // published with three tokens counted but c left out of the list (count claims 3 while the list has 2 runs):
        // leafCount must still satisfy the formula, so the publisher would have to lie in the counts; here the honest
        // two-token list is published before c was listed.
        vm.roll(2_000);
        bytes32[][] memory ls = Tree.layers(leaves);
        vm.prank(publisher);
        vm.expectRevert(abi.encodeWithSelector(HolldoraLedger.TooFewTokens.selector, 3, 2));
        ledger.publishDay(D, 1_500, Tree.root(ls), 11, 2, 5, keccak256("f"));
        // a padded publication: 3 tokens declared, 1 holder fewer to keep the formula, c missing from the list
        vm.prank(publisher);
        ledger.publishDay(D, 1_500, Tree.root(ls), 11, 3, 3, keccak256("f"));
        // find where c would sit
        address cc = address(c);
        uint256 left;
        if (cc < t0) left = 0;
        else if (cc < t1) left = 5;
        else left = 9;
        ledger.claimMissingToken(D, 1, cc, Tree.proved(leaves, ls, left), Tree.proved(leaves, ls, left + 1));
        vm.expectRevert(HolldoraLedger.AlreadyClaimed.selector);
        ledger.claimMissingToken(D, 1, cc, Tree.proved(leaves, ls, left), Tree.proved(leaves, ls, left + 1));
        // the count fault is provable on chain too: t0's sentinel says 3 holders, the run is 3 — fine; nothing to prove
        vm.expectRevert(HolldoraLedger.NotAFault.selector);
        ledger.proveCountFault(D, 1, Tree.proved(leaves, ls, 1), Tree.proved(leaves, ls, 5));
    }

    function test_claimMissingToken_requires_listing_before_snapshot() public {
        listAB();
        (HolldoraLedger.Leaf[] memory leaves,,) = standard();
        bytes32[][] memory ls = publish(D, 900, leaves, 2);
        vm.expectRevert(HolldoraLedger.NotListedAtSnapshot.selector);
        ledger.claimMissingToken(D, 1, address(c), Tree.proved(leaves, ls, 0), Tree.proved(leaves, ls, 1));
    }

    // ------------------------------------------------------------ faults judged on chain
    function test_orderFault() public {
        listAB();
        (HolldoraLedger.Leaf[] memory leaves,,) = standard();
        // swap two holders: out of order
        HolldoraLedger.Leaf memory tmp = leaves[2];
        leaves[2] = leaves[3];
        leaves[3] = tmp;
        bytes32[][] memory ls = publish(D, 900, leaves, 2);
        vm.expectRevert(HolldoraLedger.NotAFault.selector);
        ledger.proveOrderFault(D, 1, Tree.proved(leaves, ls, 3), Tree.proved(leaves, ls, 4));
        ledger.proveOrderFault(D, 1, Tree.proved(leaves, ls, 2), Tree.proved(leaves, ls, 3));
        assertEq(ledger.faultOf(D, 1), 1);
        vm.expectRevert(HolldoraLedger.AlreadyFaulty.selector);
        ledger.proveOrderFault(D, 1, Tree.proved(leaves, ls, 2), Tree.proved(leaves, ls, 3));
    }

    function test_orderFault_repeatedHolder() public {
        listAB();
        (HolldoraLedger.Leaf[] memory leaves,,) = standard();
        leaves[3].holder = leaves[2].holder; // the same holder twice
        bytes32[][] memory ls = publish(D, 900, leaves, 2);
        ledger.proveOrderFault(D, 1, Tree.proved(leaves, ls, 2), Tree.proved(leaves, ls, 3));
        assertEq(ledger.faultOf(D, 1), 1);
    }

    function test_zeroBalanceFault() public {
        listAB();
        (HolldoraLedger.Leaf[] memory leaves,,) = standard();
        leaves[4].value = 0;
        leaves[5].value -= 1;
        bytes32[][] memory ls = publish(D, 900, leaves, 2);
        vm.expectRevert(HolldoraLedger.NotAFault.selector);
        ledger.proveZeroBalance(D, 1, Tree.proved(leaves, ls, 0)); // head sentinel holds 0 by design
        ledger.proveZeroBalance(D, 1, Tree.proved(leaves, ls, 4));
        assertEq(ledger.faultOf(D, 1), 2);
    }

    function test_countFault() public {
        listAB();
        (HolldoraLedger.Leaf[] memory leaves,,) = standard();
        leaves[1].value = 4; // claims 4 holders, run has 3
        bytes32[][] memory ls = publish(D, 900, leaves, 2);
        vm.expectRevert(HolldoraLedger.NotAFault.selector);
        ledger.proveCountFault(D, 1, Tree.proved(leaves, ls, 6), Tree.proved(leaves, ls, 9)); // t1 is right
        vm.expectRevert(HolldoraLedger.NotAFault.selector);
        ledger.proveCountFault(D, 1, Tree.proved(leaves, ls, 1), Tree.proved(leaves, ls, 9)); // mixed tokens
        ledger.proveCountFault(D, 1, Tree.proved(leaves, ls, 1), Tree.proved(leaves, ls, 5));
        assertEq(ledger.faultOf(D, 1), 3);
        (,, uint8 fault) = ledger.dayInfo(D);
        assertEq(fault, 3);
    }

    function test_frameFault() public {
        listAB();
        (HolldoraLedger.Leaf[] memory leaves,,) = standard();
        bytes32[][] memory ok = publish(D, 900, leaves, 2);
        vm.expectRevert(HolldoraLedger.NotAFault.selector);
        ledger.proveFrameFault(D, 1, Tree.proved(leaves, ok, 0));
        vm.expectRevert(HolldoraLedger.NotAFault.selector);
        ledger.proveFrameFault(D, 1, Tree.proved(leaves, ok, 10));
        vm.expectRevert(HolldoraLedger.NotAFault.selector);
        ledger.proveFrameFault(D, 1, Tree.proved(leaves, ok, 3));
        leaves[10].value = 1;
        bytes32[][] memory bad = publish(D, 900, leaves, 2);
        ledger.proveFrameFault(D, 2, Tree.proved(leaves, bad, 10));
        assertEq(ledger.faultOf(D, 2), 4);
        assertEq(ledger.faultOf(D, 1), 0);
    }

    function test_revisionClearsLatestFaultMirrorButKeepsHistory() public {
        listAB();
        (HolldoraLedger.Leaf[] memory leaves,,) = standard();
        leaves[1].value = 9;
        bytes32[][] memory ls = publish(D, 900, leaves, 2);
        ledger.proveCountFault(D, 1, Tree.proved(leaves, ls, 1), Tree.proved(leaves, ls, 5));
        leaves[1].value = 3;
        publish(D, 900, leaves, 2);
        (,, uint8 fault) = ledger.dayInfo(D);
        assertEq(fault, 0);
        assertEq(ledger.faultOf(D, 1), 3);
    }

    // ------------------------------------------------------------ fuzz
    /// Any honest census of random holders: every leaf proves, a balance claim with another value records, sentinels are
    /// consistent so no count fault can be proven.
    function randomCensus(uint256 h0, uint256 h1, uint256 seed) internal view returns (HolldoraLedger.Leaf[] memory) {
        (address t0, address t1) = sorted2(address(a), address(b));
        address[] memory toks = new address[](2);
        toks[0] = t0;
        toks[1] = t1;
        address[][] memory hs = new address[][](2);
        uint256[][] memory bs = new uint256[][](2);
        hs[0] = new address[](h0);
        bs[0] = new uint256[](h0);
        hs[1] = new address[](h1);
        bs[1] = new uint256[](h1);
        for (uint256 j = 0; j < h0; j++) {
            hs[0][j] = address(uint160(0x1000 + j * 0x100));
            bs[0][j] = uint256(keccak256(abi.encode(seed, 0, j))) % 1e24 + 1;
        }
        for (uint256 j = 0; j < h1; j++) {
            hs[1][j] = address(uint160(0x1000 + j * 0x77));
            bs[1][j] = uint256(keccak256(abi.encode(seed, 1, j))) % 1e24 + 1;
        }
        return census(toks, hs, bs);
    }

    function testFuzz_honestCensusProvesAndHasNoFault(uint8 n0, uint8 n1, uint256 seed) public {
        listAB();
        uint256 h0 = bound(n0, 0, 20);
        uint256 h1 = bound(n1, 0, 20);
        HolldoraLedger.Leaf[] memory leaves = randomCensus(h0, h1, seed);
        bytes32[][] memory ls = publish(D, 900, leaves, 2);
        for (uint256 i = 0; i < leaves.length; i++) {
            if (i + 1 < leaves.length) {
                vm.expectRevert(HolldoraLedger.NotAFault.selector);
                ledger.proveOrderFault(D, 1, Tree.proved(leaves, ls, i), Tree.proved(leaves, ls, i + 1));
            }
            if (leaves[i].holder != address(0) && leaves[i].holder != MAX) {
                ledger.claimBalance(D, 1, Tree.proved(leaves, ls, i), leaves[i].value + 1);
            }
        }
        vm.expectRevert(HolldoraLedger.NotAFault.selector);
        ledger.proveCountFault(D, 1, Tree.proved(leaves, ls, 1), Tree.proved(leaves, ls, 2 + h0));
        assertEq(ledger.claimCount(), h0 + h1);
        assertEq(ledger.faultOf(D, 1), 0);
    }

    /// A forged leaf (any field changed) never verifies with the original proof.
    function testFuzz_forgedLeafRejected(uint8 idx, uint256 newValue, address newHolder) public {
        listAB();
        (HolldoraLedger.Leaf[] memory leaves,,) = standard();
        bytes32[][] memory ls = publish(D, 900, leaves, 2);
        uint256 i = bound(idx, 2, 4);
        HolldoraLedger.Proved memory p = Tree.proved(leaves, ls, i);
        vm.assume(newValue != p.leaf.value);
        p.leaf.value = newValue;
        vm.expectRevert(HolldoraLedger.BadProof.selector);
        ledger.claimBalance(D, 1, p, 1);
        p.leaf.value = leaves[i].value;
        vm.assume(newHolder != p.leaf.holder);
        p.leaf.holder = newHolder;
        vm.expectRevert(HolldoraLedger.BadProof.selector);
        ledger.claimBalance(D, 1, p, 1);
    }

    function testFuzz_listedBefore(uint8 count, uint64 at) public {
        uint256 n = bound(count, 0, 40);
        for (uint256 i = 0; i < n; i++) {
            vm.roll(100 + i * 10);
            MockStock s = new MockStock(bytes32(1000 + i));
            factory.set(s.uid(), address(s));
            ledger.listStock(address(s));
        }
        uint256 expected;
        for (uint256 i = 0; i < n; i++) {
            if (100 + i * 10 <= at) expected++;
        }
        assertEq(ledger.listedBefore(at), expected);
    }

    function test_depthOf() public view {
        assertEq(ledger.depthOf(2), 1);
        assertEq(ledger.depthOf(3), 2);
        assertEq(ledger.depthOf(4), 2);
        assertEq(ledger.depthOf(5), 3);
        assertEq(ledger.depthOf(1 << 20), 20);
    }

    /// Shared vector with keeper/census.test.mjs and src/lib/merkle.test.ts: the standard census root.
    function test_vector_root() public view {
        (HolldoraLedger.Leaf[] memory leaves,,) = standard();
        bytes32 r = Tree.root(Tree.layers(leaves));
        assertTrue(r != bytes32(0));
        // the contract's own leaf hash equals the helper's
        assertEq(ledger.leafHash(leaves[3]), Tree.leafHash(leaves[3]));
    }

    /// Cross-implementation vector: keeper/census.test.mjs builds the same census (tokens 0xaaaa / 0xbbbb) with viem.
    function test_vector_jsRoot() public view {
        address[] memory toks = new address[](2);
        toks[0] = address(0xaaaa);
        toks[1] = address(0xbbbb);
        address[][] memory hs = new address[][](2);
        uint256[][] memory bs = new uint256[][](2);
        hs[0] = new address[](3);
        hs[0][0] = address(0x1000);
        hs[0][1] = address(0x2000);
        hs[0][2] = address(0x3000);
        bs[0] = new uint256[](3);
        bs[0][0] = 5e18;
        bs[0][1] = 7e18;
        bs[0][2] = 1;
        hs[1] = new address[](2);
        hs[1][0] = address(0x1000);
        hs[1][1] = address(0x9000);
        bs[1] = new uint256[](2);
        bs[1][0] = 3e18;
        bs[1][1] = 4e18;
        HolldoraLedger.Leaf[] memory leaves = census(toks, hs, bs);
        assertEq(Tree.root(Tree.layers(leaves)), 0x0af4926d18e6adfc1364f6a5227972a5fa1217e0d019c6e6d21db43d6c93505a);
        assertEq(ledger.leafHash(leaves[3]), 0xab51b87b4a128cf6dc848c2342c2266b4ec62c71a1780d3273dac9a2e61edfd7);
    }

    // ---- block numbers: on Robinhood Chain block.number is Ethereum's block, far below the chain's own
    function test_blocks_areRobinhoodChainBlocks() public {
        vm.roll(26_656_334); // what block.number answers on the live chain
        MockArbSys(address(0x64)).setHead(141_020_092);
        assertEq(ledger.chainBlock(), 141_020_092);
        listAB();
        assertEq(ledger.listedAt(address(a)), 141_020_092);
        assertEq(ledger.listedBefore(141_020_091), 0);
        MockArbSys(address(0x64)).setHead(141_020_200);
        (HolldoraLedger.Leaf[] memory leaves,,) = standard();
        publish(D, 141_020_199, leaves, 2);
        (, HolldoraLedger.Version memory v) = ledger.latest(D);
        assertEq(v.snapshotBlock, 141_020_199);
    }

    function test_blocks_snapshotMustBeBehindTheChainHead() public {
        vm.roll(26_656_334);
        MockArbSys(address(0x64)).setHead(141_020_200);
        vm.prank(publisher);
        vm.expectRevert(HolldoraLedger.BadSnapshot.selector);
        ledger.publishDay(D, 141_020_200, bytes32(uint256(1)), 2, 0, 0, bytes32(uint256(1)));
    }

    function test_blocks_noAnswerWritesNothing() public {
        vm.etch(address(0x64), "");
        vm.expectRevert();
        ledger.listStock(address(a));
        assertEq(ledger.stockCount(), 0);
    }
}
