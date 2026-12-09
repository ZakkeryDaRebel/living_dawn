# Living Dawn Website

## Summary

The purpose of this project is to help my wife by building a website to promote her buisness. My goal is to create a functional website that both shares the information that my wife would like to share, attract customers, and promote events that my wife is holding to get others to come and attend.

## ERD sketch

![ERD Design](EDR_Design.png)

## System Design

For my System Design, I still need to figure out if I want to use Firebase or not. The first diagram is my origianl idea, and the second diagram is the system design if I used Firebase instead

![Supabase System Design](./System_Design_Supabase.png)

![Firebase System Design](System_Design_Firebase.png)

## MVP app structure

- `src/component/` contains React pages and navigation.
- `src/component/userInfo/` provides `useUserInfo`, `useUserInfoActions`, and `useSupabaseConnection` through a shared provider. Supabase Auth remains the session source of truth; the hook does not duplicate tokens into app-managed storage.
- `src/presenter/` contains page presenters and view interfaces. Presenters do not import React; they share the generic `Presenter<V, S>` base class for view/service storage and failure reporting.
- `src/model/` contains the abstract service parent, Supabase service and its factory, and shared application types.
- `supabase/migrations/` contains the PostgreSQL schema, row-level security policies, capacity validation, booking RPCs, and account data-retention behavior.
- `supabase/functions/delete-account/` contains the authenticated Edge Function that verifies the signed-in user and confirmation phrase before deleting a customer account.
- `supabase/functions/embed-blog-post/` creates one OpenAI embedding per non-empty Markdown block, using a Supabase Edge Function secret so the API key never reaches the browser.
- `supabase/functions/ask-living-dawn/` retrieves published Living Dawn content, creates a grounded response with citations, and directs questions without enough site evidence to the coach contact address.

Presenters receive a typed service factory so unit tests can supply mocked service instances. `ManagementPresenter` validates and normalizes Coach Studio form input before sending typed values to the model.

## Current architecture diagrams

See [the website diagrams](docs/website-diagrams.md) for the current route map, service data model, Model–View–Presenter layers, booking sequences, role boundaries, and RAG request flow.

