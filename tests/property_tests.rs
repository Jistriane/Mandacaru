// Property tests for Mandacaru contracts
// Run with: cargo test -p mandacaru-integration-tests --test property_tests --target x86_64-unknown-linux-gnu

#![no_std]
use proptest::prelude::*;
use proptest::test_runner::TestCaseError;
use soroban_sdk::{
    testutils::Address as _, testutils::Ledger, testutils::Register, Address, Env, String,
};

// Contract types
use arbiter_court::ArbiterCourtContract;
use receipt_token::ReceiptTokenContract;
use reputation::ReputationContract;

// Contract clients (public traits exported by each contract)
use arbiter_court::ArbiterCourtClient;
use escrow_core::{DealState, EscrowCoreClient};
use receipt_token::ReceiptTokenClient;
use reputation::ReputationClient;

// ============================================================================
// TEST HELPERS
// ============================================================================

fn setup_escrow(env: &Env) -> (Address, EscrowCoreClient<'_>, Address, Address) {
    let admin = Address::generate(env);
    let treasury = Address::generate(env);

    // Deploy Reputation
    let reputation_id = env.register(ReputationContract, (&admin,));
    let reputation_client = ReputationClient::new(env, &reputation_id);

    // Deploy ReceiptToken
    let name = String::from_str(env, "Mandacaru Receipt");
    let symbol = String::from_str(env, "MREC");
    let decimals = 7_u32;
    let receipt_token_id = env.register(ReceiptTokenContract, (&admin, &name, &symbol, &decimals));
    let receipt_token_client = ReceiptTokenClient::new(env, &receipt_token_id);

    // Deploy EscrowCore
    let escrow_id = env.register(
        escrow_core::EscrowCoreContract,
        (
            &admin,
            &treasury,
            &100_u32,
            &receipt_token_id,
            &reputation_id,
        ),
    );
    let escrow_client = EscrowCoreClient::new(env, &escrow_id);

    // Set escrow as minter for receipt token
    receipt_token_client.set_minter(&escrow_id);

    // Add escrow as writer to reputation (for recording completed deals on release)
    reputation_client.add_writer(&escrow_id);

    // Create and allow a mock token for testing
    let token = mock_token::MockTokenContract.register(env, None, (&admin,));
    escrow_client.set_token_allowed(&token, &true);

    (admin, escrow_client, token, receipt_token_id)
}

// Mock token for testing
#[allow(dead_code, unused_variables)]
mod mock_token {
    use soroban_sdk::{contract, contractclient, contractimpl, Address, Env};

    #[contract]
    pub struct MockTokenContract;

    #[contractimpl]
    impl MockTokenContract {
        pub fn __constructor(_env: Env, admin: Address) {
            admin.require_auth();
        }
        pub fn transfer(_env: Env, from: Address, _to: Address, _amount: i128) {
            from.require_auth();
        }
        pub fn mint(_env: Env, to: Address, amount: i128) {
            // Simple mint - just for testing
            let key = (soroban_sdk::symbol_short!("bal"), to.clone());
            let mut bal: i128 = _env.storage().persistent().get(&key).unwrap_or(0);
            bal += amount;
            _env.storage().persistent().set(&key, &bal);
        }
    }

    #[contractclient(name = "MockTokenClient")]
    #[allow(dead_code)]
    pub trait MockTokenClientTrait {
        fn __constructor(env: Env, admin: &Address);
        fn transfer(env: Env, from: &Address, to: &Address, amount: &i128);
        fn mint(env: Env, to: &Address, amount: &i128);
    }
}

fn setup_receipt_token(env: &Env) -> (Address, ReceiptTokenClient<'_>) {
    let admin = Address::generate(env);
    let name = String::from_str(env, "Mandacaru Receipt");
    let symbol = String::from_str(env, "MREC");
    let decimals = 7_u32;

    let receipt_id = env.register(ReceiptTokenContract, (&admin, &name, &symbol, &decimals));
    let receipt_client = ReceiptTokenClient::new(env, &receipt_id);

    (admin, receipt_client)
}

