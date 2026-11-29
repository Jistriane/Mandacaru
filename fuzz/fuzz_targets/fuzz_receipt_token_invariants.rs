// Fuzz target for receipt_token invariants I2
#![no_main]

use arbitrary::Arbitrary;
use libfuzzer_sys::fuzz_target;
use receipt_token::{ReceiptTokenClient, ReceiptTokenContract};
use soroban_sdk::{
    testutils::{Address as _, Register as _},
    Address, Env, String,
};
use std::vec::Vec as StdVec;

#[derive(Arbitrary, Debug)]
enum ReceiptOperation {
    Mint { amount: u64 },
    Burn { amount: u64 },
    SetMinter,
}

fuzz_target!(|ops: StdVec<ReceiptOperation>| {
    let env = Env::default();
    env.mock_all_auths();

    let admin = Address::generate(&env);
    let name = String::from_str(&env, "Mandacaru Receipt");
    let symbol = String::from_str(&env, "MREC");
    let decimals = 7_u32;

    let receipt_id = env.register(ReceiptTokenContract, ());
    let receipt_client = ReceiptTokenClient::new(&env, &receipt_id);
    receipt_client.initialize(&admin, &name, &symbol, &decimals);

    let minter = Address::generate(&env);
    let to = Address::generate(&env);
    receipt_client.set_minter(&minter);

    let mut total_minted: i128 = 0;
    let mut total_burned: i128 = 0;

    for op in ops {
        match op {
            ReceiptOperation::Mint { amount } => {
                let amount = (amount % 1_000_000_000_000) as i128 + 1;
                receipt_client.mint(&to, &amount);
                total_minted += amount;
            }
            ReceiptOperation::Burn { amount } => {
                let amount = (amount % 1_000_000_000_000) as i128 + 1;
                let balance = receipt_client.balance(&to);
                if balance >= amount {
                    receipt_client.burn(&to, &amount);
                    total_burned += amount;
                }
            }
            ReceiptOperation::SetMinter => {
                let new_minter = Address::generate(&env);
                receipt_client.set_minter(&new_minter);
            }
        }

        // I2: Receipt token supply = sum of funded and unsettled deposits
        // In this isolated test: total_supply == total_minted - total_burned
        let total_supply = receipt_client.total_supply();
        assert_eq!(total_supply, total_minted - total_burned);

        let balance = receipt_client.balance(&to);
        assert_eq!(balance, total_minted - total_burned);
    }
});
