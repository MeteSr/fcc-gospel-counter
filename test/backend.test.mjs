// End-to-end tests for the backend canister using PocketIC.
// Build the canister first (`dfx build backend`), or point BACKEND_WASM at a .wasm file.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { PocketIc, PocketIcServer, createIdentity } from '@dfinity/pic';
import { AnonymousIdentity } from '@icp-sdk/core/agent';

const WASM = process.env.BACKEND_WASM ?? resolve(import.meta.dirname, '../.dfx/local/canisters/backend/backend.wasm');

const idlFactory = ({ IDL }) => {
  const Stats = IDL.Record({ year: IDL.Nat, total: IDL.Nat, participants: IDL.Nat, lastUpdated: IDL.Int });
  const Pledge = IDL.Record({ id: IDL.Nat, name: IDL.Text, partners: IDL.Vec(IDL.Text), goal: IDL.Nat, year: IDL.Nat, createdAt: IDL.Int });
  return IDL.Service({
    submitPledge: IDL.Func([IDL.Text, IDL.Vec(IDL.Text), IDL.Nat], [IDL.Variant({ ok: IDL.Nat, err: IDL.Text })], []),
    getStats: IDL.Func([], [Stats], ['query']),
    listPledges: IDL.Func([], [IDL.Vec(Pledge)], ['query']),
    removePledge: IDL.Func([IDL.Nat], [IDL.Bool], []),
    setTargetYear: IDL.Func([IDL.Nat], [], []),
    updatePledge: IDL.Func([IDL.Nat, IDL.Text, IDL.Vec(IDL.Text), IDL.Nat], [IDL.Variant({ ok: IDL.Null, err: IDL.Text })], []),
    whoami: IDL.Func([], [IDL.Record({ principal: IDL.Principal, isAdmin: IDL.Bool, adminClaimed: IDL.Bool })], ['query']),
    claimAdmin: IDL.Func([], [IDL.Variant({ ok: IDL.Null, err: IDL.Text })], []),
    resetAdmin: IDL.Func([], [], []),
    adminAddPledge: IDL.Func([IDL.Text, IDL.Vec(IDL.Text), IDL.Nat], [IDL.Variant({ ok: IDL.Nat, err: IDL.Text })], []),
    getAdmin: IDL.Func([], [IDL.Opt(IDL.Principal)], ['query']),
  });
};

const admin = createIdentity('admin'); // canister controller
const alice = createIdentity('alice'); // first sign-in -> app admin
const mallory = createIdentity('mallory');
let server, pic, actor, canisterId;

before(async () => {
  server = await PocketIcServer.start();
  pic = await PocketIc.create(server.getUrl());
  ({ actor, canisterId } = await pic.setupCanister({ idlFactory, wasm: WASM, sender: admin.getPrincipal() }));
  actor.setIdentity(new AnonymousIdentity());
});
after(async () => { await pic?.tearDown(); await server?.stop(); });

test('starts empty for 2027', async () => {
  const s = await actor.getStats();
  assert.equal(s.year, 2027n);
  assert.equal(s.total, 0n);
  assert.equal(s.participants, 0n);
});

test('anonymous users can submit pledges and the total accumulates', async () => {
  assert.deepEqual(await actor.submitPledge('  Alice ', ['Bob', '  ', 'Carol'], 50n), { ok: 0n });
  assert.deepEqual(await actor.submitPledge('Dan', ['Eve'], 25n), { ok: 1n });
  const s = await actor.getStats();
  assert.equal(s.total, 75n);
  assert.equal(s.participants, 2n);
  assert.ok(s.lastUpdated > 0n);
});

test('rejects invalid input', async () => {
  assert.ok('err' in await actor.submitPledge('', ['Bob'], 5n));
  assert.ok('err' in await actor.submitPledge('Zed', [' '], 5n));
  assert.ok('err' in await actor.submitPledge('Zed', ['a', 'b', 'c', 'd', 'e', 'f'], 5n));
  assert.ok('err' in await actor.submitPledge('Zed', ['Bob'], 0n));
  assert.ok('err' in await actor.submitPledge('Zed', ['Bob'], 10_001n));
  assert.ok('err' in await actor.submitPledge('x'.repeat(81), ['Bob'], 5n));
  assert.equal((await actor.getStats()).total, 75n);
});

test('names are private: only controllers can list pledges', async () => {
  await assert.rejects(actor.listPledges(), /admins/);
  await assert.rejects(actor.removePledge(0n), /admins/);
  actor.setIdentity(admin);
  const list = await actor.listPledges();
  assert.equal(list.length, 2);
  assert.equal(list[0].name, 'Alice');
  assert.deepEqual(list[0].partners, ['Bob', 'Carol']);
  actor.setIdentity(new AnonymousIdentity());
});