fn setup_reputation(env: &Env) -> (Address, ReputationClient<'_>) {
    let admin = Address::generate(env);

    let rep_id = env.register(ReputationContract, (&admin,));
    let rep_client = ReputationClient::new(env, &rep_id);

    (admin, rep_client)
}

#[allow(dead_code)]
fn setup_arbiter_court(env: &Env) -> (Address, ArbiterCourtClient<'_>) {
    let admin = Address::generate(env);
    let reputation = Address::generate(env);
    let evidence_window_secs = 48 * 3600; // 48 hours
    let dispute_timeout_secs = 24 * 3600; // 24 hours

    let court_id = env.register(
        arbiter_court::ArbiterCourtContract,
        (
            &admin,
            &reputation,
            &evidence_window_secs,
            &dispute_timeout_secs,
        ),
    );
    let court_client = ArbiterCourtClient::new(env, &court_id);

    (admin, court_client)
}

// ============================================================================
// STRATEGIES
// ============================================================================

fn arb_amount() -> impl Strategy<Value = i128> {
    1_i128..1_000_000_000_000_i128 // 1 to 10M (7 decimals)
}

fn arb_expires_at() -> impl Strategy<Value = u64> {
    1_u64..365 * 86400 // 1 day to 1 year in seconds
}

// ============================================================================
// PROPERTY TESTS - ESCROW CORE
// ============================================================================

#[test]
fn prop_create_deal_returns_unique_ids() -> Result<(), TestCaseError> {
    proptest!(|(amount in arb_amount(), expires_at in arb_expires_at())| {
        let env = Env::default();
        env.mock_all_auths();

        let (_admin, escrow_client, token, _receipt_token_id) = setup_escrow(&env);

        // Generate addresses inside test
        let buyer = Address::generate(&env);
        let seller = Address::generate(&env);

        // Track last deal ID for uniqueness check (fixed-size approach)
        let mut last_deal_id: Option<soroban_sdk::BytesN<32>> = None;
        for _ in 0..10 {
            let deal_id = escrow_client.create_deal(&buyer, &seller, &token, &amount, &expires_at);
            // Check for duplicates
            if let Some(last) = last_deal_id {
                prop_assert_ne!(last, deal_id.clone(), "Deal ID collision detected");
            }
            last_deal_id = Some(deal_id.clone());
        }
        prop_assert!(last_deal_id.is_some());
    });
    Ok(())
}

#[test]
fn prop_cancel_only_in_created_state() -> Result<(), TestCaseError> {
    proptest!(|(amount in arb_amount(), expires_at in arb_expires_at())| {
        let env = Env::default();
        env.mock_all_auths();

        let (_admin, escrow_client, token, receipt_token_id) = setup_escrow(&env);
        let buyer = Address::generate(&env);
        let seller = Address::generate(&env);

        let deal_id = escrow_client.create_deal(&buyer, &seller, &token, &amount, &expires_at);

        let before = escrow_client.get_deal(&deal_id);
        prop_assert_eq!(&before.state, &DealState::Created);

        escrow_client.cancel(&deal_id);
        let receipt_client = ReceiptTokenClient::new(&env, &receipt_token_id);
        prop_assert_eq!(receipt_client.total_supply(), 0);

        let mut expected = before;
        expected.state = DealState::Cancelled;
        prop_assert_eq!(escrow_client.get_deal(&deal_id), expected.clone());
        prop_assert!(escrow_client.try_cancel(&deal_id).is_err());
        prop_assert_eq!(escrow_client.get_deal(&deal_id), expected);
    });
    Ok(())
}

