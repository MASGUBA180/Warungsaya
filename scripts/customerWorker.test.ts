import assert from 'node:assert/strict';
import test from 'node:test';
import customerWorker from '../src/worker.ts';

interface CustomerRow {
  id: string;
  phone: string;
  passcode_hash: string;
  profile_json: string;
}

class MemoryD1 {
  private readonly rows = new Map<string, CustomerRow>();

  prepare(query: string) {
    let values: unknown[] = [];
    const statement = {
      bind: (...bound: unknown[]) => {
        values = bound;
        return statement;
      },
      first: async <T>() => {
        const [value] = values;
        const row = query.includes('WHERE phone = ?')
          ? [...this.rows.values()].find((item) => item.phone === value)
          : [...this.rows.values()].find((item) => item.id === value);
        return (row || null) as T | null;
      },
      run: async () => {
        const bound = values;
        if (query.startsWith('INSERT')) {
          const [id, phone, passcode_hash, profile_json] = bound as string[];
          this.rows.set(phone, {id, phone, passcode_hash, profile_json});
        } else if (query.includes('SET profile_json')) {
          const [profile_json, , id] = bound as string[];
          const row = [...this.rows.values()].find((item) => item.id === id);
          if (row) row.profile_json = profile_json;
        } else if (query.includes('SET passcode_hash')) {
          const [passcode_hash, , id] = bound as string[];
          const row = [...this.rows.values()].find((item) => item.id === id);
          if (row) row.passcode_hash = passcode_hash;
        }
        return {success: true};
      },
    };
    return statement;
  }
}

function makeEnv() {
  return {
    DB: new MemoryD1(),
    SESSION_SECRET: 'test-session-secret-for-worker-only',
    ASSETS: {fetch: async () => new Response('asset')},
  } as Parameters<typeof customerWorker.fetch>[1];
}

async function postJson(
  env: Parameters<typeof customerWorker.fetch>[1],
  path: string,
  body: Record<string, unknown>
) {
  return customerWorker.fetch(
    new Request(`https://shop.example${path}`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(body),
    }),
    env
  );
}

test('customer registration creates a login session and serves the profile', async () => {
  const env = makeEnv();
  const registerResponse = await postJson(env, '/api/customer/register', {
    name: 'Rina',
    phone: '085712345678',
    passcode: 'rahasia123',
  });
  assert.equal(registerResponse.status, 201);
  const registered = (await registerResponse.json()) as {
    customerToken: string;
    customer: {phone: string};
  };
  assert.equal(registered.customer.phone, '085712345678');

  const wrongPassword = await postJson(env, '/api/customer/login', {
    phone: '085712345678',
    passcode: 'salah123',
  });
  assert.equal(wrongPassword.status, 401);

  const loginResponse = await postJson(env, '/api/customer/login', {
    phone: '6285712345678',
    passcode: 'rahasia123',
  });
  assert.equal(loginResponse.status, 200);
  const login = (await loginResponse.json()) as {customerToken: string};

  const profileResponse = await customerWorker.fetch(
    new Request('https://shop.example/api/customer/me', {
      headers: {Authorization: `Bearer ${login.customerToken}`},
    }),
    env
  );
  assert.equal(profileResponse.status, 200);
  const profile = (await profileResponse.json()) as {
    customer: {name: string};
    orders: unknown[];
  };
  assert.equal(profile.customer.name, 'Rina');
  assert.deepEqual(profile.orders, []);
});
