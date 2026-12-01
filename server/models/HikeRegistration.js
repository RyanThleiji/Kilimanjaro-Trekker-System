import mongoose from 'mongoose';

const hikeRegistrationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    trailId: { type: mongoose.Schema.Types.ObjectId, ref: 'Trail', required: true },
    // The day the hike starts, stored as midnight UTC so it never shifts a day.
    hikeDate: { type: Date, required: true },
    // How many people are hiking together on this registration (the trekker plus their group).
    groupSize: { type: Number, default: 1, min: 1, max: 20 },
    notes: { type: String, default: '', trim: true, maxlength: 500 },
    status: {
      type: String,
      enum: ['planned', 'active', 'completed', 'cancelled'],
      default: 'planned',
    },
  },
  { timestamps: true }
);

// Rangers look up "who is hiking on this day", and trekkers look up their own hikes.
hikeRegistrationSchema.index({ hikeDate: 1 });
hikeRegistrationSchema.index({ userId: 1, hikeDate: 1 });

export default mongoose.model('HikeRegistration', hikeRegistrationSchema);