#[test]
fn prop_cancel_fails_after_fund() -> Result<(), TestCaseError> {
    proptest!(|(amount in arb_amount(), expires_at in arb_expires_at())| {
        let env = Env::default();
        env.mock_all_auths();

        let (_admin, escrow_client, token, receipt_token_id) = setup_escrow(&env);
        let buyer = Address::generate(&env);
        let seller = Address::generate(&env);

        let deal_id = escrow_client.create_deal(&buyer, &seller, &token, &amount, &expires_at);

        escrow_client.fund(&deal_id);

        let funded = escrow_client.get_deal(&deal_id);
        prop_assert_eq!(&funded.state, &DealState::Funded);
        let receipt_client = ReceiptTokenClient::new(&env, &receipt_token_id);
        prop_assert_eq!(receipt_client.balance(&seller), amount);
        prop_assert_eq!(receipt_client.balance(&buyer), amount);
        prop_assert!(escrow_client.try_cancel(&deal_id).is_err());
        prop_assert_eq!(escrow_client.get_deal(&deal_id), funded);
        prop_assert_eq!(receipt_client.balance(&seller), amount);
        prop_assert_eq!(receipt_client.balance(&buyer), amount);
    });
    Ok(())
}

#[test]
fn prop_create_preserves_amount_and_expiry() -> Result<(), TestCaseError> {
    proptest!(|(amount in arb_amount(), expires_at in arb_expires_at())| {
        let env = Env::default();
        env.mock_all_auths();

        let (_admin, escrow_client, token, _receipt_token_id) = setup_escrow(&env);
        let buyer = Address::generate(&env);
        let seller = Address::generate(&env);

        let deal_id = escrow_client.create_deal(&buyer, &seller, &token, &amount, &expires_at);

        let deal = escrow_client.get_deal(&deal_id);
        prop_assert_eq!(deal.amount, amount);
        prop_assert_eq!(deal.expires_at, expires_at);
        prop_assert_eq!(deal.state, DealState::Created);
    });
    Ok(())
}

#[test]
fn prop_expire_after_timestamp() -> Result<(), TestCaseError> {
    proptest!(|(amount in arb_amount(), expires_at in arb_expires_at())| {
        let env = Env::default();
        env.mock_all_auths();

        let (_admin, escrow_client, token, _receipt_token_id) = setup_escrow(&env);
        let buyer = Address::generate(&env);
        let seller = Address::generate(&env);

        let deal_id = escrow_client.create_deal(&buyer, &seller, &token, &amount, &expires_at);

        let before = escrow_client.get_deal(&deal_id);
        prop_assert_eq!(&before.state, &DealState::Created);
        prop_assert!(escrow_client.try_expire(&deal_id).is_err());
        prop_assert_eq!(escrow_client.get_deal(&deal_id), before.clone());

        // Expiry is allowed at the exact expiration timestamp.
        env.ledger().set_timestamp(expires_at);
        escrow_client.expire(&deal_id);

        let mut expected = before;
        expected.state = DealState::Cancelled;
        expected.settled = true;
        prop_assert_eq!(escrow_client.get_deal(&deal_id), expected.clone());
        prop_assert!(escrow_client.try_expire(&deal_id).is_err());
        prop_assert_eq!(escrow_client.get_deal(&deal_id), expected);
    });
    Ok(())
}

#[test]
fn prop_terminal_states_immutable() -> Result<(), TestCaseError> {
    proptest!(|(amount in arb_amount(), expires_at in arb_expires_at())| {
        let env = Env::default();
        env.mock_all_auths();

        let (_admin, escrow_client, token, _receipt_token_id) = setup_escrow(&env);
        let buyer = Address::generate(&env);
        let seller = Address::generate(&env);

        let deal_id = escrow_client.create_deal(&buyer, &seller, &token, &amount, &expires_at);
        escrow_client.fund(&deal_id);
        escrow_client.mark_delivered(&deal_id);
        escrow_client.release(&deal_id);

        let released = escrow_client.get_deal(&deal_id);
        prop_assert_eq!(&released.state, &DealState::Released);
        prop_assert!(released.settled);

        env.ledger().set_timestamp(expires_at);
        prop_assert!(escrow_client.try_release(&deal_id).is_err());
        prop_assert!(escrow_client.try_expire(&deal_id).is_err());
        prop_assert_eq!(escrow_client.get_deal(&deal_id), released);
    });
    Ok(())
}

// ============================================================================
// RECEIPT TOKEN PROPERTY TESTS
// ============================================================================

