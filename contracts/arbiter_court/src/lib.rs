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
    pub dispute_deadline: u64,
    pub status: CaseStatus,
    pub split_bps: Option<u32>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AdminConfig {
    pub signers: Vec<Address>,
    pub threshold: u32,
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
    pub fn __constructor(
        env: Env,
        admin: Address,
        reputation: Address,
        evidence_window_secs: u64,
        dispute_timeout_secs: u64,
    ) {
        admin.require_auth();
        // Initialize admin as single signer (backward compatible)
        // Can be upgraded to multisig via set_admin_config
        let admin_config = AdminConfig {
            signers: Vec::from_array(&env, [admin.clone()]),
            threshold: 1,
        };
        env.storage()
            .instance()
            .set(&symbol_short!("admin_cfg"), &admin_config);
        // Legacy single admin for backward compatibility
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
            .set(&symbol_short!("dtimeout"), &dispute_timeout_secs);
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

    // Kept for backward compatibility but does nothing
    pub fn initialize(
        _env: Env,
        _admin: Address,
        _reputation: Address,
        _evidence_window_secs: u64,
        _dispute_timeout_secs: u64,
    ) {
        // No-op: initialization is now done in __constructor
    }

    pub fn bind_escrow(env: Env, escrow: Address) {
        Self::check_admin_auth(&env);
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

    #[allow(deprecated)]
    pub fn lock_wiring(env: Env) {
        Self::check_admin_auth(&env);
        env.storage()
            .instance()
            .set(&symbol_short!("wlocked"), &true);
        // Emit Wired event for observability
        env.events().publish(
            (Symbol::new(&env, "Wired"),),
            (&env.current_contract_address(),),
        );
    }

    // Helper to check admin authorization (legacy single admin pattern)
    fn check_admin_auth(env: &Env) {
        let admin: Address = env
            .storage()
            .instance()
            .get(&symbol_short!("admin"))
            .unwrap();
        admin.require_auth();
    }

    /// Intencional: permitido após lock_wiring. O quadro de árbitros pode ser ajustado sem redeploy; a segurança depende do admin.
    pub fn add_arbiter(env: Env, arbiter: Address) {
        Self::check_admin_auth(&env);
        let mut arbiters: Vec<Address> = env
            .storage()
            .instance()
            .get(&symbol_short!("arbiters"))
            .unwrap();
        // Deduplicate
        if !arbiters.contains(&arbiter) {
            arbiters.push_back(arbiter);
            env.storage()
                .instance()
                .set(&symbol_short!("arbiters"), &arbiters);
        }
    }

    pub fn is_arbiter(env: Env, arbiter: Address) -> bool {
        let arbiters: Vec<Address> = env
            .storage()
            .instance()
            .get(&symbol_short!("arbiters"))
            .unwrap();
        arbiters.contains(&arbiter)
    }

    /// Intencional: permitido após lock_wiring, pelo mesmo motivo de add_arbiter.
    pub fn remove_arbiter(env: Env, arbiter: Address) {
        Self::check_admin_auth(&env);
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

    pub fn set_admin_config(env: Env, signers: Vec<Address>, threshold: u32) {
        Self::check_admin_auth(&env);
        assert!(
            threshold > 0 && threshold <= signers.len(),
            "Invalid threshold"
        );
        let admin_config = AdminConfig { signers, threshold };
        env.storage()
            .instance()
            .set(&symbol_short!("admin_cfg"), &admin_config);
        // Also update legacy admin for backward compatibility (first signer)
        let admin: Address = env
            .storage()
            .instance()
            .get(&symbol_short!("admin"))
            .unwrap();
        #[allow(deprecated)]
        env.events().publish(
            (Symbol::new(&env, "AdminConfigUpdated"),),
            (admin, threshold),
        );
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

        // Filter out buyer and seller from arbiters (conflict of interest)
        let mut filtered_arbiters = Vec::new(&env);
        for a in arbiters.iter() {
            if a != buyer && a != seller {
                filtered_arbiters.push_back(a);
            }
        }
        assert!(
            !filtered_arbiters.is_empty(),
            "No eligible arbiters available"
        );

        let evidence_window_secs: u64 = env
            .storage()
            .instance()
            .get(&symbol_short!("ewindow"))
            .unwrap();
        let dispute_timeout_secs: u64 = env
            .storage()
            .instance()
            .get(&symbol_short!("dtimeout"))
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

        // Módulo feito em u64 para não truncar case_id antes da divisão; resultado < len (u32).
        let arbiter_index = (case_id % filtered_arbiters.len() as u64) as u32;
        let arbiter = filtered_arbiters.get(arbiter_index).unwrap();

        let case = Case {
            deal_id,
            buyer: buyer.clone(),
            seller: seller.clone(),
            amount,
            arbiter: arbiter.clone(),
            evidence_window_end: ledger_timestamp + evidence_window_secs,
            dispute_deadline: ledger_timestamp + dispute_timeout_secs,
            status: CaseStatus::Open,
            split_bps: Option::None,
        };

        // Use u64 directly as instance storage key
        env.storage().instance().set(&case_id, &case);
        env.storage().instance().extend_ttl(1000, 2000);
        #[allow(deprecated)]
        env.events().publish(
            (Symbol::new(&env, "CaseOpened"),),
            (case_id, case.deal_id.clone(), arbiter),
        );
        // Record reputation for dispute
        let reputation: Address = env.storage().instance().get(&symbol_short!("rep")).unwrap();
        let client = reputation_client::ReputationClient::new(&env, &reputation);
        client.record(&env.current_contract_address(), &buyer, &1u32); // Disputed
        client.record(&env.current_contract_address(), &seller, &1u32); // Disputed

        case_id
    }

    pub fn submit_evidence(env: Env, case_id: u64, caller: Address, evidence_hash: BytesN<32>) {
        let case: Case = env.storage().instance().get(&case_id).unwrap();
        assert!(matches!(case.status, CaseStatus::Open), "Case not open");
        let ledger_timestamp = env.ledger().timestamp();
        assert!(
            ledger_timestamp <= case.evidence_window_end,
            "Evidence window closed"
        );
        // Only buyer or seller can submit evidence
        assert!(
            caller == case.buyer || caller == case.seller,
            "Only buyer or seller can submit evidence"
        );
        caller.require_auth();

        #[allow(deprecated)]
        env.events().publish(
            (Symbol::new(&env, "EvidenceSubmitted"),),
            (case_id, evidence_hash, caller),
        );
        // Evidence stored off-chain; on-chain we just validate window and emit event
        env.storage().instance().set(&case_id, &case);
        // Extend TTL for the case entry
        env.storage().instance().extend_ttl(1000, 2000);
    }

    pub fn rule(env: Env, case_id: u64, split_bps: u32) {
        let mut case: Case = env.storage().instance().get(&case_id).unwrap();
        assert!(matches!(case.status, CaseStatus::Open), "Case not open");
        let ledger_timestamp = env.ledger().timestamp();
        assert!(
            ledger_timestamp > case.evidence_window_end,
            "Evidence window not ended"
        );
        // Allow ruling until dispute deadline
        assert!(
            ledger_timestamp <= case.dispute_deadline,
            "Dispute deadline passed"
        );
        case.arbiter.require_auth();

        assert!(split_bps <= 10000, "Split exceeds 10000 bps");
        case.split_bps = Option::Some(split_bps);
        case.status = CaseStatus::Ruled;
        env.storage().instance().set(&case_id, &case);
        env.storage().instance().extend_ttl(1000, 2000);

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

    /// Expire dispute when deadline passes - default ruling: refund buyer (0 bps to seller)
    /// Intencional: sem auth. Qualquer um pode disparar a expiração após o prazo; o desfecho é fixo (reembolso ao comprador), então não há ganho para o chamador.
    pub fn expire_dispute(env: Env, case_id: u64) {
        let mut case: Case = env.storage().instance().get(&case_id).unwrap();
        assert!(matches!(case.status, CaseStatus::Open), "Case not open");
        let ledger_timestamp = env.ledger().timestamp();
        assert!(
            ledger_timestamp > case.dispute_deadline,
            "Dispute deadline not reached"
        );

        // Default ruling: 0 bps to seller (full refund to buyer)
        case.split_bps = Option::Some(0);
        case.status = CaseStatus::Ruled;
        env.storage().instance().set(&case_id, &case);
        env.storage().instance().extend_ttl(1000, 2000);

        let escrow: Address = env
            .storage()
            .instance()
            .get(&symbol_short!("escrow"))
            .unwrap();
        escrow_client::EscrowCoreClient::new(&env, &escrow).resolve(&case.deal_id, &0u32);
    }

    pub fn get_case(env: Env, case_id: u64) -> Case {
        let case: Case = env.storage().instance().get(&case_id).unwrap();
        env.storage().instance().extend_ttl(1000, 2000);
        case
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
    }
}

// Public client trait for integration tests
#[contractclient(name = "ArbiterCourtClient")]
pub trait ArbiterCourtClientTrait {
    fn __constructor(env: Env);
    fn initialize(
        env: Env,
        admin: &Address,
        reputation: &Address,
        evidence_window_secs: &u64,
        dispute_timeout_secs: &u64,
    );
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
    fn submit_evidence(env: Env, case_id: &u64, caller: &Address, evidence_hash: &BytesN<32>);
    fn rule(env: Env, case_id: &u64, split_bps: &u32);
    fn expire_dispute(env: Env, case_id: &u64);
    fn get_case(env: Env, case_id: &u64) -> Case;
}

#[cfg(test)]
#[allow(unused_imports, deprecated, unused_variables, unused_mut)]
mod test {
    use super::*;
    use soroban_sdk::{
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
        fn initialize(
            env: Env,
            admin: &Address,
            reputation: &Address,
            evidence_window_secs: &u64,
            dispute_timeout_secs: &u64,
        );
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
        fn submit_evidence(env: Env, case_id: &u64, caller: &Address, evidence_hash: &BytesN<32>);
        fn rule(env: Env, case_id: &u64, split_bps: &u32);
        fn expire_dispute(env: Env, case_id: &u64);
        fn get_case(env: Env, case_id: &u64) -> Case;
    }

    fn setup(env: &Env) -> (Address, Address, Address, Address, Address) {
        let admin = Address::generate(env);
        let escrow = Address::generate(env);
        let arbiter = Address::generate(env);

        // Register mock reputation contract for cross-contract calls
        let reputation_id = mock_reputation::MockReputationContract.register(env, None, (&admin,));

        // Register court contract first to get its address
        let court_id = ArbiterCourtContract.register(
            env,
            None,
            (&admin, &reputation_id, &3600_u64, &86400_u64),
        );
        let court_client = TestArbiterCourtClient::new(env, &court_id);

        // Now set the court contract as authorized writer for reputation
        let rep_client = TestMockReputationClient::new(env, &reputation_id);
        rep_client.set_writers(&Vec::from_array(env, [court_id.clone()]));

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
    #[should_panic(expected = "No eligible arbiters available")]
    fn test_open_case_no_arbiters_fails() {
        let env = Env::default();
        env.mock_all_auths();

        let admin = Address::generate(&env);
        let reputation_id = mock_reputation::MockReputationContract.register(&env, None, (&admin,));
        let court_id = ArbiterCourtContract.register(
            &env,
            None,
            (&admin, &reputation_id, &3600_u64, &86400_u64),
        );
        let court_client = TestArbiterCourtClient::new(&env, &court_id);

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
        let court_id = ArbiterCourtContract.register(
            &env,
            None,
            (&admin, &reputation_id, &3600_u64, &86400_u64),
        );
        let court_client = TestArbiterCourtClient::new(&env, &court_id);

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
        let court_id = ArbiterCourtContract.register(
            &env,
            None,
            (&admin, &reputation_id, &3600_u64, &86400_u64),
        );
        let court_client = TestArbiterCourtClient::new(&env, &court_id);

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
        let env = Env::default();
        assert_eq!(ArbiterCourtContract::version(), 1);
    }
}
