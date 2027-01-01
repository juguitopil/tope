#![no_std]
//! Demo target: forwards a donation to a fixed beneficiary.
use soroban_sdk::{contract, contractimpl, contracttype, token::TokenClient, Address, Env};

#[contracttype]
enum Key {
    Token,
    Beneficiary,
    Total,
}

#[contract]
pub struct Donation;

#[contractimpl]
impl Donation {
    pub fn __constructor(env: Env, token: Address, beneficiary: Address) {
        let store = env.storage().instance();
        store.set(&Key::Token, &token);
        store.set(&Key::Beneficiary, &beneficiary);
    }

    /// Sends `amount` from the donor to the beneficiary and returns the new total.
    pub fn donate(env: Env, donor: Address, amount: i128) -> i128 {
        donor.require_auth();
        assert!(amount > 0, "amount must be positive");
        let store = env.storage().instance();
        let token: Address = store.get(&Key::Token).unwrap();
        let beneficiary: Address = store.get(&Key::Beneficiary).unwrap();
        TokenClient::new(&env, &token).transfer(&donor, &beneficiary, &amount);
        let total = Self::total(env.clone()) + amount;
        store.set(&Key::Total, &total);
        total
    }

    /// Everything donated so far.
    pub fn total(env: Env) -> i128 {
        env.storage().instance().get(&Key::Total).unwrap_or(0)
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{testutils::Address as _, token::StellarAssetClient};

    #[test]
    fn donation_reaches_the_beneficiary() {
        let env = Env::default();
        env.mock_all_auths();
        let (donor, ngo) = (Address::generate(&env), Address::generate(&env));
        let token = env.register_stellar_asset_contract_v2(ngo.clone()).address();
        StellarAssetClient::new(&env, &token).mint(&donor, &100);
        let shelter = Address::generate(&env);
        let c = DonationClient::new(&env, &env.register(Donation, (&token, &shelter)));
        assert_eq!(c.donate(&donor, &5), 5);
        assert_eq!(c.donate(&donor, &7), 12);
        assert_eq!(TokenClient::new(&env, &token).balance(&shelter), 12);
        assert!(c.try_donate(&donor, &0).is_err());
    }
}
