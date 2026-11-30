// Adds the starting trails to MongoDB.
//
//   npm run seed --prefix server
//
// Safe to run more than once: trails are matched by name, so nothing is duplicated.
// Re-running refreshes the descriptive fields but keeps each trail's current
// status and condition, so rangers' updates are never overwritten.
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Trail from '../models/Trail.js';
import { seedTrails } from '../data/trails.seed.js';

dotenv.config();

if (!process.env.MONGO_URI) {
  console.error('MONGO_URI is empty. Add it to server/.env first.');
  process.exit(1);
}

try {
  await mongoose.connect(process.env.MONGO_URI);
  let added = 0;
  let refreshed = 0;
  for (const trail of seedTrails) {
    const result = await Trail.updateOne(
      { name: trail.name },
      { $set: trail, $setOnInsert: { status: 'open', condition: '' } },
      { upsert: true }
    );
    if (result.upsertedCount) added += 1;
    else refreshed += 1;
  }
  const total = await Trail.countDocuments();
  console.log(`Trails added: ${added}, already existed (refreshed): ${refreshed}. Total in database: ${total}.`);
} catch (error) {
  console.error('Seeding failed:', error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}