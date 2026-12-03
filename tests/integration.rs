//! Multi-contract integration tests for Mandacaru escrow system
//!
//! Tests the full flow: reputation + receipt_token + arbiter_court + escrow_core
//! Using contract types directly with env.register() for testing.

#![no_std]
use proptest::prelude::*;
use proptest::test_runner::TestCaseError;
use soroban_sdk::{
    contractclient,
    testutils::{Address as _, Ledger, Register as _},
    Address, BytesN, Env, String,
};

// Contract types
use arbiter_court::ArbiterCourtContract;
use escrow_core::{DealState, EscrowCoreContract};
use receipt_token::ReceiptTokenContract;
use reputation::ReputationContract;

// Contract clients (public traits exported by each contract)
use arbiter_court::ArbiterCourtClient;
use escrow_core::EscrowCoreClient;
use receipt_token::ReceiptTokenClient;
use reputation::ReputationClient;

// ============================================================================
// MOCK TOKEN CONTRACT (SEP-41 compatible for testing)
// ============================================================================
mod mock_token {
    use soroban_sdk::{contract, contractimpl, contracttype, Address, Env, String};

    #[contracttype]
    #[derive(Clone, Debug, Eq, PartialEq)]
    pub enum DataKey {
        Admin,
        Balance(Address),
        Allowance(Address, Address),
        TotalSupply,
        Name,
        Symbol,
        Decimals,
    }

    #[contract]
    pub struct MockTokenContract;

    #[contractimpl]
    impl MockTokenContract {
        pub fn __constructor(
            env: Env,
            admin: Address,
            name: String,
            symbol: String,
            decimals: u32,
        ) {
            admin.require_auth();
            env.storage().instance().set(&DataKey::Admin, &admin);
            env.storage().instance().set(&DataKey::Name, &name);
            env.storage().instance().set(&DataKey::Symbol, &symbol);
            env.storage().instance().set(&DataKey::Decimals, &decimals);
            env.storage().instance().set(&DataKey::TotalSupply, &0_i128);
        }

        pub fn transfer(env: Env, from: Address, to: Address, amount: i128) {
            from.require_auth();
            assert!(amount > 0, "Amount must be positive");

            let from_balance: i128 = env
                .storage()
                .persistent()
                .get(&DataKey::Balance(from.clone()))
                .unwrap_or(0);
            assert!(from_balance >= amount, "Insufficient balance");

            env.storage()
                .persistent()
                .set(&DataKey::Balance(from.clone()), &(from_balance - amount));
            env.storage()
                .persistent()
                .extend_ttl(&DataKey::Balance(from), 100, 200);

            let to_balance: i128 = env
                .storage()
                .persistent()
                .get(&DataKey::Balance(to.clone()))
                .unwrap_or(0);
            env.storage()
                .persistent()
                .set(&DataKey::Balance(to.clone()), &(to_balance + amount));
            env.storage()
                .persistent()
                .extend_ttl(&DataKey::Balance(to), 100, 200);
        }

        pub fn balance(env: Env, id: Address) -> i128 {
            env.storage()
                .persistent()
                .get(&DataKey::Balance(id))
                .unwrap_or(0)
        }

        pub fn total_supply(env: Env) -> i128 {
            env.storage()
                .instance()
                .get(&DataKey::TotalSupply)
                .unwrap_or(0)
        }

        pub fn mint(env: Env, to: Address, amount: i128) {
            let admin: Address = env.storage().instance().get(&DataKey::Admin).unwrap();
            admin.require_auth();
            assert!(amount > 0, "Amount must be positive");

            let balance: i128 = env
                .storage()
                .persistent()
                .get(&DataKey::Balance(to.clone()))
                .unwrap_or(0);
            env.storage()
                .persistent()
                .set(&DataKey::Balance(to.clone()), &(balance + amount));
            env.storage()
                .persistent()
                .extend_ttl(&DataKey::Balance(to), 100, 200);

            let total: i128 = env
                .storage()
                .instance()
                .get(&DataKey::TotalSupply)
                .unwrap_or(0);
            env.storage()
                .instance()
                .set(&DataKey::TotalSupply, &(total + amount));
        }

        pub fn name(env: Env) -> String {
            env.storage().instance().get(&DataKey::Name).unwrap()
        }

        pub fn symbol(env: Env) -> String {
            env.storage().instance().get(&DataKey::Symbol).unwrap()
        }

        pub fn decimals(env: Env) -> u32 {
            env.storage().instance().get(&DataKey::Decimals).unwrap()
        }
    }
}

#[contractclient(name = "MockTokenClient")]
pub trait MockTokenClientTrait {
    fn __constructor(env: Env, admin: &Address, name: &String, symbol: &String, decimals: &u32);
    fn transfer(env: Env, from: &Address, to: &Address, amount: &i128);
    fn balance(env: Env, id: &Address) -> i128;
    fn total_supply(env: Env) -> i128;
    fn mint(env: Env, to: &Address, amount: &i128);
}

// ============================================================================
// TEST UTILITIES
// ============================================================================

/// Deployed contract addresses and clients
#[allow(dead_code)]
struct DeployedContracts {
    treasury: Address,
    reputation_id: Address,
    reputation: ReputationClient<'static>,
    receipt_token_id: Address,
    receipt_token: ReceiptTokenClient<'static>,
    arbiter_court_id: Address,
    arbiter_court: ArbiterCourtClient<'static>,
    escrow_core_id: Address,
    escrow_core: EscrowCoreClient<'static>,
    test_token_id: Address,
    test_token: MockTokenClient<'static>,
}