#[test]
fn prop_receipt_token_mint_burn_balance() -> Result<(), TestCaseError> {
    proptest!(|(amount in arb_amount())| {
        let env = Env::default();
        env.mock_all_auths();

        let (_admin, receipt_client) = setup_receipt_token(&env);
        let minter = Address::generate(&env);
        let to = Address::generate(&env);
        receipt_client.set_minter(&minter);

        // Mint
        receipt_client.mint(&to, &amount);
        let balance = receipt_client.balance(&to);
        prop_assert_eq!(balance, amount);

        // Burn
        receipt_client.burn(&to, &amount);
        let balance = receipt_client.balance(&to);
        prop_assert_eq!(balance, 0);
    });
    Ok(())
}

#[test]
fn prop_receipt_token_transfer_disabled() -> Result<(), TestCaseError> {
    proptest!(|(amount in arb_amount())| {
        let env = Env::default();
        env.mock_all_auths();

        let (_admin, receipt_client) = setup_receipt_token(&env);
        let minter = Address::generate(&env);
        let from = Address::generate(&env);
        let to = Address::generate(&env);
        receipt_client.set_minter(&minter);

        receipt_client.mint(&from, &amount);
        prop_assert!(receipt_client.try_transfer(&from, &to, &amount).is_err());
        prop_assert_eq!(receipt_client.balance(&from), amount);
        prop_assert_eq!(receipt_client.balance(&to), 0);
        prop_assert_eq!(receipt_client.total_supply(), amount);
    });
    Ok(())
}

// ============================================================================
// REPUTATION PROPERTY TESTS
// ============================================================================

#[test]
fn prop_reputation_record_increments_counters() -> Result<(), TestCaseError> {
    proptest!(|(kind in 0u32..4)| {
        let env = Env::default();
        env.mock_all_auths();

        let (_admin, rep_client) = setup_reputation(&env);
        let writer = Address::generate(&env);
        let subject = Address::generate(&env);
        rep_client.add_writer(&writer);

        // Record
        rep_client.record(&writer, &subject, &kind);

        let (completed, disputed, won, lost) = rep_client.get(&subject);
        match kind {
            0 => prop_assert_eq!(completed, 1),
            1 => prop_assert_eq!(disputed, 1),
            2 => prop_assert_eq!(won, 1),
            3 => prop_assert_eq!(lost, 1),
            _ => unreachable!(),
        }

        // Multiple records accumulate
        rep_client.record(&writer, &subject, &kind);
        let (completed, disputed, won, lost) = rep_client.get(&subject);
        match kind {
            0 => prop_assert_eq!(completed, 2),
            1 => prop_assert_eq!(disputed, 2),
            2 => prop_assert_eq!(won, 2),
            3 => prop_assert_eq!(lost, 2),
            _ => unreachable!(),
        }
    });
    Ok(())
}

#[test]
fn prop_reputation_non_writer_fails() -> Result<(), TestCaseError> {
    proptest!(|(kind in 0u32..4)| {
        let env = Env::default();
        env.mock_all_auths();

        let (_admin, rep_client) = setup_reputation(&env);
        let writer = Address::generate(&env);
        let non_writer = Address::generate(&env);
        let subject = Address::generate(&env);
        rep_client.add_writer(&writer);

        prop_assert!(rep_client.try_record(&non_writer, &subject, &kind).is_err());
        prop_assert_eq!(rep_client.get(&subject), (0, 0, 0, 0));

        rep_client.record(&writer, &subject, &kind);
        let (completed, disputed, won, lost) = rep_client.get(&subject);
        match kind {
            0 => prop_assert_eq!(completed, 1),
            1 => prop_assert_eq!(disputed, 1),
            2 => prop_assert_eq!(won, 1),
            3 => prop_assert_eq!(lost, 1),
            _ => unreachable!(),
        }
    });
    Ok(())
}

// ============================================================================
// CROSS-CONTRACT FLOW PROPERTY TESTS
// ============================================================================

