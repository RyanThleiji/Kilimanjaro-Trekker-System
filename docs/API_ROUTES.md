# KTS API Route Reference

Collection GET and POST routes are implemented for all seven models. GET returns
an array (200); POST returns the saved document (201). GET database failures return
500; POST failures return 400 with a `message` field, following the Trail controller.

Trails support collection reads, updates and deletes. Events and facilities also
support single-item reads.
Hike registrations support owner/staff reads, planned-hike edits and cancellation.
Field definitions are listed in `DATA_MODELS.md`. Required POST fields:

| Collection | Required fields |
| --- | --- |
| users | name, username, email (unique), password |
| trails | name |
| events | title, type, category |
| facilities | name, type, location |
| weather-readings | location, temperature |
| broadcasts | eventId, message |
| hike-registrations | trailId, hikeDate (the trekker is always the logged-in account; see Hike registrations below) |

Use document `_id` values for reference fields. Mongoose validates field types,
required fields, and enums. Hike registration handlers also check that the chosen
trail exists and is open or restricted. Access control is described below.

Stored weather readings use the existing `/api/weather-readings` path.

The dashboard and Weather page separately fetch current summit weather directly
from [Open-Meteo](https://open-meteo.com/en/docs), without a backend or API key.
`client/src/services/weather.js` requests latitude `-3.07583`, longitude `37.35333`
([Kilimanjaro summit](https://en.wikipedia.org/wiki/Mount_Kilimanjaro)), and an
explicit elevation of `5895` meters for the provider's elevation adjustment.
Temperature is displayed in Fahrenheit, wind in mph, and reading times in
`Africa/Dar_es_Salaam` (EAT). The UI refreshes every 15 minutes and displays loading
or unavailable states instead of sample weather when requests fail. These are
weather model estimates, not on-site measurements. Backend persistence and warning
detection are described under Alerts and automatic weather checks.
User accounts are created through `/api/auth/register` (anyone) or `POST /api/users`
(administrators). Passwords are hashed with scrypt and `passwordHash` is never
returned by any endpoint.

Run the database smoke test with the backend running:

```sh
npm run test:smoke --prefix server
```

This creates one clearly labeled test record per model in the configured database
and leaves them available for inspection. It uses the created User/Trail/Event IDs
for related records. Use `KTS_API_URL` to override `http://localhost:5001/api`.

## Authentication

Logging in sets an `HttpOnly` cookie named `kts_session` (signed, valid for 8 hours).
The server looks the account up again on every request, so a role change or a
turned-off account takes effect immediately. The client must send requests with
`credentials: 'include'` and be opened at `http://localhost:5173` (or another origin
listed in `CLIENT_ORIGIN`).

```text
POST /api/auth/register   { name, username, email, password }  -> 201 { user }, logs in, role is always "public"
POST /api/auth/login      { identifier, password }             -> 200 { user }; identifier is a username or an email
POST /api/auth/logout                                          -> 200
GET  /api/auth/me                                              -> 200 { user } or { user: null }
GET  /api/auth/active-users                                    -> 200 [{ id, name, username, role }]; staff roles only
```

Usernames are 3-30 characters (letters, numbers, `.`, `_`, `-`) and stored lowercase.
Passwords are 8-128 characters. A taken username or email returns 409. A failed login
always returns the same 401 message. After 8 failed logins for one username from one
address in 15 minutes the server returns 429; sign-ups are limited to 20 per hour per address.

The Active users page (`/active-users`) refreshes every five seconds. Session
tracking is kept in the server process and rebuilt as valid cookies are used
after a restart. Logout removes that session; another login on the same account
keeps the account listed. Disabled accounts are excluded.

### Who can do what

| Role | Read | Add / edit / delete | Reorder trails, manage users |
| --- | --- | --- | --- |
| visitor (not logged in), `public` | yes | no | no |
| `ranger`, `staff`, `guide` | yes | yes | no |
| `admin` | yes | yes | yes |

Every POST, PUT and DELETE outside `/api/auth` returns 401 when nobody is logged in and
403 when the account is not a ranger, staff, guide or admin. `PUT /api/trails/reorder`
and everything under `/api/users` are administrators only.

## Hike registrations

Any logged-in account, including a new read-only one, can register itself for a hike. Visitors who are not logged in get 401.

```text
GET    /api/hike-registrations?date=YYYY-MM-DD   your hikes; rangers, staff, guide leads and admins get everyone's, and ?date= narrows to one day
POST   /api/hike-registrations                   { trailId, hikeDate: "YYYY-MM-DD", groupSize?: 1-20, notes?: text }  -> 201
GET    /api/hike-registrations/:id               your own registration, or anyone's for staff roles
PUT    /api/hike-registrations/:id               { trailId?, hikeDate?, groupSize?, notes? }; planned hikes only
DELETE /api/hike-registrations/:id               cancels (status becomes "cancelled"); your own, or anyone's for staff roles
```

Rules: the trekker is always the person logged in (a `userId` in the request is ignored); the date cannot be in the past (park time, UTC+3) or more than two years ahead; closed trails cannot be registered; registering the same trail on the same day twice returns 409 (cancelled ones do not count); 30 new registrations per hour per account; a completed hike cannot be cancelled. Someone else's registration answers 404, the same as a missing one. Responses use `trail: { _id, name }` and `trekker: { _id, name, username, email }`, never ids alone and never password data.

The website's **Plan a Trip** page (`/plan`) combines the trail details, the warnings that apply to the chosen trail and day, and the Open-Meteo forecast, then calls this route. **My Hikes** / **Registrations** (`/hike-registrations`) lists them by day.

View / edit opens a registration dialog. Updates follow the same trail, date,
group-size, notes and duplicate checks as creation. Ownership and status cannot
be changed through the update body.

## Offline trail updates

Existing-trail edits are saved in browser storage when offline or a network
request fails. Queues belong to the account that saved them. Trails retries on
reconnect and every five seconds while open, keeping failed updates until they
sync or the user explicitly discards them. HTTP validation errors are shown
without queuing. Adding and deleting trails require a connection.

## Event times

Event forms accept optional start/end times in EAT (UTC+3) and store UTC
timestamps with `allDay: false`. Timed events display EAT hours and expire at
their exact end. Leaving both time fields empty preserves whole-day dates and
an inclusive end date. The planner uses the event's park-local date.

## Users (administrators only)

```text
GET    /api/users
POST   /api/users          { name, username, email, password, role }
PUT    /api/users/:id      { role?, isActive? }   (cannot change your own account)
DELETE /api/users/:id                             (cannot delete your own account)
GET    /api/users/:id      TODO (501)
```

Create the first administrator from the terminal: `npm run create-user --prefix server`.


## Alerts and automatic weather checks

`GET /api/broadcasts` requires login and returns broadcast history, newest first,
with the related event populated. `POST /api/broadcasts/:id/received` allows any
logged-in account to confirm receipt. The first receipt sets `status` to `sent`
and preserves the first `sentAt` timestamp; it does not mean every user read it.
Other broadcast writes still require a staff role.

The backend checks Open-Meteo for Uhuru Peak and Marangu Gate at startup and
every five minutes while connected to MongoDB. Readings use Fahrenheit and the
provider's timestamp. A change of at least 15°F within 15 minutes creates a
warning. Thunderstorm codes 95, 96, 97 and 99 create storm warnings; heavy-rain
codes 65 and 82 create possible-flooding warnings, not confirmed flood reports.
See [Open-Meteo weather codes](https://open-meteo.com/en/docs).

Automatic events have `source: weather`, expire after 30 minutes, and are extended
if the condition persists. Existing active warnings are reused instead of
broadcast on every check. Pending broadcasts are retried every five minutes.
Weather data older than 30 minutes is rejected. The client checks for broadcasts
every two seconds while logged in and shows active warnings across pages.


Staff-submitted `POST /api/weather-readings` records also run the existing severe
weather detector. The API persists the reading and queues warnings for temperature
changes of at least 15°F within 15 minutes, using previous readings at that location.
Automatic monitoring remains enabled normally but is disabled in the isolated
`NODE_ENV=test` / `KTS_TEST_DB` system-test process so real provider changes cannot
interfere with deterministic boundary and restart checks.

Facilities also accept `under_maintenance`, displayed as “Under maintenance”.
The trip planner requests weather through day +15 and shows a warning-information
unavailable message if Events cannot be loaded, rather than claiming no warnings.