The app reads `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from the root `config.public.json`. Until those values are set, the calendar displays a sample schedule. Apply the migrations in the Supabase SQL editor or with the Supabase CLI before using signup and booking. Do not put a Supabase secret or service-role key in the browser app.

## Tests

- `npm test` runs the Jest unit tests (presenters with `ts-mockito`) and integration tests.
- `npm run test:e2e` runs the Playwright browser tests for pages available to signed-out visitors, including desktop, tablet, and mobile layouts. Install its browser once with `npx playwright install chromium`.
- `npm run test:e2e:preview` runs authenticated browser and database-permission checks against the HTTPS development branch URL in `config.public.json` → `VERCEL_DEVELOPMENT_URL`. It reads the expected development Supabase URL and publishable key from `SUPABASE_DEV_URL` and `SUPABASE_DEV_PUBLISHABLE_KEY`, and verifies the deployed Preview uses both before signing in or booking. The `PW_CUSTOMER_*`, `PW_COACH_*`, and `VERCEL_AUTOMATION_BYPASS_SECRET` values can be stored in the gitignored `config.dev.tests.json`; shell environment values override the file. Test emails default to the seeded Talia and Jordan accounts if omitted. Add `PW_SECOND_CUSTOMER_EMAIL` and `PW_SECOND_CUSTOMER_PASSWORD` to run full-session and simultaneous last-seat checks. Add `PW_ADMIN_EMAIL` and `PW_ADMIN_PASSWORD` to run admin permission checks. The bypass secret is sent only to the Preview domain to pass Vercel Deployment Protection.
- `npm run test:all` runs Jest, the local anonymous browser tests, and the authenticated Preview tests in sequence. The booking E2E reserves the second seeded Slow Flow Yoga session once, then verifies/reuses it on later runs.
- The registration check is opt-in because it sends a real confirmation email: set `PW_ENABLE_SIGNUP_TEST=1`, `PW_SIGNUP_EMAIL_BASE` to an inbox that accepts plus-addresses, and `PW_SIGNUP_PASSWORD` before running the Preview suite. Each run generates a unique plus-address.

The Supabase model integration tests use mocked HTTP responses, and the local anonymous browser suite intercepts Supabase REST calls. The authenticated Preview suite intentionally uses the development project and never targets production. It creates and cancels isolated sessions/bookings to exercise capacity, duplicate attempts, and simultaneous last-seat reservations. The expired-hold check uses the development seed fixture `20000000-0000-4000-8000-000000000007`; rerun `supabase/development_seed.sql` in the development project after updating the seed. Signup remains opt-in because it sends a verification email.

The development Preview suite is separate from the mocked local browser suite. It reads expected Preview and Supabase settings from `config.public.json` and test-account credentials from the gitignored `config.dev.tests.json` or shell environment; never commit test passwords to source files.

## Ask Living Dawn (website-only RAG)

The site-wide **Ask Living Dawn** chat bubble answers from published Home and About copy, coach profiles, services, upcoming public sessions, Journal paragraphs and podcast information. Home and About copy lives in `site_content`, which also feeds the public pages. Published page blocks, coaches, services, sessions and podcasts are synchronized into the existing `content_chunks` vector index when a question is asked; changed copy is re-embedded and unchanged content reuses its embedding. Journal paragraphs use the existing `embed-blog-post` function. The answer function searches only this site's published data, cites its sources, and directs visitors to `fakeEmail@livingdawn.test` when the retrieved information does not support a useful answer. Requests are limited to 12 per hour per request fingerprint.

To update the Home or About copy, open Supabase → **Table Editor → `site_content`** and edit the relevant published row. Keep `content_key` stable, change `title`, `body`, `eyebrow`, or `accent_text`, and leave `is_published` enabled to show the block. The public page reads the new text on its next load; Ask Living Dawn detects the change and refreshes its embedding the next time someone asks a question. Set `is_published` off to hide a block and remove it from RAG results. The table is readable by visitors only for published rows and writable only by admins.

For each Supabase project:

1. Apply `supabase/migrations/20261219000000_living_dawn_rag.sql` after the existing migrations, then apply `supabase/migrations/20261220000000_public_site_content.sql`. The second migration creates and seeds `site_content`, and adds the Home/About/coach sources to the published RAG search policy.
2. Set the `OPENAI_API_KEY` Edge Function secret. Set `PUBLIC_SITE_URL` to that project's public website origin so citations open the right page.
3. Deploy `ask-living-dawn` with JWT verification disabled so anonymous website visitors can use it. For example, run `supabase functions deploy ask-living-dawn --no-verify-jwt --project-ref <project-ref>`. `embed-blog-post` does not need redeploying for the Home/About source change; deploy it separately if it has not been deployed yet or its code changes later. The public RAG function exposes only published content and enforces its own request limit.
4. The Home and About copy is seeded by the migration. You can also publish a service, session, Journal post with `embedding_status = 'ready'`, or podcast episode before testing questions about those sources. No API key is needed in Vercel or frontend config.

The answer model receives only the user's question and retrieved website passages, has no browsing tools, and must cite supplied passages. If retrieval is weak or the model cannot cite its answer, the function returns the coach contact fallback. The browser never receives embeddings, Supabase service-role credentials, or the OpenAI key.

## Booking cancellation and account deletion

Customers can cancel their own upcoming `pending_payment` or `confirmed` bookings from My account. The `cancel_my_booking` database function checks ownership, status, and session start time, then cancels unpaid payment attempts. Completed payments are not automatically refunded.

To enable the account actions in a Supabase project:

1. Apply `20261203000000_account_booking_actions.sql` after the initial schema and Coach Studio migrations. Apply it to both development and production projects.
2. Deploy `supabase/functions/delete-account/` to each project with the Supabase CLI, for example `supabase functions deploy delete-account --project-ref <project-ref>`.
3. The Edge Function requires Supabase's built-in publishable and secret key environment variables. It uses the secret key only inside the function, verifies the caller's JWT and exact confirmation phrase, and rejects coach/admin accounts so managed services cannot be orphaned.

Account deletion removes the Auth user, profile, and newsletter subscription for that email. Future bookings are canceled, booking and payment records are retained with the customer identity detached, and any completed payment still needs to be handled with the coach. The confirmation must be exactly `I agree to delete my account <signed-in email>`; the final button stays disabled until it matches, and the user can cancel before confirming.

## Account authentication setup

The account page supports email/password registration and login, email verification, password reset, Google OAuth, and email magic links through Supabase Auth. In the Supabase dashboard:

1. Enable email confirmations under **Authentication → Sign In / Providers**.
2. Add your local app URL and deployed Vercel domain under **Authentication → URL Configuration**. Add Vercel preview domains if you want auth links to return to preview deployments.
3. To enable Google sign-in, enable the Google provider and add its OAuth client credentials and Supabase callback URL.
4. To send Auth email through Resend, verify a sending domain in Resend, then configure Custom SMTP under **Authentication → SMTP Settings**: host `smtp.resend.com`, port `465`, username `resend`, password your Resend API key, and a From address on the verified domain.

Keep the Resend API key in Supabase's SMTP password setting. Never add it to `config.public.json` or frontend code. Actual delivery volume is subject to Resend account limits and Supabase Auth rate limits.

## Security, recovery, and operations

- `vercel.json` applies a Content Security Policy and browser security headers to deployed pages. If the site begins using another image, font, script, or API host, add only that exact host to the corresponding CSP directive and review the change before deployment.
- The Edge Functions use an exact origin allowlist for browser requests. Set the Supabase Edge Function secret `CORS_ALLOWED_ORIGINS` in every project to a comma-separated list of exact origins, including the production site and only the Preview/local origins you actively use. Do not use `*`. The `PUBLIC_SITE_URL` origin is also accepted when set. CORS is a browser boundary; function authentication and database authorization remain required.
- Apply `20261220000000_edge_action_rate_limits.sql` to each project before deploying the updated `embed-blog-post` function. It caps blog embedding requests per admin account to 20 per hour. The public RAG function retains its per-request fingerprint limit.
- In Supabase Authentication settings, use a strong password policy, enable leaked-password protection when the plan supports it, and keep email/password recovery and provider rate limits configured. Review Auth URL allowlists so sign-in and recovery redirects go only to your local app and owned production/Preview origins. This app does not yet include TOTP enrollment/challenge screens or enforce the `aal2` claim in privileged database policies; implement those together before treating coach/admin MFA as enforced.
- Supabase Auth handles login abuse controls; review its authentication logs and configure CAPTCHA/rate limits for sign-up, password recovery, and OTP flows if abuse appears. The app does not log passwords, bearer tokens, or request bodies. Edge Function logs record only coarse rate-limit/access events and successful account deletion, without user identifiers.
- The browser uses only the Supabase publishable key. `config.secret.json` and `config.dev.tests.json` are gitignored; keep service-role/secret keys, OpenAI keys, and SMTP credentials in Supabase/Vercel secret settings. Enable GitHub secret scanning and push protection for the repository, and restrict who can change repository, Vercel, and Supabase settings.
- Configure Supabase database backups/PITR for the production project and restrict access to backups. Keep a short recovery runbook with the project ref, where secrets are managed, how to restore to a separate project, how to point a Vercel deployment to it, and how to verify Auth, RLS, Storage, and Edge Functions. Perform a restore rehearsal before relying on it. Keep development and production projects separate.
- Public catalog and journal reads are cached in memory in each browser tab for 15 seconds; coach, podcast, and homepage/about reads for 60 seconds; appointment availability for 10 seconds. Booking writes and account/admin reads are never cached. Booking RPCs still recheck availability in Postgres; a stale display cannot overbook a session.
- The browser client times out Supabase requests after 12 seconds and retries only safe GET requests after transient 502/503/504 responses, at most twice with jitter. It never automatically retries mutations. This handles brief failures but does not provide a secondary database or automatic regional failover.
- Configure GitHub Dependabot and secret scanning, review dependency update PRs, and rotate any exposed key in its provider before removing it from source history. Do not log passwords, auth tokens, service-role keys, or private customer data.

TODO:

- [ ] Purchase a domain for Living Dawn, optionally use an `auth` subdomain for authentication email, verify it in Resend, add the required DNS records, and set the verified From address in Supabase SMTP settings. A mailbox is only needed if replies should be received.
- [ ] ChatGPT's Phase 6 of setting up Stripe
- [ ] Add logo with no white lines
- [ ] Look through the code myself to understand it (no vibe coding)
- [ ] Figure out email templates and such information with Resend (Step 9.5), and if I want Supabase Cron to send out email notifications 24 hours before through Resend (Step 9.6)

## Coach and admin access

Apply `20261202000000_coach_admin_management_policies.sql` after the initial schema migration. The Coach Studio navigation item appears only for users with an active row in `coaches` or a row in `admin_users`. Coaches can manage services, sessions, and availability assigned to their own profile. Admins can select and manage any coach. PostgreSQL row-level security enforces these permissions even if a user opens the management URL directly.

Coach and admin membership must be assigned through trusted database or server-side administration; users cannot grant these roles to themselves from the website. To promote an already registered account, an administrator can add its existing profile ID to `public.coaches` or `public.admin_users` from the Supabase SQL Editor. Availability overrides record dates and hours; sessions remain separate, so cancel or update affected sessions in Coach Studio when adding time off.

In Coach Studio, the assigned active coach can see attendee names and email addresses for upcoming public sessions with confirmed bookings, plus a phone number when one is on the account. Admins managing another coach do not receive those attendee contact details.

For example, after replacing the email below, run one of these as a database administrator to assign the first role:

```sql
insert into public.admin_users (profile_id)
select id from auth.users where lower(email) = lower('owner@example.com')
on conflict (profile_id) do nothing;

