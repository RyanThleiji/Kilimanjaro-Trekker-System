# Kilimanjaro Trekker System (KTS)

**Course:** CS 532 - Fall 2026  
**San Diego State University**  
**Team:** TeeBeeDee

## Project Overview

The Kilimanjaro Trekker System (KTS) is a web-based application being developed for Kilimanjaro National Park.

The system is intended to provide park visitors, trekkers, rangers, staff, and guide leads with access to information about:

- Kilimanjaro trails
- Trekker hike registrations
- Trail conditions
- Weather conditions
- Park facilities
- Local and emergency events
- Warning broadcasts
- Ranger facilities
- Summit camera information

The system will also allow authorized park personnel to maintain and update park information.

## User Access

KTS supports different levels of system access.

### Public Users
Public users have read-only access to park information.

They can:

- View trails and trail conditions
- View weather information
- View events and warnings
- View park facility information
- Access trip-planning information
- View the summit camera link
- Register for hikes

### Rangers, Park Staff, and Guide Leads

Authorized users have read, write, and delete access.

They can:

- Update trail information
- Update trail conditions
- Create and update events
- Report warning events
- Update facility information
- Maintain trekker information
- Access KTS from ranger facilities

## Warning System

Events are classified as:

- `information`
- `warning`

Warning events are automatically broadcast to logged-in users.

The system should also generate warning events when drastic weather changes are detected, including:

- Temperature changes of +/- 15°F within 15 minutes
- Flood conditions
- Storm conditions

Broadcast information is stored separately so delivery status can be tracked.

## Development Increments

### Increment 1

The first increment provides basic KTS functionality through networked park workstations.

A ranger at the main Kilimanjaro Park entrance will enter and update information based on reports received from other park personnel.

### Increment 2

The second increment expands the system to:

- Ranger stations throughout the park
- Web-enabled mobile devices
- Direct remote updates by authorized personnel
- Full warning broadcast capabilities

## Technology

### Frontend
- React
- JavaScript
- HTML
- CSS

### Backend
- Node.js
- Express

### Database
- MongoDB
- Mongoose

### Development Tools
- Git / GitHub
- Visual Studio Code
- npm

## Main Data Models

The current database design uses the following main models:

- `User`
- `HikeRegistration`
- `Trail`
- `Event`
- `WeatherReading`
- `Facility`
- `Broadcast`

### Simplified Model Structure

A trekker is represented by a `User` with one or more `HikeRegistration` records.

Rangers, park staff, and guide leads are represented by the `role` field on `User`.

Ranger stations are stored as `Facility` records with:

```text
type = ranger_station
```

## How to Run the Project

1. Install Node.js (which includes npm) if you do not already have it.
2. Open the project folder in VS Code, then open a terminal in the folder containing this README.
3. Install the dependencies (only needed the first time, or when dependencies change):

   ```sh
   npm install
   npm run install:all
   ```

4. If `server/.env` does not already exist, copy `server/.env.example` and name the copy `.env` inside the `server` folder. You can leave `MONGO_URI` empty to preview the app; database features need a valid MongoDB connection string. I'll throw my env file in the sahre drive if you just wanna copy and paste that over.

   Logins also need a `SESSION_SECRET` line in `server/.env`. It is a long random value that signs the login cookie, so every team member should make their own. Generate one in a terminal and paste it after the `=`:

   ```sh
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
5. Open **two terminals** in VS Code. Start both in the project folder containing this README.

   In **Terminal 1**, start the frontend:

   ```sh
   cd client
   npm run dev
   ```

   In **Terminal 2**, start the backend:

   ```sh
   cd server
   npm run dev
   ```

6. Open **http://localhost:5173** in your browser, or the address Vite prints if it uses a different port. The backend runs at **http://localhost:5001**. During development, Vite forwards `/api` requests to the backend so login cookies stay on the website’s origin. Leave `VITE_API_URL` empty for this default. If you override it to call a backend directly, use matching hostnames and configure `CLIENT_ORIGIN` in `server/.env`.
7. Keep both terminals open while using the app. Press **Ctrl+C** in each terminal to stop it.

For future runs, repeat steps 5–7.

## Accounts and Admin Access

Anyone can create an account from the **Login** page (**Create account** tab). New accounts start as **read-only** (`public` role). Only an administrator can give someone the `ranger`, `staff`, `guide`, or `admin` role. Rangers, park staff, and guide leads can add, edit, and delete records; only admins can reorder trails and manage users.

### Create the first admin account

The website can only create read-only accounts, so the very first admin is created from the terminal. This needs a working `MONGO_URI` in `server/.env` (and your IP allowed in MongoDB Atlas).

1. Open a terminal in the project folder (the one containing this README).
2. Run:

   ```sh
   npm run create-user --prefix server
   ```

3. Answer the prompts: full name, username (3–30 letters, numbers, `.`, `-` or `_`, no spaces), email, then a password of at least 8 characters. The password is hidden as you type, and you enter it twice.
4. Start the app, open **http://localhost:5173**, and log in. An admin sees a **Users** link in the top menu.

If the username or email already exists (for example you already signed up on the website), the script offers to set that account's role to admin and reset its password. Type `y` to confirm.

To create a different role from the terminal, add `--role`:

```sh
npm run create-user --prefix server -- --role ranger
```

Valid roles are `public`, `ranger`, `staff`, `guide`, and `admin`.

### Give other people a role

1. Log in as an admin and open **Users** in the top menu.
2. Use the **Role** dropdown next to a person to change their role. Changes take effect immediately.
3. Untick **Active** to turn an account off without deleting it. You cannot change or delete your own account from this page.

### Run the tests

```sh
npm test --prefix server
npm test --prefix client
```



### Independent system checks

Run the HTTP/API checks and existing database smoke checks against an isolated database:

```sh
npm run test:system --prefix server -- --smoke
```

Include Chrome and Firefox checks against the real backend:

```sh
npm exec --prefix client -- playwright install firefox
npm run test:system --prefix server -- --browser --smoke
```

Chrome must be installed. The runner uses the locally configured MongoDB credentials,
but creates a separate `kts_systest_<run-id>` database, generated test accounts, and a
backend on port 5002. It never uses the ordinary development database for test records.
The browser checks use port 5176. Credentials stay in memory; do not add them to Git.
Test databases are retained for inspection. JSON and CSV results are under
`test-results/system/<run-id>/`; generated reports are ignored by Git.

To select a requirement:

```sh
npm run test:system --prefix server -- --only=ST-09
```

Use `--only=ST-14,ST-15 --browser` to select multiple requirements with browser checks.
The runner returns 0 when executed automated checks pass, 1 for failed checks, and 2
for an unreachable or unsafe/unavailable test environment. A zero exit code does not
mean blocked features or outstanding manual acceptance steps passed. ST-17 is not scored.
The separate reference stub validates the test tool only; it does not validate KTS.
