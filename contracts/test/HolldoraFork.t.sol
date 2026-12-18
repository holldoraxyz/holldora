// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test, console2} from "forge-std/Test.sol";
import {HolldoraLedger, IStockFactory} from "../src/HolldoraLedger.sol";
import {MockStock, MockArbSys} from "./Helpers.sol";

/// Runs against a fork of Robinhood Chain (FORK_RPC, e.g. scripts/rpc-relay.mjs). Skipped without it.
/// forge test --match-contract HolldoraFork --evm-version cancun
contract HolldoraForkTest is Test {
    address constant FACTORY = 0x4783C67b63dE2B358Ac5951a7D41F47A38F3C046;
    bytes32 constant CODEHASH = 0x6c1fdd40002dcb440c7fff6a84171404d279ccb057803b65826f7546acd65630;
    address constant TSLA = 0x322F0929c4625eD5bAd873c95208D54E1c003b2d;
    address constant AAPL = 0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9;
    HolldoraLedger ledger;
    bool forked;

    function setUp() public {
        string memory url = vm.envOr("FORK_RPC", string(""));
        if (bytes(url).length == 0) return;
        vm.createSelectFork(url);
        forked = true;
        vm.etch(address(0x64), address(new MockArbSys()).code);
        uint256 g = gasleft();
        ledger = new HolldoraLedger(address(0xBEEF), IStockFactory(FACTORY), CODEHASH);
        console2.log("deploy gas (in-test, excludes the 21000 base and calldata)", g - gasleft());
    }

    function test_fork_realStocksList() public {
        if (!forked) vm.skip(true);
        assertEq(TSLA.codehash, CODEHASH, "TSLA runs the official proxy");
        uint256 g = gasleft();
        ledger.listStock(TSLA);
        console2.log("listStock gas (first)", g - gasleft());
        g = gasleft();
        ledger.listStock(AAPL);
        console2.log("listStock gas (second)", g - gasleft());
        assertEq(ledger.stockCount(), 2);
        assertEq(ledger.listedAt(TSLA), uint64(block.number));
    }

    function test_fork_lookAlikeRefused() public {
        if (!forked) vm.skip(true);
        // a token answering TSLA's uid but not running the proxy code
        bytes32 uid = MockStock(TSLA).uid();
        MockStock fake = new MockStock(uid);
        vm.expectRevert(HolldoraLedger.NotOfficial.selector);
        ledger.listStock(address(fake));
        // any other contract (here the factory itself) is refused too
        vm.expectRevert(HolldoraLedger.NotOfficial.selector);
        ledger.listStock(FACTORY);
        assertEq(ledger.stockCount(), 0);
    }

    function test_fork_starvedListingNeverRecordsAbsent() public {
        if (!forked) vm.skip(true);
        // sweep gas limits: a call either lists, or reverts (out of gas / StarvedCall); it never records NotOfficial for a real stock
        for (uint256 gas = 30_000; gas <= 200_000; gas += 10_000) {
            uint256 snap = vm.snapshotState();
            (bool ok, bytes memory ret) = address(ledger).call{gas: gas}(abi.encodeCall(HolldoraLedger.listStock, (TSLA)));
            if (!ok && ret.length >= 4) assertTrue(bytes4(ret) != HolldoraLedger.NotOfficial.selector, "starved read taken as absent");
            vm.revertToState(snap);
        }
        ledger.listStock(TSLA);
        assertEq(ledger.stockCount(), 1);
    }
}