-- Or assign a coach role:
insert into public.coaches (profile_id)
select id from auth.users where lower(email) = lower('coach@example.com')
on conflict (profile_id) do nothing;
```

## Journal publishing and embeddings

The Admin Dashboard has **Business** and **Blog** sections. Blog posts are stored as Markdown text in `public.blog_posts`; the Journal reads published posts from Supabase and renders each article automatically. No Markdown file or redeployment is needed for each post. Public row-level security exposes only published posts, while draft editing and publishing require an admin account.

To enable blog publishing and paragraph embeddings in each Supabase project:

1. Apply `20261214000000_blog_posts_and_embeddings.sql` after the other schema migrations.
2. Deploy `supabase/functions/embed-blog-post/` to that project.
3. In the Supabase Dashboard, add `OPENAI_API_KEY` under the project's Edge Function secrets. Optionally add `PUBLIC_SITE_URL` so embedding source links use the deployed site URL. Keep the OpenAI key out of `config.public.json`, `config.secret.json`, the repository, and frontend code.
4. Publish or save a post from Admin Dashboard → Blog. The function sends each non-empty Markdown block to OpenAI's `text-embedding-3-small` model and stores its 1536-dimensional vector in `content_chunks`. Failed embedding jobs can be retried from the post list.

Apply the migration and deploy the function to development first, then repeat for production. The embedding function requires a working OpenAI API key and API access; without it, the post still saves, but its embeddings need to be retried after configuration.

## One-on-one appointment scheduling

Published group-class sessions appear on the public calendar. Published appointment services appear in the calendar’s one-on-one panel; selecting one loads coach-local start times that fit the service duration, weekly availability, time-off overrides, and existing open sessions. Booking an appointment creates a capacity-one session and booking together through a database function.

Apply `20261216000000_public_appointment_availability.sql`, `20261217000000_include_single_confirmed_session_bookings.sql`, and `20261218000000_show_customer_contact_to_assigned_coach.sql` to both the development and production Supabase projects before deploying the updated frontend. The availability migration exposes only bookable time slots publicly and validates the selected time again when the customer books. The booking-roster migration makes upcoming public sessions visible to their assigned active coach after one or more confirmed bookings; one-on-one reservations are stored as capacity-one sessions with confirmed bookings. The contact migration shares each attendee's email and, when present, phone number with that assigned active coach for booking coordination.

## Daily Goals

Since I am presenting on December 9th (If I am not mistaken), that means I have 21 days from the time I am writting this README.md file on November 18th. This means that I want to put in about 2 hours each day so that I can avoid working during Thanksgiving break and finish in time. Of course, I probably won't have a lot of time on certain days due to long school and work days, but if I can ensure that I put in 12-15 hours in each week (from this week till the end of Thanksgiving, and a week and a half left), then I should be able to make it in time.
