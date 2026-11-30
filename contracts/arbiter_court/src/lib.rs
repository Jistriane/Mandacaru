#![no_std]
use soroban_sdk::{
    contract, contractclient, contractimpl, contracttype, symbol_short, Address, BytesN, Env,
    Symbol, Vec,
};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Case {
    pub deal_id: BytesN<32>,
    pub buyer: Address,
    pub seller: Address,
    pub amount: i128,
    pub arbiter: Address,
    pub evidence_window_end: u64,
    pub status: CaseStatus,
    pub split_bps: Option<u32>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum CaseStatus {
    Open,
    Ruled,
}

#[contract]
pub struct ArbiterCourtContract;

#[contractimpl]
impl ArbiterCourtContract {
    pub fn __constructor(_env: Env) {
        // Empty constructor - use initialize() after deployment
    }

    pub fn initialize(env: Env, admin: Address, reputation: Address, evidence_window_secs: u64) {
        admin.require_auth();
        assert!(
            !env.storage().instance().has(&symbol_short!("admin")),
            "Already initialized"
        );
        env.storage()
            .instance()
            .set(&symbol_short!("admin"), &admin);
        env.storage()
            .instance()
            .set(&symbol_short!("rep"), &reputation);
        env.storage()
            .instance()
            .set(&symbol_short!("ewindow"), &evidence_window_secs);
        env.storage()
            .instance()
            .set(&symbol_short!("arbiters"), &Vec::<Address>::new(&env));
        env.storage()
            .instance()
            .set(&symbol_short!("ccounter"), &0_u64);
        env.storage()
            .instance()
            .set(&symbol_short!("wired"), &false);
        env.storage()
            .instance()
            .set(&symbol_short!("wlocked"), &false);
    }

    pub fn bind_escrow(env: Env, escrow: Address) {
        let admin: Address = env
            .storage()
            .instance()
            .get(&symbol_short!("admin"))
            .unwrap();
        admin.require_auth();
        let locked: bool = env
            .storage()
            .instance()
            .get(&symbol_short!("wlocked"))
            .unwrap();
        assert!(!locked, "Wiring locked");
        env.storage()
            .instance()
            .set(&symbol_short!("escrow"), &escrow);
        env.storage().instance().set(&symbol_short!("wired"), &true);
    }

    pub fn lock_wiring(env: Env) {
        let admin: Address = env
            .storage()
            .instance()
            .get(&symbol_short!("admin"))
            .unwrap();
        admin.require_auth();
        env.storage()
            .instance()
            .set(&symbol_short!("wlocked"), &true);
    }

    pub fn add_arbiter(env: Env, arbiter: Address) {
        let admin: Address = env
            .storage()
            .instance()
            .get(&symbol_short!("admin"))
            .unwrap();
        admin.require_auth();
        let mut arbiters: Vec<Address> = env
            .storage()
            .instance()
            .get(&symbol_short!("arbiters"))
            .unwrap();
        arbiters.push_back(arbiter);
        env.storage()
            .instance()
            .set(&symbol_short!("arbiters"), &arbiters);
    }

    pub fn remove_arbiter(env: Env, arbiter: Address) {
        let admin: Address = env
            .storage()
            .instance()
            .get(&symbol_short!("admin"))
            .unwrap();
        admin.require_auth();
        let arbiters: Vec<Address> = env
            .storage()
            .instance()
            .get(&symbol_short!("arbiters"))
            .unwrap();
        let mut filtered = Vec::new(&env);
        for a in arbiters.iter() {
            if a != arbiter {
                filtered.push_back(a);
            }
        }
        env.storage()
            .instance()
            .set(&symbol_short!("arbiters"), &filtered);
    }

    pub fn open_case(
        env: Env,
        deal_id: BytesN<32>,
        buyer: Address,
        seller: Address,
        amount: i128,
    ) -> u64 {
        let escrow: Address = env
            .storage()
            .instance()
            .get(&symbol_short!("escrow"))
            .unwrap();
        escrow.require_auth();

        let arbiters: Vec<Address> = env
            .storage()
            .instance()
            .get(&symbol_short!("arbiters"))
            .unwrap();
        assert!(!arbiters.is_empty(), "No arbiters available");

        let evidence_window_secs: u64 = env
            .storage()
            .instance()
            .get(&symbol_short!("ewindow"))
            .unwrap();
        let ledger_timestamp = env.ledger().timestamp();

        let case_id: u64 = env
            .storage()
            .instance()
            .get(&symbol_short!("ccounter"))
            .unwrap();
        let next_case_id = case_id + 1;
        env.storage()
            .instance()
            .set(&symbol_short!("ccounter"), &next_case_id);

        let arbiter = arbiters.get(case_id as u32 % arbiters.len()).unwrap();

        let case = Case {
            deal_id,
            buyer: buyer.clone(),
            seller: seller.clone(),
            amount,
            arbiter: arbiter.clone(),
            evidence_window_end: ledger_timestamp + evidence_window_secs,
            status: CaseStatus::Open,
            split_bps: Option::None,
        };

        // Use u64 directly as instance storage key
        env.storage().instance().set(&case_id, &case);
        #[allow(deprecated)]
        env.events().publish(
            (Symbol::new(&env, "CaseOpened"),),
            (case_id, case.deal_id.clone()),
        );
        // Record reputation for dispute
        let reputation: Address = env.storage().instance().get(&symbol_short!("rep")).unwrap();
        let client = reputation_client::ReputationClient::new(&env, &reputation);
        client.record(&env.current_contract_address(), &buyer, &1u32); // Disputed
        client.record(&env.current_contract_address(), &seller, &1u32); // Disputed

        case_id
    }

    pub fn submit_evidence(env: Env, case_id: u64, _evidence_hash: BytesN<32>) {
        let case: Case = env.storage().instance().get(&case_id).unwrap();
        assert!(matches!(case.status, CaseStatus::Open), "Case not open");
        let ledger_timestamp = env.ledger().timestamp();
        assert!(
            ledger_timestamp <= case.evidence_window_end,
            "Evidence window closed"
        );
        // Evidence stored off-chain; on-chain we just validate window
        env.storage().instance().set(&case_id, &case);
    }

    pub fn rule(env: Env, case_id: u64, split_bps: u32) {
        let mut case: Case = env.storage().instance().get(&case_id).unwrap();
        assert!(matches!(case.status, CaseStatus::Open), "Case not open");
        let ledger_timestamp = env.ledger().timestamp();
        assert!(
            ledger_timestamp > case.evidence_window_end,
            "Evidence window not ended"
        );
        case.arbiter.require_auth();

        assert!(split_bps <= 10000, "Split exceeds 10000 bps");

        // Validate that split + fee doesn't exceed 10000 bps to prevent insolvency
        // Need to check escrow's fee_bps
        let escrow: Address = env
            .storage()
            .instance()
            .get(&symbol_short!("escrow"))
            .unwrap();
        let fee_bps: u32 = escrow_client::EscrowCoreClient::new(&env, &escrow).get_fee_bps();
        assert!(
            split_bps + fee_bps <= 10000,
            "Split + fee exceeds 10000 bps"
        );

        case.split_bps = Option::Some(split_bps);
        case.status = CaseStatus::Ruled;
        env.storage().instance().set(&case_id, &case);

        // Record reputation for arbiter
        let reputation: Address = env.storage().instance().get(&symbol_short!("rep")).unwrap();
        let client = reputation_client::ReputationClient::new(&env, &reputation);
        client.record(
            &env.current_contract_address(),
            &case.arbiter,
            &1u32, // Disputed
        );

        let escrow: Address = env
            .storage()
            .instance()
            .get(&symbol_short!("escrow"))
            .unwrap();
        escrow_client::EscrowCoreClient::new(&env, &escrow).resolve(&case.deal_id, &split_bps);
    }

    pub fn get_case(env: Env, case_id: u64) -> Case {
        env.storage().instance().get(&case_id).unwrap()
    }

    pub fn version() -> u32 {
        1
    }
}

// Reputation client for cross-contract calls
mod reputation_client {
    use soroban_sdk::{contractclient, Address, Env};

    #[allow(dead_code)]
    #[contractclient(name = "ReputationClient")]
    pub trait Reputation {
        fn record(env: Env, caller: Address, subject: Address, kind: u32);
    }
}

// Escrow client for cross-contract calls
mod escrow_client {
    use soroban_sdk::{contractclient, BytesN, Env};

    #[allow(dead_code)]
    #[contractclient(name = "EscrowCoreClient")]
    pub trait EscrowCore {
        fn resolve(env: Env, deal_id: BytesN<32>, split_bps: u32);
        fn get_fee_bps(env: Env) -> u32;
    }
}

// Public client trait for integration tests
#[contractclient(name = "ArbiterCourtClient")]
pub trait ArbiterCourtClientTrait {
    fn __constructor(env: Env);
    fn initialize(env: Env, admin: &Address, reputation: &Address, evidence_window_secs: &u64);
    fn add_arbiter(env: Env, arbiter: &Address);
    fn bind_escrow(env: Env, escrow: &Address);
    fn lock_wiring(env: Env);
    fn open_case(
        env: Env,
        deal_id: &BytesN<32>,
        buyer: &Address,
        seller: &Address,
        amount: &i128,
    ) -> u64;
    fn rule(env: Env, case_id: &u64, split_bps: &u32);
    fn get_case(env: Env, case_id: &u64) -> Case;
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{
        contractclient,
        testutils::{Address as _, Ledger, Register as _},
        Address, BytesN, Env, Vec,
    };

    // Mock reputation contract for testing
    mod mock_reputation {
        use soroban_sdk::{contract, contractimpl, contracttype, Address, Env, Vec};

        #[contracttype]
        #[derive(Clone, Debug, Eq, PartialEq)]
        pub struct ReputationStats {
            pub completed: u32,
            pub disputed: u32,
            pub won: u32,
            pub lost: u32,
        }

        #[contracttype]
        pub enum DataKey {
            Admin,
            Writers,
            Stats(Address),
        }

        #[contract]
        pub struct MockReputationContract;

        #[contractimpl]
        impl MockReputationContract {
            pub fn __constructor(env: Env, admin: Address) {
                admin.require_auth();
                env.storage().instance().set(&DataKey::Admin, &admin);
                env.storage()
                    .instance()
                    .set(&DataKey::Writers, &Vec::<Address>::new(&env));
            }

            pub fn set_writers(env: Env, writers: Vec<Address>) {
                let admin: Address = env.storage().instance().get(&DataKey::Admin).unwrap();
                admin.require_auth();
                env.storage().instance().set(&DataKey::Writers, &writers);
            }

            pub fn record(env: Env, caller: Address, subject: Address, kind: u32) {
                caller.require_auth();
                let writers: Vec<Address> =
                    env.storage().instance().get(&DataKey::Writers).unwrap();
                assert!(writers.contains(&caller), "Caller not authorized writer");

                let mut stats: ReputationStats = env
                    .storage()
                    .persistent()
                    .get(&DataKey::Stats(subject.clone()))
                    .unwrap_or(ReputationStats {
                        completed: 0,
                        disputed: 0,
                        won: 0,
                        lost: 0,
                    });

                match kind {
                    0 => stats.completed += 1, // Completed
                    1 => stats.disputed += 1,  // Disputed
                    2 => stats.won += 1,       // Won
                    3 => stats.lost += 1,      // Lost
                    _ => {}
                }

                env.storage()
                    .persistent()
                    .set(&DataKey::Stats(subject.clone()), &stats);
                env.storage()
                    .persistent()
                    .extend_ttl(&DataKey::Stats(subject), 100, 200);
            }
        }
    }

    // Mock escrow: aceita resolve para validar o fluxo de rule sem estado de escrow real
    mod mock_escrow {
        use soroban_sdk::{contract, contractimpl, BytesN, Env};

        #[contract]
        pub struct MockEscrowContract;

        #[contractimpl]
        impl MockEscrowContract {
            pub fn resolve(_env: Env, _deal_id: BytesN<32>, _split_bps: u32) {}
            pub fn get_fee_bps(_env: Env) -> u32 {
                100 // Default fee_bps for testing
            }
        }
    }

    #[contractclient(name = "TestMockReputationClient")]
    #[allow(dead_code)]
    pub trait MockReputationClientTrait {
        fn __constructor(env: Env, admin: &Address);
        fn set_writers(env: Env, writers: &Vec<Address>);
        fn record(env: Env, caller: &Address, subject: &Address, kind: &u32);
    }

    #[contractclient(name = "TestArbiterCourtClient")]
    #[allow(dead_code)]
    pub trait ArbiterCourtClientTrait {
        fn __constructor(env: Env);
        fn initialize(env: Env, admin: &Address, reputation: &Address, evidence_window_secs: &u64);
        fn add_arbiter(env: Env, arbiter: &Address);
        fn bind_escrow(env: Env, escrow: &Address);
        fn lock_wiring(env: Env);
        fn open_case(
            env: Env,
            deal_id: &BytesN<32>,
            buyer: &Address,
            seller: &Address,
            amount: &i128,
        ) -> u64;
        fn rule(env: Env, case_id: &u64, split_bps: &u32);
        fn get_case(env: Env, case_id: &u64) -> Case;
    }

    fn setup(env: &Env) -> (Address, Address, Address, Address, Address) {
        #[allow(clippy::needless_borrow)]
        let admin = Address::generate(&env);
        #[allow(clippy::needless_borrow)]
        let escrow = Address::generate(&env);
        #[allow(clippy::needless_borrow)]
        let arbiter = Address::generate(&env);

        // Register mock reputation contract for cross-contract calls
        #[allow(clippy::needless_borrow)]
        let reputation_id = mock_reputation::MockReputationContract.register(&env, None, (&admin,));

        // Register court contract first to get its address
        #[allow(clippy::needless_borrow)]
        let court_id = ArbiterCourtContract.register(&env, None, ());
        #[allow(clippy::needless_borrow)]
        let court_client = TestArbiterCourtClient::new(&env, &court_id);
        court_client.initialize(&admin, &reputation_id, &3600_u64);

        // Now set the court contract as authorized writer for reputation
        #[allow(clippy::needless_borrow)]
        let rep_client = TestMockReputationClient::new(&env, &reputation_id);
        #[allow(clippy::needless_borrow)]
        rep_client.set_writers(&Vec::from_array(&env, [court_id.clone()]));

        court_client.add_arbiter(&arbiter);
        court_client.bind_escrow(&escrow);
        court_client.lock_wiring();

        (admin, reputation_id, escrow, arbiter, court_id)
    }

    #[test]
    fn test_open_case_assigns_arbiter() {
        let env = Env::default();
        env.mock_all_auths();
        let (_, _, _escrow, arbiter, court_id) = setup(&env);
        let buyer = Address::generate(&env);
        let seller = Address::generate(&env);
        let deal_id = BytesN::from_array(&env, &[1u8; 32]);

        let court_client = TestArbiterCourtClient::new(&env, &court_id);

        let case_id = court_client.open_case(&deal_id, &buyer, &seller, &1000);
        let case = court_client.get_case(&case_id);

        assert_eq!(case.arbiter, arbiter);
        assert_eq!(case.amount, 1000);
        assert!(matches!(case.status, CaseStatus::Open));
    }

    #[test]
    #[should_panic(expected = "No arbiters available")]
    fn test_open_case_no_arbiters_fails() {
        let env = Env::default();
        env.mock_all_auths();

        let admin = Address::generate(&env);
        let reputation_id = mock_reputation::MockReputationContract.register(&env, None, (&admin,));
        let court_id = ArbiterCourtContract.register(&env, None, ());
        let court_client = TestArbiterCourtClient::new(&env, &court_id);
        court_client.initialize(&admin, &reputation_id, &3600_u64);

        let rep_client = TestMockReputationClient::new(&env, &reputation_id);
        rep_client.set_writers(&Vec::from_array(&env, [court_id.clone()]));

        let escrow = Address::generate(&env);
        court_client.bind_escrow(&escrow);
        court_client.lock_wiring();

        let buyer = Address::generate(&env);
        let seller = Address::generate(&env);
        let deal_id = BytesN::from_array(&env, &[1u8; 32]);
        court_client.open_case(&deal_id, &buyer, &seller, &1000);
    }

    #[test]
    fn test_rule_after_window() {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(1000);

        let admin = Address::generate(&env);
        let escrow = mock_escrow::MockEscrowContract.register(&env, None, ());
        let arbiter = Address::generate(&env);

        let reputation_id = mock_reputation::MockReputationContract.register(&env, None, (&admin,));
        let court_id = ArbiterCourtContract.register(&env, None, ());
        let court_client = TestArbiterCourtClient::new(&env, &court_id);
        court_client.initialize(&admin, &reputation_id, &3600_u64);

        let rep_client = TestMockReputationClient::new(&env, &reputation_id);
        rep_client.set_writers(&Vec::from_array(&env, [court_id.clone()]));

        court_client.add_arbiter(&arbiter);
        court_client.bind_escrow(&escrow);
        court_client.lock_wiring();

        let buyer = Address::generate(&env);
        let seller = Address::generate(&env);
        let deal_id = BytesN::from_array(&env, &[1u8; 32]);

        let case_id = court_client.open_case(&deal_id, &buyer, &seller, &1000);
        env.ledger().set_timestamp(4601); // 1000 + 3601

        court_client.rule(&case_id, &5000);
        let case = court_client.get_case(&case_id);
        assert_eq!(case.split_bps, Option::Some(5000));
        assert!(matches!(case.status, CaseStatus::Ruled));
    }

    #[test]
    #[should_panic(expected = "Evidence window not ended")]
    fn test_rule_before_window_ends_fails() {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(1000);

        let admin = Address::generate(&env);
        let escrow = Address::generate(&env);
        let arbiter = Address::generate(&env);

        let reputation_id = mock_reputation::MockReputationContract.register(&env, None, (&admin,));
        let court_id = ArbiterCourtContract.register(&env, None, ());
        let court_client = TestArbiterCourtClient::new(&env, &court_id);
        court_client.initialize(&admin, &reputation_id, &3600_u64);

        let rep_client = TestMockReputationClient::new(&env, &reputation_id);
        rep_client.set_writers(&Vec::from_array(&env, [court_id.clone()]));

        court_client.add_arbiter(&arbiter);
        court_client.bind_escrow(&escrow);
        court_client.lock_wiring();

        let buyer = Address::generate(&env);
        let seller = Address::generate(&env);
        let deal_id = BytesN::from_array(&env, &[1u8; 32]);

        let case_id = court_client.open_case(&deal_id, &buyer, &seller, &1000);
        court_client.rule(&case_id, &5000);
    }

    #[test]
    fn test_version() {
        let _env = Env::default();
        assert_eq!(ArbiterCourtContract::version(), 1);
    }
}
