// Start a local Firestore emulator and run npm install && npm test in this directory.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { arrayUnion, deleteDoc, doc, getDoc, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

let env;
const fid = 'household';
const code = 'ABC234';
const family = (db) => doc(db, 'families', fid);
const dbFor = (uid) => env.authenticatedContext(uid).firestore();

before(async () => {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
  assert.ok(['127.0.0.1', 'localhost'].includes(host));
  env = await initializeTestEnvironment({
    projectId: 'demo-ekonomia',
    firestore: { host, port: Number(port), rules: await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8') },
  });
  await env.clearFirestore();
  const db = dbFor('creator');
  const batch = writeBatch(db);
  batch.set(family(db), { members: ['creator'], memberNames: { creator: 'Creator' }, inviteCode: code });
  batch.set(doc(db, 'invites', code), { familyId: fid });
  batch.set(doc(db, 'families', fid, 'envelopes', 'food'), { balance: 0 });
  batch.set(doc(db, 'users', 'creator'), { familyId: fid });
  await assertSucceeds(batch.commit());
});

after(async () => { await env?.cleanup(); });

function join(db, uid, joinCode) {
  const batch = writeBatch(db);
  batch.update(family(db), { members: arrayUnion(uid), [`memberNames.${uid}`]: uid });
  const profile = { familyId: fid };
  if (joinCode !== undefined) profile.joinCode = joinCode;
  batch.set(doc(db, 'users', uid), profile);
  return batch.commit();
}

test('membership and budget access require a current invitation for this family', async () => {
  const db = dbFor('guest');
  const budget = doc(db, 'families', fid, 'envelopes', 'food');
  await assertFails(getDoc(budget));
  await assertFails(join(db, 'guest'));
  await assertFails(join(db, 'guest', 'BAD234'));
  assert.equal((await getDoc(doc(db, 'users', 'guest'))).exists(), false);

  const other = dbFor('neighbor');
  const otherBatch = writeBatch(other);
  otherBatch.set(doc(other, 'families', 'other'), { members: ['neighbor'], memberNames: { neighbor: 'Neighbor' }, inviteCode: 'DEF567' });
  otherBatch.set(doc(other, 'invites', 'DEF567'), { familyId: 'other' });
  await assertSucceeds(otherBatch.commit());
  await assertFails(join(db, 'guest', 'DEF567'));

  await assertFails(updateDoc(family(dbFor('creator')), { members: arrayUnion('guest') }));
  await assertFails(setDoc(doc(db, 'invites', 'BAD234'), { familyId: fid }));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'invites', code)));
  const invitation = await assertSucceeds(getDoc(doc(db, 'invites', code)));
  assert.equal(invitation.data().familyId, fid);
  await assertSucceeds(join(db, 'guest', code));
  await assertSucceeds(getDoc(budget));
  await assertSucceeds(updateDoc(budget, { balance: 1 }));

  await assertSucceeds(deleteDoc(doc(dbFor('creator'), 'invites', code)));
  await assertFails(join(dbFor('late'), 'late', code));
  await assertSucceeds(getDoc(budget));
});
