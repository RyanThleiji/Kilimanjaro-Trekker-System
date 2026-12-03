# KTS Data Model Reference

Current backend/database models:

## User
- `_id`
- `name`
- `username` (unique, lowercase, 3-30 characters)
- `email` (unique, lowercase)
- `passwordHash` (scrypt, never returned by the API)
- `role`: `public | ranger | staff | guide | admin` (`public` = read-only)
- `isActive` (turn an account off without deleting it)
- `lastLoginAt`
- timestamps

## HikeRegistration
- `_id`
- `userId -> User`
- `trailId -> Trail`
- `hikeDate` (the day the hike starts, midnight UTC)
- `groupSize` (1-20, default 1)
- `notes` (up to 500 characters)
- `status`: `planned | active | completed | cancelled`
- timestamps

## Trail
- `_id`
- `name`
- `description`
- `difficulty`
- `distance`
- `status`: `open | restricted | closed`
- `condition`
- `conditionUpdatedAt`
- `conditionUpdatedBy -> User`
- timestamps

## Event
- `_id`
- `title`
- `description`
- `type`: `information | warning`
- `category`: `weather | construction | local_event | emergency | trail`
- `location`
- `startDate`
- `endDate`
- `allDay` (defaults to true; false for events with specific EAT hours)
- `relatedTrailId -> Trail` optional
- `relatedFacilityId -> Facility` optional
- `createdBy -> User`
- timestamps

## WeatherReading
- `_id`
- `location`
- `temperature`
- `conditions`
- `timestamp`

## Facility
- `_id`
- `name`
- `type`: `ranger_station | main_entrance | other`
- `location`
- `status`: `open | limited | closed | under_maintenance`
- `description`
- `hasWorkstation`
- `contactInfo`
- timestamps

## Broadcast
- `_id`
- `eventId -> Event`
- `message`
- `status`: `queued | sent | failed`
- `createdAt`
- `sentAt`

## Simplifications

- A trekker is a `User` with one or more `HikeRegistration` records.
- A ranger is represented by `User.role = ranger`.
- Ranger stations are `Facility` records with `type = ranger_station`.
- Alerts are warning `Event` records.
- Trail condition is stored on `Trail` for now.
- Summit camera is treated as an external/configured link rather than a database model.


Automatic weather events use `source: weather`; other events default to
`source: manual`. Weather event end times are exact expiry times. Manual whole-day
events include their end date. Broadcast `sentAt` records the first signed-in
session that confirmed receipt, not a receipt for every user.
