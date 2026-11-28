import { HttpAgent, Actor } from '@icp-sdk/core/agent';

// Candid interface of the backend canister (matches src/backend/main.mo).
export const idlFactory = ({ IDL }) => {
  const Stats = IDL.Record({
    year: IDL.Nat,
    total: IDL.Nat,
    participants: IDL.Nat,
    lastUpdated: IDL.Int,
  });
  const SubmitResult = IDL.Variant({ ok: IDL.Nat, err: IDL.Text });
  const UpdateResult = IDL.Variant({ ok: IDL.Null, err: IDL.Text });
  const Pledge = IDL.Record({
    id: IDL.Nat,
    name: IDL.Text,
    partners: IDL.Vec(IDL.Text),
    goal: IDL.Nat,
    year: IDL.Nat,
    createdAt: IDL.Int,
  });
  return IDL.Service({
    submitPledge: IDL.Func([IDL.Text, IDL.Vec(IDL.Text), IDL.Nat], [SubmitResult], []),
    getStats: IDL.Func([], [Stats], ['query']),
    whoami: IDL.Func([], [IDL.Record({ principal: IDL.Principal, isAdmin: IDL.Bool, adminClaimed: IDL.Bool })], ['query']),
    claimAdmin: IDL.Func([], [UpdateResult], []),
    listPledges: IDL.Func([], [IDL.Vec(Pledge)], ['query']),
    adminAddPledge: IDL.Func([IDL.Text, IDL.Vec(IDL.Text), IDL.Nat], [SubmitResult], []),
    updatePledge: IDL.Func([IDL.Nat, IDL.Text, IDL.Vec(IDL.Text), IDL.Nat], [UpdateResult], []),
    removePledge: IDL.Func([IDL.Nat], [IDL.Bool], []),
    setTargetYear: IDL.Func([IDL.Nat], [], []),
  });
};

export const isLocal = __DFX_NETWORK__ !== 'ic';

// Create an actor for the backend; pass an identity for signed (admin) calls.
export async function createBackendActor(identity) {
  const agent = await HttpAgent.create({
    identity,
    // Locally the page is served by the replica (or proxied by Vite), so use the same origin.
    host: isLocal ? window.location.origin : 'https://icp-api.io',
    shouldFetchRootKey: isLocal,
  });
  return Actor.createActor(idlFactory, { agent, canisterId: __BACKEND_CANISTER_ID__ });
}

let actorPromise;
function getActor() {
  actorPromise ??= createBackendActor();
  return actorPromise;
}

export async function submitPledge(name, partners, goal) {
  const actor = await getActor();
  const res = await actor.submitPledge(name, partners, BigInt(goal));
  if ('err' in res) throw new Error(res.err);
  return res.ok;
}

export async function getStats() {
  const actor = await getActor();
  const s = await actor.getStats();
  return {
    year: Number(s.year),
    total: Number(s.total),
    participants: Number(s.participants),
    lastUpdated: Number(s.lastUpdated / 1_000_000n), // ns -> ms
  };
}
