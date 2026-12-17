interface D1Result {
  success: boolean;
}

interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<D1Result>;
}

interface D1Database {
  prepare(query: string): D1Statement;
}

interface WorkerEnv {
  ASSETS: {fetch(request: Request): Promise<Response>};
  DB: D1Database;
  SESSION_SECRET?: string;
}

interface CustomerRecord {
  id: string;
  phone: string;
  passcode_hash: string;
  profile_json: string;
}

interface CustomerProfile {
  id: string;
  name: string;
  phone: string;
  defaultAddress: string;
  savedCoords?: {lat: number; lng: number} | null;
  nickname?: string;
  email?: string;
  avatarPhoto?: string;
  gender?: string;
  birthDate?: string;
  secondaryPhone?: string;
  customerType?: string;
  businessName?: string;
  addressLabel?: string;
  rtRw?: string;
  landmark?: string;
  preferredDeliveryMethod?: string;
  preferredDeliveryZone?: string;
  preferredPaymentMethod?: string;
  preferredDeliverySlot?: string;
  defaultDeliveryNote?: string;
  allowPromoWhatsapp?: boolean;
  createdAt: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'},
  });
}

function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) return `0${digits.slice(2)}`;
  if (digits.startsWith('8')) return `0${digits}`;
  return digits;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalized + '='.repeat((4 - (normalized.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.length);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

async function getSigningKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    {name: 'HMAC', hash: 'SHA-256'},
    false,
    ['sign', 'verify']
  );
}

async function createToken(customer: CustomerProfile, secret: string): Promise<string> {
  const payload = base64UrlEncode(
    encoder.encode(
      JSON.stringify({
        tokenKind: 'customer',
        id: customer.id,
        exp: Date.now() + SESSION_DURATION_MS,
      })
    )
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    await getSigningKey(secret),
    encoder.encode(payload)
  );
  return `${payload}.${base64UrlEncode(new Uint8Array(signature))}`;
}

async function readCustomerToken(
  request: Request,
  secret: string
): Promise<string | null> {
  const authorization = request.headers.get('Authorization') || '';
  if (!authorization.startsWith('Bearer ')) return null;
  const [payload, signature, ...rest] = authorization.slice(7).trim().split('.');
  if (!payload || !signature || rest.length) return null;
  try {
    const valid = await crypto.subtle.verify(
      'HMAC',
      await getSigningKey(secret),
      toArrayBuffer(base64UrlDecode(signature)),
      encoder.encode(payload)
    );
    if (!valid) return null;
    const claims = JSON.parse(decoder.decode(base64UrlDecode(payload))) as {
      tokenKind?: string;
      id?: string;
      exp?: number;
    };
    if (
      claims.tokenKind !== 'customer' ||
      typeof claims.id !== 'string' ||
      typeof claims.exp !== 'number' ||
      claims.exp <= Date.now()
    ) {
      return null;
    }
    return claims.id;
  } catch {
    return null;
  }
}

async function hashPasscode(passcode: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passcode),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {name: 'PBKDF2', hash: 'SHA-256', salt: toArrayBuffer(salt), iterations: 100_000},
    key,
    256
  );
  return `pbkdf2:100000:${base64UrlEncode(salt)}:${base64UrlEncode(new Uint8Array(bits))}`;
}

async function verifyPasscode(passcode: string, stored: string): Promise<boolean> {
  const [algorithm, iterationsText, saltText, hashText] = stored.split(':');
  const iterations = Number(iterationsText);
  if (
    algorithm !== 'pbkdf2' ||
    !Number.isInteger(iterations) ||
    iterations < 100_000 ||
    !saltText ||
    !hashText
  ) {
    return false;
  }
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(passcode),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt: toArrayBuffer(base64UrlDecode(saltText)),
        iterations,
      },
      key,
      256
    );
    const actual = new Uint8Array(bits);
    const expected = base64UrlDecode(hashText);
    if (actual.length !== expected.length) return false;
    let difference = 0;
    for (let index = 0; index < actual.length; index += 1) {
      difference |= actual[index] ^ expected[index];
    }
    return difference === 0;
  } catch {
    return false;
  }
}

function parseProfile(record: CustomerRecord): CustomerProfile {
  return {...JSON.parse(record.profile_json), id: record.id, phone: record.phone} as CustomerProfile;
}

