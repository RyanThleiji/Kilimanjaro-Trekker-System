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

6. Open **http://localhost:5173** in your browser. The backend runs at **http://localhost:5001**. If Vite shows a different port in the terminal, use that address instead.
7. Keep both terminals open while using the app. Press **Ctrl+C** in each terminal to stop it.

For future runs, repeat steps 5–7.
