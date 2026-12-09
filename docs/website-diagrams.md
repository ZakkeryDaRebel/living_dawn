# Living Dawn website diagrams

These diagrams describe the current implementation. They use the app's hash routes, React components, presenters, Supabase tables/RPCs, and Edge Functions as they exist in this repository.

## Website map

The calendar is the main page. Public discovery pages share the same service catalog and published content. Account, Coach Studio, and Admin Dashboard have different access levels; the RAG chat bubble is available across pages.

```mermaid
flowchart TB
  Visitor([Visitor]) --> Site[Living Dawn website]
  Site --> Header[Shared header and hash navigation]
  Site --> Chat[Ask Living Dawn chat bubble]
  Header --> Calendar[Calendar #services<br/>group sessions and appointment booking]
  Header --> Offerings[What we offer #offerings<br/>published services]
  Header --> About[About #about<br/>company copy and active coaches]
  Header --> Journal[Journal #blog<br/>published posts and article routes]
  Header --> Podcast[Podcast #podcasts<br/>published episodes]
  Header --> Account[My account #account<br/>sign in, profile, bookings]
  Header --> Coach[Coach Studio #manage<br/>assigned coach operations]
  Header --> Admin[Admin Dashboard #admin<br/>business and publishing tools]
  Coach -. visible for active coaches or admins .-> Header
  Admin -. visible for admins .-> Header
```

The header's role-based visibility is a navigation aid. Database policies and Edge Function checks enforce permissions when requests reach the backend.

## Service offering structure

```mermaid
flowchart LR
  Coach[Active coach] --> Manage[Create and publish service]
  Manage --> Service[Service listing<br/>coach, name, type, category, price, duration, photos]
  Service --> Kind{Service type}
  Kind -->|group_class| Group[Coach schedules dated sessions]
  Group --> Calendar[Public calendar shows open sessions]
  Calendar --> GroupBooking[Customer reserves a session]
  Kind -->|appointment| Hours[Weekly hours plus date overrides]
  Hours --> SlotRPC[Database calculates available start times]
  SlotRPC --> Calendar2[Calendar shows bookable times]
  Calendar2 --> Appointment[Customer reserves an appointment slot]
  Appointment --> NewSession[Database creates one-seat session]
  GroupBooking --> Booking[Booking and payment tracking]
  NewSession --> Booking
  Service --> Offerings[Public What we offer page]
```

Both service types share a coach-owned listing and appear in the public offerings page. Group classes use coach-created sessions; one-on-one appointment times are calculated from working hours and overrides, then converted into a session at reservation time.

## Services and booking data model

```mermaid
erDiagram
  AUTH_USER ||--|| PROFILE : owns
  PROFILE ||--o| COACH : "may have coach role"
  PROFILE ||--o| ADMIN_USER : "may have admin role"
  COACH ||--o{ SERVICE : offers
  SERVICE ||--o{ SESSION : schedules
  PROFILE ||--o{ BOOKING : places
  SESSION ||--o{ BOOKING : receives
  BOOKING ||--o{ PAYMENT : tracks
  PAYMENT ||--o{ REFUND : may_have
  COACH ||--o{ WEEKLY_AVAILABILITY : sets
  COACH ||--o{ AVAILABILITY_OVERRIDE : changes
  SERVICE ||--o{ CONTENT_CHUNK : "may be indexed"
  BLOG_POST ||--o{ CONTENT_CHUNK : "paragraphs indexed"
  PODCAST_EPISODE ||--o{ CONTENT_CHUNK : "may be indexed"

  PROFILE {
    uuid id PK
    text full_name
    text phone
  }
  COACH {
    uuid profile_id PK
    boolean is_active
    text_array specialties
  }
  SERVICE {
    uuid id PK
    uuid coach_id FK
    text service_type "group_class or appointment"
    integer base_price_cents
    boolean is_published
    boolean is_active
  }
  SESSION {
    uuid id PK
    uuid service_id FK
    timestamptz starts_at
    integer capacity
    text status
  }
  BOOKING {
    uuid id PK
    uuid session_id FK
    uuid customer_id FK "nullable after account deletion"
    text status
    integer total_cents
  }
  PAYMENT {
    uuid id PK
    uuid booking_id FK
    text method
    text status
  }
  WEEKLY_AVAILABILITY {
    uuid id PK
    uuid coach_id FK
    text time_zone
    time start_local_time
    time end_local_time
  }
  AVAILABILITY_OVERRIDE {
    uuid id PK
    uuid coach_id FK
    date local_date
    text override_type
  }
  CONTENT_CHUNK {
    uuid id PK
    text source_type
    text source_id
    integer chunk_index
    vector embedding
  }
```