// Full setup for cross-contract tests
fn setup_all_contracts(
    env: &Env,
) -> (
    Address,
    Address,
    Address,
    Address,
    Address,
    Address,
    EscrowCoreClient<'_>,
    ReceiptTokenClient<'_>,
    ReputationClient<'_>,
    ArbiterCourtClient<'_>,
) {
    let admin = Address::generate(env);
    let treasury = Address::generate(env);
    let arbiter = Address::generate(env);

    // Deploy Reputation
    let reputation_id = env.register(ReputationContract, (&admin,));
    let reputation_client = ReputationClient::new(env, &reputation_id);
    // initialize is no-op, __constructor does the work

    // Deploy ReceiptToken
    let name = String::from_str(env, "Mandacaru Receipt");
    let symbol = String::from_str(env, "MREC");
    let decimals = 7_u32;
    let receipt_token_id = env.register(ReceiptTokenContract, (&admin, &name, &symbol, &decimals));
    let receipt_token_client = ReceiptTokenClient::new(env, &receipt_token_id);

    // Deploy ArbiterCourt
    let evidence_window_secs = 3600_u64;
    let dispute_timeout_secs = 86400_u64;
    let arbiter_court_id = env.register(
        ArbiterCourtContract,
        (
            &admin,
            &reputation_id,
            &evidence_window_secs,
            &dispute_timeout_secs,
        ),
    );
    let arbiter_court_client = ArbiterCourtClient::new(env, &arbiter_court_id);

    // Deploy EscrowCore
    let escrow_core_id = env.register(
        escrow_core::EscrowCoreContract,
        (
            &admin,
            &treasury,
            &100_u32,
            &receipt_token_id,
            &reputation_id,
        ),
    );
    let escrow_core_client = EscrowCoreClient::new(env, &escrow_core_id);

    // Deploy Mock Token for testing
    let token = mock_token::MockTokenContract.register(env, None, (&admin,));

    // Wire contracts
    receipt_token_client.set_minter(&escrow_core_id);
    reputation_client.add_writer(&escrow_core_id);
    reputation_client.add_writer(&arbiter_court_id);
    arbiter_court_client.add_arbiter(&arbiter);
    arbiter_court_client.bind_escrow(&escrow_core_id);
    escrow_core_client.bind_court(&arbiter_court_id);
    arbiter_court_client.lock_wiring();
    escrow_core_client.lock_wiring();

    // Allow mock token
    escrow_core_client.set_token_allowed(&token, &true);

    // Mint some tokens to a test account
    let buyer = Address::generate(env);
    let seller = Address::generate(env);
    let initial_supply: i128 = 1_000_000;
    mock_token::MockTokenClient::new(env, &token).mint(&buyer, &initial_supply);

    (
        admin,
        treasury,
        arbiter,
        buyer,
        seller,
        token,
        escrow_core_client,
        receipt_token_client,
        reputation_client,
        arbiter_court_client,
    )
}

// Helper function to create a deal
fn create_test_deal(
    escrow_client: &EscrowCoreClient<'_>,
    buyer: &Address,
    seller: &Address,
    token: &Address,
    amount: i128,
    expires_at: u64,
) -> soroban_sdk::BytesN<32> {
    escrow_client.create_deal(buyer, seller, token, &amount, &expires_at)
}

// ============================================================================
// CROSS-CONTRACT FLOW PROPERTY TESTS
// ============================================================================

