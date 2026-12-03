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
- `src/presenter/` contains page presenters and view interfaces. Presenters do not import React.
- `src/model/` contains the Supabase service and shared application types.
- `supabase/migrations/` contains the PostgreSQL schema, row-level security policies, capacity validation, and booking RPC.

The app reads `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from the root `config.public.json`. Until those values are set, the calendar displays a sample schedule. Apply the migration in the Supabase SQL editor or with the Supabase CLI before using signup and booking. Do not put a Supabase secret or service-role key in the browser app.

## Account authentication setup

The account page supports email/password registration and login, email verification, password reset, Google OAuth, and email magic links through Supabase Auth. In the Supabase dashboard:

1. Enable email confirmations under **Authentication → Sign In / Providers**.
2. Add your local app URL and deployed Vercel domain under **Authentication → URL Configuration**. Add Vercel preview domains if you want auth links to return to preview deployments.
3. To enable Google sign-in, enable the Google provider and add its OAuth client credentials and Supabase callback URL.
4. To send Auth email through Resend, verify a sending domain in Resend, then configure Custom SMTP under **Authentication → SMTP Settings**: host `smtp.resend.com`, port `465`, username `resend`, password your Resend API key, and a From address on the verified domain.

Keep the Resend API key in Supabase's SMTP password setting. Never add it to `config.public.json` or frontend code. Actual delivery volume is subject to Resend account limits and Supabase Auth rate limits.

## Daily Goals

Since I am presenting on December 9th (If I am not mistaken), that means I have 21 days from the time I am writting this README.md file on November 18th. This means that I want to put in about 2 hours each day so that I can avoid working during Thanksgiving break and finish in time. Of course, I probably won't have a lot of time on certain days due to long school and work days, but if I can ensure that I put in 12-15 hours in each week (from this week till the end of Thanksgiving, and a week and a half left), then I should be able to make it in time.
