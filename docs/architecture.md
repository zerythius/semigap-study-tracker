# How Semigap stores a study session

A student finishes a timer on a phone, then corrects the session on a laptop. Both devices edit the same study record. A late save from the phone must leave the laptop's correction intact.

## From timer to storage

The Next.js App Router renders five study views. Features share state through the providers in [src/providers](../src/providers). The [study schema](../src/domain/study.ts) defines the stored shape and its TypeScript types. Session duration is in seconds, the weekly goal is in minutes, and a study date is a calendar date in the student's time zone.

```mermaid
flowchart TD
  UI["Timer, log and settings"] --> State["Shared study state"]
  State --> Repo["StudyRepository"]
  Repo --> Demo["Demo in memory"]
  Repo --> Local["Browser localStorage"]
  Repo --> Cloud["CloudRepository"]
  Cloud --> API["Next.js /api/cloud"]
  API --> Legacy["Production account service"]
  Legacy --> D1["Cloudflare Worker and D1"]
  API --> Managed["Managed Preview"]
  Managed --> Clerk["Verify Clerk session and origin"]
  Clerk --> Neon["Neon profile"]
```

The deployment selects the account service. Students cannot choose another backend by sending a different account ID. The explicit demo uses sample records and discards edits on reload. The static Pages export supports local and demo storage only.

## Two devices, one edit

1. [CloudRepository](../src/storage/cloud.ts) reads the snapshot, its version and the replacement generation. Suppose both devices see version 7.
2. In Preview, [the server](../src/server/managed.ts) verifies the request origin and Clerk session. The verified user ID determines the owner. A profile UUID guards against a stale account switch.
3. [Neon](../src/server/neon.ts) applies the laptop update only if the owner, profile and expected version match. This advances version 7 to 8.
4. The phone's stale write matches no row. HTTP 409 signals a conflict. Refresh and review the latest data before trying again. A replacement import also increments the generation so an old draft cannot undo the replacement.

## What survives a restore

| Record | Location in Preview | Effect of restoring study JSON |
| --- | --- | --- |
| Identity and sign-in methods | Clerk Development | Unchanged |
| Sessions, plans, preferences and timer state | Neon study profile | Replaced after confirmation |
| Manual and automatic snapshots | Private R2 objects | Separate copies, subject to later backup writes |
| PDF and image materials | Neon metadata and private R2 objects | Unchanged |
| Downloaded exports | User's device | Outside the service |

A JSON backup cannot recover a deleted account or its attachments. The [file guide](platform-preview.md#verification-and-limits) describes quotas and backup timing.

## Account deletion in Preview

```mermaid
flowchart TD
  A["Settings → Clerk confirmation"] --> B{"Confirmed?"}
  B -->|No| C["Keep session and profile"]
  B -->|Yes| D["Clerk sends user.deleted"]
  D --> E{"Valid signature, time and instance?"}
  E -->|No| F["Reject delivery"]
  E -->|Yes| G["Neon removes profile and queues cleanup"]
  G --> H["Scheduled Worker checks the profile prefix in R2"]
  H --> I{"Empty and at least 15 minutes since request?"}
  I -->|No| H
  I -->|Yes| J["Clear queued profile UUID"]
```

The [dedicated Worker](../cloudflare/lifecycle.mjs) receives signed events without a project-wide Vercel bypass. The database transaction removes file metadata with the profile and retains a SHA-256 digest of the Clerk ID to prevent recreation. This pseudonymous record currently has no expiry. Review retention before rollout.

The Worker can access the whole preview bucket. Its cleanup code restricts deletion to recognized objects beneath a validated profile UUID. Unexpected keys stop that job for investigation. The Worker polls every five minutes. Retries can extend the time until the job closes. See [operations and recovery](lifecycle.md#monitoring-and-recovery).