/// Setup all four contracts with proper wiring
fn setup_all_contracts(env: &Env) -> DeployedContracts {
    let admin = Address::generate(env);
    let treasury = Address::generate(env);
    let arbiter = Address::generate(env);
    let fee_bps = 100_u32; // 1% fee

    // Deploy Reputation
    let reputation_id = env.register(ReputationContract, (&admin,));
    let reputation = ReputationClient::new(env, &reputation_id);

    // Deploy ReceiptToken
    let name = String::from_str(env, "Mandacaru Receipt");
    let symbol = String::from_str(env, "MDR");
    let decimals = 18_u32;
    let receipt_token_id = env.register(ReceiptTokenContract, (&admin, &name, &symbol, &decimals));
    let receipt_token = ReceiptTokenClient::new(env, &receipt_token_id);

    // Deploy ArbiterCourt
    let arbiter_court_id = env.register(
        ArbiterCourtContract,
        (&admin, &reputation_id, &3600_u64, &86400_u64),
    );
    let arbiter_court = ArbiterCourtClient::new(env, &arbiter_court_id);

    // Deploy EscrowCore
    let escrow_core_id = env.register(
        EscrowCoreContract,
        (
            &admin,
            &treasury,
            &fee_bps,
            &receipt_token_id,
            &reputation_id,
        ),
    );
    let escrow_core = EscrowCoreClient::new(env, &escrow_core_id);

    // Deploy Mock Token for testing
    let test_token_id = mock_token::MockTokenContract.register(
        env,
        None,
        (
            &admin,
            &String::from_str(env, "Test Token"),
            &String::from_str(env, "TEST"),
            &18_u32,
        ),
    );
    let test_token = MockTokenClient::new(env, &test_token_id);
    // Mint some tokens to buyer for testing
    let initial_supply: i128 = 1_000_000;
    test_token.mint(&admin, &initial_supply);

    // Wire the contracts together
    // 1. Add court as writer to reputation
    reputation.add_writer(&arbiter_court_id);

    // 2. Add escrow as writer to reputation (for recording completed deals)
    reputation.add_writer(&escrow_core_id);

    // 3. Set minter on receipt_token to escrow_core
    receipt_token.set_minter(&escrow_core_id);

    // 4. Add arbiter to court
    arbiter_court.add_arbiter(&arbiter);

    // 5. Bind court to escrow
    escrow_core.bind_court(&arbiter_court_id);

    // 5b. Bind escrow to court (bidirectional wiring)
    arbiter_court.bind_escrow(&escrow_core_id);

    // 6. Lock wiring on both
    arbiter_court.lock_wiring();
    escrow_core.lock_wiring();

    // 7. Allow test token
    escrow_core.set_token_allowed(&test_token_id, &true);

    DeployedContracts {
        treasury,
        reputation_id,
        reputation,
        receipt_token_id,
        receipt_token,
        arbiter_court_id,
        arbiter_court,
        escrow_core_id,
        escrow_core,
        test_token_id,
        test_token,
    }
}

/// Create a new deal and return deal_id
fn create_deal(
    escrow: &EscrowCoreClient<'static>,
    buyer: &Address,
    seller: &Address,
    token: &Address,
    amount: i128,
    expires_at: u64,
) -> BytesN<32> {
    escrow.create_deal(buyer, seller, token, &amount, &expires_at)
}

/// Fund a deal
fn fund_deal(escrow: &EscrowCoreClient<'static>, deal_id: &BytesN<32>) {
    escrow.fund(deal_id);
}

/// Advance ledger timestamp
fn advance_time(env: &Env, seconds: u64) {
    let current = env.ledger().timestamp();
    env.ledger().set_timestamp(current + seconds);
}

#[test]
fn test_dispute_ttl_uses_real_court_deadline_after_deal_expiry() {
    use soroban_sdk::{symbol_short, testutils::storage::Persistent as _};
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1000);
    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    contracts.test_token.mint(&buyer, &1000);
    let deal = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &contracts.test_token_id,
        1000,
        1010,
    );
    fund_deal(&contracts.escrow_core, &deal);
    let key = (symbol_short!("deal"), deal.clone());
    let deal_ttl = || {
        env.as_contract(&contracts.escrow_core_id, || {
            env.storage().persistent().get_ttl(&key)
        })
    };
    let case_ttl = || {
        env.as_contract(&contracts.arbiter_court_id, || {
            env.storage().persistent().get_ttl(&0_u64)
        })
    };
    assert_eq!(deal_ttl(), 5000);
    contracts.escrow_core.dispute(&deal);
    assert_eq!(contracts.arbiter_court.get_case(&0).dispute_deadline, 87400);
    assert_eq!(deal_ttl(), 39_560);
    assert_eq!(case_ttl(), 39_560);

    // Both TTLs are checked directly before any read that could restore an entry.
    env.ledger()
        .set_sequence_number(env.ledger().sequence() + 17_278);
    env.ledger().set_timestamp(87390);
    assert_eq!(deal_ttl(), 22_282);
    assert_eq!(case_ttl(), 22_282);
    assert_eq!(
        contracts.escrow_core.get_deal(&deal).state,
        DealState::Disputed
    );
}

// ============================================================================
// HAPPY PATH TESTS
// ============================================================================

