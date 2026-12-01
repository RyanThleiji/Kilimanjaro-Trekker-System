import mongoose from 'mongoose';

export function databaseOptions() {
  if (!process.env.KTS_TEST_DB) return {};
  if (process.env.NODE_ENV !== 'test' || !/^kts_systest_[a-z0-9_]+$/.test(process.env.KTS_TEST_DB)) {
    throw new Error('KTS_TEST_DB requires NODE_ENV=test and a kts_systest_ database name.');
  }
  return { dbName: process.env.KTS_TEST_DB };
}

export default async function connectDB() {
  try {
    await mongoose.connect(process.env.MONGO_URI, databaseOptions());
    console.log('MongoDB connected');
  } catch (error) {
    console.error('MongoDB connection failed:', error.message);
    process.exit(1);
  }
}

// TODO: When MongoDB Atlas is ready:
// 1. Put the connection string in server/.env as MONGO_URI=...
// 2. Never commit the real .env file.
// 3. Verify IP/network access and database user credentials in Atlas.
