import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb, schemaVersion, MIGRATIONS } from '../../src/main/db';
import { createStore, validateSettings, type Crypto } from '../../src/main/store';
import { DEFAULT_SETTINGS } from '../../src/shared/api';

// Stand-in for Electron safeStorage (real one = Windows DPAPI / macOS Keychain): reversible, but never plain text.
const fakeCrypto = (available = true): Crypto => ({
  isEncryptionAvailable: () => available,
  encryptString: (s) => Buffer.from([...Buffer.from(s)].map((b) => b ^ 0x5a)),
  decryptString: (b) => Buffer.from([...b].map((x) => x ^ 0x5a)).toString(),
});

test('database: migrations run once, version recorded, data survives reopening', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ecd-')), 'x.db');
  let db = openDb(file);
  assert.equal(schemaVersion(db), MIGRATIONS.at(-1)!.version);
  createStore(db, fakeCrypto()).setSettings({ language: 'en', speechRate: 0.75 });
  db.close();
  db = openDb(file); // second open: no migration error, data kept
  const s = createStore(db, fakeCrypto()).getSettings();
  assert.equal(s.language, 'en');
  assert.equal(s.speechRate, 0.75);
  assert.equal(s.theme, 'system');
  db.close();
});

test('settings: defaults, validation rejects bad values and unknown keys', () => {
  const store = createStore(openDb(':memory:'), fakeCrypto());
  assert.deepEqual(store.getSettings(), DEFAULT_SETTINGS);
  for (const bad of [{ language: 'fr' }, { theme: 'pink' }, { speechRate: 3 }, { speechRate: '1' }, { admin: true }, null, [], 'x']) {
    assert.throws(() => store.setSettings(bad), /invalid_settings/, JSON.stringify(bad));
  }
  assert.deepEqual(validateSettings({ microphoneId: 'abc', theme: 'dark' }), { microphoneId: 'abc', theme: 'dark' });
  assert.equal(store.setSettings({ theme: 'dark' }).theme, 'dark');
});

test('secrets: stored encrypted with only a 4-char hint, readable by the main process, never in plain text', () => {
  const db = openDb(':memory:');
  const store = createStore(db, fakeCrypto());
  const key = 'sk-ant-api03-abcdefghijklmnop-WXYZ';
  assert.throws(() => store.setSecret('anthropicApiKey', 'hello'), /invalid_key_format/);
  assert.throws(() => store.setSecret('anthropicApiKey', 'not-anthropic-key-1234567890'), /invalid_key_format/);
  assert.throws(() => store.setSecret('password', key), /invalid_secret/);
  const st = store.setSecret('anthropicApiKey', `  ${key}  `);
  assert.deepEqual(st.anthropicApiKey, { set: true, hint: 'WXYZ' });
  assert.equal(st.azureSpeechKey.set, false);
  const row = db.prepare('SELECT * FROM secrets').get() as { cipher: string };
  assert.ok(!row.cipher.includes('sk-ant') && !Buffer.from(row.cipher, 'base64').toString().includes('sk-ant'), 'no plain text on disk');
  assert.equal(store.readSecret('anthropicApiKey'), key);
  assert.equal(store.clearSecret('anthropicApiKey').anthropicApiKey.set, false);
  assert.equal(store.readSecret('anthropicApiKey'), null);
  // region
  assert.equal(store.setAzureRegion('westeurope').azureRegion, 'westeurope');
  assert.throws(() => store.setAzureRegion('mars'), /invalid_region/);
});

test('secrets: refused when the OS cannot encrypt (no plain-text fallback)', () => {
  const store = createStore(openDb(':memory:'), fakeCrypto(false));
  assert.equal(store.secretsStatus().encryptionAvailable, false);
  assert.throws(() => store.setSecret('azureSpeechKey', '0123456789abcdef0123456789abcdef'), /encryption_unavailable/);
});

test('window state is remembered', () => {
  const store = createStore(openDb(':memory:'), fakeCrypto());
  assert.equal(store.getWindowState(), null);
  store.setWindowState({ width: 1300, height: 850, x: 10, y: 20, maximized: false });
  assert.deepEqual(store.getWindowState(), { width: 1300, height: 850, x: 10, y: 20, maximized: false });
});
