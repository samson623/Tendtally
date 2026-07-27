# TendTally

TendTally is a private family ledger for the work behind caring for someone:
time, mileage, expenses, receipts, contributions, and specific requests for
help.

The beta is deliberately focused:

- Account creation, email sign-in, password reset, and private family circles
- Care timer plus manual date, start-time, end-time, duration, and notes
- Mileage records with common trip templates, direct distance, or odometers
- On-device receipt OCR that fills merchant, date, total, and category
- Payer attribution and duplicate-expense warnings before confirmation
- Voice assistance that can split one update into care, mileage, and expenses
- Family roles, secure invitation links, reimbursements, and help requests
- Review, edit, and permanently delete records with creator/owner permissions
- Private receipt viewing, portable JSON data export, and account deletion
- Searchable care log and a shareable monthly report with category totals,
  evidence counts, CSV export, and print-to-PDF
- Mobile-first layouts with an installable web-app manifest
- No payments during beta

## Privacy position

TendTally is a consumer family-documentation product, not a medical record
system. The interface avoids requesting diagnoses, prescriptions, insurance
details, or clinical notes. It does not claim HIPAA compliance.

Receipt OCR runs locally in the browser. When a signed-in user confirms an
expense, the original receipt is stored in a private bucket protected by
row-level policies. Users should still avoid entering unnecessary medical
information.

## Local setup

Requirements: Node.js 22.13 or later.

```bash
npm install
copy .env.example .env.local
npm run dev
```

Without Supabase environment variables, the polished sample workspace remains
fully explorable and all demo records stay in memory.

## Supabase beta setup

1. Create a Supabase project on the free plan.
2. Apply `supabase/schema.sql` as a single named migration.
3. In Authentication, enable email/password and set the production Site URL.
4. Add local and production redirect URLs.
5. Deploy the authenticated account-deletion function:

```bash
supabase functions deploy delete-account
supabase secrets set ALLOWED_ORIGINS=https://tendtally.com,https://www.tendtally.com
```

6. Copy the project URL and publishable key into `.env.local`:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

The schema creates private tables, a private receipts bucket, immutable record
identities, invitation acceptance, and row-level security for every exposed
table. The deletion function verifies the caller, removes private receipt
objects, deletes their owned and authored data, and then deletes the Auth user.
Its service-role credential remains inside Supabase's function runtime. Never
add a Supabase service-role key to browser environment variables.

## Verification

```bash
npm run lint
npx tsc --noEmit
npm test
npm audit
```

The test suite verifies server-rendered product copy, receipt parsing,
multi-record voice parsing, required OCR assets, private storage configuration,
odometer support, and row-level-security coverage.

## Beta operating checklist

- Confirm real signup, email confirmation, sign-in, reset, and sign-out
- Create a care circle and accept an invitation with the exact invited email
- Test camera upload on iOS Safari and Android Chrome
- Confirm the scanned merchant, date, total, and category before saving
- Download a CSV and save a monthly report as PDF
- Edit and delete each record type; view a signed private receipt URL
- Download the JSON data export before testing permanent account deletion
- Review Supabase security and performance advisors after every migration
- Add a published Privacy Notice and Terms before inviting external testers
- Keep payments disabled until the beta workflow is stable
- Do not market the beta as HIPAA compliant

## Brand and domain

The working product name is **TendTally** and the intended domain is
`tendtally.com`. Domain availability can change at any time; purchase and DNS
configuration are separate from this repository.
