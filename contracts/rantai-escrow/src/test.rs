extern crate std;
use super::*;
use soroban_sdk::{
    testutils::{Address as _, MockAuth, MockAuthInvoke},
    token, Address, Bytes, Env, IntoVal, Vec,
};


// SDK 30 try_* shape: contract errors surface as soroban_sdk::Error
// (Debug: "Error(Contract, #<code>)"), not as our Error enum.
macro_rules! assert_contract_error {
    ($res:expr, $err:expr) => {{
        match $res {
            Err(Ok(e)) => assert_eq!(std::format!("{:?}", e),
                std::format!("Error(Contract, #{})", $err as u32)
            ),
            other => panic!("expected contract error {:?}, got {:?}", $err, other),
        }
    }};
}

struct Fixture {
    env: Env,
    client: RantaiEscrowClient<'static>,
    token: token::Client<'static>,
    payer: Address,
    coordinator: Address,
    cid: Address,
    a: Address, // wave 0 recipient
    b: Address, // wave 1 recipient, depends on a
}

fn fixture() -> Fixture {
    let env = Env::default();
    env.mock_all_auths();

    let admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(admin.clone());
    let token_addr = sac.address();
    let token_client = token::Client::new(&env, &token_addr);
    let sac_admin = token::StellarAssetClient::new(&env, &token_addr);

    let cid = env.register(RantaiEscrow, ());
    let client = RantaiEscrowClient::new(&env, &cid);

    let coordinator = Address::generate(&env);
    let payer = Address::generate(&env);
    let a = Address::generate(&env);
    let b = Address::generate(&env);

    client.init(&coordinator, &token_addr);
    sac_admin.mint(&payer, &10_000);

    // wave0 = [a: 500], wave1 = [b: 400 depends on a]
    let mut nodes = Vec::<NodeInput>::new(&env);
    nodes.push_back(NodeInput {
        recipient: a.clone(),
        amount: 500,
        wave: 0,
        deps: Vec::new(&env),
    });
    nodes.push_back(NodeInput {
        recipient: b.clone(),
        amount: 400,
        wave: 1,
        deps: Vec::from_array(&env, [0u32]),
    });
    let waves = client.deposit(&BasketInput {
        payer: payer.clone(),
        graph_hash: Bytes::from_array(&env, &[7u8; 32]),
        nodes,
    });
    assert_eq!(waves, 2);
    assert_eq!(token_client.balance(&payer), 9_100);
    assert_eq!(token_client.balance(&cid), 900);

    Fixture {
        env,
        client,
        coordinator,
        cid,
        token: token_client,
        payer,
        a,
        b,
    }
}

#[test]
fn happy_path_pays_in_wave_order() {
    let f = fixture();
    assert!(f.client.wave_releasable(&0));
    assert!(!f.client.wave_releasable(&1));

    f.client.release(&0);
    assert_eq!(f.token.balance(&f.a), 500);
    assert_eq!(f.client.get_node(&0).status, Status::Released);

    f.client.attest(&0, &1);
    assert!(f.client.is_attested(&0, &1));
    assert!(f.client.wave_releasable(&1));

    f.client.release(&1);
    assert_eq!(f.token.balance(&f.b), 400);
    assert_eq!(f.client.get_node(&1).status, Status::Released);
}

#[test]
fn early_release_is_wave_locked_and_moves_nothing() {
    let f = fixture();
    // Before wave 0 even releases:
    assert_contract_error!(f.client.try_release(&1), Error::WaveLocked);
    f.client.release(&0);
    // Paid is not attested: still locked until b confirms delivery.
    assert_contract_error!(f.client.try_release(&1), Error::WaveLocked);
    assert_eq!(f.token.balance(&f.b), 0);
    assert_eq!(f.client.get_node(&1).status, Status::Pending);
}

#[test]
fn double_attest_rejected() {
    let f = fixture();
    f.client.release(&0);
    f.client.attest(&0, &1);
    assert_contract_error!(f.client.try_attest(&0, &1), Error::AlreadyAttested);
}

#[test]
fn attest_non_dependency_rejected() {
    let f = fixture();
    assert_contract_error!(f.client.try_attest(&1, &0), Error::NotADependency);
}

#[test]
fn replan_pins_released_and_checks_length() {
    let f = fixture();
    f.client.release(&0);
    // Same assignment is fine.
    let n = f.client.replan(
        &Vec::from_array(&f.env, [0u32, 1u32]),
        &Bytes::from_array(&f.env, &[9u8; 32]),
    );
    assert_eq!(n, 2);
    // Moving a released node is not.
    assert_contract_error!(
        f.client.try_replan(&Vec::from_array(&f.env, [1u32, 2u32]), &Bytes::from_array(&f.env, &[9u8; 32])),
        Error::ReleasedWaveImmutable
    );
    // Short assignment must not silently drop nodes.
    assert_contract_error!(f.client
            .try_replan(&Vec::from_array(&f.env, [0u32]), &Bytes::from_array(&f.env, &[9u8; 32])), Error::BadGraph);
}

