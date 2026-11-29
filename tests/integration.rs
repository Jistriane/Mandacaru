//! Multi-contract integration tests for Mandacaru escrow system
//!
//! Tests the full flow: reputation + receipt_token + arbiter_court + escrow_core
//! Using contract types directly with env.register() for testing.

#![no_std]
use soroban_sdk::{
    contractclient,
    testutils::{Address as _, Ledger, Register as _},
    Address, BytesN, Env, String,
};

// Contract types
use arbiter_court::ArbiterCourtContract;
use escrow_core::EscrowCoreContract;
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

    // 6. Lock wiring on both
    arbiter_court.lock_wiring();
    escrow_core.lock_wiring();

    // 7. Allow test token
    escrow_core.set_token_allowed(&test_token_id, &true);

    DeployedContracts {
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

    // 6. Verify receipt token burned after release (seller received payment)
    let receipt_balance = contracts.receipt_token.balance(&seller);
    assert_eq!(receipt_balance, 0);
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
    assert_eq!(receipt_balance, 0);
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

    // Verify receipt tokens: buyer gets amount minus fee (1% = 10)
    let buyer_receipt = contracts.receipt_token.balance(&buyer);
    let seller_receipt = contracts.receipt_token.balance(&seller);
    assert_eq!(buyer_receipt, amount - 10); // 1000 - 10 fee = 990
    assert_eq!(seller_receipt, 0);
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
    // fee = 1000 * 100 / 10000 = 10
    // amount_after_fee = 1000 - 10 = 990
    // seller_share = 990 * 5000 / 10000 = 495
    // buyer_refund = 990 - 495 = 495
    assert_eq!(buyer_receipt, 495);
    assert_eq!(seller_receipt, 495);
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

    // Verify refund: receipt token should be burned/minted back to buyer
    let receipt_balance = contracts.receipt_token.balance(&buyer);
    assert_eq!(receipt_balance, amount);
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

    // Receipt burned after settlement
    let receipt_balance = contracts.receipt_token.balance(&seller);
    assert_eq!(receipt_balance, 0);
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

    // Receipt token minted to seller on fund
    let receipt_balance = contracts.receipt_token.balance(&seller);
    assert_eq!(receipt_balance, amount);

    let total_supply = contracts.receipt_token.total_supply();
    assert_eq!(total_supply, amount);
}

#[test]
fn test_receipt_token_adjusted_on_resolve() {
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
    // fee = 1000 * 100 / 10000 = 10
    // amount_after_fee = 1000 - 10 = 990
    // seller_share = 990 * 6000 / 10000 = 594
    // buyer_refund = 990 - 594 = 396
    assert_eq!(buyer_receipt, 396);
    assert_eq!(seller_receipt, 594);

    let total_supply = contracts.receipt_token.total_supply();
    assert_eq!(total_supply, 990); // 396 + 594 (fee not minted as receipt)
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

    let total_supply = contracts.receipt_token.total_supply();
    assert_eq!(total_supply, amount);
}