#[test]
fn prop_full_escrow_flow_create_fund_deliver_release() -> Result<(), TestCaseError> {
    proptest!(|(amount in 100_i128..1_000_000_000_000_i128, expires_at in 100_u64..365 * 86400)| {
        let env = Env::default();
        env.mock_all_auths();

        let (_admin, _treasury, _arbiter, buyer, seller, token,
             escrow_client, receipt_client, reputation_client, _arbiter_court_client) = setup_all_contracts(&env);

        let amount_i128 = amount;
        let expires_at_u64 = expires_at;

        // 1. Create deal
        let deal_id = create_test_deal(&escrow_client, &buyer, &seller, &token, amount_i128, expires_at_u64);

        // 2. Fund deal (buyer sends tokens to escrow)
        escrow_client.fund(&deal_id);

        // Both parties get the gross amount.
        let receipt_balance = receipt_client.balance(&seller);
        prop_assert_eq!(receipt_balance, amount_i128);
        prop_assert_eq!(receipt_client.balance(&buyer), amount_i128);

        // 3. Seller marks delivered
        escrow_client.mark_delivered(&deal_id);

        // 4. Buyer releases funds
        escrow_client.release(&deal_id);

        // Settlement leaves receipts untouched.
        let receipt_balance_after = receipt_client.balance(&seller);
        prop_assert_eq!(receipt_balance_after, amount_i128);
        prop_assert_eq!(receipt_client.balance(&buyer), amount_i128);

        // Verify reputation updated for both parties
        let (buyer_completed, _, _, _) = reputation_client.get(&buyer);
        let (seller_completed, _, _, _) = reputation_client.get(&seller);
        prop_assert_eq!(buyer_completed, 1);
        prop_assert_eq!(seller_completed, 1);
    });
    Ok(())
}

#[test]
fn prop_dispute_flow_full_resolution() -> Result<(), TestCaseError> {
    proptest!(|(amount in 100_i128..1_000_000_000_000_i128, expires_at in 100_u64..365 * 86400)| {
        let env = Env::default();
        env.mock_all_auths();

        let (_admin, _treasury, _arbiter, buyer, seller, token,
             escrow_client, receipt_client, reputation_client, _arbiter_court_client) = setup_all_contracts(&env);

        let amount_i128 = amount;
        let expires_at_u64 = expires_at;

        // Create deal
        let deal_id = create_test_deal(&escrow_client, &buyer, &seller, &token, amount_i128, expires_at_u64);
        escrow_client.fund(&deal_id);
        escrow_client.mark_delivered(&deal_id);

        // Buyer opens dispute
        escrow_client.dispute(&deal_id);

        // Verify reputation: Disputed recorded for both
        let (_, buyer_disputed, _, _) = reputation_client.get(&buyer);
        let (_, seller_disputed, _, _) = reputation_client.get(&seller);
        prop_assert_eq!(buyer_disputed, 1);
        prop_assert_eq!(seller_disputed, 1);

        // Advance time past evidence window
        env.ledger().set_timestamp(env.ledger().timestamp() + 3601);

        // Arbiter rules in favor of buyer (0% to seller = 100% to buyer)
        escrow_client.resolve(&deal_id, &0_u32);

        // Verify reputation: buyer gets Won, seller gets Lost (Disputed already counted)
        let (_, _, buyer_won, _) = reputation_client.get(&buyer);
        let (_, _, _, seller_lost) = reputation_client.get(&seller);
        prop_assert_eq!(buyer_won, 1);
        prop_assert_eq!(seller_lost, 1);

        // Receipts remain gross regardless of the ruling.
        let buyer_receipt = receipt_client.balance(&buyer);
        prop_assert_eq!(buyer_receipt, amount);
        prop_assert_eq!(receipt_client.balance(&seller), amount);
    });
    Ok(())
}

#[test]
fn prop_expiry_refund_before_fund() -> Result<(), TestCaseError> {
    proptest!(|(amount in 100_i128..1_000_000_000_000_i128, expires_at in 1_u64..365 * 86400)| {
        let env = Env::default();
        env.mock_all_auths();

        let (_admin, _treasury, _arbiter, buyer, seller, token,
             escrow_client, receipt_client, _reputation_client, _arbiter_court_client) = setup_all_contracts(&env);

        let amount_i128 = amount;
        let expires_at_u64 = expires_at;

        let deal_id = create_test_deal(&escrow_client, &buyer, &seller, &token, amount_i128, expires_at_u64);

        // Expire before funding - should cancel (no funds transferred)
        env.ledger().set_timestamp(expires_at_u64 + 1);
        escrow_client.expire(&deal_id);

        prop_assert_eq!(escrow_client.get_deal(&deal_id).state, DealState::Cancelled);
        prop_assert_eq!(receipt_client.total_supply(), 0);
    });
    Ok(())
}