#[test]
fn test_happy_path_create_fund_deliver_release() {
    let env = Env::default();
    env.mock_all_auths();

    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let test_token = contracts.test_token_id.clone();

    // Mint tokens to buyer
    contracts.test_token.mint(&buyer, &10000);

    let amount: i128 = 1000;
    let expiry = env.ledger().timestamp() + 86400;

    // 1. Create deal
    let deal_id = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &test_token,
        amount,
        expiry,
    );

    // 2. Fund deal (buyer sends funds)
    fund_deal(&contracts.escrow_core, &deal_id);

    // 3. Seller delivers
    contracts.escrow_core.mark_delivered(&deal_id);

    // 4. Buyer confirms release
    contracts.escrow_core.release(&deal_id);

    // 5. Verify reputation updated
    let (buyer_completed, _, _, _) = contracts.reputation.get(&buyer);
    let (seller_completed, _, _, _) = contracts.reputation.get(&seller);
    assert_eq!(buyer_completed, 1);
    assert_eq!(seller_completed, 1);

    // Both gross receipts survive release.
    let receipt_balance = contracts.receipt_token.balance(&seller);
    assert_eq!(receipt_balance, amount);
    assert_eq!(contracts.receipt_token.balance(&buyer), amount);
    assert_eq!(contracts.test_token.balance(&seller), 990);
    assert_eq!(contracts.test_token.balance(&contracts.treasury), 10);
}

#[test]
fn test_happy_path_with_arbiter() {
    let env = Env::default();
    env.mock_all_auths();

    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let test_token = contracts.test_token_id.clone();

    // Mint tokens to buyer
    contracts.test_token.mint(&buyer, &10000);

    let amount: i128 = 500;
    let expiry = env.ledger().timestamp() + 86400;

    let deal_id = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &test_token,
        amount,
        expiry,
    );
    fund_deal(&contracts.escrow_core, &deal_id);
    contracts.escrow_core.mark_delivered(&deal_id);
    contracts.escrow_core.release(&deal_id);

    let (seller_completed, _, _, _) = contracts.reputation.get(&seller);
    assert_eq!(seller_completed, 1);

    let receipt_balance = contracts.receipt_token.balance(&seller);
    assert_eq!(receipt_balance, amount);
    assert_eq!(contracts.receipt_token.balance(&buyer), amount);
}

// ============================================================================
// DISPUTE FLOW TESTS
// ============================================================================

#[test]
fn test_dispute_flow_full_resolution() {
    let env = Env::default();
    env.mock_all_auths();

    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let test_token = contracts.test_token_id.clone();

    // Mint tokens to buyer
    contracts.test_token.mint(&buyer, &10000);

    let amount: i128 = 1000;
    let expiry = env.ledger().timestamp() + 86400;

    let deal_id = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &test_token,
        amount,
        expiry,
    );
    fund_deal(&contracts.escrow_core, &deal_id);
    contracts.escrow_core.mark_delivered(&deal_id);

    // Buyer opens dispute
    contracts.escrow_core.dispute(&deal_id);

    // Verify reputation: Disputed recorded for both
    let (_, buyer_disputed, _, _) = contracts.reputation.get(&buyer);
    let (_, seller_disputed, _, _) = contracts.reputation.get(&seller);
    assert_eq!(buyer_disputed, 1);
    assert_eq!(seller_disputed, 1);

    // Advance time past evidence window
    advance_time(&env, 3600 + 1);

    // Arbiter resolves in favor of buyer (100% to buyer = 0% to seller)
    contracts.escrow_core.resolve(&deal_id, &0_u32); // 0% to seller = 100% to buyer

    // Verify reputation: buyer gets Won, seller gets Lost (Disputed already counted)
    let (_, _, buyer_won, _) = contracts.reputation.get(&buyer);
    let (_, _, _, seller_lost) = contracts.reputation.get(&seller);
    assert_eq!(buyer_won, 1);
    assert_eq!(seller_lost, 1);

    // Receipts reflect gross funding, not the ruling.
    let buyer_receipt = contracts.receipt_token.balance(&buyer);
    let seller_receipt = contracts.receipt_token.balance(&seller);
    assert_eq!(buyer_receipt, amount);
    assert_eq!(seller_receipt, amount);
    assert_eq!(contracts.test_token.balance(&buyer), 9990);
    assert_eq!(contracts.test_token.balance(&seller), 0);
    assert_eq!(contracts.test_token.balance(&contracts.treasury), 10);
}

#[test]
fn test_dispute_flow_split_ruling() {
    let env = Env::default();
    env.mock_all_auths();

    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let test_token = contracts.test_token_id.clone();

    // Mint tokens to buyer
    contracts.test_token.mint(&buyer, &10000);

    let amount: i128 = 1000;
    let expiry = env.ledger().timestamp() + 86400;

    let deal_id = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &test_token,
        amount,
        expiry,
    );
    fund_deal(&contracts.escrow_core, &deal_id);
    contracts.escrow_core.mark_delivered(&deal_id);
    contracts.escrow_core.dispute(&deal_id);

    // Verify reputation: Disputed recorded for both
    let (_, buyer_disputed, _, _) = contracts.reputation.get(&buyer);
    let (_, seller_disputed, _, _) = contracts.reputation.get(&seller);
    assert_eq!(buyer_disputed, 1);
    assert_eq!(seller_disputed, 1);

    advance_time(&env, 3600 + 1);

    // 50/50 split (5000 bps = 50% to seller)
    contracts.escrow_core.resolve(&deal_id, &5000_u32);

    // Verify reputation: both get Won and Lost (split)
    let (_, _, buyer_won, buyer_lost) = contracts.reputation.get(&buyer);
    let (_, _, seller_won, seller_lost) = contracts.reputation.get(&seller);
    assert_eq!(buyer_won, 1);
    assert_eq!(buyer_lost, 1);
    assert_eq!(seller_won, 1);
    assert_eq!(seller_lost, 1);

    let buyer_receipt = contracts.receipt_token.balance(&buyer);
    let seller_receipt = contracts.receipt_token.balance(&seller);
    assert_eq!(buyer_receipt, amount);
    assert_eq!(seller_receipt, amount);
    assert_eq!(contracts.test_token.balance(&buyer), 9495);
    assert_eq!(contracts.test_token.balance(&seller), 495);
    assert_eq!(contracts.test_token.balance(&contracts.treasury), 10);
}

