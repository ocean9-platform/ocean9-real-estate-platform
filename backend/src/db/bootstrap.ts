import bcrypt from "bcryptjs";
import { closeDb, get, run, tx } from "./connection.js";
import { migrate } from "./migrate.js";
import { masters } from "./seed.js";

/**
 * Production bootstrap (NO demo data):
 *   1. applies migrations
 *   2. loads master data (cities, localities, workflow steps, document checklists)
 *   3. creates the first admin account
 *
 * Usage:  npm run bootstrap -w backend -- admin@yourdomain.in "StrongPassword!" "Your Name"
 * Safe to run again: existing masters and the existing admin are left untouched.
 */
const [email, password, name = "Administrator"] = process.argv.slice(2);
if (!email || !password) {
  console.error('Usage: npm run bootstrap -w backend -- <admin-email> "<password-min-10-chars>" ["Full Name"]');
  process.exit(1);
}
if (password.length < 10) {
  console.error("Password must be at least 10 characters.");
  process.exit(1);
}

await migrate();
await tx(async () => {
  await masters();
  if (await get("SELECT 1 FROM users WHERE email = ?", email.toLowerCase())) {
    console.log(`Admin ${email} already exists. Nothing changed.`);
    return;
  }
  await run(
    "INSERT INTO users (name, email, password_hash, role, consent_at) VALUES (?,?,?, 'admin', now())",
    name, email.toLowerCase(), bcrypt.hashSync(password, 12),
  );
  console.log(`Created admin ${email}.`);
});
await closeDb();
console.log("Bootstrap complete. Sign in at /staff and create the rest of your team under Console > Admin.");
