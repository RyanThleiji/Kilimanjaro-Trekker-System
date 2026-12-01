import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { databaseOptions } from '../config/db.js';
import Trail from '../models/Trail.js';
import { seedTrails } from '../data/trails.seed.js';

dotenv.config();

const refresh = process.argv.includes('--refresh');
const DESCRIPTIVE = ['description', 'difficulty', 'distance', 'duration', 'startPoint'];

function split(trail) {
  const descriptive = {};
  const other = {};
  for (const [key, value] of Object.entries(trail)) {
    (DESCRIPTIVE.includes(key) ? descriptive : other)[key] = value;
  }
  return { descriptive, other };
}

if (!process.env.MONGO_URI) {
  console.error('MONGO_URI is empty. Add it to server/.env first.');
  process.exit(1);
}

try {
  await mongoose.connect(process.env.MONGO_URI, databaseOptions());
  let added = 0;
  let existing = 0;
  for (const trail of seedTrails) {
    const { descriptive, other } = split(trail);
    const onInsert = { ...other, status: 'open', condition: '' };
    const update = refresh
      ? { $set: descriptive, $setOnInsert: onInsert }
      : { $setOnInsert: { ...descriptive, ...onInsert } };
    const result = await Trail.updateOne({ name: trail.name }, update, { upsert: true });
    if (result.upsertedCount) added += 1;
    else existing += 1;
  }
  const total = await Trail.countDocuments();
  console.log(
    `Trails added: ${added}, already existed: ${existing}` +
    `${refresh ? ' (descriptions refreshed)' : ' (left unchanged)'}. Total in database: ${total}.`
  );
} catch (error) {
  console.error('Seeding failed:', error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}