// ============================================================================
// EXPIRY FLOW TESTS
// ============================================================================

#[test]
fn test_expiry_created_deal() {
    let env = Env::default();
    env.mock_all_auths();

    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let test_token = contracts.test_token_id.clone();

    let amount: i128 = 1000;
    let expiry = env.ledger().timestamp() + 3600;

    let deal_id = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &test_token,
        amount,
        expiry,
    );

    advance_time(&env, 3600 + 1);
    contracts.escrow_core.expire(&deal_id);

    // Verify deal cancelled (state = Cancelled)
    // We can't directly check state, but we can verify no reputation change
    let (buyer_completed, _, _, _) = contracts.reputation.get(&buyer);
    assert_eq!(buyer_completed, 0);
    assert_eq!(contracts.receipt_token.total_supply(), 0);
}

#[test]
fn test_expiry_funded_deal() {
    let env = Env::default();
    env.mock_all_auths();

    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let test_token = contracts.test_token_id.clone();

    // Mint tokens to buyer
    contracts.test_token.mint(&buyer, &10000);

    let amount: i128 = 1000;
    let expiry = env.ledger().timestamp() + 3600;

    let deal_id = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &test_token,
        amount,
        expiry,
    );
    fund_deal(&contracts.escrow_core, &deal_id);

    advance_time(&env, 3600 + 1);
    contracts.escrow_core.expire(&deal_id);

    // Refund leaves the gross receipts intact.
    let receipt_balance = contracts.receipt_token.balance(&buyer);
    assert_eq!(receipt_balance, amount);
    assert_eq!(contracts.receipt_token.balance(&seller), amount);
    assert_eq!(contracts.test_token.balance(&buyer), 9990);
    assert_eq!(contracts.test_token.balance(&contracts.treasury), 10);
}

#[test]
fn test_expiry_delivered_deal() {
    let env = Env::default();
    env.mock_all_auths();

    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let test_token = contracts.test_token_id.clone();

    // Mint tokens to buyer
    contracts.test_token.mint(&buyer, &10000);

    let amount: i128 = 1000;
    let expiry = env.ledger().timestamp() + 86400;

    let deal_id = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &test_token,
        amount,
        expiry,
    );
    fund_deal(&contracts.escrow_core, &deal_id);
    contracts.escrow_core.mark_delivered(&deal_id);

    // Expire after delivery - should release to seller
    advance_time(&env, 86400 + 1);
    contracts.escrow_core.expire(&deal_id);

    let (seller_completed, _, _, _) = contracts.reputation.get(&seller);
    assert_eq!(seller_completed, 1);

    let receipt_balance = contracts.receipt_token.balance(&seller);
    assert_eq!(receipt_balance, amount);
    assert_eq!(contracts.receipt_token.balance(&buyer), amount);
    assert_eq!(contracts.test_token.balance(&seller), 990);
    assert_eq!(contracts.test_token.balance(&contracts.treasury), 10);
}

// ============================================================================
// CANCEL FLOW TESTS
// ============================================================================

#[test]
fn test_cancel_by_buyer_before_funding() {
    let env = Env::default();
    env.mock_all_auths();

    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let test_token = contracts.test_token_id.clone();

    let amount: i128 = 1000;
    let expiry = env.ledger().timestamp() + 86400;

    let deal_id = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &test_token,
        amount,
        expiry,
    );

    contracts.escrow_core.cancel(&deal_id);

    let (buyer_completed, _, _, _) = contracts.reputation.get(&buyer);
    let (seller_completed, _, _, _) = contracts.reputation.get(&seller);
    assert_eq!(buyer_completed, 0);
    assert_eq!(seller_completed, 0);
    assert_eq!(contracts.receipt_token.total_supply(), 0);
    assert_eq!(contracts.receipt_token.balance(&buyer), 0);
    assert_eq!(contracts.receipt_token.balance(&seller), 0);
}

#[test]
#[should_panic(expected = "Deal not in Created state")]
fn test_cancel_after_funding_fails() {
    let env = Env::default();
    env.mock_all_auths();

    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let test_token = contracts.test_token_id.clone();

    // Mint tokens to buyer
    contracts.test_token.mint(&buyer, &10000);

    let amount: i128 = 1000;
    let expiry = env.ledger().timestamp() + 86400;

    let deal_id = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &test_token,
        amount,
        expiry,
    );
    fund_deal(&contracts.escrow_core, &deal_id);
    contracts.escrow_core.cancel(&deal_id);
}

// ============================================================================
// REPUTATION INTEGRATION TESTS
// ============================================================================

