import mongoose from 'mongoose';

// Roles (from the requirements):
//   public                  read-only (the default for anyone who registers)
//   ranger, staff, guide    full access: read, add, edit and delete
//   admin                   full access, plus managing user accounts and reordering trails
export const ROLES = ['public', 'ranger', 'staff', 'guide', 'admin'];
export const STAFF_ROLES = ['ranger', 'staff', 'guide', 'admin'];

const userSchema = new mongoose.Schema(
  {
    // The name shown in the site header (for example "Amina Mushi").
    name: { type: String, required: true, trim: true, maxlength: 100 },
    // What people type to log in. Stored in lower case so "Ranger1" and "ranger1" are the same account.
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[a-z0-9._-]{3,30}$/, 'Username must be 3-30 characters: letters, numbers, dots, dashes or underscores.'],
    },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    // A scrypt hash, never the password itself. See services/password.js.
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ROLES, default: 'public' },
    // Lets an admin turn an account off without deleting it.
    isActive: { type: Boolean, default: true },
    lastLoginAt: { type: Date },
  },
  { timestamps: true }
);

export default mongoose.model('User', userSchema);
