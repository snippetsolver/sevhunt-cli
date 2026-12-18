import { Entry } from "@napi-rs/keyring";
import type { components } from "./openapi.d.ts";
import { webcrypto } from "node:crypto";

type PublicKeyShare = components["schemas"]["PublicKeyShare"];
type EncryptionKeyMeta = components["schemas"]["EncryptionKeyMeta"];

type Crypto = typeof webcrypto;
type CryptoKey = webcrypto.CryptoKey;

export type KeyEncryptionKey = {
  id: string;
  kek: CryptoKey;
};

export type DataEncryptionKey = {
  dek: CryptoKey;
};

export type PrivateEncryptionKey = {
  id: string;
  privateKey: CryptoKey;
};

export type EncryptionErrorType = "PARSE_ERROR" | "MISSING_KEY";

export class EncryptionError extends Error {
  public type: EncryptionErrorType;

  constructor(message: string, type: EncryptionErrorType, options?: ErrorOptions) {
    super(message, options);
    this.name = "EncryptionError";
    this.type = type;
  }
}

export const base64_to_buf = (b64: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

const enc = new TextEncoder();
const dec = new TextDecoder();
// Caches the in-flight promise (not the resolved key) so concurrent decrypts that need
// the same key share a single PBKDF2 derivation. A Map is used because key IDs come
// from the server, and `in` on a plain object would match prototype names like
// "constructor".
const privateKeyCache = new Map<string, Promise<PrivateEncryptionKey | undefined>>();

export const getWrappingKeyFromPassword = async (
  crypto: Crypto,
  password: string,
  saltBase64: string,
): Promise<CryptoKey> => {
  const passwordKey = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, [
    "deriveKey",
  ]);
  const salt = base64_to_buf(saltBase64);
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt,
      iterations: 250000,
      hash: "SHA-256",
    },
    passwordKey,
    { name: "AES-GCM", length: 256 },
    true,
    ["wrapKey", "unwrapKey"],
  );
};

type ParseResult = {
  algo: "AES-GCM" | "AES-KW-ECDH" | "AES-GCM-PBKDF2";
  meta: string;
  data: string;
};

const parseEncryptedData = (encryptedData: string): ParseResult => {
  const parts = encryptedData.split(":");
  if (parts.length !== 4) {
    throw new EncryptionError(
      `Invalid encrypted data format, expected 4 parts but got ${parts.length}`,
      "PARSE_ERROR",
    );
  }
  if (parts[1] !== "AES-GCM" && parts[1] !== "AES-KW-ECDH" && parts[1] !== "AES-GCM-PBKDF2") {
    throw new EncryptionError("Invalid encrypted data format, unknown algorithm", "PARSE_ERROR");
  }
  return {
    algo: parts[1],
    meta: parts[2] as string,
    data: parts[3] as string,
  };
};

// Safely wraps getPassword in case the OS has no secure storage to read from.
export const getKeyringPassword = (account: string): string | null => {
  try {
    return new Entry("sevhunt_cli", account).getPassword();
  } catch {
    return null;
  }
};

const getStoredPrivateEncryptionKey = (
  crypto: Crypto,
  orgKeyMeta: Record<string, EncryptionKeyMeta>,
  keyId: string,
): Promise<PrivateEncryptionKey | undefined> => {
  let cached = privateKeyCache.get(keyId);
  if (!cached) {
    cached = loadStoredPrivateEncryptionKey(crypto, orgKeyMeta, keyId);
    privateKeyCache.set(keyId, cached);
  }
  return cached;
};

const loadStoredPrivateEncryptionKey = async (
  crypto: Crypto,
  orgKeyMeta: Record<string, EncryptionKeyMeta>,
  keyId: string,
): Promise<PrivateEncryptionKey | undefined> => {
  const keyMeta = Object.values(orgKeyMeta).find((km) => km.id === keyId);
  const ownerMeta = keyMeta?.ownerMeta;
  if (!ownerMeta) {
    return undefined;
  }
  let password: string | null = null;
  const envName = `SEVHUNT_DECRYPTION_PASSWORD_${keyMeta.version}`;
  if (process.env[envName]) {
    password = process.env[envName];
  } else {
    password = getKeyringPassword(`decryption_password:${keyId}`);
  }
  if (!password) {
    return undefined;
  }
  const kek = await getWrappingKeyFromPassword(crypto, password, ownerMeta.salt);
  return decryptPrivateKey(crypto, ownerMeta.encryptedPrivateKey, {
    kek,
    id: keyId,
  });
};

