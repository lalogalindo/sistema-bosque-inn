import argon2 from 'argon2';

const ARGON2_OPTIONS: argon2.HashOptions = {
  type: argon2.argon2id,
  memoryCost: 19456, // 19 MiB (OWASP recommendation)
  timeCost: 2,
  parallelism: 1,
};

export function isArgon2Hash(value: string): boolean {
  return typeof value === 'string' && value.startsWith('$argon2id$');
}

export async function hashPassword(plain: string): Promise<string> {
  if (typeof plain !== 'string' || plain.length < 6 || plain.length > 128) {
    throw new Error('La contraseña debe tener entre 6 y 128 caracteres.');
  }
  return argon2.hash(plain, ARGON2_OPTIONS);
}

export async function verifyPassword(storedHash: string, plain: string): Promise<boolean> {
  if (!isArgon2Hash(storedHash) || typeof plain !== 'string' || plain.length === 0) {
    return false;
  }
  try {
    return await argon2.verify(storedHash, plain);
  } catch {
    return false;
  }
}