#[test]
fn prop_expiry_refund_after_fund_no_delivery() -> Result<(), TestCaseError> {
    proptest!(|(amount in 100_i128..1_000_000_000_000_i128, expires_at in 1_u64..365 * 86400)| {
        let env = Env::default();
        env.mock_all_auths();

        let (_admin, _treasury, _arbiter, buyer, seller, token,
             escrow_client, receipt_client, reputation_client, _arbiter_court_client) = setup_all_contracts(&env);

        let amount_i128 = amount;
        let expires_at_u64 = expires_at;

        let deal_id = create_test_deal(&escrow_client, &buyer, &seller, &token, amount_i128, expires_at_u64);
        escrow_client.fund(&deal_id);

        // Verify receipt minted to seller
        let receipt_balance = receipt_client.balance(&seller);
        prop_assert_eq!(receipt_balance, amount_i128);

        // Advance past expiry
        env.ledger().set_timestamp(expires_at_u64 + 1);

        // Expire - should refund buyer (amount minus 1% fee)
        escrow_client.expire(&deal_id);

        prop_assert_eq!(receipt_client.balance(&seller), amount);
        prop_assert_eq!(receipt_client.balance(&buyer), amount);

        // Refund does not record completion.
        let (buyer_completed, _, _, _) = reputation_client.get(&buyer);
        let (seller_completed, _, _, _) = reputation_client.get(&seller);
        prop_assert_eq!(buyer_completed, 0);
        prop_assert_eq!(seller_completed, 0);
    });
    Ok(())
}

#[test]
fn prop_expiry_release_after_delivered() -> Result<(), TestCaseError> {
    proptest!(|(amount in 100_i128..1_000_000_000_000_i128, expires_at in 1_u64..365 * 86400)| {
        let env = Env::default();
        env.mock_all_auths();

        let (_admin, _treasury, _arbiter, buyer, seller, token,
             escrow_client, receipt_client, reputation_client, _arbiter_court_client) = setup_all_contracts(&env);

        let amount_i128 = amount;
        let expires_at_u64 = expires_at;

        let deal_id = create_test_deal(&escrow_client, &buyer, &seller, &token, amount_i128, expires_at_u64);
        escrow_client.fund(&deal_id);
        escrow_client.mark_delivered(&deal_id);

        // Expire after delivery - should release to seller (temporary policy)
        env.ledger().set_timestamp(expires_at_u64 + 1);
        escrow_client.expire(&deal_id);

        // Verify seller gets Completed reputation
        let (seller_completed, _, _, _) = reputation_client.get(&seller);
        prop_assert_eq!(seller_completed, 1);

        prop_assert_eq!(receipt_client.balance(&seller), amount);
        prop_assert_eq!(receipt_client.balance(&buyer), amount);
    });
    Ok(())
}

#[test]
fn prop_dispute_split_ruling() -> Result<(), TestCaseError> {
    proptest!(|(amount in 100_i128..1_000_000_000_000_i128, expires_at in 100_u64..365 * 86400, split_bps in 0_u32..=10000)| {
        let env = Env::default();
        env.mock_all_auths();
        let (_admin, _treasury, _arbiter, buyer, seller, token,
             escrow_client, receipt_client, _reputation_client, _court) = setup_all_contracts(&env);
        let deal_id = create_test_deal(&escrow_client, &buyer, &seller, &token, amount, expires_at);
        escrow_client.fund(&deal_id);
        escrow_client.dispute(&deal_id);
        escrow_client.resolve(&deal_id, &split_bps);
        prop_assert_eq!(receipt_client.balance(&buyer), amount);
        prop_assert_eq!(receipt_client.balance(&seller), amount);
        prop_assert_eq!(receipt_client.total_supply(), 2 * amount);
    });
    Ok(())
}

