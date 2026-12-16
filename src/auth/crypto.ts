import { argon2id } from "hash-wasm";

const WORDLIST = [
  "apple", "amber", "acorn", "breeze", "butter", "blush", "berry", "brook",
  "cloud", "clover", "coral", "cozy", "daisy", "dawn", "dew", "dream",
  "echo", "elm", "ember", "fern", "fawn", "finch", "flora", "fluff",
  "frost", "garden", "glow", "grain", "grove", "hazel", "honey", "ivory",
  "jade", "jolly", "kelp", "kite", "koala", "lavender", "leaf", "lemon",
  "lilac", "lime", "linen", "lotus", "lunar", "maple", "meadow", "melon",
  "mint", "mist", "moon", "moss", "muffin", "nectar", "nest", "noodle",
  "oak", "oat", "olive", "opal", "orchid", "otter", "palm", "peach",
  "pearl", "pebble", "petal", "pine", "plum", "pond", "poppy", "puff",
  "rain", "reed", "ripple", "robin", "rose", "sage", "sand", "seed",
  "shell", "sky", "snow", "soft", "solar", "spark", "sprout", "star",
  "stone", "straw", "sugar", "sun", "sunny", "swan", "sweet", "tea",
  "thyme", "tide", "tulip", "twig", "velvet", "violet", "warm", "wave",
  "wheat", "willow", "wind", "wren", "yarrow", "yarn", "zephyr", "zest",
  "apricot", "bamboo", "blossom", "canyon", "cedar", "cherry", "citrus", "cocoa",
  "cosmos", "creek", "cricket", "crocus", "dune", "feather", "fig", "glowworm",
];

export function randomBytes(len = 16): Uint8Array {
  const buf = new Uint8Array(len);
  crypto.getRandomValues(buf);
  return buf;
}

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function fromHex(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Derives a 32-byte verifier/key using Argon2id (hash-wasm) with PBKDF2-SHA256 fallback
 * if WebAssembly is blocked by the environment.
 */
export async function deriveSlowKeyHex(secret: string, saltHex: string, iterations = 2): Promise<string> {
  const salt = fromHex(saltHex);
  try {
    return await argon2id({
      password: secret,
      salt,
      parallelism: 1,
      iterations,
      memorySize: 16384, // 16 MiB — responsive on mobile & web
      hashLength: 32,
      outputType: "hex",
    });
  } catch {
    const enc = new TextEncoder();
    const keyMat = await crypto.subtle.importKey("raw", enc.encode(secret), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: salt.buffer as ArrayBuffer, iterations: 120_000, hash: "SHA-256" },
      keyMat,
      256,
    );
    return toHex(new Uint8Array(bits));
  }
}

export function generateSaltHex(): string {
  return toHex(randomBytes(16));
}

export function generateRecoveryPhrase(wordCount = 12): string {
  const bytes = randomBytes(wordCount);
  const words: string[] = [];
  for (let i = 0; i < wordCount; i++) {
    words.push(WORDLIST[bytes[i] % WORDLIST.length]);
  }
  return words.join(" ");
}

export function normalizeRecoveryPhrase(phrase: string): string {
  return phrase.trim().toLowerCase().replace(/\s+/g, " ");
}

export async function aesGcmEncrypt(plaintext: Uint8Array, password: string): Promise<{
  saltHex: string;
  ivBase64: string;
  cipherBase64: string;
}> {
  const saltHex = generateSaltHex();
  const keyHex = await deriveSlowKeyHex(password, saltHex);
  const keyBytes = fromHex(keyHex);
  const iv = randomBytes(12);
  const cryptoKey = await crypto.subtle.importKey("raw", keyBytes.buffer as ArrayBuffer, "AES-GCM", false, ["encrypt"]);
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
    cryptoKey,
    plaintext.buffer as ArrayBuffer,
  );
  return {
    saltHex,
    ivBase64: toBase64(iv),
    cipherBase64: toBase64(new Uint8Array(cipher)),
  };
}

export async function aesGcmDecrypt(
  payload: { saltHex: string; ivBase64: string; cipherBase64: string },
  password: string,
): Promise<Uint8Array> {
  const keyHex = await deriveSlowKeyHex(password, payload.saltHex);
  const keyBytes = fromHex(keyHex);
  const iv = fromBase64(payload.ivBase64);
  const cipher = fromBase64(payload.cipherBase64);
  const cryptoKey = await crypto.subtle.importKey("raw", keyBytes.buffer as ArrayBuffer, "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
    cryptoKey,
    cipher.buffer as ArrayBuffer,
  );
  return new Uint8Array(plain);
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes.buffer as ArrayBuffer);
  return toHex(new Uint8Array(digest));
}
