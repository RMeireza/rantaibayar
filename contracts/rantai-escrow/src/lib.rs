#![no_std]
//! RantaiBayar escrow (Soroban).
//!
//! A payout basket is planned off-chain by the deterministic RantaiBayar
//! engine (see ../../engine.spec.md) into dependency waves, then escrowed
//! here. The contract does not trust the plan: it re-checks every edge.
//!
//! Invariant: `release(w)` succeeds only if, for every node in wave `w`,
//! every inbound dependency edge `dep -> node` has been attested by that
//! node's recipient (the party who received `dep`'s delivery). Otherwise
//! it fails with `WaveLocked` and no funds move.
//!
//! Funds: `deposit` pulls the basket total from the payer into this
//! contract via the configured SAC token; `release` pays each node in the
//! wave from the contract; `close` returns the still-unreleased remainder
//! to the payer and seals the basket. Amounts are token base units
//! (stroops for native XLM SAC).

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token,
    Address, Bytes, Env, Vec,
};

/// Instruction-budget guard: baskets are micro supply chains, not payroll.
pub const MAX_NODES: u32 = 32;
/// Persistent-entry TTL extension (~10 days of 5s ledgers).
const TTL_BUMP: u32 = 172_800;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    BadGraph = 3,
    UnknownNode = 4,
    UnknownWave = 5,
    NotADependency = 6,
    WaveLocked = 7,
    WaveAlreadyReleased = 8,
    AlreadyAttested = 9,
    NodeReleased = 10,
    ReleasedWaveImmutable = 11,
    BadAmount = 12,
    BasketClosed = 13,
    BadHash = 14,
    DepNotReleased = 15,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Status {
    Pending = 0,
    Released = 1,
    Reclaimed = 2,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Node {
    pub recipient: Address,
    pub amount: i128,
    pub wave: u32,
    pub deps: Vec<u32>,
    pub status: Status,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NodeInput {
    pub recipient: Address,
    pub amount: i128,
    pub wave: u32,
    pub deps: Vec<u32>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BasketInput {
    pub payer: Address,
    /// SHA-256 (32 bytes) of the canonical plan JSON from the engine.
    pub graph_hash: Bytes,
    pub nodes: Vec<NodeInput>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Basket {
    pub payer: Address,
    pub total: i128,
    pub node_count: u32,
    pub wave_count: u32,
    pub graph_hash: Bytes,
    pub closed: bool,
}

#[contracttype]
pub enum DataKey {
    Coordinator,
    Token,
    Basket,
    Node(u32),
    Wave(u32),
    /// Presence of Edge(dep, dependent) == that delivery was attested.
    Edge(u32, u32),
}

// ---------- storage helpers ----------

fn bump(env: &Env, key: &DataKey) {
    env.storage()
        .persistent()
        .extend_ttl(key, TTL_BUMP, TTL_BUMP);
}

fn instance<T>(env: &Env, key: &DataKey) -> T
where
    T: soroban_sdk::TryFromVal<Env, soroban_sdk::Val>,
{
    env.storage()
        .instance()
        .get(key)
        .unwrap_or_else(|| panic_with_error!(env, Error::NotInitialized))
}

fn coordinator(env: &Env) -> Address {
    instance(env, &DataKey::Coordinator)
}

fn token_address(env: &Env) -> Address {
    instance(env, &DataKey::Token)
}

fn basket(env: &Env) -> Basket {
    instance(env, &DataKey::Basket)
}

fn node(env: &Env, id: u32) -> Node {
    env.storage()
        .persistent()
        .get(&DataKey::Node(id))
        .unwrap_or_else(|| panic_with_error!(env, Error::UnknownNode))
}

fn save_node(env: &Env, id: u32, nd: &Node) {
    let key = DataKey::Node(id);
    env.storage().persistent().set(&key, nd);
    bump(env, &key);
}

fn wave_ids(env: &Env, wave: u32) -> Vec<u32> {
    env.storage()
        .persistent()
        .get(&DataKey::Wave(wave))
        .unwrap_or_else(|| Vec::new(env))
}

fn require_open(env: &Env) -> Basket {
    let b = basket(env);
    if b.closed {
        panic_with_error!(env, Error::BasketClosed);
    }
    b
}

// ---------- graph validation ----------

/// Waves must be contiguous from 0 and bounded (a huge wave index must not
/// be able to force a huge allocation).
fn validate_waves(env: &Env, waves: &Vec<u32>) -> u32 {
    let mut max = 0u32;
    for w in waves.iter() {
        if w >= MAX_NODES {
            panic_with_error!(env, Error::BadGraph);
        }
        if w > max {
            max = w;
        }
    }
    let count = max + 1;
    let mut seen = Vec::<bool>::new(env);
    for _ in 0..count {
        seen.push_back(false);
    }
    for w in waves.iter() {
        seen.set(w, true);
    }
    for w in 0..count {
        if !seen.get_unchecked(w) {
            panic_with_error!(env, Error::BadGraph);
        }
    }
    count
}

/// Each dep must exist, not be self, sit in a strictly earlier wave
/// (which also makes cycles impossible), and appear at most once.
fn validate_deps(env: &Env, waves: &Vec<u32>, all_deps: &Vec<Vec<u32>>) {
    let n = waves.len();
    for i in 0..n {
        let deps = all_deps.get_unchecked(i);
        for k in 0..deps.len() {
            let dep = deps.get_unchecked(k);
            if dep >= n || dep == i || waves.get_unchecked(dep) >= waves.get_unchecked(i) {
                panic_with_error!(env, Error::BadGraph);
            }
            for j in (k + 1)..deps.len() {
                if deps.get_unchecked(j) == dep {
                    panic_with_error!(env, Error::BadGraph);
                }
            }
        }
    }
}

fn rebuild_wave_index(env: &Env, old_wave_count: u32, assignments: &Vec<u32>) {
    for w in 0..old_wave_count {
        env.storage().persistent().remove(&DataKey::Wave(w));
    }
    for i in 0..assignments.len() {
        let w = assignments.get_unchecked(i);
        let key = DataKey::Wave(w);
        let mut ids = wave_ids(env, w);
        ids.push_back(i);
        env.storage().persistent().set(&key, &ids);
        bump(env, &key);
    }
}


#[contractevent]
pub struct Deposit {
    #[topic]
    pub payer: Address,
    pub total: i128,
    pub wave_count: u32,
    pub graph_hash: Bytes,
}

#[contractevent]
pub struct Attest {
    #[topic]
    pub dep: u32,
    #[topic]
    pub dependent: u32,
}

#[contractevent]
pub struct Release {
    #[topic]
    pub wave: u32,
    pub node_ids: Vec<u32>,
}

#[contractevent]
pub struct Replan {
    pub old_wave_count: u32,
    pub new_wave_count: u32,
    pub graph_hash: Bytes,
}

#[contractevent]
pub struct Close {
    #[topic]
    pub payer: Address,
    pub refund: i128,
}

#[contract]
pub struct RantaiEscrow;

#[contractimpl]
impl RantaiEscrow {
    /// One-time setup: who may release/replan/close, and which SAC token
    /// (native XLM SAC on testnet for the demo) settles the basket.
    pub fn init(env: Env, coordinator: Address, token: Address) {
        if env.storage().instance().has(&DataKey::Coordinator) {
            panic_with_error!(&env, Error::AlreadyInitialized);
        }
        coordinator.require_auth();
        env.storage()
            .instance()
            .set(&DataKey::Coordinator, &coordinator);
        env.storage().instance().set(&DataKey::Token, &token);
    }

    /// Validate + record the basket, then pull `total` from payer into
    /// escrow. One basket per contract instance (deploy per basket keeps
    /// the audit surface tiny; a factory is roadmap, not demo scope).
    pub fn deposit(env: Env, input: BasketInput) -> u32 {
        if env.storage().instance().has(&DataKey::Basket) {
            panic_with_error!(&env, Error::AlreadyInitialized);
        }
        input.payer.require_auth();
        if input.graph_hash.len() != 32 {
            panic_with_error!(&env, Error::BadHash);
        }
        let n = input.nodes.len();
        if n == 0 || n > MAX_NODES {
            panic_with_error!(&env, Error::BadGraph);
        }

        let mut waves = Vec::<u32>::new(&env);
        let mut all_deps = Vec::<Vec<u32>>::new(&env);
        let mut total: i128 = 0;
        for ni in input.nodes.iter() {
            if ni.amount <= 0 {
                panic_with_error!(&env, Error::BadAmount);
            }
            total = total
                .checked_add(ni.amount)
                .unwrap_or_else(|| panic_with_error!(&env, Error::BadAmount));
            waves.push_back(ni.wave);
            all_deps.push_back(ni.deps.clone());
        }
        validate_deps(&env, &waves, &all_deps);
        let wave_count = validate_waves(&env, &waves);

        // Effects before interaction is impossible here (we need the
        // transfer to succeed), but Soroban invocations are atomic: if
        // the transfer fails, the whole call rolls back.
        for i in 0..n {
            let ni = input.nodes.get_unchecked(i);
            save_node(
                &env,
                i,
                &Node {
                    recipient: ni.recipient.clone(),
                    amount: ni.amount,
                    wave: ni.wave,
                    deps: ni.deps.clone(),
                    status: Status::Pending,
                },
            );
        }
        rebuild_wave_index(&env, 0, &waves);
        env.storage().instance().set(
            &DataKey::Basket,
            &Basket {
                payer: input.payer.clone(),
                total,
                node_count: n,
                wave_count,
                graph_hash: input.graph_hash.clone(),
                closed: false,
            },
        );

        token::Client::new(&env, &token_address(&env)).transfer(
            &input.payer,
            &env.current_contract_address(),
            &total,
        );

        Deposit {
            payer: input.payer,
            total,
            wave_count,
            graph_hash: input.graph_hash,
        }
        .publish(&env);
        wave_count
    }

    /// The dependent node's recipient confirms dep's delivery arrived.
    /// Per-edge on purpose: "dependency satisfied" is an edge fact.
    pub fn attest(env: Env, dep: u32, dependent: u32) {
        require_open(&env);
        let dn = node(&env, dependent);
        if dn.status != Status::Pending {
            panic_with_error!(&env, Error::NodeReleased);
        }
        dn.recipient.require_auth();
        if !dn.deps.iter().any(|d| d == dep) {
            panic_with_error!(&env, Error::NotADependency);
        }
        // Spec/impl parity (Venice fix): delivery can only be attested
        // after the dependency payout was actually released.
        if node(&env, dep).status != Status::Released {
            panic_with_error!(&env, Error::DepNotReleased);
        }
        let key = DataKey::Edge(dep, dependent);
        if env.storage().persistent().has(&key) {
            panic_with_error!(&env, Error::AlreadyAttested);
        }
        env.storage().persistent().set(&key, &true);
        bump(&env, &key);
        Attest { dep, dependent }.publish(&env);
    }

    /// Pay every node in `wave` iff all its inbound edges are attested.
    pub fn release(env: Env, wave: u32) -> Vec<u32> {
        let b = require_open(&env);
        coordinator(&env).require_auth();
        if wave >= b.wave_count {
            panic_with_error!(&env, Error::UnknownWave);
        }
        let ids = wave_ids(&env, wave);
        if ids.is_empty() {
            panic_with_error!(&env, Error::UnknownWave);
        }
        for id in ids.iter() {
            if node(&env, id).status != Status::Pending {
                panic_with_error!(&env, Error::WaveAlreadyReleased);
            }
        }
        // The invariant, checked before any transfer.
        for id in ids.iter() {
            for dep in node(&env, id).deps.iter() {
                if !env.storage().persistent().has(&DataKey::Edge(dep, id)) {
                    panic_with_error!(&env, Error::WaveLocked);
                }
            }
        }
        let token = token::Client::new(&env, &token_address(&env));
        let me = env.current_contract_address();
        for id in ids.iter() {
            let mut nd = node(&env, id);
            nd.status = Status::Released;
            save_node(&env, id, &nd);
            token.transfer(&me, &nd.recipient, &nd.amount);
        }
        Release {
            wave,
            node_ids: ids.clone(),
        }
        .publish(&env);
        ids
    }

    /// Reassign unreleased nodes to new waves (e.g. a supplier went dark
    /// and the engine re-planned). Released nodes are pinned, assignment
    /// must cover exactly the basket, edges must still point backwards.
    pub fn replan(env: Env, assignment: Vec<u32>, new_hash: Bytes) -> u32 {
        let b = require_open(&env);
        coordinator(&env).require_auth();
        if assignment.len() != b.node_count {
            panic_with_error!(&env, Error::BadGraph);
        }
        if new_hash.len() != 32 {
            panic_with_error!(&env, Error::BadHash);
        }
        let mut all_deps = Vec::<Vec<u32>>::new(&env);
        for i in 0..b.node_count {
            let nd = node(&env, i);
            if nd.status != Status::Pending && assignment.get_unchecked(i) != nd.wave {
                panic_with_error!(&env, Error::ReleasedWaveImmutable);
            }
            all_deps.push_back(nd.deps.clone());
        }
        validate_deps(&env, &assignment, &all_deps);
        let new_count = validate_waves(&env, &assignment);

        for i in 0..b.node_count {
            let mut nd = node(&env, i);
            nd.wave = assignment.get_unchecked(i);
            save_node(&env, i, &nd);
        }
        rebuild_wave_index(&env, b.wave_count, &assignment);
        env.storage().instance().set(
            &DataKey::Basket,
            &Basket {
                wave_count: new_count,
                graph_hash: new_hash.clone(),
                ..b.clone()
            },
        );
        Replan {
            old_wave_count: b.wave_count,
            new_wave_count: new_count,
            graph_hash: new_hash,
        }
        .publish(&env);
        new_count
    }

    /// Seal the basket and return every still-pending node's amount to
    /// the payer. Released payouts are final. Coordinator or payer may
    /// close; afterwards attest/release/replan all fail BasketClosed.
    pub fn close(env: Env) -> i128 {
        let b = require_open(&env);
        // Either party can trigger reclaim; require at least one's auth
        // by checking coordinator first is awkward in Soroban auth model,
        // so coordinator is the closer and payer is the only destination.
        coordinator(&env).require_auth();

        let mut refund: i128 = 0;
        for i in 0..b.node_count {
            let mut nd = node(&env, i);
            if nd.status == Status::Pending {
                refund = refund
                    .checked_add(nd.amount)
                    .unwrap_or_else(|| panic_with_error!(&env, Error::BadAmount));
                nd.status = Status::Reclaimed;
                save_node(&env, i, &nd);
            }
        }
        env.storage().instance().set(
            &DataKey::Basket,
            &Basket {
                closed: true,
                ..b.clone()
            },
        );
        if refund > 0 {
            token::Client::new(&env, &token_address(&env)).transfer(
                &env.current_contract_address(),
                &b.payer,
                &refund,
            );
        }
        Close {
            payer: b.payer,
            refund,
        }
        .publish(&env);
        refund
    }

    // ---------- reads (verify page / judges) ----------

    pub fn get_basket(env: Env) -> Basket {
        basket(&env)
    }

    pub fn get_node(env: Env, id: u32) -> Node {
        node(&env, id)
    }

    pub fn get_wave(env: Env, wave: u32) -> Vec<u32> {
        wave_ids(&env, wave)
    }

    pub fn is_attested(env: Env, dep: u32, dependent: u32) -> bool {
        env.storage()
            .persistent()
            .has(&DataKey::Edge(dep, dependent))
    }

    /// True iff release(wave) would pass the attestation invariant now.
    pub fn wave_releasable(env: Env, wave: u32) -> bool {
        let b = basket(&env);
        if b.closed || wave >= b.wave_count {
            return false;
        }
        let ids = wave_ids(&env, wave);
        if ids.is_empty() {
            return false;
        }
        ids.iter().all(|id| {
            let nd = node(&env, id);
            nd.status == Status::Pending
                && nd
                    .deps
                    .iter()
                    .all(|dep| env.storage().persistent().has(&DataKey::Edge(dep, id)))
        })
    }
}

#[cfg(test)]
mod test;
