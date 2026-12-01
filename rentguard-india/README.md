# RentGuard India

Replace heavy cash security deposits with a bank-backed guarantee bond. Tenants pay a one-time fee, landlords get bank-backed cover, partner banks earn a share of the fee and manage defaults.

| Part | Folder | Stack |
|---|---|---|
| Web app | `web/` | React 18, Vite, Tailwind |
| Mobile app | `mobile/` | React Native (Expo), StyleSheet |
| API | `backend/` | Node 20, Express, PostgreSQL |
| Risk service | `risk-service/` | Node, Express (KYC, credit, background adapters, sandbox only) |

## Run locally (Docker)

```bash
cp .env.example .env        # then replace every secret: openssl rand -hex 32
docker compose up --build
```
Web: http://localhost:8080 · API: http://localhost:4000/health

The API creates tables on boot. With `SEED_DEMO=true` it also creates demo users (password `Passw0rd!`):
`tenant@demo.in`, `landlord@demo.in`, `bank.a@demo.in`, `bank.b@demo.in`.

## Demo walkthrough
1. Tenant: complete KYC. Sandbox rule: the 4th PAN letter must be `P`.
2. Tenant: add a rental (landlord `landlord@demo.in`). The comparison panel shows cash deposit vs the one-time fee.
3. Tenant: run credit and background check. Sandbox scenarios by **first letter of the PAN**:
   - `ABCPE1234F` score 810, auto-approved
   - `BBCPE1234F` score 680, goes to bank manual review
   - `CBCPE1234F` score 500, auto-rejected
   - `DBCPE1234F` score 720 with a background flag, manual review
4. Tenant: pay the fee. Ledger splits it: platform / bank / GST. A bond is issued.
5. Landlord: accept the bond (declining reverses the fee in the ledger), later file a claim.
6. Bank: approve the claim. The landlord is paid, the tenant's liability is logged, and the bank tracks recovery events.

## Business rules (env-configurable)
Fee = `FEE_PERCENT`% of the deposit being replaced (min `FEE_MIN`) + GST. Split: `PLATFORM_SHARE_PERCENT`% platform, rest bank. Bank policy: score ≥ `BANK_AUTO_APPROVE_SCORE` with a clear background auto-approves; < `BANK_AUTO_REJECT_SCORE` auto-rejects; everything else goes to manual review at the partner bank with the fewest pending reviews.

## Deploy
- **Render:** push to GitHub, New > Blueprint (`render.yaml`). Set `RISK_SERVICE_KEY` on the API to the value generated for the risk service, `CORS_ORIGINS` to the web URL, `VITE_API_URL` to `https://<api>/api`.
- **AWS/GCP:** each folder has a Dockerfile. Use managed Postgres (RDS / Cloud SQL), set `DB_SSL=true`, keep the risk service private, and put secrets in Secrets Manager / Secret Manager.
- **Mobile:** `cd mobile && npm install && EXPO_PUBLIC_API_URL=https://<api>/api npx expo start`. Build with EAS.

## Before real money or real customers
This is an MVP. The following are sandboxed or missing and need real work (and, for several, regulatory approval):
- **Risk service** returns simulated results. Swap each handler for a licensed KYC provider (PAN/Aadhaar/DigiLocker) and a bureau (CIBIL/Experian/CRIF). Request/response shapes are already isolated.
- **Payments** are mocked in `POST /tenancies/:id/pay-fee`. Integrate Razorpay/Cashfree with webhook confirmation before issuing the bond.
- **The "bond" is a database record**, not a legal instrument. In India a bank guarantee must be issued by a licensed bank under RBI rules, so this model needs a bank partner and legal review. Claim payouts and recoveries are tracked here but not executed through real bank rails.
- Auth: JWT in localStorage (move to httpOnly cookies), no email/phone verification, no password reset, no MFA, no audit log, schema is created by a boot script rather than migrations.
- Data protection: PAN is AES-256-GCM encrypted and only the last 4 Aadhaar digits are stored. Review against the DPDP Act 2023 and UIDAI rules (consent, retention, breach process).
- Mobile uses StyleSheet with the web palette, not Tailwind. Add NativeWind if you want shared utility classes. Mobile covers sign-in and tenancy actions; KYC, rental creation and claims forms are web-only.
- No automated test suite yet. The API flow was verified end to end against a real PostgreSQL.
