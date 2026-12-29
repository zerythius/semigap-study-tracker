# Semigap Study Tracker

**M Rafif Akmaluzzuhair · Zeryth**

[Interactive demo](https://semigap.vercel.app/?demo=1) · [Source](https://github.com/zerythius/semigap-study-tracker) · [Managed account preview](https://github.com/zerythius/semigap-study-tracker/pull/7)

## Project description

I built Semigap to help students balance university coursework with UTBK preparation. Students can plan recurring sessions, run a focus timer and see how their study time compares with a weekly goal. The project grew from a Python CLI into a responsive Next.js app. In a protected preview, I added Clerk authentication, Neon sync and private Cloudflare R2 backups.

![Sample desktop dashboard showing study progress and the UTBK countdown](images/dashboard.jpg)

## CV bullets

- Built an Indonesian study planner with Next.js, TypeScript, Tailwind CSS and Recharts, combining a recoverable focus timer, recurring schedules and interactive study analytics.
- Implemented version checks to prevent stale saves across devices and verified account deletion through Clerk, Neon and Cloudflare Workers in a private preview.
- Tested the application with 149 Vitest tests, 8 Python tests and Playwright checks across Chromium, Firefox and WebKit.

## 60-second demo

| Time | Show | Explain |
| --- | --- | --- |
| 0–15 s | [Public demo](https://semigap.vercel.app/?demo=1) → Ringkasan | Compare weekly progress with the UTBK countdown. |
| 15–30 s | Sesi → add a short sample session | Return to Ringkasan and point out the updated total. |
| 30–45 s | [Mobile timer](images/focus.jpg) and [mobile dashboard](images/analytics-mobile.jpg) | Explain how the timer survives navigation and how the charts fit a phone. |
| 45–60 s | [Architecture](architecture.md#account-deletion-in-preview) | Walk through the preview cleanup flow using the diagram. Keep account data and provider dashboards off screen. |

## LinkedIn caption

What happens to a student's backups when they delete their account?

While testing Semigap Study Tracker, I found that the Indonesian confirmation dialog asked users to type an English phrase that the form rejected. I fixed the wording and added a regression test.

I also followed a test account from sign-out to database deletion and verified that a scheduled Cloudflare Worker removed its private backup. The managed account flow is in private preview. You can try the study tools with sample data here.

https://semigap.vercel.app/?demo=1

#Nextjs #TypeScript #PostgreSQL #BuildInPublic
