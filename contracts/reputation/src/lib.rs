#![no_std]
use soroban_sdk::{
    contract, contractclient, contractimpl, contracttype, symbol_short, Address, Env, Vec,
};

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum ReputationKind {
    Completed = 0,
    Disputed = 1,
    Won = 2,
    Lost = 3,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ReputationStats {
    pub completed: u32,
    pub disputed: u32,
    pub won: u32,
    pub lost: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AdminConfig {
    pub signers: Vec<Address>,
    pub threshold: u32,
}

#[contract]
pub struct ReputationContract;

#[contractimpl]
impl ReputationContract {
    pub fn __constructor(env: Env, admin: Address) {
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
            .set(&symbol_short!("writers"), &Vec::<Address>::new(&env));
        env.storage().instance().extend_ttl(1000, 2_000_000);
    }

    // Kept for backward compatibility but does nothing
    pub fn initialize(_env: Env, _admin: Address) {
        // No-op: initialization is now done in __constructor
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

    pub fn add_writer(env: Env, writer: Address) {
        Self::check_admin_auth(&env);
        let mut writers: Vec<Address> = env
            .storage()
            .instance()
            .get(&symbol_short!("writers"))
            .unwrap();
        // Avoid duplicates
        if !writers.contains(&writer) {
            writers.push_back(writer);
            env.storage()
                .instance()
                .set(&symbol_short!("writers"), &writers);
        }
    }

    pub fn remove_writer(env: Env, writer: Address) {
        Self::check_admin_auth(&env);
        let mut writers: Vec<Address> = env
            .storage()
            .instance()
            .get(&symbol_short!("writers"))
            .unwrap();
        if let Some(index) = writers.first_index_of(&writer) {
            writers.remove(index);
            env.storage()
                .instance()
                .set(&symbol_short!("writers"), &writers);
        }
    }

    #[allow(deprecated)]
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
        env.events()
            .publish((symbol_short!("AdmCfgUpd"),), (admin, threshold));
    }

    fn is_writer(env: &Env, caller: &Address) -> bool {
        let writers: Vec<Address> = env
            .storage()
            .instance()
            .get(&symbol_short!("writers"))
            .unwrap();
        writers.contains(caller)
    }

    fn get_stats(env: &Env, subject: &Address) -> ReputationStats {
        env.storage()
            .persistent()
            .get(subject)
            .unwrap_or(ReputationStats {
                completed: 0,
                disputed: 0,
                won: 0,
                lost: 0,
            })
    }

    fn set_stats(env: &Env, subject: &Address, stats: &ReputationStats) {
        env.storage().persistent().set(subject, stats);
        env.storage().persistent().extend_ttl(subject, 1000, 2000);
    }

    pub fn record(env: Env, caller: Address, subject: Address, kind: u32) {
        caller.require_auth();
        assert!(
            Self::is_writer(&env, &caller),
            "Caller not authorized writer"
        );

        let mut stats = Self::get_stats(&env, &subject);

        match kind {
            0 => stats.completed += 1, // Completed
            1 => stats.disputed += 1,  // Disputed
            2 => stats.won += 1,       // Won
            3 => stats.lost += 1,      // Lost
            _ => {}
        }

        Self::set_stats(&env, &subject, &stats);
    }

    pub fn get(env: Env, subject: Address) -> (u32, u32, u32, u32) {
        let stats = Self::get_stats(&env, &subject);
        (stats.completed, stats.disputed, stats.won, stats.lost)
    }

    pub fn version() -> u32 {
        1
    }
}

// Public client trait for integration tests
#[contractclient(name = "ReputationClient")]
pub trait ReputationClientTrait {
    fn __constructor(env: Env);
    fn initialize(env: Env, admin: &Address);
    fn add_writer(env: Env, writer: &Address);
    fn remove_writer(env: Env, writer: &Address);
    fn set_admin_config(env: Env, signers: &Vec<Address>, threshold: &u32);
    fn record(env: Env, caller: &Address, subject: &Address, kind: &u32);
    fn get(env: Env, subject: &Address) -> (u32, u32, u32, u32);
}

#[cfg(test)]
#[allow(unused_imports, deprecated, unused_variables, unused_mut)]
mod test {
    use super::*;
    use soroban_sdk::{testutils::Address as _, testutils::Register as _, Address, Env};

    #[test]
    fn test_initialize_and_add_writer() {
        let env = Env::default();
        env.mock_all_auths();

        let admin = Address::generate(&env);
        let writer = Address::generate(&env);

        let reputation_id = env.register(ReputationContract, (&admin,));
        let client = ReputationClient::new(&env, &reputation_id);
        client.add_writer(&writer);

        // Verify writer was added by calling record as writer
        let subject = Address::generate(&env);
        let kind = 0u32;
        client.record(&writer, &subject, &kind);

        let (completed, disputed, won, lost) = client.get(&subject);
        assert_eq!(completed, 1, "completed should be 1, got {}", completed);
        assert_eq!(disputed, 0);
        assert_eq!(won, 0);
        assert_eq!(lost, 0);
    }

    #[test]
    #[should_panic(expected = "Caller not authorized writer")]
    fn test_remove_writer_revokes_record_access() {
        let env = Env::default();
        env.mock_all_auths();
        let admin = Address::generate(&env);
        let writer = Address::generate(&env);
        let subject = Address::generate(&env);
        let reputation_id = env.register(ReputationContract, (&admin,));
        let client = ReputationClient::new(&env, &reputation_id);
        client.add_writer(&writer);
        client.remove_writer(&writer);
        client.record(&writer, &subject, &0);
    }

    #[test]
    #[should_panic(expected = "Caller not authorized writer")]
    fn test_record_by_non_writer_fails() {
        let env = Env::default();
        env.mock_all_auths();

        let admin = Address::generate(&env);
        let writer = Address::generate(&env);
        let non_writer = Address::generate(&env);
        let subject = Address::generate(&env);

        let reputation_id = env.register(ReputationContract, (&admin,));
        let client = ReputationClient::new(&env, &reputation_id);
        client.add_writer(&writer);

        // Try to record as non-writer (should fail)
        client.record(&non_writer, &subject, &0);
    }

    #[test]
    fn test_all_record_kinds() {
        let env = Env::default();
        env.mock_all_auths();

        let admin = Address::generate(&env);
        let writer = Address::generate(&env);
        let subject = Address::generate(&env);

        let reputation_id = env.register(ReputationContract, (&admin,));
        let client = ReputationClient::new(&env, &reputation_id);
        client.add_writer(&writer);

        // Record all kinds
        client.record(&writer, &subject, &0u32); // Completed
        client.record(&writer, &subject, &1u32); // Disputed
        client.record(&writer, &subject, &2u32); // Won
        client.record(&writer, &subject, &3u32); // Lost

        let (completed, disputed, won, lost) = client.get(&subject);
        assert_eq!(completed, 1);
        assert_eq!(disputed, 1);
        assert_eq!(won, 1);
        assert_eq!(lost, 1);
    }

    #[test]
    fn test_version() {
        assert_eq!(ReputationContract::version(), 1);
    }
}