#[test]
fn test_reputation_completed_on_release() {
    let env = Env::default();
    env.mock_all_auths();

    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let test_token = contracts.test_token_id.clone();

    // Mint tokens to buyer
    contracts.test_token.mint(&buyer, &10000);

    let amount: i128 = 1000;
    let expiry = env.ledger().timestamp() + 86400;

    let deal_id = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &test_token,
        amount,
        expiry,
    );
    fund_deal(&contracts.escrow_core, &deal_id);
    contracts.escrow_core.mark_delivered(&deal_id);
    contracts.escrow_core.release(&deal_id);

    let (buyer_completed, _, _, _) = contracts.reputation.get(&buyer);
    let (seller_completed, _, _, _) = contracts.reputation.get(&seller);
    assert_eq!(buyer_completed, 1);
    assert_eq!(seller_completed, 1);
}

#[test]
fn test_reputation_disputed_on_dispute() {
    let env = Env::default();
    env.mock_all_auths();

    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let test_token = contracts.test_token_id.clone();

    // Mint tokens to buyer
    contracts.test_token.mint(&buyer, &10000);

    let amount: i128 = 1000;
    let expiry = env.ledger().timestamp() + 86400;

    let deal_id = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &test_token,
        amount,
        expiry,
    );
    fund_deal(&contracts.escrow_core, &deal_id);
    contracts.escrow_core.mark_delivered(&deal_id);
    contracts.escrow_core.dispute(&deal_id);

    let (_, buyer_disputed, _, _) = contracts.reputation.get(&buyer);
    let (_, seller_disputed, _, _) = contracts.reputation.get(&seller);
    assert_eq!(buyer_disputed, 1);
    assert_eq!(seller_disputed, 1);
}

#[test]
fn test_reputation_won_lost_on_resolve() {
    let env = Env::default();
    env.mock_all_auths();

    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let test_token = contracts.test_token_id.clone();

    // Mint tokens to buyer
    contracts.test_token.mint(&buyer, &10000);

    let amount: i128 = 1000;
    let expiry = env.ledger().timestamp() + 86400;

    let deal_id = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &test_token,
        amount,
        expiry,
    );
    fund_deal(&contracts.escrow_core, &deal_id);
    contracts.escrow_core.mark_delivered(&deal_id);
    contracts.escrow_core.dispute(&deal_id);

    // Verify Disputed recorded
    let (_, buyer_disputed, _, _) = contracts.reputation.get(&buyer);
    let (_, seller_disputed, _, _) = contracts.reputation.get(&seller);
    assert_eq!(buyer_disputed, 1);
    assert_eq!(seller_disputed, 1);

    advance_time(&env, 3600 + 1);
    contracts.escrow_core.resolve(&deal_id, &0_u32);

    // Verify Won/Lost recorded (Disputed already counted)
    let (_, _, buyer_won, _) = contracts.reputation.get(&buyer);
    let (_, _, _, seller_lost) = contracts.reputation.get(&seller);
    assert_eq!(buyer_won, 1);
    assert_eq!(seller_lost, 1);
}

#[test]
fn test_reputation_multiple_deals_accumulate() {
    let env = Env::default();
    env.mock_all_auths();

    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let test_token = contracts.test_token_id.clone();

    // Mint tokens to buyer
    contracts.test_token.mint(&buyer, &10000);

    for i in 1..=3 {
        let amount: i128 = 1000 * i;
        let expiry = env.ledger().timestamp() + 86400;

        let deal_id = create_deal(
            &contracts.escrow_core,
            &buyer,
            &seller,
            &test_token,
            amount,
            expiry,
        );
        fund_deal(&contracts.escrow_core, &deal_id);
        contracts.escrow_core.mark_delivered(&deal_id);
        contracts.escrow_core.release(&deal_id);
    }

    let (buyer_completed, _, _, _) = contracts.reputation.get(&buyer);
    let (seller_completed, _, _, _) = contracts.reputation.get(&seller);
    assert_eq!(buyer_completed, 3);
    assert_eq!(seller_completed, 3);
    assert_eq!(contracts.receipt_token.balance(&buyer), 6000);
    assert_eq!(contracts.receipt_token.balance(&seller), 6000);
    assert_eq!(contracts.receipt_token.total_supply(), 12000);
}

// ============================================================================
// RECEIPT TOKEN INTEGRATION TESTS
// ============================================================================

#[test]
fn test_receipt_token_minted_on_fund() {
    let env = Env::default();
    env.mock_all_auths();

    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let test_token = contracts.test_token_id.clone();

    // Mint tokens to buyer
    contracts.test_token.mint(&buyer, &10000);

    let amount: i128 = 1500;
    let expiry = env.ledger().timestamp() + 86400;

    let deal_id = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &test_token,
        amount,
        expiry,
    );
    fund_deal(&contracts.escrow_core, &deal_id);

    // Both receipts are minted at fund, in the existing units.
    let receipt_balance = contracts.receipt_token.balance(&seller);
    assert_eq!(receipt_balance, amount);
    assert_eq!(contracts.receipt_token.balance(&buyer), amount);
    assert_eq!(contracts.receipt_token.decimals(), 18);

    let total_supply = contracts.receipt_token.total_supply();
    assert_eq!(total_supply, 2 * amount);
}

