#![no_std]
//! Demo target: sells one ticket per call. `balance` follows the token
//! interface so the guard can check that the ticket really arrived.
use soroban_sdk::{contract, contractimpl, contracttype, token::TokenClient, Address, Env};

#[contracttype]
enum Key {
    Token,
    Organizer,
    Price,
    Left,
    Owned(Address),
}

#[contract]
pub struct Tickets;

#[contractimpl]
impl Tickets {
    pub fn __constructor(env: Env, token: Address, organizer: Address, price: i128, supply: u32) {
        let store = env.storage().instance();
        store.set(&Key::Token, &token);
        store.set(&Key::Organizer, &organizer);
        store.set(&Key::Price, &price);
        store.set(&Key::Left, &supply);
    }

    /// Pays the price and gives the buyer one ticket.
    pub fn buy(env: Env, buyer: Address) -> i128 {
        buyer.require_auth();
        let store = env.storage().instance();
        let left = Self::left(env.clone());
        assert!(left > 0, "sold out");
        let token: Address = store.get(&Key::Token).unwrap();
        let organizer: Address = store.get(&Key::Organizer).unwrap();
        TokenClient::new(&env, &token).transfer(&buyer, &organizer, &Self::price(env.clone()));
        store.set(&Key::Left, &(left - 1));
        let owned = Self::balance(env.clone(), buyer.clone()) + 1;
        env.storage().persistent().set(&Key::Owned(buyer), &owned);
        owned
    }

    pub fn balance(env: Env, id: Address) -> i128 {
        env.storage().persistent().get(&Key::Owned(id)).unwrap_or(0)
    }

    pub fn price(env: Env) -> i128 {
        env.storage().instance().get(&Key::Price).unwrap()
    }

    pub fn left(env: Env) -> u32 {
        env.storage().instance().get(&Key::Left).unwrap()
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{testutils::Address as _, token::StellarAssetClient};

    #[test]
    fn sells_until_the_supply_runs_out() {
        let env = Env::default();
        env.mock_all_auths();
        let (buyer, org) = (Address::generate(&env), Address::generate(&env));
        let issuer = Address::generate(&env);
        let token = env.register_stellar_asset_contract_v2(issuer).address();
        StellarAssetClient::new(&env, &token).mint(&buyer, &100);
        let c = TicketsClient::new(&env, &env.register(Tickets, (&token, &org, 10i128, 2u32)));
        assert_eq!(c.buy(&buyer), 1);
        assert_eq!(c.buy(&buyer), 2);
        assert!(c.try_buy(&buyer).is_err());
        assert_eq!(c.balance(&buyer), 2);
        assert_eq!(TokenClient::new(&env, &token).balance(&org), 20);
    }
}
