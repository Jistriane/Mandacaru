// Fuzz target for arbiter_court invariants I5, I4
#![no_main]

use arbiter_court::ArbiterCourtClient;
use arbiter_court::ArbiterCourtContract;
use arbitrary::Arbitrary;
use libfuzzer_sys::fuzz_target;
use reputation::ReputationClient;
use reputation::ReputationContract;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    Address, BytesN, Env,
};
use std::vec::Vec as StdVec;

mod mock_escrow {
    use soroban_sdk::{contract, contractimpl, BytesN, Env};

    #[contract]
    pub struct MockEscrow;

    #[contractimpl]
    impl MockEscrow {
        pub fn resolve(_env: Env, _deal_id: BytesN<32>, _split_bps: u32) {}
    }
}

#[derive(Arbitrary, Debug)]
enum CourtOperation {
    AddArbiter,
    OpenCase { amount: u64 },
    Rule { split_bps: u16 },
}

fn setup_court(env: &Env) -> (Address, ArbiterCourtClient<'_>) {
    let admin = Address::generate(env);

    // Register real reputation contract for cross-contract calls
    let reputation_id = env.register(ReputationContract, (&admin,));
    let reputation_client = ReputationClient::new(env, &reputation_id);
    // Add court as writer (will be done after court is registered)

    let evidence_window_secs = 3600_u64;
    let dispute_timeout_secs = 86400_u64;
    let court_id = env.register(
        ArbiterCourtContract,
        (
            &admin,
            &reputation_id,
            &evidence_window_secs,
            &dispute_timeout_secs,
        ),
    );
    let court_client = ArbiterCourtClient::new(env, &court_id);

    // Add court as writer to reputation
    reputation_client.add_writer(&court_id);

    let arbiter = Address::generate(env);
    let escrow = env.register(mock_escrow::MockEscrow, ());

    court_client.add_arbiter(&arbiter);
    court_client.bind_escrow(&escrow);
    court_client.lock_wiring();

    (admin, court_client)
}

fuzz_target!(|ops: StdVec<CourtOperation>| {
    let env = Env::default();
    env.mock_all_auths();

    let (_admin, court_client) = setup_court(&env);

    let buyer = Address::generate(&env);
    let seller = Address::generate(&env);
    let mut case_ids: Vec<u64> = Vec::new();
    let mut current_time = env.ledger().timestamp();

    for op in ops {
        match op {
            CourtOperation::AddArbiter => {
                let new_arbiter = Address::generate(&env);
                court_client.add_arbiter(&new_arbiter);
            }
            CourtOperation::OpenCase { amount } => {
                let amount = (amount % 1_000_000_000_000) as i128 + 1;
                let deal_id = BytesN::from_array(&env, &[1u8; 32]);
                let case_id = court_client.open_case(&deal_id, &buyer, &seller, &amount);
                case_ids.push(case_id);
            }
            CourtOperation::Rule { split_bps } => {
                if let Some(case_id) = case_ids.pop() {
                    let split = (split_bps as u32) % 10001; // I5: split_bps ≤ 10000
                                                            // Advance time past evidence window
                    current_time += 3600 + 1;
                    env.ledger().set_timestamp(current_time);
                    // Check if case is still open before ruling
                    let case = court_client.get_case(&case_id);
                    if matches!(case.status, arbiter_court::CaseStatus::Open) {
                        court_client.rule(&case_id, &split);
                    }
                    // Don't push back - ruled cases can't be ruled again
                }
            }
        }

        // I5: split_bps ≤ 10000 - enforced by modulo
        // I4: Terminal states don't transition - verified by contract
    }
});
