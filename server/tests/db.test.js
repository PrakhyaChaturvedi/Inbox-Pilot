import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyDatabaseConnection, isDbConnected } from '../db.js';
import { store } from '../services/store.js';

test('12. Database Connection Management & Resilient Verification', async () => {
  const result = await verifyDatabaseConnection();
  assert.ok(typeof result.connected === 'boolean');
  if (!result.connected) {
    assert.ok(result.error);
    // Repository handles offline/unconfigured DB cleanly
    const settings = await store.getSettings();
    assert.ok(settings);
    assert.ok(settings.timeZone);
  } else {
    assert.equal(isDbConnected(), true);
  }
});
