import type { SavedShiftRecord } from './core'

export const SAVE_DB_NAME = 'fly-from-adler-secure-saves'
export const SAVE_DB_VERSION = 1
export const SAVE_KEY_STORE = 'keys'
export const SAVE_DATA_STORE = 'saves'
export const DEVICE_KEY_ID = 'device-save-key'
export const CURRENT_SHIFT_ID = 'current-shift'
export const MAX_SAVE_BYTES = 5 * 1024 * 1024 // 5 MiB
export const PBKDF2_ITERATIONS = 600_000
export const MIN_PASSPHRASE_LENGTH = 10

const DEVICE_AAD = 'fly-from-adler:v2:device-savedShift'
const FILE_AAD = 'fly-from-adler:v2:export-file'
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor'])
const LEGACY_STORAGE_KEY = 'tower.1.savedShift'

export interface EncryptedDeviceEnvelope {
  format: 'alder-save-v2'
  mode: 'device-aes-gcm'
  savedAt: number
  iv: Uint8Array
  ciphertext: Uint8Array
}

export interface EncryptedFileEnvelope {
  format: 'alder-save-v2'
  mode: 'passphrase-aes-gcm'
  kdf: 'PBKDF2-SHA256'
  iterations: number
  salt: string
  iv: string
  ciphertext: string
}

const enc = new TextEncoder()
const dec = new TextDecoder('utf-8', { fatal: true })

function toBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64')
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin)
}

function fromBase64(b64: string): Uint8Array {
  if (typeof b64 !== 'string' || !b64 || b64.length > MAX_SAVE_BYTES * 2) {
    throw new Error('Invalid encoded save payload.')
  }
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'))
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) throw new Error('Web Crypto API is unavailable in this context.')
  return subtle
}

export function safeJsonParse<T>(raw: string, maxBytes = MAX_SAVE_BYTES): T {
  if (typeof raw !== 'string') throw new Error('Invalid JSON input.')
  if (raw.length > maxBytes) throw new Error('Save data exceeds size limit.')
  return JSON.parse(raw, (key, value) => {
    if (FORBIDDEN_KEYS.has(key)) throw new Error('Forbidden property in JSON payload.')
    return value
  }) as T
}

export function isValidSavedShiftRecord(raw: unknown): raw is SavedShiftRecord {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false
  const rec = raw as Record<string, unknown>
  if (typeof rec.savedAt !== 'number' || !Number.isFinite(rec.savedAt)) return false
  if (rec.reason !== 'manual' && rec.reason !== 'auto') return false
  const meta = rec.meta as Record<string, unknown> | undefined
  if (!meta || typeof meta !== 'object') return false
  if (typeof meta.airport !== 'string' || typeof meta.seed !== 'string' || meta.seed.length > 32) return false
  if (typeof meta.mode !== 'string' || typeof meta.difficulty !== 'string' || typeof meta.grade !== 'string') return false
  for (const field of ['zulu', 'time', 'movements', 'safety', 'score', 'aircraftCount'] as const) {
    if (typeof meta[field] !== 'number' || !Number.isFinite(meta[field])) return false
  }
  const payload = rec.payload as Record<string, unknown> | undefined
  if (!payload || typeof payload !== 'object' || payload.version !== 1) return false
  if (!payload.options || typeof payload.options !== 'object' || !payload.state || typeof payload.state !== 'object') {
    return false
  }
  return true
}

export async function encryptPayloadWithKey(
  plaintext: string,
  key: CryptoKey,
  aad: string,
): Promise<{ iv: Uint8Array; ciphertext: Uint8Array }> {
  const bytes = enc.encode(plaintext)
  if (bytes.byteLength > MAX_SAVE_BYTES) throw new Error('Save payload exceeds 5 MB limit.')
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12))
  const buf = await getSubtle().encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv), additionalData: toArrayBuffer(enc.encode(aad)), tagLength: 128 },
    key,
    toArrayBuffer(bytes),
  )
  return { iv, ciphertext: new Uint8Array(buf) }
}

export async function decryptPayloadWithKey(
  iv: Uint8Array,
  ciphertext: Uint8Array,
  key: CryptoKey,
  aad: string,
): Promise<string> {
  if (iv.byteLength !== 12 || ciphertext.byteLength < 16 || ciphertext.byteLength > MAX_SAVE_BYTES + 64) {
    throw new Error('Malformed encrypted save envelope.')
  }
  const plainBuf = await getSubtle().decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv), additionalData: toArrayBuffer(enc.encode(aad)), tagLength: 128 },
    key,
    toArrayBuffer(ciphertext),
  )
  return dec.decode(new Uint8Array(plainBuf))
}

