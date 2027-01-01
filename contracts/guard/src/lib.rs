#![no_std]
//! Runs one call to any contract and reverts the whole transaction when the
//! user ends up worse off than the limits they signed.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token::TokenClient,
    Address, Env, Symbol, Val, Vec,
};

/// Each entry costs cross-contract reads, so the list stays small.
pub const MAX_RULES: u32 = 8;

/// The most of `token` that may leave the user's balance.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Cap {
    pub token: Address,
    pub max: i128,
}

/// The least of `asset` that must arrive in the user's balance.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Floor {
    pub asset: Address,
    pub min: i128,
}

#[contracterror]
#[derive(Copy, Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
#[repr(u32)]
pub enum GuardError {
    SpendLimitExceeded = 1,
    ReceivedTooLittle = 2,
    AllowanceLeftBehind = 3,
    Expired = 4,
    InvalidRules = 5,
}

#[contractevent]
#[derive(Clone, Debug, PartialEq)]
pub struct Executed {
    #[topic]
    pub user: Address,
    #[topic]
    pub target: Address,
    pub function: Symbol,
}

#[contract]
pub struct Guard;

#[contractimpl]
impl Guard {
    /// Calls `target.function(args)` for `user`.
    ///
    /// The user's signature covers every argument here, limits included, so
    /// nobody can submit the same authorization with looser limits.
    #[allow(clippy::too_many_arguments)]
    pub fn execute(
        env: Env,
        user: Address,
        target: Address,
        function: Symbol,
        args: Vec<Val>,
        caps: Vec<Cap>,
        floors: Vec<Floor>,
        deadline: u64,
    ) -> Result<Val, GuardError> {
        user.require_auth();

        if env.ledger().timestamp() > deadline {
            return Err(GuardError::Expired);
        }
        let valid = !caps.is_empty()
            && caps.len() <= MAX_RULES
            && floors.len() <= MAX_RULES
            && caps.iter().all(|c| c.max >= 0)
            && floors.iter().all(|f| f.min > 0);
        if !valid {
            return Err(GuardError::InvalidRules);
        }

        let mut before_caps: Vec<(i128, i128)> = Vec::new(&env);
        for cap in caps.iter() {
            let token = TokenClient::new(&env, &cap.token);
            before_caps.push_back((token.balance(&user), token.allowance(&user, &target)));
        }
        let mut before_floors: Vec<i128> = Vec::new(&env);
        for floor in floors.iter() {
            before_floors.push_back(TokenClient::new(&env, &floor.asset).balance(&user));
        }

        let result: Val = env.invoke_contract(&target, &function, args);

        for (cap, (balance, allowance)) in caps.iter().zip(before_caps.iter()) {
            let token = TokenClient::new(&env, &cap.token);
            if balance - token.balance(&user) > cap.max {
                return Err(GuardError::SpendLimitExceeded);
            }
            if token.allowance(&user, &target) > allowance {
                return Err(GuardError::AllowanceLeftBehind);
            }
        }
        for (floor, balance) in floors.iter().zip(before_floors.iter()) {
            if TokenClient::new(&env, &floor.asset).balance(&user) - balance < floor.min {
                return Err(GuardError::ReceivedTooLittle);
            }
        }

        Executed { user, target, function }.publish(&env);
        Ok(result)
    }
}

#[cfg(test)]
mod test;
