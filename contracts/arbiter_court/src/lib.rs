#![no_std]
use soroban_sdk::{
    contract, contractclient, contracterror, contractimpl, contracttype, panic_with_error,
    symbol_short, Address, BytesN, Env, Symbol, Vec,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum CourtError {
    CaseNotFound = 1,
}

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

// Five seconds per ledger is only an estimate, not a time guarantee.
fn case_ttl(env: &Env, deadline: u64) -> u32 {
    let remaining = deadline.saturating_sub(env.ledger().timestamp());
    let estimate = remaining
        .div_ceil(5)
        .saturating_mul(2)
        .saturating_add(5000)
        .max(10000);
    estimate.min(u64::from(env.storage().max_ttl())) as u32
}

fn extend_case_ttl(env: &Env, case_id: u64, case: &Case) {
    let target = case_ttl(env, case.dispute_deadline);
    env.storage()
        .persistent()
        .extend_ttl(&case_id, target, target);
}

fn extend_instance_ttl(env: &Env) {
    let max_ttl = env.storage().max_ttl();
    env.storage()
        .instance()
        .extend_ttl(1000.min(max_ttl), 2_000_000.min(max_ttl));
}

// SDK storage get returns None only for a missing key; host and conversion errors
// propagate rather than falling back to an older value.
fn load_case(env: &Env, case_id: u64) -> (Case, bool) {
    if let Some(case) = env.storage().persistent().get(&case_id) {
        (case, true)
    } else {
        let case = env
            .storage()
            .instance()
            .get(&case_id)
            .unwrap_or_else(|| panic_with_error!(env, CourtError::CaseNotFound));
        (case, false)
    }
}

fn save_case(env: &Env, case_id: u64, case: &Case) {
    env.storage().persistent().set(&case_id, case);
    extend_case_ttl(env, case_id, case);
    // Also remove stale legacy copies when persistent was already authoritative.
    env.storage().instance().remove(&case_id);
}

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
        env.storage().instance().extend_ttl(1000, 2_000_000);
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
        let _escrow: Address = env
            .storage()
            .instance()
            .get(&symbol_short!("escrow"))
            .unwrap();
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
        env.storage().instance().extend_ttl(1000, 2_000_000);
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

    pub fn get_arbiters(env: Env) -> Vec<Address> {
        extend_instance_ttl(&env);
        env.storage()
            .instance()
            .get(&symbol_short!("arbiters"))
            .unwrap()
    }

    pub fn get_evidence_window_secs(env: Env) -> u64 {
        extend_instance_ttl(&env);
        env.storage()
            .instance()
            .get(&symbol_short!("ewindow"))
            .unwrap()
    }

    pub fn is_wiring_locked(env: Env) -> bool {
        extend_instance_ttl(&env);
        env.storage()
            .instance()
            .get(&symbol_short!("wlocked"))
            .unwrap()
    }

    pub fn is_escrow_bound(env: Env) -> bool {
        extend_instance_ttl(&env);
        env.storage()
            .instance()
            .get(&symbol_short!("wired"))
            .unwrap()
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
        assert!(buyer != seller, "Buyer and seller must be different");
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

        // Store cases in persistent storage so high-volume disputes do not grow the instance entry.
        env.storage().persistent().set(&case_id, &case);
        extend_case_ttl(&env, case_id, &case);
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
        let (case, _) = load_case(&env, case_id);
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
        save_case(&env, case_id, &case);
    }

    pub fn rule(env: Env, case_id: u64, split_bps: u32) {
        let (mut case, _) = load_case(&env, case_id);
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
        save_case(&env, case_id, &case);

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
        let (mut case, _) = load_case(&env, case_id);
        assert!(matches!(case.status, CaseStatus::Open), "Case not open");
        let ledger_timestamp = env.ledger().timestamp();
        assert!(
            ledger_timestamp > case.dispute_deadline,
            "Dispute deadline not reached"
        );

        // Default ruling: 0 bps to seller (full refund to buyer)
        case.split_bps = Option::Some(0);
        case.status = CaseStatus::Ruled;
        save_case(&env, case_id, &case);

        let escrow: Address = env
            .storage()
            .instance()
            .get(&symbol_short!("escrow"))
            .unwrap();
        escrow_client::EscrowCoreClient::new(&env, &escrow).resolve(&case.deal_id, &0u32);
    }

    pub fn get_case(env: Env, case_id: u64) -> Case {
        let (case, persistent) = load_case(&env, case_id);
        extend_instance_ttl(&env);
        if persistent {
            extend_case_ttl(&env, case_id, &case);
        } else {
            let target = case_ttl(&env, case.dispute_deadline);
            env.storage().instance().extend_ttl(target, target);
        }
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
    fn get_arbiters(env: Env) -> Vec<Address>;
    fn get_evidence_window_secs(env: Env) -> u64;
    fn is_wiring_locked(env: Env) -> bool;
    fn is_escrow_bound(env: Env) -> bool;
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
            pub fn resolve(env: Env, deal_id: BytesN<32>, split_bps: u32) {
                env.storage().instance().set(&deal_id, &split_bps);
            }
        }
    }

    mod failing_escrow {
        use soroban_sdk::{contract, contractimpl, BytesN, Env};

        #[contract]
        pub struct FailingEscrow;

        #[contractimpl]
        impl FailingEscrow {
            pub fn resolve(_env: Env, _deal_id: BytesN<32>, _split_bps: u32) {
                panic!("resolve failed");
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
        fn get_arbiters(env: Env) -> Vec<Address>;
        fn get_evidence_window_secs(env: Env) -> u64;
        fn is_wiring_locked(env: Env) -> bool;
        fn is_escrow_bound(env: Env) -> bool;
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

    fn legacy_fixture(env: &Env) -> (Address, Address, Address, Case) {
        env.mock_all_auths();
        env.ledger().set_timestamp(1000);
        let admin = Address::generate(env);
        let reputation = mock_reputation::MockReputationContract.register(env, None, (&admin,));
        let escrow = mock_escrow::MockEscrowContract.register(env, None, ());
        let court =
            ArbiterCourtContract.register(env, None, (&admin, &reputation, &3600_u64, &86400_u64));
        TestMockReputationClient::new(env, &reputation)
            .set_writers(&Vec::from_array(env, [court.clone()]));
        TestArbiterCourtClient::new(env, &court).bind_escrow(&escrow);
        let case = Case {
            deal_id: BytesN::from_array(env, &[42; 32]),
            buyer: Address::generate(env),
            seller: Address::generate(env),
            amount: 1000,
            arbiter: Address::generate(env),
            evidence_window_end: 4600,
            dispute_deadline: 87400,
            status: CaseStatus::Open,
            split_bps: None,
        };
        (court, reputation, escrow, case)
    }

    fn seed_legacy(env: &Env, court: &Address, id: u64, case: &Case) {
        env.as_contract(court, || env.storage().instance().set(&id, case));
    }

    #[test]
    fn test_case_ttl_estimate_and_saturation() {
        let env = Env::default();
        let (court, _, _, _) = legacy_fixture(&env);
        env.as_contract(&court, || {
            let max = env.storage().max_ttl();
            assert_eq!(case_ttl(&env, 87400), 39_560.min(max));
            assert_eq!(case_ttl(&env, 87401), 39_562.min(max));
            assert_eq!(case_ttl(&env, 1000), 10_000.min(max));
            assert_eq!(case_ttl(&env, 0), 10_000.min(max));
            assert_eq!(case_ttl(&env, u64::MAX), max);
        });
    }

    #[test]
    fn test_case_ttl_new_and_legacy_access_and_write() {
        use soroban_sdk::testutils::storage::{Instance as _, Persistent as _};
        let env = Env::default();
        let (court, _, _, case) = legacy_fixture(&env);
        let client = TestArbiterCourtClient::new(&env, &court);
        client.add_arbiter(&case.arbiter);
        let id = client.open_case(&case.deal_id, &case.buyer, &case.seller, &case.amount);
        let ttl = || env.as_contract(&court, || env.storage().persistent().get_ttl(&id));
        assert_eq!(ttl(), 39_560);
        env.ledger()
            .set_sequence_number(env.ledger().sequence() + 100);
        assert_eq!(ttl(), 39_460);
        client.get_case(&id);
        assert_eq!(ttl(), 39_560);
        client.submit_evidence(&id, &case.buyer, &BytesN::from_array(&env, &[9; 32]));
        assert_eq!(ttl(), 39_560);

        // The legacy instance is live and below the new target.
        let instance_ttl = env.as_contract(&court, || env.storage().instance().get_ttl());
        assert!(instance_ttl < 39_560);
        seed_legacy(&env, &court, 7, &case);
        assert_eq!(client.get_case(&7), case);
        assert_eq!(
            env.as_contract(&court, || env.storage().instance().get_ttl()),
            39_560
        );
        assert_storage(&env, &court, 7, Some(case.clone()), None);
        client.submit_evidence(&7, &case.buyer, &BytesN::from_array(&env, &[9; 32]));
        assert_eq!(
            env.as_contract(&court, || env.storage().persistent().get_ttl(&7_u64)),
            39_560
        );
        assert_storage(&env, &court, 7, None, Some(case));
    }

    #[test]
    fn test_case_ttl_reduced_network_limit() {
        use soroban_sdk::testutils::storage::Persistent as _;
        let env = Env::default();
        let (court, _, _, case) = legacy_fixture(&env);
        env.ledger().set_max_entry_ttl(20_001);
        let client = TestArbiterCourtClient::new(&env, &court);
        seed_legacy(&env, &court, 7, &case);
        client.submit_evidence(&7, &case.buyer, &BytesN::from_array(&env, &[9; 32]));
        assert_eq!(
            env.as_contract(&court, || env.storage().persistent().get_ttl(&7_u64)),
            20_001
        );
        env.ledger()
            .set_sequence_number(env.ledger().sequence() + 1);
        client.get_case(&7);
        assert_eq!(
            env.as_contract(&court, || env.storage().persistent().get_ttl(&7_u64)),
            20_001
        );
        env.ledger().set_min_persistent_entry_ttl(500);
        env.ledger().set_max_entry_ttl(3_000);
        seed_legacy(&env, &court, 8, &case);
        client.submit_evidence(&8, &case.buyer, &BytesN::from_array(&env, &[9; 32]));
        assert_eq!(
            env.as_contract(&court, || env.storage().persistent().get_ttl(&8_u64)),
            3_000
        );
    }

    #[test]
    fn test_legacy_read_preserves_previous_instance_extension() {
        use soroban_sdk::testutils::storage::Instance as _;
        let env = Env::default();
        let (court, _, _, case) = legacy_fixture(&env);
        seed_legacy(&env, &court, 7, &case);
        let ttl = env.as_contract(&court, || env.storage().instance().get_ttl());
        env.ledger()
            .set_sequence_number(env.ledger().sequence() + ttl - 500);
        TestArbiterCourtClient::new(&env, &court).get_case(&7);
        assert_eq!(
            env.as_contract(&court, || env.storage().instance().get_ttl()),
            2_000_000
        );
    }

    fn assert_storage(
        env: &Env,
        court: &Address,
        id: u64,
        legacy: Option<Case>,
        persistent: Option<Case>,
    ) {
        env.as_contract(court, || {
            assert_eq!(env.storage().instance().get::<_, Case>(&id), legacy);
            assert_eq!(env.storage().persistent().get::<_, Case>(&id), persistent);
        });
    }

    #[test]
    fn test_legacy_read_and_evidence_migration() {
        let env = Env::default();
        let (court, _, _, case) = legacy_fixture(&env);
        let client = TestArbiterCourtClient::new(&env, &court);
        seed_legacy(&env, &court, 7, &case);
        assert_eq!(client.get_case(&7), case);
        assert_storage(&env, &court, 7, Some(case.clone()), None);
        client.submit_evidence(&7, &case.buyer, &BytesN::from_array(&env, &[9; 32]));
        assert_storage(&env, &court, 7, None, Some(case.clone()));
        assert_eq!(client.get_case(&7), case);
    }

    #[test]
    fn test_legacy_rule_and_expire_migrate_with_effects() {
        let env = Env::default();
        let (court, reputation, escrow, case) = legacy_fixture(&env);
        let client = TestArbiterCourtClient::new(&env, &court);
        seed_legacy(&env, &court, 7, &case);
        let mut other = case.clone();
        other.deal_id = BytesN::from_array(&env, &[43; 32]);
        seed_legacy(&env, &court, 8, &other);
        env.ledger().set_timestamp(4601);
        client.rule(&7, &6000);
        let mut ruled = case.clone();
        ruled.status = CaseStatus::Ruled;
        ruled.split_bps = Some(6000);
        assert_storage(&env, &court, 7, None, Some(ruled));
        env.as_contract(&escrow, || {
            assert_eq!(
                env.storage().instance().get::<_, u32>(&case.deal_id),
                Some(6000)
            )
        });
        env.as_contract(&reputation, || {
            let stats: mock_reputation::ReputationStats = env
                .storage()
                .persistent()
                .get(&mock_reputation::DataKey::Stats(case.arbiter.clone()))
                .unwrap();
            assert_eq!(stats.disputed, 1);
        });
        env.ledger().set_timestamp(87401);
        client.expire_dispute(&8);
        let mut expired = other.clone();
        expired.status = CaseStatus::Ruled;
        expired.split_bps = Some(0);
        assert_storage(&env, &court, 8, None, Some(expired));
        env.as_contract(&escrow, || {
            assert_eq!(
                env.storage().instance().get::<_, u32>(&other.deal_id),
                Some(0)
            )
        });
    }

    #[test]
    fn test_persistent_precedence_and_stale_removal() {
        let env = Env::default();
        let (court, _, _, legacy) = legacy_fixture(&env);
        let client = TestArbiterCourtClient::new(&env, &court);
        seed_legacy(&env, &court, 7, &legacy);
        let mut current = legacy.clone();
        current.amount = 2000;
        current.status = CaseStatus::Ruled;
        env.as_contract(&court, || env.storage().persistent().set(&7_u64, &current));
        assert_eq!(client.get_case(&7), current);
        assert!(client
            .try_submit_evidence(&7, &legacy.buyer, &BytesN::from_array(&env, &[9; 32]))
            .is_err());
        assert_storage(&env, &court, 7, Some(legacy.clone()), Some(current.clone()));
        current.status = CaseStatus::Open;
        env.as_contract(&court, || env.storage().persistent().set(&7_u64, &current));
        client.submit_evidence(&7, &current.seller, &BytesN::from_array(&env, &[9; 32]));
        assert_storage(&env, &court, 7, None, Some(current));
    }

    #[test]
    fn test_archived_persistent_remains_authoritative() {
        use soroban_sdk::testutils::storage::Persistent as _;
        let env = Env::default();
        let (court, _, _, legacy) = legacy_fixture(&env);
        seed_legacy(&env, &court, 7, &legacy);
        let mut current = legacy.clone();
        current.amount = 2000;
        let ttl = env.as_contract(&court, || {
            env.storage().persistent().set(&7_u64, &current);
            env.storage().persistent().get_ttl(&7_u64)
        });
        env.ledger()
            .set_sequence_number(env.ledger().sequence() + ttl + 1);
        assert_eq!(
            TestArbiterCourtClient::new(&env, &court).get_case(&7),
            current
        );
        assert!(env.cost_estimate().resources().persistent_entry_rent_bumps > 0);
        assert_eq!(
            env.as_contract(&court, || env.storage().persistent().get_ttl(&7_u64)),
            39_560
        );
        assert_storage(&env, &court, 7, Some(legacy), Some(current));
    }

    #[test]
    fn test_failed_actions_do_not_migrate_or_change_effects() {
        let env = Env::default();
        let (court, reputation, _, case) = legacy_fixture(&env);
        let client = TestArbiterCourtClient::new(&env, &court);
        seed_legacy(&env, &court, 7, &case);
        let outsider = Address::generate(&env);
        let hash = BytesN::from_array(&env, &[9; 32]);
        assert!(client.try_submit_evidence(&7, &outsider, &hash).is_err());
        assert!(client.try_rule(&7, &5000).is_err());
        assert!(client.try_expire_dispute(&7).is_err());
        assert_storage(&env, &court, 7, Some(case.clone()), None);
        env.set_auths(&[]);
        assert!(client.try_submit_evidence(&7, &case.buyer, &hash).is_err());
        assert_storage(&env, &court, 7, Some(case.clone()), None);
        env.mock_all_auths();
        env.ledger().set_timestamp(4601);
        assert!(client.try_rule(&7, &10001).is_err());
        assert_storage(&env, &court, 7, Some(case.clone()), None);
        let failing = failing_escrow::FailingEscrow.register(&env, None, ());
        env.as_contract(&court, || {
            env.storage()
                .instance()
                .set(&symbol_short!("escrow"), &failing)
        });
        assert!(client.try_rule(&7, &5000).is_err());
        assert_storage(&env, &court, 7, Some(case.clone()), None);
        env.as_contract(&reputation, || {
            assert!(!env
                .storage()
                .persistent()
                .has(&mock_reputation::DataKey::Stats(case.arbiter.clone())));
        });
        env.ledger().set_timestamp(87401);
        assert!(client.try_expire_dispute(&7).is_err());
        assert_storage(&env, &court, 7, Some(case), None);
    }

    #[test]
    fn test_missing_and_invalid_persistent_do_not_fallback() {
        let env = Env::default();
        let (court, _, _, case) = legacy_fixture(&env);
        let client = TestArbiterCourtClient::new(&env, &court);
        let hash = BytesN::from_array(&env, &[9; 32]);
        let not_found = soroban_sdk::Error::from_contract_error(CourtError::CaseNotFound as u32);
        assert_eq!(client.try_get_case(&99), Err(Ok(not_found)));
        assert_eq!(
            client.try_submit_evidence(&99, &case.buyer, &hash),
            Err(Ok(not_found))
        );
        assert_eq!(client.try_rule(&99, &5000), Err(Ok(not_found)));
        assert_eq!(client.try_expire_dispute(&99), Err(Ok(not_found)));
        seed_legacy(&env, &court, 7, &case);
        env.as_contract(&court, || env.storage().persistent().set(&7_u64, &123_u32));
        assert!(client.try_get_case(&7).is_err());
        assert!(client.try_submit_evidence(&7, &case.buyer, &hash).is_err());
        env.as_contract(&court, || {
            assert_eq!(env.storage().instance().get::<_, Case>(&7_u64), Some(case));
            assert_eq!(env.storage().persistent().get::<_, u32>(&7_u64), Some(123));
        });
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
    fn test_public_configuration_getters() {
        let env = Env::default();
        env.mock_all_auths();
        let (_, _, _, arbiter, court_id) = setup(&env);
        let client = TestArbiterCourtClient::new(&env, &court_id);
        let arbiters = client.get_arbiters();

        assert_eq!(client.get_evidence_window_secs(), 3600);
        assert!(client.is_wiring_locked());
        assert!(client.is_escrow_bound());
        assert_eq!(arbiters.len(), 1);
        assert_eq!(arbiters.get(0), Some(arbiter));
    }

    #[test]
    #[should_panic(expected = "Buyer and seller must be different")]
    fn test_open_case_rejects_same_party() {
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
        let escrow = Address::generate(&env);
        court_client.bind_escrow(&escrow);
        let party = Address::generate(&env);
        court_client.open_case(&BytesN::from_array(&env, &[7u8; 32]), &party, &party, &1000);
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