#[test]
fn test_receipt_token_unchanged_on_resolve() {
    let env = Env::default();
    env.mock_all_auths();

    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let test_token = contracts.test_token_id.clone();

    // Mint tokens to buyer
    contracts.test_token.mint(&buyer, &10000);

    let amount: i128 = 1000;
    let expiry = env.ledger().timestamp() + 86400;

    let deal_id = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &test_token,
        amount,
        expiry,
    );
    fund_deal(&contracts.escrow_core, &deal_id);
    contracts.escrow_core.mark_delivered(&deal_id);
    contracts.escrow_core.dispute(&deal_id);

    advance_time(&env, 3600 + 1);
    contracts.escrow_core.resolve(&deal_id, &6000_u32); // 60% to seller

    let buyer_receipt = contracts.receipt_token.balance(&buyer);
    let seller_receipt = contracts.receipt_token.balance(&seller);
    assert_eq!(buyer_receipt, amount);
    assert_eq!(seller_receipt, amount);
    assert_eq!(contracts.test_token.balance(&buyer), 9396);
    assert_eq!(contracts.test_token.balance(&seller), 594);
    assert_eq!(contracts.test_token.balance(&contracts.treasury), 10);

    let total_supply = contracts.receipt_token.total_supply();
    assert_eq!(total_supply, 2 * amount);
}

#[test]
fn test_receipt_token_refund_on_expire() {
    let env = Env::default();
    env.mock_all_auths();

    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let test_token = contracts.test_token_id.clone();

    // Mint tokens to buyer
    contracts.test_token.mint(&buyer, &10000);

    let amount: i128 = 2000;
    let expiry = env.ledger().timestamp() + 3600;

    let deal_id = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &test_token,
        amount,
        expiry,
    );
    fund_deal(&contracts.escrow_core, &deal_id);

    advance_time(&env, 3600 + 1);
    contracts.escrow_core.expire(&deal_id);

    let receipt_balance = contracts.receipt_token.balance(&buyer);
    assert_eq!(receipt_balance, amount);
    assert_eq!(contracts.receipt_token.balance(&seller), amount);

    let total_supply = contracts.receipt_token.total_supply();
    assert_eq!(total_supply, 2 * amount);
}

#[test]
fn test_full_seller_ruling_keeps_gross_receipts_and_payments() {
    let env = Env::default();
    env.mock_all_auths();
    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    contracts.test_token.mint(&buyer, &1000);
    let id = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &contracts.test_token_id,
        1000,
        86400,
    );
    contracts.escrow_core.fund(&id);
    contracts.escrow_core.dispute(&id);
    contracts.escrow_core.resolve(&id, &10000);
    assert_eq!(contracts.test_token.balance(&buyer), 0);
    assert_eq!(contracts.test_token.balance(&seller), 990);
    assert_eq!(contracts.test_token.balance(&contracts.treasury), 10);
    assert_eq!(contracts.receipt_token.balance(&buyer), 1000);
    assert_eq!(contracts.receipt_token.balance(&seller), 1000);
    assert_eq!(contracts.reputation.get(&buyer), (0, 1, 0, 1));
    assert_eq!(contracts.reputation.get(&seller), (0, 1, 1, 0));
}

#[test]
fn test_fund_second_mint_overflow_rolls_back_everything() {
    let env = Env::default();
    env.mock_all_auths();
    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let amount = i128::MAX / 2 + 1;
    contracts.test_token.mint(&buyer, &amount);
    let id = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &contracts.test_token_id,
        amount,
        86400,
    );
    let before = contracts.escrow_core.get_deal(&id);
    assert!(contracts.escrow_core.try_fund(&id).is_err());
    assert_eq!(contracts.escrow_core.get_deal(&id), before);
    assert_eq!(before.state, DealState::Created);
    assert_eq!(contracts.test_token.balance(&buyer), amount);
    assert_eq!(contracts.test_token.balance(&contracts.escrow_core_id), 0);
    assert_eq!(contracts.receipt_token.balance(&seller), 0);
    assert_eq!(contracts.receipt_token.balance(&buyer), 0);
    assert_eq!(contracts.receipt_token.total_supply(), 0);
}

#[test]
fn test_fund_at_supply_limit_then_overflow_preserves_prior_receipts() {
    let env = Env::default();
    env.mock_all_auths();
    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let amount = i128::MAX / 2;
    contracts.test_token.mint(&buyer, &(amount + 1));
    let first = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &contracts.test_token_id,
        amount,
        86400,
    );
    contracts.escrow_core.fund(&first);
    assert_eq!(contracts.receipt_token.balance(&buyer), amount);
    assert_eq!(contracts.receipt_token.balance(&seller), amount);
    assert_eq!(contracts.receipt_token.total_supply(), i128::MAX - 1);
    let second = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &contracts.test_token_id,
        1,
        86400,
    );
    assert!(contracts.escrow_core.try_fund(&second).is_err());
    assert_eq!(
        contracts.escrow_core.get_deal(&second).state,
        DealState::Created
    );
    assert_eq!(contracts.test_token.balance(&buyer), 1);
    assert_eq!(
        contracts.test_token.balance(&contracts.escrow_core_id),
        amount
    );
    assert_eq!(contracts.receipt_token.balance(&buyer), amount);
    assert_eq!(contracts.receipt_token.balance(&seller), amount);
    assert_eq!(contracts.receipt_token.total_supply(), i128::MAX - 1);
}

#[test]
fn test_refund_after_voluntary_burn_and_supply_near_limit() {
    let env = Env::default();
    env.mock_all_auths();
    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let spender = Address::generate(&env);
    contracts.test_token.mint(&buyer, &1000);
    let id = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &contracts.test_token_id,
        1000,
        3600,
    );
    contracts.escrow_core.fund(&id);
    contracts.receipt_token.approve(&seller, &spender, &1000);
    contracts.receipt_token.burn_from(&spender, &seller, &1000);
    // Fill the remaining supply; a late receipt mint would now overflow.
    let extra_holder = Address::generate(&env);
    contracts.receipt_token.set_minter(&spender);
    contracts
        .receipt_token
        .mint(&extra_holder, &(i128::MAX - 1000));
    contracts
        .receipt_token
        .set_minter(&contracts.escrow_core_id);
    assert_eq!(contracts.receipt_token.total_supply(), i128::MAX);
    env.ledger().set_timestamp(3600);
    contracts.escrow_core.expire(&id);
    assert_eq!(
        contracts.escrow_core.get_deal(&id).state,
        DealState::Refunded
    );
    assert_eq!(contracts.test_token.balance(&buyer), 990);
    assert_eq!(contracts.test_token.balance(&contracts.treasury), 10);
    assert_eq!(contracts.receipt_token.balance(&seller), 0);
    assert_eq!(contracts.receipt_token.balance(&buyer), 1000);
    assert_eq!(contracts.receipt_token.total_supply(), i128::MAX);
}