async function derivePassphraseKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
  usages: KeyUsage[],
): Promise<CryptoKey> {
  const subtle = getSubtle()
  const baseKey = await subtle.importKey('raw', toArrayBuffer(enc.encode(passphrase)), 'PBKDF2', false, ['deriveKey'])
  return subtle.deriveKey(
    { name: 'PBKDF2', salt: toArrayBuffer(salt), iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usages,
  )
}

export async function exportPassphraseSave(record: SavedShiftRecord, passphrase: string): Promise<string> {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`)
  }
  if (!isValidSavedShiftRecord(record)) throw new Error('Invalid shift record.')
  const serialized = JSON.stringify(record)
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16))
  const key = await derivePassphraseKey(passphrase, salt, PBKDF2_ITERATIONS, ['encrypt'])
  const { iv, ciphertext } = await encryptPayloadWithKey(serialized, key, FILE_AAD)
  const envelope: EncryptedFileEnvelope = {
    format: 'alder-save-v2',
    mode: 'passphrase-aes-gcm',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(ciphertext),
  }
  return JSON.stringify(envelope, null, 2)
}

export async function importPassphraseSave(rawFileText: string, passphrase: string): Promise<SavedShiftRecord> {
  if (!passphrase) throw new Error('Enter the passphrase used to lock this save.')
  const parsed = safeJsonParse<unknown>(rawFileText, MAX_SAVE_BYTES * 2)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid encrypted save file.')
  }
  const env = parsed as Partial<EncryptedFileEnvelope>
  if (
    env.format !== 'alder-save-v2' ||
    env.mode !== 'passphrase-aes-gcm' ||
    env.kdf !== 'PBKDF2-SHA256' ||
    typeof env.iterations !== 'number' ||
    !Number.isInteger(env.iterations) ||
    env.iterations < 100_000 ||
    env.iterations > 2_000_000 ||
    typeof env.salt !== 'string' ||
    typeof env.iv !== 'string' ||
    typeof env.ciphertext !== 'string'
  ) {
    throw new Error('Unsupported or corrupted encrypted save format.')
  }
  const salt = fromBase64(env.salt)
  const iv = fromBase64(env.iv)
  const ciphertext = fromBase64(env.ciphertext)
  if (salt.byteLength < 16) throw new Error('Invalid salt in save file.')
  const key = await derivePassphraseKey(passphrase, salt, env.iterations, ['decrypt'])
  let plaintext: string
  try {
    plaintext = await decryptPayloadWithKey(iv, ciphertext, key, FILE_AAD)
  } catch {
    throw new Error('Wrong passphrase or tampered save file.')
  }
  const record = safeJsonParse<unknown>(plaintext)
  if (!isValidSavedShiftRecord(record)) {
    throw new Error('Decrypted save payload failed validation.')
  }
  return record
}

function openSaveDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise(resolve => {
    try {
      const req = indexedDB.open(SAVE_DB_NAME, SAVE_DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(SAVE_KEY_STORE)) db.createObjectStore(SAVE_KEY_STORE)
        if (!db.objectStoreNames.contains(SAVE_DATA_STORE)) db.createObjectStore(SAVE_DATA_STORE)
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

function idbGet<T>(db: IDBDatabase, store: string, key: string): Promise<T | undefined> {
  return new Promise(resolve => {
    try {
      const tx = db.transaction(store, 'readonly')
      const req = tx.objectStore(store).get(key)
      req.onsuccess = () => resolve(req.result as T | undefined)
      req.onerror = () => resolve(undefined)
    } catch {
      resolve(undefined)
    }
  })
}

function idbPut(db: IDBDatabase, store: string, key: string, value: unknown): Promise<boolean> {
  return new Promise(resolve => {
    try {
      const tx = db.transaction(store, 'readwrite')
      tx.objectStore(store).put(value, key)
      tx.oncomplete = () => resolve(true)
      tx.onerror = () => resolve(false)
      tx.onabort = () => resolve(false)
    } catch {
      resolve(false)
    }
  })
}

function idbDelete(db: IDBDatabase, store: string, key: string): Promise<boolean> {
  return new Promise(resolve => {
    try {
      const tx = db.transaction(store, 'readwrite')
      tx.objectStore(store).delete(key)
      tx.oncomplete = () => resolve(true)
      tx.onerror = () => resolve(false)
    } catch {
      resolve(false)
    }
  })
}

async function getOrCreateDeviceKey(db: IDBDatabase): Promise<CryptoKey | null> {
  const existing = await idbGet<CryptoKey>(db, SAVE_KEY_STORE, DEVICE_KEY_ID)
  if (existing) return existing
  try {
    const key = await getSubtle().generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
    const ok = await idbPut(db, SAVE_KEY_STORE, DEVICE_KEY_ID, key)
    return ok ? key : null
  } catch {
    return null
  }
}

export async function saveEncryptedShift(record: SavedShiftRecord): Promise<{ ok: boolean; encrypted: boolean }> {
  if (!isValidSavedShiftRecord(record)) return { ok: false, encrypted: false }
  const db = await openSaveDb()
  if (!db) return { ok: false, encrypted: false }
  try {
    const key = await getOrCreateDeviceKey(db)
    if (!key) return { ok: false, encrypted: false }
    const serialized = JSON.stringify(record)
    const { iv, ciphertext } = await encryptPayloadWithKey(serialized, key, DEVICE_AAD)
    const env: EncryptedDeviceEnvelope = {
      format: 'alder-save-v2',
      mode: 'device-aes-gcm',
      savedAt: record.savedAt,
      iv,
      ciphertext,
    }
    const ok = await idbPut(db, SAVE_DATA_STORE, CURRENT_SHIFT_ID, env)
    if (ok) {
      try {
        localStorage.removeItem(LEGACY_STORAGE_KEY)
      } catch {
        /* ignore */
      }
    }
    return { ok, encrypted: ok }
  } catch {
    return { ok: false, encrypted: false }
  } finally {
    db.close()
  }
}

export async function loadEncryptedShift(
  legacyFallback?: () => SavedShiftRecord | null,
): Promise<{ record: SavedShiftRecord | null; tampered: boolean; migrated: boolean }> {
  const legacyRaw = legacyFallback?.() ?? null
  const validLegacy = legacyRaw && isValidSavedShiftRecord(legacyRaw) ? legacyRaw : null
  const db = await openSaveDb()
  if (db) {
    try {
      const env = await idbGet<EncryptedDeviceEnvelope>(db, SAVE_DATA_STORE, CURRENT_SHIFT_ID)
      if (env) {
        const key = await idbGet<CryptoKey>(db, SAVE_KEY_STORE, DEVICE_KEY_ID)
        if (
          !key ||
          env.format !== 'alder-save-v2' ||
          env.mode !== 'device-aes-gcm' ||
          !(env.iv instanceof Uint8Array) ||
          !(env.ciphertext instanceof Uint8Array)
        ) {
          return { record: null, tampered: true, migrated: false }
        }
        try {
          const plaintext = await decryptPayloadWithKey(env.iv, env.ciphertext, key, DEVICE_AAD)
          const parsed = safeJsonParse<unknown>(plaintext)
          if (!isValidSavedShiftRecord(parsed)) return { record: null, tampered: true, migrated: false }
          // Arbitrate by savedAt so a newer localStorage fallback save (written while IDB was down) is never shadowed.
          if (validLegacy && validLegacy.savedAt > parsed.savedAt) {
            const saved = await saveEncryptedShift(validLegacy)
            return { record: validLegacy, tampered: false, migrated: saved.encrypted }
          }
          return { record: parsed, tampered: false, migrated: false }
        } catch {
          return { record: null, tampered: true, migrated: false }
        }
      }
    } finally {
      db.close()
    }
  }

  // Seamless one-time migration from legacy plaintext localStorage save
  if (validLegacy) {
    const saved = await saveEncryptedShift(validLegacy)
    return { record: validLegacy, tampered: false, migrated: saved.encrypted }
  }
  return { record: null, tampered: false, migrated: false }
}

export async function deleteEncryptedShift(): Promise<void> {
  const db = await openSaveDb()
  if (db) {
    try {
      await idbDelete(db, SAVE_DATA_STORE, CURRENT_SHIFT_ID)
    } finally {
      db.close()
    }
  }
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY)
  } catch {
    /* ignore */
  }
}
