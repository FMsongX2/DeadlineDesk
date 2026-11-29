// Runs before `npm start`: a fresh clone (or Codespace) gets a working .env without manual steps.
// An existing .env is never overwritten; a weak SESSION_SECRET in it stops the start with a clear message.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const envFile = path.join(root, ".env");
const exampleFile = path.join(root, ".env.example");

if (!fs.existsSync(envFile)) {
  const secret = crypto.randomBytes(32).toString("hex");
  const content = fs.readFileSync(exampleFile, "utf8").replace(/^SESSION_SECRET=.*$/m, `SESSION_SECRET=${secret}`);
  fs.writeFileSync(envFile, content, { mode: 0o600 });
  console.log("Created .env from .env.example with a random SESSION_SECRET.");
  process.exit(0);
}

require("dotenv").config({ path: envFile, quiet: true });
const secret = process.env.SESSION_SECRET || "";
if (secret.length < 32 || secret.startsWith("replace-with")) {
  console.error("SESSION_SECRET in .env must be at least 32 random characters. Delete .env to generate one.");
  process.exit(1);
}
