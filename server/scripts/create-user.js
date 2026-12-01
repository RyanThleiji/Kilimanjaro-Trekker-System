// Creates a user account (or resets the password and role of an existing one) from the terminal.
// This is how the very first admin is made, because the website only ever creates read-only accounts.
//
//   npm run create-user --prefix server                  creates an admin (asks for the details)
//   npm run create-user --prefix server -- --role ranger creates a ranger instead
//
// Roles: public, ranger, staff, guide, admin
import readline from 'node:readline';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { databaseOptions } from '../config/db.js';
import User, { ROLES } from '../models/User.js';
import { checkNewAccount } from '../controllers/authController.js';
import { hashPassword } from '../services/password.js';

dotenv.config();

const roleFlag = process.argv.indexOf('--role');
const role = roleFlag === -1 ? 'admin' : process.argv[roleFlag + 1];
if (!ROLES.includes(role)) {
  console.error(`Role must be one of: ${ROLES.join(', ')}.`);
  process.exit(1);
}
if (!process.env.MONGO_URI) {
  console.error('MONGO_URI is empty. Add it to server/.env first.');
  process.exit(1);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
let hidden = false;
const write = rl._writeToOutput.bind(rl);
rl._writeToOutput = text => { if (!hidden || text.includes('\n') || text.includes('\r')) write(text); };

const ask = question => new Promise(resolve => rl.question(question, resolve));
async function askSecret(question) {
  const pending = ask(question); // the question is printed first, then typing is hidden
  hidden = true;
  const answer = await pending;
  hidden = false;
  return answer;
}

async function askUsername() {
  for (;;) {
    const value = (await ask('Username (3-30 letters, numbers, . - _ and no spaces): ')).trim();
    if (/^[A-Za-z0-9._-]{3,30}$/.test(value)) return value;
    console.log('Usernames cannot contain spaces. Try something like "ethan.admin".');
  }
}

try {
  console.log(`Creating a "${role}" account.`);
  const name = await ask('Full name: ');
  const username = await askUsername();
  const email = await ask('Email: ');
  const password = await askSecret('Password (at least 8 characters, hidden): ');
  const again = await askSecret('Type the password again: ');
  if (password !== again) throw new Error('The two passwords did not match.');

  const { error, values } = checkNewAccount({ name, username, email, password });
  if (error) throw new Error(error);

  await mongoose.connect(process.env.MONGO_URI, databaseOptions());
  const existing = await User.findOne({ $or: [{ username: values.username }, { email: values.email }] });
  if (existing) {
    const answer = await ask(`"${existing.username}" already exists. Reset its password and set its role to ${role}? (y/N) `);
    if (!/^y/i.test(answer)) throw new Error('Nothing was changed.');
    existing.passwordHash = await hashPassword(values.password);
    existing.role = role;
    existing.isActive = true;
    await existing.save();
    console.log(`Updated ${existing.username} (${role}).`);
  } else {
    await User.create({
      name: values.name, username: values.username, email: values.email, role,
      passwordHash: await hashPassword(values.password),
    });
    console.log(`Created ${values.username} (${role}).`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  rl.close();
  await mongoose.disconnect();
}
