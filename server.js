require("dotenv").config({ quiet: true });
const { createDeadlineDesk } = require("./src/server");

const port = Number(process.env.PORT) || 3000;
const desk = createDeadlineDesk({
  databaseFile: process.env.DATABASE_FILE || "data/deadline-desk.db",
  sessionSecret: process.env.SESSION_SECRET,
  cookieSecure: process.env.COOKIE_SECURE === "true",
});

desk.server.listen(port, "0.0.0.0", () => {
  console.log(`DeadlineDesk is running at http://localhost:${port}`);
});
