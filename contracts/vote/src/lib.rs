#![no_std]
//! Demo target: one vote per address, no tokens involved.
use soroban_sdk::{contract, contractimpl, contracttype, Address, Env};

#[contracttype]
enum Key {
    Options,
    Votes(u32),
    Voted(Address),
}

#[contract]
pub struct Vote;

#[contractimpl]
impl Vote {
    pub fn __constructor(env: Env, options: u32) {
        env.storage().instance().set(&Key::Options, &options);
    }

    /// Records one vote for `option` (starting at 1) and returns its count.
    pub fn vote(env: Env, voter: Address, option: u32) -> u32 {
        voter.require_auth();
        let options: u32 = env.storage().instance().get(&Key::Options).unwrap();
        assert!(option >= 1 && option <= options, "unknown option");
        let voted = Key::Voted(voter);
        assert!(!env.storage().persistent().has(&voted), "already voted");
        env.storage().persistent().set(&voted, &true);
        let count = Self::votes(env.clone(), option) + 1;
        env.storage().instance().set(&Key::Votes(option), &count);
        count
    }

    pub fn votes(env: Env, option: u32) -> u32 {
        env.storage().instance().get(&Key::Votes(option)).unwrap_or(0)
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::testutils::Address as _;

    #[test]
    fn counts_each_address_once() {
        let env = Env::default();
        env.mock_all_auths();
        let c = VoteClient::new(&env, &env.register(Vote, (2u32,)));
        let (a, b) = (Address::generate(&env), Address::generate(&env));
        assert_eq!(c.vote(&a, &2), 1);
        assert_eq!(c.vote(&b, &2), 2);
        assert!(c.try_vote(&a, &1).is_err());
        assert!(c.try_vote(&Address::generate(&env), &3).is_err());
        assert_eq!((c.votes(&1), c.votes(&2)), (0, 2));
    }
}