export const getDataEncryptionKeyFromShares = async (
  crypto: Crypto,
  keyMeta: Record<string, EncryptionKeyMeta>,
  keyShares: PublicKeyShare[],
): Promise<DataEncryptionKey> => {
  let ourPrivateKey: PrivateEncryptionKey | undefined;
  let theirPublicKeyJson: string | undefined;
  let dekEncrypted: string | undefined;
  // A failure for one key (e.g. a wrong password for one key version) should not stop
  // us from trying the remaining shares.
  const errors: unknown[] = [];
  const tryKey = async (keyId: string): Promise<PrivateEncryptionKey | undefined> => {
    try {
      return await getStoredPrivateEncryptionKey(crypto, keyMeta, keyId);
    } catch (e) {
      errors.push(e);
      return undefined;
    }
  };
  for (const keyShare of keyShares) {
    const pkeyA = await tryKey(keyShare.privateKeyIdA);
    if (pkeyA) {
      ourPrivateKey = pkeyA;
      theirPublicKeyJson = keyShare.publicKeyB;
      dekEncrypted = keyShare.dataEncryptionKey;
      break;
    }
    const pkeyB = await tryKey(keyShare.privateKeyIdB);
    if (pkeyB) {
      ourPrivateKey = pkeyB;
      theirPublicKeyJson = keyShare.publicKeyA;
      dekEncrypted = keyShare.dataEncryptionKey;
      break;
    }
  }
  if (!ourPrivateKey || !theirPublicKeyJson || !dekEncrypted) {
    const keyIds = keyShares.flatMap((k) => [k.privateKeyIdA, k.privateKeyIdB]);
    throw new EncryptionError(
      `No usable stored key found for key IDs: ${keyIds.join(", ")}`,
      "MISSING_KEY",
      errors.length > 0 ? { cause: new AggregateError(errors, "Key lookup errors") } : undefined,
    );
  }
  return await decryptDataEncryptionKeyECDH(
    crypto,
    dekEncrypted,
    ourPrivateKey,
    theirPublicKeyJson,
  );
};

export const decryptPrivateKey = async (
  crypto: Crypto,
  encryptedDataRaw: string,
  key: KeyEncryptionKey,
): Promise<PrivateEncryptionKey> => {
  const parsed = parseEncryptedData(encryptedDataRaw);
  if (parsed.algo !== "AES-GCM-PBKDF2") {
    throw new EncryptionError(`Unsupported algorithm ${parsed.algo}`, "PARSE_ERROR");
  }
  const encryptedDataBuff = base64_to_buf(parsed.data);
  const iv = encryptedDataBuff.slice(0, 12);
  const data = encryptedDataBuff.slice(12);
  const privateKey = await crypto.subtle.unwrapKey(
    "pkcs8",
    data,
    key.kek,
    {
      name: "AES-GCM",
      iv: iv,
    },
    {
      name: "ECDH",
      namedCurve: "P-384",
    },
    true,
    ["deriveKey"],
  );
  return {
    privateKey,
    id: key.id,
  };
};

export const decryptDataEncryptionKeyECDH = async (
  crypto: Crypto,
  encryptedData: string,
  ourPrivateKey: PrivateEncryptionKey,
  theirPublicKeyJson: string,
): Promise<DataEncryptionKey> => {
  const parsed = parseEncryptedData(encryptedData);
  if (parsed.algo !== "AES-KW-ECDH") {
    throw new EncryptionError(
      "Attempted to decrypt a data encryption key that was not using AES-KW-ECDH",
      "PARSE_ERROR",
    );
  }
  const theirPublicKey = await crypto.subtle.importKey(
    "jwk",
    JSON.parse(theirPublicKeyJson),
    {
      name: "ECDH",
      namedCurve: "P-384",
    },
    false,
    [],
  );
  const derivedKey = await crypto.subtle.deriveKey(
    {
      name: "ECDH",
      public: theirPublicKey,
    },
    ourPrivateKey.privateKey,
    {
      name: "AES-KW",
      length: 256,
    },
    false,
    ["wrapKey", "unwrapKey"],
  );
  // Note: We're planning on moving away from ECDH but we should have used HKDF
  // here as well.
  const buff = base64_to_buf(parsed.data);
  const dek = await crypto.subtle.unwrapKey(
    "raw",
    buff,
    derivedKey,
    "AES-KW",
    {
      name: "AES-GCM",
      length: 256,
    },
    true,
    ["encrypt", "decrypt"],
  );
  return {
    dek,
  };
};

export const decryptData = async (
  crypto: Crypto,
  encryptedDataRaw: string,
  key: DataEncryptionKey,
): Promise<string> => {
  const parsed = parseEncryptedData(encryptedDataRaw);
  if (parsed.algo !== "AES-GCM") {
    throw new EncryptionError(`Unsupported algorithm ${parsed.algo}`, "PARSE_ERROR");
  }
  const encryptedDataBuff = base64_to_buf(parsed.data);
  const iv = encryptedDataBuff.slice(0, 12);
  const data = encryptedDataBuff.slice(12);
  const decryptedContent = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: iv,
    },
    key.dek,
    data,
  );
  return dec.decode(decryptedContent);
};
