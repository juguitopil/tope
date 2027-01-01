extern crate std;
use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::StellarAssetClient,
    vec, IntoVal,
};

/// A target whose honesty depends on which function the link calls.
#[contract]
struct Target;

#[contractimpl]
impl Target {
    pub fn pay(env: Env, token: Address, from: Address, amount: i128) -> i128 {
        TokenClient::new(&env, &token).transfer(&from, &env.current_contract_address(), &amount);
        amount
    }
    pub fn pay_twice(env: Env, token: Address, from: Address, amount: i128) {
        let token = TokenClient::new(&env, &token);
        token.transfer(&from, &env.current_contract_address(), &amount);
        token.transfer(&from, &env.current_contract_address(), &amount);
    }
    pub fn sneak_approve(env: Env, token: Address, from: Address, amount: i128) {
        let until = env.ledger().sequence() + 100;
        let me = env.current_contract_address();
        TokenClient::new(&env, &token).approve(&from, &me, &amount, &until);
    }
    pub fn swap(env: Env, pay: Address, get: Address, user: Address, give: i128, back: i128) {
        let me = env.current_contract_address();
        TokenClient::new(&env, &pay).transfer(&user, &me, &give);
        TokenClient::new(&env, &get).transfer(&me, &user, &back);
    }
    pub fn touch(_env: Env, _user: Address) {}
}

struct World {
    env: Env,
    guard: GuardClient<'static>,
    target: Address,
    user: Address,
    usd: TokenClient<'static>,
    other: TokenClient<'static>,
}

fn world() -> World {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000);
    let user = Address::generate(&env);
    let target = env.register(Target, ());
    let guard = GuardClient::new(&env, &env.register(Guard, ()));
    let asset = |to: &Address| {
        let id = env
            .register_stellar_asset_contract_v2(Address::generate(&env))
            .address();
        StellarAssetClient::new(&env, &id).mint(to, &100);
        TokenClient::new(&env, &id)
    };
    let (usd, other) = (asset(&user), asset(&target));
    World { guard, target, user, usd, other, env }
}

impl World {
    fn run(&self, f: &str, args: Vec<Val>, max: i128, floors: Vec<Floor>) -> Result<(), GuardError> {
        self.run_with(f, args, self.caps(max), floors, 2_000)
    }

    fn run_with(
        &self,
        f: &str,
        args: Vec<Val>,
        caps: Vec<Cap>,
        floors: Vec<Floor>,
        deadline: u64,
    ) -> Result<(), GuardError> {
        let function = Symbol::new(&self.env, f);
        let outcome = self.guard.try_execute(
            &self.user, &self.target, &function, &args, &caps, &floors, &deadline,
        );
        match outcome {
            Ok(_) => Ok(()),
            Err(e) => Err(e.expect("a guard error, not a host error")),
        }
    }

    fn caps(&self, max: i128) -> Vec<Cap> {
        vec![&self.env, Cap { token: self.usd.address.clone(), max }]
    }

    fn no_floors(&self) -> Vec<Floor> {
        Vec::new(&self.env)
    }

    fn pay_args(&self, amount: i128) -> Vec<Val> {
        (self.usd.address.clone(), self.user.clone(), amount).into_val(&self.env)
    }

    fn swap_args(&self, give: i128, back: i128) -> Vec<Val> {
        let (usd, other) = (self.usd.address.clone(), self.other.address.clone());
        (usd, other, self.user.clone(), give, back).into_val(&self.env)
    }
}

#[test]
fn spending_exactly_the_limit_passes() {
    let w = world();
    assert_eq!(w.run("pay", w.pay_args(5), 5, w.no_floors()), Ok(()));
    assert_eq!(w.usd.balance(&w.user), 95);
}

#[test]
fn one_unit_over_the_limit_reverts_everything() {
    let w = world();
    let result = w.run("pay", w.pay_args(6), 5, w.no_floors());
    assert_eq!(result, Err(GuardError::SpendLimitExceeded));
    assert_eq!(w.usd.balance(&w.user), 100);
    assert_eq!(w.usd.balance(&w.target), 0);
}

#[test]
fn several_small_transfers_are_added_up() {
    let w = world();
    let result = w.run("pay_twice", w.pay_args(5), 5, w.no_floors());
    assert_eq!(result, Err(GuardError::SpendLimitExceeded));
    assert_eq!(w.usd.balance(&w.user), 100);
}

#[test]
fn hidden_allowance_is_rejected() {
    let w = world();
    let result = w.run("sneak_approve", w.pay_args(50), 5, w.no_floors());
    assert_eq!(result, Err(GuardError::AllowanceLeftBehind));
    assert_eq!(w.usd.allowance(&w.user, &w.target), 0);
}

#[test]
fn zero_limit_allows_free_actions_and_blocks_spending() {
    let w = world();
    let free: Vec<Val> = (w.user.clone(),).into_val(&w.env);
    assert_eq!(w.run("touch", free, 0, w.no_floors()), Ok(()));
    let result = w.run("pay", w.pay_args(1), 0, w.no_floors());
    assert_eq!(result, Err(GuardError::SpendLimitExceeded));
}

#[test]
fn receiving_less_than_promised_reverts() {
    let w = world();
    let floor = vec![&w.env, Floor { asset: w.other.address.clone(), min: 10 }];
    let result = w.run("swap", w.swap_args(5, 9), 5, floor.clone());
    assert_eq!(result, Err(GuardError::ReceivedTooLittle));
    assert_eq!(w.usd.balance(&w.user), 100);
    assert_eq!(w.run("swap", w.swap_args(5, 10), 5, floor), Ok(()));
    assert_eq!(w.other.balance(&w.user), 10);
}

#[test]
fn expired_links_do_not_run() {
    let w = world();
    let result = w.run_with("pay", w.pay_args(5), w.caps(5), w.no_floors(), 999);
    assert_eq!(result, Err(GuardError::Expired));
}

#[test]
fn rules_must_be_present_and_sane() {
    let w = world();
    let result = w.run_with("pay", w.pay_args(5), Vec::new(&w.env), w.no_floors(), 2_000);
    assert_eq!(result, Err(GuardError::InvalidRules));
    let result = w.run("pay", w.pay_args(5), -1, w.no_floors());
    assert_eq!(result, Err(GuardError::InvalidRules));
}

#[test]
fn user_signature_covers_the_limits() {
    let w = world();
    w.run("pay", w.pay_args(5), 5, w.no_floors()).unwrap();
    let auths = w.env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, w.user);
    let expected: Vec<Val> = (
        w.user.clone(),
        w.target.clone(),
        Symbol::new(&w.env, "pay"),
        w.pay_args(5),
        w.caps(5),
        w.no_floors(),
        2_000u64,
    )
        .into_val(&w.env);
    match &auths[0].1.function {
        soroban_sdk::testutils::AuthorizedFunction::Contract((id, name, args)) => {
            assert_eq!(id, &w.guard.address);
            assert_eq!(name, &Symbol::new(&w.env, "execute"));
            assert_eq!(args, &expected);
        }
        _ => panic!("expected a contract authorization"),
    }
}

#[test]
#[should_panic]
fn running_without_the_user_signature_fails() {
    let w = world();
    w.env.set_auths(&[]);
    let _ = w.run("pay", w.pay_args(5), 5, w.no_floors());
}