test('admin can remove a spam pledge', async () => {
  await actor.submitPledge('Spam', ['x'], 9999n);
  assert.equal((await actor.getStats()).total, 75n + 9999n);
  actor.setIdentity(admin);
  assert.equal(await actor.removePledge(2n), true);
  assert.equal(await actor.removePledge(2n), false);
  actor.setIdentity(new AnonymousIdentity());
  assert.equal((await actor.getStats()).total, 75n);
});

test('data survives a canister upgrade', async () => {
  await pic.upgradeCanister({
    canisterId, wasm: WASM, sender: admin.getPrincipal(),
    // Required for enhanced orthogonal persistence (dfx sets this automatically).
    upgradeModeOptions: { skip_pre_upgrade: [], wasm_memory_persistence: [{ keep: null }] },
  });
  const s = await actor.getStats();
  assert.equal(s.total, 75n);
  assert.equal(s.participants, 2n);
});

test('changing the target year starts a fresh total', async () => {
  actor.setIdentity(admin);
  await actor.setTargetYear(2028n);
  actor.setIdentity(new AnonymousIdentity());
  let s = await actor.getStats();
  assert.equal(s.year, 2028n);
  assert.equal(s.total, 0n);
  await actor.submitPledge('Fay', ['Gus'], 10n);
  s = await actor.getStats();
  assert.equal(s.total, 10n);
});

test('first sign-in claims admin; nobody else can', async () => {
  let me = await actor.whoami(); // anonymous
  assert.equal(me.isAdmin, false);
  assert.equal(me.adminClaimed, false);
  assert.ok('err' in await actor.claimAdmin()); // anonymous can't claim

  actor.setIdentity(alice);
  assert.deepEqual(await actor.claimAdmin(), { ok: null });
  assert.deepEqual(await actor.claimAdmin(), { ok: null }); // idempotent for the admin
  me = await actor.whoami();
  assert.equal(me.isAdmin, true);
  assert.equal((await actor.listPledges()).length, 3);

  actor.setIdentity(mallory);
  assert.deepEqual(await actor.claimAdmin(), { err: 'An admin has already been set.' });
  assert.equal((await actor.whoami()).adminClaimed, true);
  await assert.rejects(actor.listPledges(), /admins/);
  await assert.rejects(actor.updatePledge(0n, 'x', ['y'], 1n), /admins/);
  await assert.rejects(actor.resetAdmin(), /controllers/);
  actor.setIdentity(new AnonymousIdentity());
});

test('admin can edit a pledge, with validation', async () => {
  actor.setIdentity(alice);
  assert.deepEqual(await actor.updatePledge(0n, ' Alice B. ', ['Bob', 'Zoe'], 70n), { ok: null });
  const p = (await actor.listPledges()).find((x) => x.id === 0n);
  assert.equal(p.name, 'Alice B.');
  assert.deepEqual(p.partners, ['Bob', 'Zoe']);
  assert.equal(p.goal, 70n);
  assert.equal(p.year, 2027n); // year and createdAt are preserved
  assert.ok('err' in await actor.updatePledge(0n, 'Alice', ['Bob'], 0n));
  assert.deepEqual(await actor.updatePledge(0n, 'Alice B.', [], 70n), { ok: null }); // admin may clear partners
  assert.deepEqual(await actor.updatePledge(0n, 'Alice B.', ['Bob', 'Zoe'], 70n), { ok: null });
  assert.ok('err' in await actor.updatePledge(999n, 'Alice', ['Bob'], 5n));
  actor.setIdentity(new AnonymousIdentity());
});

test('controller can reset the admin so it can be re-claimed', async () => {
  actor.setIdentity(admin);
  await actor.resetAdmin();
  actor.setIdentity(mallory);
  assert.equal((await actor.whoami()).adminClaimed, false);
  actor.setIdentity(alice);
  assert.equal((await actor.whoami()).isAdmin, false);
  assert.deepEqual(await actor.claimAdmin(), { ok: null });
  assert.equal(String(await actor.getAdmin()), String([alice.getPrincipal()]));
  actor.setIdentity(new AnonymousIdentity());
});

test('admin can add to the total (partners optional, larger goals)', async () => {
  const before = (await actor.getStats()).total;
  await assert.rejects(actor.adminAddPledge('Youth group', [], 500n), /admins/); // anonymous
  assert.ok('err' in await actor.submitPledge('Youth group', [], 500n)); // public still needs partners
  actor.setIdentity(alice);
  const r = await actor.adminAddPledge('Youth group (paper cards)', [], 25_000n);
  assert.ok('ok' in r);
  assert.ok('err' in await actor.adminAddPledge('Too big', [], 1_000_001n));
  actor.setIdentity(new AnonymousIdentity());
  assert.equal((await actor.getStats()).total, before + 25_000n);
});
