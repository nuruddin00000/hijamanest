# HijamaNest

Static HijamaNest booking website with Supabase authentication and booking storage.

## Razorpay payments — setup required before live use

The Razorpay integration is committed on the `feature/razorpay-payment-backend` branch and is not live until the branch is reviewed, merged, deployed, and configured.

### 1. Apply the database migration

1. Open the Supabase project connected to this site.
2. Open **SQL Editor**.
3. Review and run `supabase/RAZORPAY_PAYMENTS_MIGRATION.sql` once.
4. Confirm the `payment_transactions` table and `hijamanest_process_payment(text,text)` function exist.

The migration creates a private payment ledger, allows each customer to read only their own transaction rows, and restricts settlement to the server-side service role.

### 2. Configure Cloudflare Pages environment variables

Add these as **encrypted Production secrets / variables** for the Pages project:

- `SUPABASE_URL` — project URL.
- `SUPABASE_ANON_KEY` — publishable/anon key used to validate the signed-in customer session.
- `SUPABASE_SECRET_KEY` — server-only Supabase service-role credential with database write access. Never put this value in HTML, GitHub, or a public variable.
- `RAZORPAY_KEY_ID` — Razorpay API key ID.
- `RAZORPAY_KEY_SECRET` — Razorpay API key secret. Keep server-side only.
- `RAZORPAY_WEBHOOK_SECRET` — a strong webhook secret you choose in Razorpay and enter identically in Cloudflare.

Do not paste secret values into GitHub files or this chat.

### 3. Configure Razorpay webhook

In Razorpay Dashboard, configure the webhook URL:

`https://YOUR-PRODUCTION-DOMAIN/api/razorpay-webhook`

Subscribe to `payment.captured` and use the same webhook secret configured as `RAZORPAY_WEBHOOK_SECRET`.

### 4. Deploy and test

1. Review the pull request and merge it only after reviewing the code and migration.
2. Deploy the updated `main` branch to Cloudflare Pages with Functions enabled.
3. Keep Razorpay in **Test Mode** initially.
4. Sign in as a customer, create a booking, have the admin confirm it, then test the ₹100 advance payment.
5. Record cups and rate in the admin dashboard, then test the outstanding balance payment.
6. Confirm the payment ledger, customer bill, and admin collection all update once per captured payment.
7. Only switch to Live Mode after successful end-to-end tests and a small controlled live transaction.

### Payment flow

- Customer booking requests remain pending until the admin confirms availability.
- Confirmed customers can pay the ₹100 advance through Razorpay Checkout.
- Once cups and rate are recorded, the customer can pay the outstanding balance through Razorpay Checkout.
- The server verifies the checkout HMAC and independently checks Razorpay's payment record.
- A signed webhook processes captured payments as a second confirmation path.
- The database settlement function is idempotent so webhook and checkout confirmation do not double-count a payment.

### Important

- The website does not store card, UPI PIN, or banking credentials.
- Never expose the Supabase service-role credential or Razorpay key secret in browser code.
- A successful checkout screen alone is not proof of payment; rely on server verification and the Razorpay dashboard.
- Appointment availability and suitability still require direct confirmation by HijamaNest.