`group_class` services have scheduled `sessions`. `appointment` services get available slots from weekly coach hours plus date overrides; those slots are calculated by a database function rather than stored as rows. Booking an appointment creates a one-seat session and booking together. `CONTENT_CHUNK` is a derived vector-search index and does not own the original service, article, or podcast content.

The lines to `CONTENT_CHUNK` show conceptual source references, not database foreign keys: the index stores a `source_type` and `source_id` pair so it can hold multiple content kinds.

## Application and service layers

```mermaid
flowchart LR
  subgraph Browser[React browser app]
    Route[App and hash route]
    View[Page component<br/>rendering and UI state]
    Presenter[Feature presenter<br/>page workflow and validation]
    Model[SupabaseService<br/>auth, reads, RPCs, storage]
    UserInfo[Shared user info provider]
    Route --> View
    View <--> Presenter
    Presenter --> Model
    Route --> AppPresenter[AppPresenter]
    AppPresenter --> Model
    AppPresenter --> UserInfo
    UserInfo --> View
  end
  Model --> Auth[Supabase Auth]
  Model --> DB[(Postgres + RLS + RPCs)]
  Model --> Storage[Supabase Storage]
  Model --> Edge[Supabase Edge Functions]
  Edge --> DB
  Edge --> OpenAI[OpenAI embeddings and chat]
```

Page presenters receive a service factory, so tests can replace Supabase with a fake service. Components call presenters for workflow operations; the model owns direct Supabase client calls.

## Group session booking sequence

The calendar currently requests the `cash` method, which records the reservation as confirmed and leaves payment arrangements to the coach. The database still writes a payment record for tracking.

```mermaid
sequenceDiagram
  actor Customer
  participant View as ServicePage
  participant Presenter as ServicePresenter
  participant Model as SupabaseService
  participant Auth as Supabase Auth
  participant DB as Postgres

  Customer->>View: Select an open group session
  Customer->>View: Click Reserve
  View->>Presenter: book(sessionId)
  Presenter->>View: Show booking-in-progress state
  Presenter->>Model: reserveSession(sessionId, 0, cash)
  Model->>Auth: Read current session
  alt Not signed in
    Auth-->>Model: No session
    Model-->>Presenter: Sign-in required error
    Presenter-->>View: Show error and clear busy state
  else Signed in
    Auth-->>Model: Authenticated session
    Model->>DB: RPC reserve_booking(sessionId, 0, cash)
    DB->>DB: Verify auth.uid and published/open/future session
    DB->>DB: Read trusted price and currency
    DB->>DB: Lock session row and enforce capacity
    DB->>DB: Insert confirmed booking and pending payment record
    DB-->>Model: Booking created
    Model-->>Presenter: Success
    Presenter-->>View: Show confirmation and reload calendar
    Presenter->>Model: getServices()
  end
```

The booking-capacity trigger locks the session row before checking occupied seats. Concurrent requests for the last available seat therefore cannot both claim it. The reservation RPC is restricted to authenticated users; customer ownership and read access are also checked in the database.

## One-on-one appointment sequence

```mermaid
sequenceDiagram
  actor Customer
  participant View as ServicePage
  participant Presenter as ServicePresenter
  participant Model as SupabaseService
  participant DB as Postgres

  Customer->>View: Select one-on-one service and date range
  View->>Presenter: loadAppointmentAvailability(serviceId, dates)
  Presenter->>Model: getPublicAppointmentAvailability(...)
  Model->>DB: RPC get_public_appointment_availability
  DB->>DB: Combine weekly hours and date overrides
  DB->>DB: Remove occupied or past times; apply service duration
  DB-->>Model: Available local dates and start times
  Model-->>Presenter: Appointment slots
  Presenter-->>View: Render available times
  Customer->>View: Choose a time and click Reserve
  View->>Presenter: bookAppointment(serviceId, slot)
  Presenter->>Model: reserveAppointment(serviceId, date, start)
  Model->>DB: RPC reserve_appointment
  DB->>DB: Verify authenticated user and active appointment service
  DB->>DB: Lock coach row and recheck availability
  DB->>DB: Create one-seat session
  DB->>DB: Call reserve_booking to create booking and payment record
  DB-->>Model: Reservation result
  Model-->>Presenter: Success or conflict
  Presenter-->>View: Show confirmation/error and refresh slots
```

