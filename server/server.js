import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import connectDB from './config/db.js';
import { startWeatherMonitor } from './services/weatherWarnings.js';
import { loadUser, protectWrites, requireAdmin } from './middleware/auth.js';
import { sessionSecret } from './services/session.js';

import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import hikeRegistrationRoutes from './routes/hikeRegistrationRoutes.js';
import trailRoutes from './routes/trailRoutes.js';
import eventRoutes from './routes/eventRoutes.js';
import weatherRoutes from './routes/weatherRoutes.js';
import facilityRoutes from './routes/facilityRoutes.js';
import broadcastRoutes from './routes/broadcastRoutes.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5001;

// The website runs on another port, so it must be allowed to call this server and to send the
// login cookie. CLIENT_ORIGIN (in server/.env) can list other addresses, separated by commas.
const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',').map(origin => origin.trim()).filter(Boolean);
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json());

// The server can run before MongoDB is configured.
// Once MONGO_URI is added to server/.env, the connection will be attempted here.
if (process.env.MONGO_URI) {
  await connectDB();
} else {
  console.log('MongoDB not connected: MONGO_URI is empty.');
}

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    databaseConfigured: Boolean(process.env.MONGO_URI),
    databaseConnected: mongoose.connection.readyState === 1,
    ...(process.env.NODE_ENV === 'test' ? { testDatabase: mongoose.connection.name } : {}),
  });
});

// Without this, a request made before the database is connected just hangs for 10 seconds.
// Now the page gets a clear message right away.
app.use('/api', (req, res, next) => {
  if (mongoose.connection.readyState === 1) return next();
  res.status(503).json({
    message: 'The database is not connected. Add MONGO_URI to server/.env and restart the server.',
  });
});

// Login and permissions. These run before every route below.
sessionSecret(); // stops the server at start-up if production has no SESSION_SECRET
app.use('/api', loadUser);       // who is making this request?
app.use('/api', protectWrites);  // adding, editing or deleting needs a ranger, staff or guide login
app.put('/api/trails/reorder', requireAdmin); // reordering trails is admin-only
app.use('/api/users', requireAdmin);          // managing accounts is admin-only

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/hike-registrations', hikeRegistrationRoutes);
app.use('/api/trails', trailRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/weather-readings', weatherRoutes);
app.use('/api/facilities', facilityRoutes);
app.use('/api/broadcasts', broadcastRoutes);

app.use('/api', (req, res) => res.status(404).json({ message: 'API route not found' }));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  res.status(error.status === 400 ? 400 : 500).json({ message: error.status === 400 ? 'Invalid request body' : 'Request failed' });
});

app.listen(PORT, () => {
  console.log(`KTS backend running on http://localhost:${PORT}`);
  if (!(process.env.NODE_ENV === 'test' && process.env.KTS_TEST_DB)) startWeatherMonitor();
});