#[test]
fn test_voluntary_burn_does_not_block_release_or_split() {
    let env = Env::default();
    env.mock_all_auths();
    let contracts = setup_all_contracts(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let spender = Address::generate(&env);
    contracts.test_token.mint(&buyer, &2000);
    let first = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &contracts.test_token_id,
        1000,
        86400,
    );
    let second = create_deal(
        &contracts.escrow_core,
        &buyer,
        &seller,
        &contracts.test_token_id,
        1000,
        86400,
    );
    contracts.escrow_core.fund(&first);
    contracts.escrow_core.fund(&second);
    contracts.receipt_token.approve(&seller, &spender, &2000);
    contracts.receipt_token.burn_from(&spender, &seller, &2000);
    contracts.receipt_token.approve(&buyer, &spender, &500);
    contracts.receipt_token.burn_from(&spender, &buyer, &500);
    contracts.escrow_core.mark_delivered(&first);
    contracts.escrow_core.release(&first);
    contracts.escrow_core.dispute(&second);
    contracts.escrow_core.resolve(&second, &5000);
    assert_eq!(contracts.test_token.balance(&seller), 1485);
    assert_eq!(contracts.test_token.balance(&buyer), 495);
    assert_eq!(contracts.test_token.balance(&contracts.treasury), 20);
    assert_eq!(contracts.receipt_token.balance(&seller), 0);
    assert_eq!(contracts.receipt_token.balance(&buyer), 1500);
    assert_eq!(contracts.receipt_token.total_supply(), 1500);
}

// Use the actual receipt contract and Stellar asset balances, not the no-op
// token used by escrow's unit tests. U256 provides an independent wide oracle.
fn assert_large_settlement(
    amount: i128,
    fee_bps: u32,
    split_bps: u32,
    path: u32,
) -> Result<(), TestCaseError> {
    use soroban_sdk::{token, U256};

    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let treasury = Address::generate(&env);
    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let reputation_id = env.register(ReputationContract, (&admin,));
    let reputation = ReputationClient::new(&env, &reputation_id);
    let receipt_id = env.register(
        ReceiptTokenContract,
        (
            &admin,
            &String::from_str(&env, "Receipt"),
            &String::from_str(&env, "R"),
            &18_u32,
        ),
    );
    let receipt = ReceiptTokenClient::new(&env, &receipt_id);
    let court_id = env.register(
        ArbiterCourtContract,
        (&admin, &reputation_id, &3600_u64, &86400_u64),
    );
    let court = ArbiterCourtClient::new(&env, &court_id);
    let escrow_id = env.register(
        EscrowCoreContract,
        (&admin, &treasury, &fee_bps, &receipt_id, &reputation_id),
    );
    let escrow = EscrowCoreClient::new(&env, &escrow_id);
    let token_id = env
        .register_stellar_asset_contract_v2(admin.clone())
        .address();
    let token = token::Client::new(&env, &token_id);
    let token_admin = token::StellarAssetClient::new(&env, &token_id);

    reputation.add_writer(&court_id);
    reputation.add_writer(&escrow_id);
    receipt.set_minter(&escrow_id);
    court.add_arbiter(&Address::generate(&env));
    escrow.bind_court(&court_id);
    court.bind_escrow(&escrow_id);
    escrow.set_token_allowed(&token_id, &true);
    token_admin.mint(&buyer, &amount);

    let expiry = env.ledger().timestamp() + 86400;
    let id = escrow.create_deal(&buyer, &seller, &token_id, &amount, &expiry);
    escrow.fund(&id);
    assert_eq!(token.balance(&buyer), 0);
    assert_eq!(token.balance(&escrow_id), amount);
    assert_eq!(receipt.balance(&buyer), amount);
    assert_eq!(receipt.balance(&seller), amount);
    assert_eq!(receipt.total_supply(), amount * 2);

    let state = match path {
        0 => {
            escrow.mark_delivered(&id);
            escrow.release(&id);
            DealState::Released
        }
        1 => {
            env.ledger().set_timestamp(expiry);
            escrow.expire(&id);
            DealState::Refunded
        }
        2 => {
            escrow.dispute(&id);
            escrow.resolve(&id, &split_bps);
            DealState::Resolved
        }
        3 => {
            escrow.mark_delivered(&id);
            env.ledger().set_timestamp(expiry);
            escrow.expire(&id);
            DealState::Released
        }
        _ => panic!("invalid test path"),
    };

    let calculate = |value: i128, bps: u32| -> i128 {
        U256::from_u128(&env, value as u128)
            .mul(&U256::from_u32(&env, bps))
            .div(&U256::from_u32(&env, 10_000))
            .to_u128()
            .unwrap() as i128
    };
    let fee = calculate(amount, fee_bps);
    let net = amount - fee;
    let seller_share = match path {
        0 | 3 => net,
        1 => 0,
        2 => calculate(net, split_bps),
        _ => unreachable!(),
    };
    let buyer_share = net - seller_share;
    let deal = escrow.get_deal(&id);
    prop_assert_eq!(&deal.state, &state);
    prop_assert!(deal.settled);
    prop_assert!(escrow.try_release(&id).is_err());
    prop_assert!(escrow.try_expire(&id).is_err());
    prop_assert!(escrow.try_resolve(&id, &split_bps).is_err());
    prop_assert_eq!(escrow.get_deal(&id), deal);
    prop_assert_eq!(token.balance(&buyer), buyer_share);
    prop_assert_eq!(token.balance(&seller), seller_share);
    prop_assert_eq!(token.balance(&treasury), fee);
    prop_assert_eq!(token.balance(&escrow_id), 0);
    prop_assert_eq!(receipt.balance(&buyer), amount);
    prop_assert_eq!(receipt.balance(&seller), amount);
    prop_assert_eq!(receipt.total_supply(), amount * 2);
    Ok(())
}