Availability shown in the browser is informational until reservation. The database recomputes availability while holding the coach lock before creating the appointment.

## Authentication and permission boundaries

```mermaid
flowchart TD
  Browser[Browser] -->|Supabase Auth session| Auth[Supabase Auth]
  Auth --> App[AppPresenter loads identity and role]
  App --> Header[Show/hide coach and admin links]
  Browser -->|publishable key + user session| RLS[(Postgres RLS and RPCs)]
  RLS --> Customer[Customer: own profile and bookings]
  RLS --> Coach[Coach: assigned services, sessions, availability]
  RLS --> Admin[Admin: managed business and publishing data]
  Browser -->|JWT + request| Delete[delete-account Edge Function]
  Delete --> VerifyUser[Validate JWT and exact confirmation]
  VerifyUser --> RoleCheck{Coach or admin?}
  RoleCheck -->|Yes| Reject[Reject deletion]
  RoleCheck -->|No| DeleteCustomer[Remove subscription and Auth user]
  Browser -->|JWT + post ID| Embed[embed-blog-post Edge Function]
  Embed --> AdminCheck{JWT valid and admin row exists?}
  AdminCheck -->|No| Deny[Reject request]
  AdminCheck -->|Yes| EmbedPost[Create/update derived article vectors]
  Secret[Supabase/OpenAI secret keys] -. server-side only .-> Delete
  Secret -. server-side only .-> Embed
```

Hiding navigation links is not the authorization boundary. RLS, authenticated RPC grants, and Edge Function role checks decide whether an operation is allowed. The browser contains the publishable key; privileged secret keys remain inside Edge Function configuration.

## Ask Living Dawn request flow

```mermaid
sequenceDiagram
  actor Visitor
  participant UI as RagChatBubble
  participant Edge as ask-living-dawn
  participant DB as Supabase Postgres
  participant Embed as OpenAI embeddings
  participant Chat as OpenAI chat

  Visitor->>UI: Ask a question
  UI->>Edge: POST question
  Edge->>Edge: Check origin, method, body size, and question length
  Edge->>DB: Consume per-fingerprint rate limit
  Edge->>DB: Read current published services, sessions, coaches, podcasts, and site copy
  Edge->>DB: Read existing derived content_chunks index
  Edge->>Embed: Embed question and changed published passages
  Embed-->>Edge: Vectors
  Edge->>DB: Upsert changed chunks and remove stale chunks
  Note over Edge,DB: These writes maintain only the derived search index; they do not create or delete site content or user records.
  Edge->>DB: RPC match_public_living_dawn_content
  DB-->>Edge: Similarity-ranked published passages
  alt No evidence above configured threshold
    Edge-->>UI: Safe fallback answer, no sources
  else Evidence found
    Edge->>Chat: Question + retrieved passages; no tools
    Chat-->>Edge: Draft answer with bracket citations
    Edge->>Edge: Validate citation indexes and select cited sources
    alt Missing or invalid citations
      Edge-->>UI: Safe fallback answer, no sources
    else Valid citations
      Edge-->>UI: Answer plus cited website links
    end
  end
```

The RAG function is public, but rate-limited and restricted to published website information. It sends no database credentials or vector data to the browser. The LLM receives retrieved passages as untrusted reference text and has no browsing or database tools.

Published Journal paragraphs enter the vector index through the separate, admin-only `embed-blog-post` function. The question handler searches those existing blog chunks alongside the public service, session, coach, podcast, and site-copy chunks it refreshes.

## Trust boundaries at a glance

```mermaid
flowchart LR
  subgraph Public[Public browser boundary]
    Visitor[Visitor or signed-in user]
    SPA[React app + publishable key]
  end
  subgraph Supabase[Supabase project boundary]
    Auth[Auth]
    RLS[(Postgres with RLS)]
    Storage[(Storage policies)]
    Functions[Edge Functions]
    Secrets[Service-role and provider secrets]
  end
  OpenAI[OpenAI API]
  Visitor --> SPA
  SPA --> Auth
  SPA --> RLS
  SPA --> Storage
  SPA --> Functions
  Secrets --> Functions
  Functions --> RLS
  Functions --> OpenAI
```

The frontend can request only operations allowed by the user's session and database policies. Edge Functions are the server-side boundary for privileged account deletion, blog embeddings, and RAG indexing/answer generation.
