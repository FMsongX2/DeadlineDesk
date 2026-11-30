// express-session store in the app's SQLite database, so sessions survive a server restart.
// Rows expire with the session cookie; expired rows are never returned and are pruned every 15 minutes.
const session = require("express-session");

const DAY = 24 * 60 * 60 * 1000;

class SqliteSessionStore extends session.Store {
  constructor(db, { pruneEveryMs = 15 * 60 * 1000 } = {}) {
    super();
    this.statements = {
      get: db.prepare("SELECT sess FROM sessions WHERE sid = ? AND expires > ?"),
      set: db.prepare(`INSERT INTO sessions (sid, sess, expires) VALUES (?, ?, ?)
        ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expires = excluded.expires`),
      touch: db.prepare("UPDATE sessions SET expires = ? WHERE sid = ?"),
      destroy: db.prepare("DELETE FROM sessions WHERE sid = ?"),
      prune: db.prepare("DELETE FROM sessions WHERE expires <= ?"),
    };
    this.timer = setInterval(() => this.prune(), pruneEveryMs);
    this.timer.unref();
  }

  static expiresAt(sess) {
    const expires = sess && sess.cookie && sess.cookie.expires;
    return expires ? new Date(expires).getTime() : Date.now() + DAY;
  }

  get(sid, callback) {
    try {
      const row = this.statements.get.get(sid, Date.now());
      callback(null, row ? JSON.parse(row.sess) : null);
    } catch (error) {
      callback(error);
    }
  }

  set(sid, sess, callback = () => {}) {
    try {
      this.statements.set.run(sid, JSON.stringify(sess), SqliteSessionStore.expiresAt(sess));
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  touch(sid, sess, callback = () => {}) {
    try {
      this.statements.touch.run(SqliteSessionStore.expiresAt(sess), sid);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  destroy(sid, callback = () => {}) {
    try {
      this.statements.destroy.run(sid);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  prune() {
    this.statements.prune.run(Date.now());
  }

  close() {
    clearInterval(this.timer);
  }
}

module.exports = { SqliteSessionStore };