#[test]
fn prop_multiple_deals_accumulate_reputation() -> Result<(), TestCaseError> {
    proptest!(|(amounts in proptest::collection::vec(100_i128..1_000_000_000_000_i128, 1..5), expires_at in 100_u64..365 * 86400)| {
        let env = Env::default();
        env.mock_all_auths();

        let (_admin, _treasury, _arbiter, buyer, seller, token,
             escrow_client, receipt_client, reputation_client, _arbiter_court_client) = setup_all_contracts(&env);

        let expires_at_u64 = expires_at;
        let mut completed_count = 0;
        let mut gross_total = 0;

        for amount in amounts {
            gross_total += amount;
            let deal_id = create_test_deal(&escrow_client, &buyer, &seller, &token, amount, expires_at_u64);
            escrow_client.fund(&deal_id);
            escrow_client.mark_delivered(&deal_id);
            escrow_client.release(&deal_id);
            completed_count += 1;
        }

        let (buyer_completed, _, _, _) = reputation_client.get(&buyer);
        let (seller_completed, _, _, _) = reputation_client.get(&seller);
        prop_assert_eq!(buyer_completed, completed_count);
        prop_assert_eq!(seller_completed, completed_count);
        prop_assert_eq!(receipt_client.balance(&buyer), gross_total);
        prop_assert_eq!(receipt_client.balance(&seller), gross_total);
        prop_assert_eq!(receipt_client.total_supply(), 2 * gross_total);
    });
    Ok(())
}

#[test]
#[ignore = "Mock token doesn't fully simulate cross-contract token transfers; integration tests cover this flow"]
fn prop_fee_calculation_deterministic() -> Result<(), TestCaseError> {
    proptest!(|(amount in 100_i128..1_000_000_000_000_i128, expires_at in 100_u64..365 * 86400)| {
        let env = Env::default();
        env.mock_all_auths();

        let (_admin, _treasury, _arbiter, buyer, seller, token,
             escrow_client, receipt_client, _reputation_client, _arbiter_court_client) = setup_all_contracts(&env);

        let amount_i128 = amount;
        let expires_at_u64 = expires_at;

        let deal_id = create_test_deal(&escrow_client, &buyer, &seller, &token, amount_i128, expires_at_u64);
        escrow_client.fund(&deal_id);
        escrow_client.mark_delivered(&deal_id);
        escrow_client.release(&deal_id);

        // Fee = 1% (100 bps)
        // After release: seller receives (amount - fee) in payment tokens
        // Receipts remain the gross amount.
        let seller_receipt = receipt_client.balance(&seller);
        prop_assert_eq!(seller_receipt, amount);
    });
    Ok(())
}

#[test]
fn prop_invalid_action_sequences_preserve_deal_and_receipts() -> Result<(), TestCaseError> {
    proptest!(
        ProptestConfig {
            cases: 32,
            ..ProptestConfig::default()
        },
        |(amount in 1_i128..1_000_000_000_000_i128)| {
            let env = Env::default();
            env.mock_all_auths();
            let (_admin, _treasury, _arbiter, buyer, seller, token,
                 escrow, receipt, _reputation, _court) = setup_all_contracts(&env);
            let deal_id = create_test_deal(&escrow, &buyer, &seller, &token, amount, 86400);
            let created = escrow.get_deal(&deal_id);

            prop_assert!(escrow.try_mark_delivered(&deal_id).is_err());
            prop_assert!(escrow.try_release(&deal_id).is_err());
            prop_assert!(escrow.try_dispute(&deal_id).is_err());
            prop_assert!(escrow.try_resolve(&deal_id, &5_000_u32).is_err());
            prop_assert_eq!(escrow.get_deal(&deal_id), created);
            prop_assert_eq!(receipt.total_supply(), 0);

            escrow.fund(&deal_id);
            let funded = escrow.get_deal(&deal_id);
            prop_assert!(escrow.try_cancel(&deal_id).is_err());
            prop_assert!(escrow.try_release(&deal_id).is_err());
            prop_assert!(escrow.try_resolve(&deal_id, &5_000_u32).is_err());
            prop_assert_eq!(escrow.get_deal(&deal_id), funded);
            prop_assert_eq!(receipt.balance(&buyer), amount);
            prop_assert_eq!(receipt.balance(&seller), amount);
            prop_assert_eq!(receipt.total_supply(), amount * 2);
        }
    );
    Ok(())
}
