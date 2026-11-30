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

#[contract]
pub struct ReputationContract;

#[contractimpl]
impl ReputationContract {
    pub fn __constructor(_env: Env) {
        // Empty constructor - use initialize() after deployment
    }

    pub fn initialize(env: Env, admin: Address) {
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
            .set(&symbol_short!("writers"), &Vec::<Address>::new(&env));
        env.storage()
            .instance()
            .set(&symbol_short!("wlocked"), &false);
    }

    pub fn add_writer(env: Env, writer: Address) {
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

    fn is_writer(env: &Env, caller: &Address) -> bool {
        let writers: Vec<Address> = env
            .storage()
            .instance()
            .get(&symbol_short!("writers"))
            .unwrap();
        writers.contains(caller)
    }

    // Pack 4 u16 values into u64: completed(16) | disputed(16) | won(16) | lost(16)
    fn pack_stats(completed: u32, disputed: u32, won: u32, lost: u32) -> u64 {
        ((completed as u64) << 48)
            | ((disputed as u64) << 32)
            | ((won as u64) << 16)
            | (lost as u64)
    }

    fn unpack_stats(packed: u64) -> (u32, u32, u32, u32) {
        let completed = (packed >> 48) as u32;
        let disputed = ((packed >> 32) & 0xFFFF) as u32;
        let won = ((packed >> 16) & 0xFFFF) as u32;
        let lost = (packed & 0xFFFF) as u32;
        (completed, disputed, won, lost)
    }

    fn get_stats(env: &Env, subject: &Address) -> (u32, u32, u32, u32) {
        let packed: u64 = env.storage().persistent().get(subject).unwrap_or(0);
        Self::unpack_stats(packed)
    }

    fn set_stats(env: &Env, subject: &Address, completed: u32, disputed: u32, won: u32, lost: u32) {
        let packed = Self::pack_stats(completed, disputed, won, lost);
        env.storage().persistent().set(subject, &packed);
    }

    pub fn record(env: Env, caller: Address, subject: Address, kind: u32) {
        caller.require_auth();
        assert!(
            Self::is_writer(&env, &caller),
            "Caller not authorized writer"
        );

        let (mut completed, mut disputed, mut won, mut lost) = Self::get_stats(&env, &subject);

        match kind {
            0 => completed += 1, // Completed
            1 => disputed += 1,  // Disputed
            2 => won += 1,       // Won
            3 => lost += 1,      // Lost
            _ => {}
        }

        Self::set_stats(&env, &subject, completed, disputed, won, lost);
    }

    pub fn get(env: Env, subject: Address) -> (u32, u32, u32, u32) {
        Self::get_stats(&env, &subject)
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
    fn record(env: Env, caller: &Address, subject: &Address, kind: &u32);
    fn get(env: Env, subject: &Address) -> (u32, u32, u32, u32);
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{testutils::Address as _, Address, Env};

    #[test]
    fn test_initialize_and_add_writer() {
        let env = Env::default();
        env.mock_all_auths();

        let admin = Address::generate(&env);
        let writer = Address::generate(&env);

        let reputation_id = env.register(ReputationContract, ());
        let client = ReputationClient::new(&env, &reputation_id);
        client.initialize(&admin);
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
    fn test_record_by_non_writer_fails() {
        let env = Env::default();
        env.mock_all_auths();

        let admin = Address::generate(&env);
        let writer = Address::generate(&env);
        let non_writer = Address::generate(&env);
        let subject = Address::generate(&env);

        let reputation_id = env.register(ReputationContract, ());
        let client = ReputationClient::new(&env, &reputation_id);
        client.initialize(&admin);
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

        let reputation_id = env.register(ReputationContract, ());
        let client = ReputationClient::new(&env, &reputation_id);
        client.initialize(&admin);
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
