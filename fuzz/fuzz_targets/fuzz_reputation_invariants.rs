// Fuzz target for reputation invariants
#![no_main]

use arbitrary::Arbitrary;
use libfuzzer_sys::fuzz_target;
use reputation::ReputationClient;
use reputation::ReputationContract;
use soroban_sdk::{
    testutils::{Address as _, Register as _},
    Address, Env,
};
use std::vec::Vec as StdVec;

#[derive(Arbitrary, Debug)]
enum RepOperation {
    Record { kind: u32 },
    AddWriter,
}

fuzz_target!(|ops: StdVec<RepOperation>| {
    let env = Env::default();
    env.mock_all_auths();

    let admin = Address::generate(&env);

    let rep_id = env.register(ReputationContract, ());
    let rep_client = ReputationClient::new(&env, &rep_id);
    rep_client.initialize(&admin);

    let writer = Address::generate(&env);
    let subject = Address::generate(&env);
    rep_client.add_writer(&writer);

    let mut completed = 0u32;
    let mut disputed = 0u32;
    let mut won = 0u32;
    let mut lost = 0u32;

    for op in ops {
        match op {
            RepOperation::Record { kind } => {
                let kind = kind % 4;
                rep_client.record(&writer, &subject, &kind);
                match kind {
                    0 => completed += 1,
                    1 => disputed += 1,
                    2 => won += 1,
                    3 => lost += 1,
                    _ => {}
                }
            }
            RepOperation::AddWriter => {
                let new_writer = Address::generate(&env);
                rep_client.add_writer(&new_writer);
            }
        }

        let (c, d, w, l) = rep_client.get(&subject);
        assert_eq!(c, completed);
        assert_eq!(d, disputed);
        assert_eq!(w, won);
        assert_eq!(l, lost);
    }
});