#[test]
fn prop_settlement_conserves_funds_and_receipts() -> Result<(), TestCaseError> {
    proptest!(
        ProptestConfig {
            cases: 64,
            ..ProptestConfig::default()
        },
        |(
            amount in 1_i128..(i128::MAX / 2),
            fee_bps in 0_u32..=10_000,
            split_bps in 0_u32..=10_000,
            path in 0_u32..4
        )| {
            assert_large_settlement(amount, fee_bps, split_bps, path)?;
        }
    );
    Ok(())
}

#[test]
fn prop_open_escrow_balance_matches_funded_deals() -> Result<(), TestCaseError> {
    proptest!(
        ProptestConfig {
            cases: 32,
            ..ProptestConfig::default()
        },
        |(amounts in proptest::collection::vec(1_i128..=100_000, 1..6))| {
            let env = Env::default();
            env.mock_all_auths();
            let contracts = setup_all_contracts(&env);
            let buyer = Address::generate(&env);
            let seller = Address::generate(&env);
            let total = amounts.iter().copied().sum::<i128>();
            contracts.test_token.mint(&buyer, &total);

            for amount in amounts {
                let deal = create_deal(
                    &contracts.escrow_core,
                    &buyer,
                    &seller,
                    &contracts.test_token_id,
                    amount,
                    86400,
                );
                contracts.escrow_core.fund(&deal);
                prop_assert_eq!(
                    contracts.escrow_core.get_deal(&deal).state,
                    DealState::Funded
                );
            }

            prop_assert_eq!(
                contracts.test_token.balance(&contracts.escrow_core_id),
                total
            );
            prop_assert_eq!(contracts.receipt_token.balance(&buyer), total);
            prop_assert_eq!(contracts.receipt_token.balance(&seller), total);
            prop_assert_eq!(contracts.receipt_token.total_supply(), total * 2);
        }
    );
    Ok(())
}

#[test]
fn prop_invalid_split_preserves_disputed_escrow() -> Result<(), TestCaseError> {
    proptest!(
        ProptestConfig {
            cases: 32,
            ..ProptestConfig::default()
        },
        |(amount in 1_i128..=1_000_000, split_bps in 10_001_u32..=20_000)| {
            let env = Env::default();
            env.mock_all_auths();
            let contracts = setup_all_contracts(&env);
            let buyer = Address::generate(&env);
            let seller = Address::generate(&env);
            contracts.test_token.mint(&buyer, &amount);
            let deal = create_deal(
                &contracts.escrow_core,
                &buyer,
                &seller,
                &contracts.test_token_id,
                amount,
                86400,
            );
            contracts.escrow_core.fund(&deal);
            contracts.escrow_core.dispute(&deal);
            let before = contracts.escrow_core.get_deal(&deal);

            prop_assert!(contracts.escrow_core.try_resolve(&deal, &split_bps).is_err());
            prop_assert_eq!(contracts.escrow_core.get_deal(&deal), before);
            prop_assert_eq!(
                contracts.test_token.balance(&contracts.escrow_core_id),
                amount
            );
            prop_assert_eq!(contracts.receipt_token.balance(&buyer), amount);
            prop_assert_eq!(contracts.receipt_token.balance(&seller), amount);
        }
    );
    Ok(())
}

#[test]
fn prop_locked_admin_wiring_rejects_rebinding() -> Result<(), TestCaseError> {
    proptest!(
        ProptestConfig {
            cases: 32,
            ..ProptestConfig::default()
        },
        |(attempts in 1_usize..8)| {
            let env = Env::default();
            env.mock_all_auths();
            let contracts = setup_all_contracts(&env);
            contracts.receipt_token.lock_minter();

            for _ in 0..attempts {
                let replacement = Address::generate(&env);
                prop_assert!(contracts.escrow_core.try_bind_court(&replacement).is_err());
                prop_assert!(contracts.arbiter_court.try_bind_escrow(&replacement).is_err());
                prop_assert!(contracts.receipt_token.try_set_minter(&replacement).is_err());
            }
        }
    );
    Ok(())
}

#[test]
fn test_settlement_bps_boundaries_with_real_balances() {
    for amount in [1, 101, 10_001, i128::MAX / 2] {
        for fee in [0, 100, 10_000] {
            for path in [0, 1, 3] {
                assert_large_settlement(amount, fee, 0, path).unwrap();
            }
            for split in [0, 100, 3333, 10_000] {
                assert_large_settlement(amount, fee, split, 2).unwrap();
            }
        }
    }
}