function sanitizeProfile(
  incoming: Record<string, unknown>,
  id: string,
  phone: string,
  createdAt: string
): CustomerProfile {
  const name = String(incoming.name || '').trim().slice(0, 100);
  const address = String(incoming.defaultAddress || '').trim().slice(0, 300);
  const email = String(incoming.email || '').trim().toLowerCase().slice(0, 120);
  const coords =
    incoming.savedCoords &&
    typeof incoming.savedCoords === 'object' &&
    Number.isFinite(Number((incoming.savedCoords as {lat?: unknown}).lat)) &&
    Number.isFinite(Number((incoming.savedCoords as {lng?: unknown}).lng))
      ? {
          lat: Number((incoming.savedCoords as {lat: unknown}).lat),
          lng: Number((incoming.savedCoords as {lng: unknown}).lng),
        }
      : null;
  return {
    id,
    name,
    phone,
    defaultAddress: address || 'Gang Makam, Gunung Batin Udik',
    savedCoords: coords,
    nickname: String(incoming.nickname || '').trim().slice(0, 40),
    email: email && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email : '',
    avatarPhoto: String(incoming.avatarPhoto || '').slice(0, 300_000),
    gender: ['L', 'P'].includes(String(incoming.gender)) ? String(incoming.gender) : '',
    birthDate: /^\d{4}-\d{2}-\d{2}$/.test(String(incoming.birthDate || ''))
      ? String(incoming.birthDate)
      : '',
    secondaryPhone: String(incoming.secondaryPhone || '').slice(0, 20),
    customerType: incoming.customerType === 'WARUNG_USAHA' ? 'WARUNG_USAHA' : 'PRIBADI',
    businessName: String(incoming.businessName || '').trim().slice(0, 80),
    addressLabel: ['RUMAH', 'WARUNG', 'KANTOR', 'LAINNYA'].includes(
      String(incoming.addressLabel)
    )
      ? String(incoming.addressLabel)
      : 'RUMAH',
    rtRw: String(incoming.rtRw || '').trim().slice(0, 40),
    landmark: String(incoming.landmark || '').trim().slice(0, 140),
    preferredDeliveryMethod: ['cod', 'pickup'].includes(
      String(incoming.preferredDeliveryMethod)
    )
      ? String(incoming.preferredDeliveryMethod)
      : '',
    preferredDeliveryZone: ['SEKITAR_GANG_MAKAM', 'LUAR_GANG_MAKAM'].includes(
      String(incoming.preferredDeliveryZone)
    )
      ? String(incoming.preferredDeliveryZone)
      : '',
    preferredPaymentMethod: ['PAY_ON_DELIVERY', 'QRIS', 'TRANSFER', 'EWALLET'].includes(
      String(incoming.preferredPaymentMethod)
    )
      ? String(incoming.preferredPaymentMethod)
      : '',
    preferredDeliverySlot: ['PAGI', 'SIANG', 'SORE', 'BEBAS'].includes(
      String(incoming.preferredDeliverySlot)
    )
      ? String(incoming.preferredDeliverySlot)
      : '',
    defaultDeliveryNote: String(incoming.defaultDeliveryNote || '').trim().slice(0, 200),
    allowPromoWhatsapp: Boolean(incoming.allowPromoWhatsapp),
    createdAt,
  };
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const value: unknown = await request.json();
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

async function findCustomerById(db: D1Database, id: string): Promise<CustomerRecord | null> {
  return db
    .prepare(
      'SELECT id, phone, passcode_hash, profile_json FROM customer_accounts WHERE id = ?'
    )
    .bind(id)
    .first<CustomerRecord>();
}

async function findCustomerByPhone(
  db: D1Database,
  phone: string
): Promise<CustomerRecord | null> {
  return db
    .prepare(
      'SELECT id, phone, passcode_hash, profile_json FROM customer_accounts WHERE phone = ?'
    )
    .bind(phone)
    .first<CustomerRecord>();
}

async function handleApi(request: Request, env: WorkerEnv): Promise<Response> {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) {
    return json(
      {error: 'SESSION_SECRET harus dikonfigurasi dengan secret acak minimal 32 karakter.'},
      503
    );
  }

  const {pathname} = new URL(request.url);
  const method = request.method.toUpperCase();

  if (pathname === '/api/customer/register' && method === 'POST') {
    const body = await readJson(request);
    if (!body) return json({error: 'Data pendaftaran tidak valid.'}, 400);
    const name = String(body.name || '').trim();
    const phone = normalizePhone(String(body.phone || ''));
    const passcode = String(body.passcode || '');
    const email = String(body.email || '').trim();
    if (name.length < 2 || phone.length < 8 || passcode.length < 6) {
      return json(
        {error: 'Nama minimal 2 karakter, nomor HP valid, dan kata sandi minimal 6 karakter.'},
        400
      );
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return json({error: 'Format email opsional tidak valid.'}, 400);
    }
    if (await findCustomerByPhone(env.DB, phone)) {
      return json({error: 'Nomor HP ini sudah terdaftar. Silakan masuk.'}, 409);
    }
    const now = new Date().toISOString();
    const id = `cst-${crypto.randomUUID().slice(0, 8)}`;
    const profile = sanitizeProfile(body, id, phone, now);
    await env.DB.prepare(
      'INSERT INTO customer_accounts (id, phone, passcode_hash, profile_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
      .bind(id, phone, await hashPasscode(passcode), JSON.stringify(profile), now, now)
      .run();
    return json({customerToken: await createToken(profile, env.SESSION_SECRET), customer: profile}, 201);
  }

  if (pathname === '/api/customer/login' && method === 'POST') {
    const body = await readJson(request);
    if (!body) return json({error: 'Data login tidak valid.'}, 400);
    const phone = normalizePhone(String(body.phone || ''));
    const passcode = String(body.passcode || '');
    if (!phone || !passcode) return json({error: 'Nomor HP dan kata sandi wajib diisi.'}, 400);
    const customer = await findCustomerByPhone(env.DB, phone);
    if (!customer || !(await verifyPasscode(passcode, customer.passcode_hash))) {
      return json({error: 'Nomor HP atau kata sandi salah.'}, 401);
    }
    const profile = parseProfile(customer);
    return json({customerToken: await createToken(profile, env.SESSION_SECRET), customer: profile});
  }

  if (pathname === '/api/customer/migrate' && method === 'POST') {
    const body = await readJson(request);
    const phone = normalizePhone(String(body?.phone || ''));
    const passcode = String(body?.passcode || '');
    const rawProfile =
      body?.customer && typeof body.customer === 'object'
        ? (body.customer as Record<string, unknown>)
        : null;
    if (!rawProfile || phone.length < 8 || passcode.length < 6) {
      return json({error: 'Data migrasi akun tidak valid.'}, 400);
    }
    if (await findCustomerByPhone(env.DB, phone)) {
      return json({error: 'Akun dengan nomor HP ini sudah tersimpan di server.'}, 409);
    }
    const now = new Date().toISOString();
    const id = `cst-${crypto.randomUUID().slice(0, 8)}`;
    const profile = sanitizeProfile({...rawProfile, phone}, id, phone, now);
    await env.DB.prepare(
      'INSERT INTO customer_accounts (id, phone, passcode_hash, profile_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
      .bind(id, phone, await hashPasscode(passcode), JSON.stringify(profile), now, now)
      .run();
    return json({customerToken: await createToken(profile, env.SESSION_SECRET), customer: profile}, 201);
  }

  const customerId = await readCustomerToken(request, env.SESSION_SECRET);
  if (!customerId) return json({error: 'Silakan masuk ke akun pelanggan terlebih dahulu.'}, 401);
  const customer = await findCustomerById(env.DB, customerId);
  if (!customer) return json({error: 'Akun pelanggan tidak ditemukan.'}, 401);
  const profile = parseProfile(customer);

  if (pathname === '/api/customer/me' && method === 'GET') {
    return json({customer: profile, orders: [], complaints: [], kasbon: []});
  }
  if (pathname === '/api/customer/orders' && method === 'GET') {
    return json({orders: []});
  }
  if (pathname === '/api/customer/profile' && method === 'PATCH') {
    const body = await readJson(request);
    if (!body) return json({error: 'Data profil tidak valid.'}, 400);
    const nextName = String(body.name ?? profile.name).trim();
    const nextAddress = String(body.defaultAddress ?? profile.defaultAddress).trim();
    const nextEmail = String(body.email ?? profile.email ?? '').trim();
    if (nextName.length < 2 || nextAddress.length < 4) {
      return json({error: 'Nama atau alamat tidak valid.'}, 400);
    }
    if (nextEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(nextEmail)) {
      return json({error: 'Format email opsional tidak valid.'}, 400);
    }
    const nextProfile = sanitizeProfile(
      {...profile, ...body, name: nextName, defaultAddress: nextAddress},
      profile.id,
      profile.phone,
      profile.createdAt
    );
    await env.DB.prepare(
      'UPDATE customer_accounts SET profile_json = ?, updated_at = ? WHERE id = ?'
    )
      .bind(JSON.stringify(nextProfile), new Date().toISOString(), customerId)
      .run();
    return json({customer: nextProfile});
  }
  if (pathname === '/api/customer/password' && method === 'PATCH') {
    const body = await readJson(request);
    if (!body) return json({error: 'Data kata sandi tidak valid.'}, 400);
    const currentPasscode = String(body.currentPasscode || '');
    const newPasscode = String(body.newPasscode || '');
    if (!(await verifyPasscode(currentPasscode, customer.passcode_hash))) {
      return json({error: 'Kata sandi saat ini tidak cocok.'}, 403);
    }
    if (newPasscode.length < 6) return json({error: 'Kata sandi baru minimal 6 karakter.'}, 400);
    await env.DB.prepare(
      'UPDATE customer_accounts SET passcode_hash = ?, updated_at = ? WHERE id = ?'
    )
      .bind(await hashPasscode(newPasscode), new Date().toISOString(), customerId)
      .run();
    return json({updated: true});
  }

  return json({error: 'Layanan pelanggan tidak tersedia.'}, 404);
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const pathname = new URL(request.url).pathname;
    if (pathname.startsWith('/api/customer/')) {
      return handleApi(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
