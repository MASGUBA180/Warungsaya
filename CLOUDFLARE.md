# Cloudflare deployment

The storefront is served as Worker assets. Customer registration and login use
the Worker API and the `customer_accounts` D1 table.

1. Create the database:

   ```sh
   npx wrangler d1 create warungsaya-db
   ```

2. Copy the returned database ID into `d1_databases[0].database_id` in
   `wrangler.jsonc`, replacing `REPLACE_WITH_D1_DATABASE_ID`.
3. Apply the schema:

   ```sh
   npx wrangler d1 migrations apply warungsaya-db --remote
   ```

4. Set a stable signing secret in Cloudflare. Do not commit it:

   ```sh
   npx wrangler secret put SESSION_SECRET
   ```

   Use a randomly generated secret with at least 32 bytes of entropy. Keep it
   unchanged between deployments so active customer sessions remain valid.
5. Deploy:

   ```sh
   npx wrangler deploy
   ```

Accounts previously stored in this browser are copied into D1 after a
successful local login. Customer order history and password-reset OTPs are not
stored by this D1 Worker yet.
