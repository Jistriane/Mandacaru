#![no_std]
use soroban_sdk::{
    contract, contractclient, contractimpl, contracttype, symbol_short, Address, Env, String, Vec,
};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AdminConfig {
    pub signers: Vec<Address>,
    pub threshold: u32,
}

#[contract]
pub struct ReceiptTokenContract;

#[contractimpl]
impl ReceiptTokenContract {
    pub fn __constructor(env: Env, admin: Address, name: String, symbol: String, decimals: u32) {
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
        env.storage().instance().set(&symbol_short!("name"), &name);
        env.storage()
            .instance()
            .set(&symbol_short!("symbol"), &symbol);
        env.storage()
            .instance()
            .set(&symbol_short!("decimals"), &decimals);
        env.storage()
            .instance()
            .set(&symbol_short!("tsupply"), &0_i128);
        env.storage()
            .instance()
            .set(&symbol_short!("mlocked"), &false);
        env.storage().instance().extend_ttl(1000, 2_000_000);
    }

    // Kept for backward compatibility but does nothing
    pub fn initialize(_env: Env, _admin: Address, _name: String, _symbol: String, _decimals: u32) {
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

    pub fn set_minter(env: Env, minter: Address) {
        Self::check_admin_auth(&env);
        let locked: bool = env
            .storage()
            .instance()
            .get(&symbol_short!("mlocked"))
            .unwrap_or(false);
        assert!(!locked, "Minter locked");
        env.storage()
            .instance()
            .set(&symbol_short!("minter"), &minter);
    }

    pub fn lock_minter(env: Env) {
        Self::check_admin_auth(&env);
        env.storage()
            .instance()
            .set(&symbol_short!("mlocked"), &true);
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

    fn balance_key(addr: &Address) -> (soroban_sdk::Symbol, Address) {
        (symbol_short!("bal"), addr.clone())
    }

    fn allowance_key(from: &Address, spender: &Address) -> (Address, Address) {
        (from.clone(), spender.clone())
    }

    pub fn mint(env: Env, to: Address, amount: i128) {
        let minter: Address = env
            .storage()
            .instance()
            .get(&symbol_short!("minter"))
            .unwrap();
        minter.require_auth();
        assert!(amount > 0, "Amount must be positive");

        let bkey = Self::balance_key(&to);
        let mut balance: i128 = env.storage().persistent().get(&bkey).unwrap_or(0);
        balance += amount;
        env.storage().persistent().set(&bkey, &balance);
        env.storage().persistent().extend_ttl(&bkey, 5000, 10000);

        let mut total: i128 = env
            .storage()
            .instance()
            .get(&symbol_short!("tsupply"))
            .unwrap();
        total += amount;
        env.storage()
            .instance()
            .set(&symbol_short!("tsupply"), &total);
    }

    pub fn burn(env: Env, from: Address, amount: i128) {
        let minter: Address = env
            .storage()
            .instance()
            .get(&symbol_short!("minter"))
            .unwrap();
        minter.require_auth();
        assert!(amount > 0, "Amount must be positive");

        let bkey = Self::balance_key(&from);
        let mut balance: i128 = env.storage().persistent().get(&bkey).unwrap_or(0);
        assert!(balance >= amount, "Insufficient balance");
        balance -= amount;
        env.storage().persistent().set(&bkey, &balance);
        env.storage().persistent().extend_ttl(&bkey, 5000, 10000);

        let mut total: i128 = env
            .storage()
            .instance()
            .get(&symbol_short!("tsupply"))
            .unwrap();
        total -= amount;
        env.storage()
            .instance()
            .set(&symbol_short!("tsupply"), &total);
    }

    /// Soulbound: recibos são intransferíveis. Entrypoint mantido só para dar erro explícito.
    pub fn transfer(_env: Env, _from: Address, _to: Address, _amount: i128) {
        panic!("Soulbound: transfers disabled");
    }

    pub fn balance(env: Env, id: Address) -> i128 {
        let bkey = Self::balance_key(&id);
        env.storage().persistent().get(&bkey).unwrap_or(0)
    }

    pub fn allowance(env: Env, from: Address, spender: Address) -> i128 {
        let akey = Self::allowance_key(&from, &spender);
        env.storage().persistent().get(&akey).unwrap_or(0)
    }

    pub fn approve(env: Env, from: Address, spender: Address, amount: i128) {
        from.require_auth();
        assert!(amount >= 0, "Amount must be non-negative");
        let akey = Self::allowance_key(&from, &spender);
        env.storage().persistent().set(&akey, &amount);
        env.storage().persistent().extend_ttl(&akey, 5000, 10000);
    }

    /// Transfer tokens from one account to another using allowance (SEP-41)
    /// Soulbound: recibos são intransferíveis. Entrypoint mantido só para dar erro explícito.
    pub fn transfer_from(
        _env: Env,
        _spender: Address,
        _from: Address,
        _to: Address,
        _amount: i128,
    ) {
        panic!("Soulbound: transfers disabled");
    }

    /// Burn tokens from an account using allowance (SEP-41)
    /// Queima saldo de `from` usando allowance. Não move recibos entre holders, então é compatível com soulbound.
    pub fn burn_from(env: Env, spender: Address, from: Address, amount: i128) {
        spender.require_auth();
        assert!(amount > 0, "Amount must be positive");

        let akey = Self::allowance_key(&from, &spender);
        let mut allowance: i128 = env.storage().persistent().get(&akey).unwrap_or(0);
        assert!(allowance >= amount, "Insufficient allowance");
        allowance -= amount;
        env.storage().persistent().set(&akey, &allowance);
        env.storage().persistent().extend_ttl(&akey, 5000, 10000);

        let bkey = Self::balance_key(&from);
        let mut balance: i128 = env.storage().persistent().get(&bkey).unwrap_or(0);
        assert!(balance >= amount, "Insufficient balance");
        balance -= amount;
        env.storage().persistent().set(&bkey, &balance);
        env.storage().persistent().extend_ttl(&bkey, 5000, 10000);

        let mut total: i128 = env
            .storage()
            .instance()
            .get(&symbol_short!("tsupply"))
            .unwrap();
        total -= amount;
        env.storage()
            .instance()
            .set(&symbol_short!("tsupply"), &total);
    }

    pub fn total_supply(env: Env) -> i128 {
        env.storage()
            .instance()
            .get(&symbol_short!("tsupply"))
            .unwrap()
    }

    pub fn name(env: Env) -> String {
        env.storage()
            .instance()
            .get(&symbol_short!("name"))
            .unwrap()
    }

    pub fn symbol(env: Env) -> String {
        env.storage()
            .instance()
            .get(&symbol_short!("symbol"))
            .unwrap()
    }

    pub fn decimals(env: Env) -> u32 {
        env.storage()
            .instance()
            .get(&symbol_short!("decimals"))
            .unwrap()
    }

    pub fn version() -> u32 {
        1
    }
}

// Public client trait for integration tests
#[contractclient(name = "ReceiptTokenClient")]
pub trait ReceiptTokenClientTrait {
    fn __constructor(env: Env, admin: &Address, name: &String, symbol: &String, decimals: &u32);
    fn initialize(env: Env, admin: &Address, name: &String, symbol: &String, decimals: &u32);
    fn set_minter(env: Env, minter: &Address);
    fn lock_minter(env: Env);
    fn set_admin_config(env: Env, signers: &Vec<Address>, threshold: &u32);
    fn mint(env: Env, to: &Address, amount: &i128);
    fn burn(env: Env, from: &Address, amount: &i128);
    fn transfer(env: Env, from: &Address, to: &Address, amount: &i128);
    fn transfer_from(env: Env, spender: &Address, from: &Address, to: &Address, amount: &i128);
    fn burn_from(env: Env, spender: &Address, from: &Address, amount: &i128);
    fn balance(env: Env, id: &Address) -> i128;
    fn allowance(env: Env, from: &Address, spender: &Address) -> i128;
    fn approve(env: Env, from: &Address, spender: &Address, amount: &i128);
    fn total_supply(env: Env) -> i128;
    fn name(env: Env) -> String;
    fn symbol(env: Env) -> String;
    fn decimals(env: Env) -> u32;
    fn version(env: Env) -> u32;
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{testutils::Address as _, testutils::Register as _, Address, Env, String};

    #[test]
    #[should_panic(expected = "Minter locked")]
    fn test_minter_lock_prevents_change() {
        let env = Env::default();
        env.mock_all_auths();
        let admin = Address::generate(&env);
        let old_minter = Address::generate(&env);
        let new_minter = Address::generate(&env);
        let name = String::from_str(&env, "Receipt");
        let symbol = String::from_str(&env, "RCT");
        let token_id = ReceiptTokenContract.register(&env, None, (&admin, &name, &symbol, &18_u32));
        let client = ReceiptTokenClient::new(&env, &token_id);
        client.set_minter(&old_minter);
        client.lock_minter();
        client.set_minter(&new_minter);
    }

    #[test]
    fn test_mint_burn_balance() {
        let env = Env::default();
        env.mock_all_auths();

        let admin = Address::generate(&env);
        let minter = Address::generate(&env);
        let user = Address::generate(&env);
        let name = String::from_str(&env, "Receipt");
        let symbol = String::from_str(&env, "RCT");
        let decimals = 18_u32;

        let token_id =
            ReceiptTokenContract.register(&env, None, (&admin, &name, &symbol, &decimals));
        let client = ReceiptTokenClient::new(&env, &token_id);
        client.set_minter(&minter);
        client.mint(&user, &1000);

        assert_eq!(client.balance(&user), 1000);
        assert_eq!(client.total_supply(), 1000);

        client.burn(&user, &300);

        assert_eq!(client.balance(&user), 700);
        assert_eq!(client.total_supply(), 700);
    }

    #[test]
    #[should_panic(expected = "Soulbound: transfers disabled")]
    fn test_transfer_disabled_soulbound() {
        let env = Env::default();
        env.mock_all_auths();

        let admin = Address::generate(&env);
        let minter = Address::generate(&env);
        let user1 = Address::generate(&env);
        let user2 = Address::generate(&env);
        let name = String::from_str(&env, "Receipt");
        let symbol = String::from_str(&env, "RCT");
        let decimals = 18_u32;

        let token_id =
            ReceiptTokenContract.register(&env, None, (&admin, &name, &symbol, &decimals));
        let client = ReceiptTokenClient::new(&env, &token_id);
        client.set_minter(&minter);
        client.mint(&user1, &1000);

        // Try to transfer as user1 (should fail - transfers disabled)
        client.transfer(&user1, &user2, &100);
    }

    #[test]
    fn test_version() {
        let _env = Env::default();
        assert_eq!(ReceiptTokenContract::version(), 1);
    }

    #[test]
    fn test_burn_from_with_allowance() {
        let env = Env::default();
        env.mock_all_auths();

        let admin = Address::generate(&env);
        let minter = Address::generate(&env);
        let spender = Address::generate(&env);
        let user1 = Address::generate(&env);
        let name = String::from_str(&env, "Receipt");
        let symbol = String::from_str(&env, "RCT");
        let decimals = 18_u32;

        let token_id =
            ReceiptTokenContract.register(&env, None, (&admin, &name, &symbol, &decimals));
        let client = ReceiptTokenClient::new(&env, &token_id);
        client.set_minter(&minter);
        client.mint(&user1, &1000);
        client.approve(&user1, &spender, &500);

        // Queima é permitida (destruição, não transferência de titularidade)
        client.burn_from(&spender, &user1, &200);

        assert_eq!(client.balance(&user1), 800);
        assert_eq!(client.total_supply(), 800);
        assert_eq!(client.allowance(&user1, &spender), 300);
    }

    #[test]
    #[should_panic(expected = "Soulbound: transfers disabled")]
    fn test_transfer_from_always_blocked() {
        let env = Env::default();
        env.mock_all_auths();

        let admin = Address::generate(&env);
        let minter = Address::generate(&env);
        let spender = Address::generate(&env);
        let user1 = Address::generate(&env);
        let user2 = Address::generate(&env);
        let name = String::from_str(&env, "Receipt");
        let symbol = String::from_str(&env, "RCT");
        let decimals = 18_u32;

        let token_id =
            ReceiptTokenContract.register(&env, None, (&admin, &name, &symbol, &decimals));
        let client = ReceiptTokenClient::new(&env, &token_id);
        client.set_minter(&minter);
        client.mint(&user1, &1000);
        client.approve(&user1, &spender, &500);

        client.transfer_from(&spender, &user1, &user2, &300);
    }

    #[test]
    #[should_panic(expected = "Insufficient allowance")]
    fn test_burn_from_insufficient_allowance() {
        let env = Env::default();
        env.mock_all_auths();

        let admin = Address::generate(&env);
        let minter = Address::generate(&env);
        let spender = Address::generate(&env);
        let user1 = Address::generate(&env);
        let name = String::from_str(&env, "Receipt");
        let symbol = String::from_str(&env, "RCT");
        let decimals = 18_u32;

        let token_id =
            ReceiptTokenContract.register(&env, None, (&admin, &name, &symbol, &decimals));
        let client = ReceiptTokenClient::new(&env, &token_id);
        client.set_minter(&minter);
        client.mint(&user1, &1000);
        client.approve(&user1, &spender, &100);

        client.burn_from(&spender, &user1, &200);
    }

    #[test]
    #[should_panic(expected = "Soulbound: transfers disabled")]
    fn test_transfer_from_disabled() {
        let env = Env::default();
        env.mock_all_auths();

        let admin = Address::generate(&env);
        let minter = Address::generate(&env);
        let spender = Address::generate(&env);
        let user1 = Address::generate(&env);
        let user2 = Address::generate(&env);
        let name = String::from_str(&env, "Receipt");
        let symbol = String::from_str(&env, "RCT");
        let decimals = 18_u32;

        let token_id =
            ReceiptTokenContract.register(&env, None, (&admin, &name, &symbol, &decimals));
        let client = ReceiptTokenClient::new(&env, &token_id);
        client.set_minter(&minter);

        client.mint(&user1, &1000);
        client.approve(&user1, &spender, &500);

        // Soulbound: transfer_from sempre bloqueado
        client.transfer_from(&spender, &user1, &user2, &100);
    }
}