#[test]
fn close_refunds_unreleased_and_seals() {
    let f = fixture();
    f.client.release(&0);
    let refund = f.client.close();
    assert_eq!(refund, 400);
    assert_eq!(f.token.balance(&f.payer), 9_500);
    assert_eq!(f.client.get_node(&1).status, Status::Reclaimed);
    assert!(f.client.get_basket().closed);
    assert_contract_error!(f.client.try_release(&1), Error::BasketClosed);
    assert_contract_error!(f.client.try_attest(&0, &1), Error::BasketClosed);
    assert_contract_error!(f.client.try_close(), Error::BasketClosed);
}

#[test]
fn double_release_rejected() {
    let f = fixture();
    f.client.release(&0);
    assert_contract_error!(f.client.try_release(&0), Error::WaveAlreadyReleased);
}

#[test]
fn attest_before_dep_released_rejected() {
    let f = fixture();
    // Wave 0 not released yet: delivery cannot be attested (spec parity).
    assert_contract_error!(f.client.try_attest(&0, &1), Error::DepNotReleased);
    assert!(!f.client.is_attested(&0, &1));
}

#[test]
fn release_without_coordinator_auth_fails() {
    let f = fixture();
    // Disable mock_all_auths: no authorization entries at all.
    f.env.set_auths(&[]);
    assert!(f.client.try_release(&0).is_err());
    assert_eq!(f.token.balance(&f.a), 0);
}

#[test]
fn attest_requires_dependent_recipient_auth() {
    let f = fixture();
    f.client.release(&0); // under mock_all_auths from fixture
    f.env.set_auths(&[]); // disable mock_all_auths
    // Only the payer authorizes: attest must fail (recipient b did not).
    f.client.mock_auths(&[MockAuth {
        address: &f.payer,
        invoke: &MockAuthInvoke {
            contract: &f.cid,
            fn_name: "attest",
            args: (0u32, 1u32).into_val(&f.env),
            sub_invokes: &[],
        },
    }]);
    assert!(f.client.try_attest(&0, &1).is_err());
    assert!(!f.client.is_attested(&0, &1));
    // Positive recipient-auth path is exercised on testnet in
    // src/proof-donut.mjs (each attest tx is signed by the recipient).
}

// --- trust-model tests: what a malicious coordinator / supplier cannot do ---

#[test]
fn replan_cannot_bypass_attestation_gate() {
    let f = fixture();
    // Coordinator tries to move b (depends on a) into wave 0 so it could
    // release without b attesting a's delivery: dep must stay in a
    // strictly earlier wave, so the replan is rejected as a bad graph.
    assert_contract_error!(
        f.client.try_replan(
            &Vec::from_array(&f.env, [0u32, 0u32]),
            &Bytes::from_array(&f.env, &[9u8; 32])
        ),
        Error::BadGraph
    );
    // And b is still locked.
    assert!(!f.client.wave_releasable(&1));
    assert_contract_error!(f.client.try_release(&1), Error::WaveLocked);
    assert_eq!(f.token.balance(&f.b), 0);
}

#[test]
fn replan_cannot_redirect_recipients_or_amounts() {
    let f = fixture();
    // A legal replan (extra empty-free wave shift) changes wave assignment
    // only: recipients and amounts pinned at deposit are untouched, so the
    // coordinator has no redirect path.
    let n = f.client.replan(
        &Vec::from_array(&f.env, [0u32, 1u32]),
        &Bytes::from_array(&f.env, &[9u8; 32]),
    );
    assert_eq!(n, 2);
    assert_eq!(f.client.get_node(&0).recipient, f.a);
    assert_eq!(f.client.get_node(&0).amount, 500);
    assert_eq!(f.client.get_node(&1).recipient, f.b);
    assert_eq!(f.client.get_node(&1).amount, 400);
}

#[test]
fn close_without_coordinator_auth_fails_and_refund_stays_put() {
    let f = fixture();
    f.client.release(&0);
    f.env.set_auths(&[]); // disable mock_all_auths
    assert!(f.client.try_close().is_err());
    // Nothing moved: pending 400 still escrowed, payer not refunded early
    // by an unauthenticated caller, basket still open.
    assert_eq!(f.token.balance(&f.cid), 400);
    assert_eq!(f.token.balance(&f.payer), 9_100);
    assert!(!f.client.get_basket().closed);
}

#[test]
fn supplier_cannot_self_attest_own_delivery() {
    let f = fixture();
    f.client.release(&0); // under mock_all_auths from fixture
    f.env.set_auths(&[]); // disable mock_all_auths
    // Only the supplier (a, the dep's payee) authorizes: attest must fail
    // because the dependent recipient (b) did not sign.
    f.client.mock_auths(&[MockAuth {
        address: &f.a,
        invoke: &MockAuthInvoke {
            contract: &f.cid,
            fn_name: "attest",
            args: (0u32, 1u32).into_val(&f.env),
            sub_invokes: &[],
        },
    }]);
    assert!(f.client.try_attest(&0, &1).is_err());
    assert!(!f.client.is_attested(&0, &1));
}
