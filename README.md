# Grand Narrative Hub

Build a Warhammer campaign management app called "Grand Narrative" using Supabase.

AUTH — two paths:

1. Staff (admin/DM): standard Supabase email+password. On signup create a

   profile row. Admins create events; DMs are assigned to events.

2. Players: NO email. A player enters a 6-character code on the landing page.

   Look up players.login_code, and if valid sign them in anonymously via

   supabase.auth.signInAnonymously(), then store the anon user id on

   players.auth_user_id. Persist the session so they stay logged in.

Landing page: two options — "Player — enter your code" and "Staff login".

SCHEMA (create these tables with RLS enabled):

- profiles: id (= auth.users.id), display_name, is_admin (bool)

- events: id, name, status (setup/prep/narrative/complete, default setup),

  current_turn (int default 0), created_by, created_at

- event_staff: id, event_id, user_id, role (admin/dm)

- factions: id, event_id, name, colour (hex)

- players: id, event_id, display_name, faction_id, login_code (unique, 6 chars),

  auth_user_id (nullable), last_seen

- game_systems: id, event_id, name, sort_order

- matches: id, event_id, system_id, name, mission,

  status (pending/submitted/approved/rejected, default pending)

- match_participants: id, match_id, player_id, role, outcome (nullable)

RLS:

- Staff can read/write everything for events they are assigned to in event_staff.

- Admins can do everything.

- A player can read their own row, their event, their factions, game_systems,

  and matches they participate in. They cannot read other players' codes.

DM SCREENS:

- Event list → create event (name only).

- Event detail with tabs: Factions, Players, Game Systems, Matches.

  - Factions: add/remove factions with a name and colour picker.

  - Players: add players with a display name and faction. Auto-generate a

    unique 6-character uppercase alphanumeric login code (no O/0/I/1).

    Show a table of players with codes and a "Print code slips" button that

    opens a clean printable page of name + faction + code cards.

  - Game Systems: add systems (e.g. Kill Team, Adeptus Titanicus). Free text

    so any system can be added.

  - Matches: within a system, create multiple matches. Each match has a name,

    a mission field, and participants chosen from the event's players with a

    role (attacker/defender/player). A player may appear in several matches.

PLAYER SCREEN (after code entry):

- Header: their name, faction (in faction colour), event name, current turn.

- A "My Matches" list showing matches they're in, with system, mission, role

  and status. Read-only for now.

STYLE: dark grimdark theme, high contrast, gothic display font for headings,

clean sans for body. Must be readable on a phone in a dimly lit gaming hall —

large tap targets, generous text size.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://massive-narrative.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/5134bbbc-45da-4d77-bf72-257c09d5b994).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
