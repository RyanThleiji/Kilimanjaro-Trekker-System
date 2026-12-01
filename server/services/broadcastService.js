import Broadcast from '../models/Broadcast.js';

export async function sendWarningBroadcast(event) {
  return Broadcast.create({
    eventId: event._id,
    message: `Warning: ${event.title}${event.location ? ` - ${event.location}` : ''}`,
  });
}
