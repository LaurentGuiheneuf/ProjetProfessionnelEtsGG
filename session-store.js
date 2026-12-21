const session = require('express-session');
const Database = require('better-sqlite3');
const path = require('path');

class SQLiteSessionStore extends session.Store {
  constructor() {
    super();

    const dbPath = process.env.SESSION_DB_PATH ||
      path.join(__dirname, 'sessions.db');

    this.db = new Database(dbPath);

    this.db.pragma('journal_mode = WAL');

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        sid TEXT PRIMARY KEY,
        sess TEXT NOT NULL,
        expire INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_expire
      ON sessions(expire);
    `);

    this.sqlGet = this.db.prepare(
      'SELECT sess FROM sessions WHERE sid = ? AND expire > ?'
    );

    this.sqlSet = this.db.prepare(`
      INSERT INTO sessions (sid, sess, expire)
      VALUES (?, ?, ?)
      ON CONFLICT(sid)
      DO UPDATE SET
        sess = excluded.sess,
        expire = excluded.expire
    `);

    this.sqlDestroy = this.db.prepare(
      'DELETE FROM sessions WHERE sid = ?'
    );

    this.sqlTouch = this.db.prepare(
      'UPDATE sessions SET expire = ? WHERE sid = ?'
    );

    this.sqlCleanup = this.db.prepare(
      'DELETE FROM sessions WHERE expire <= ?'
    );

    // Nettoyage des sessions expirées toutes les 15 minutes
    this.cleanupTimer = setInterval(() => {
      try {
        this.sqlCleanup.run(Date.now());
      } catch (err) {
        console.error('Nettoyage des sessions :', err);
      }
    }, 15 * 60 * 1000);

    this.cleanupTimer.unref();
  }

  get(sid, callback) {
    try {
      const row = this.sqlGet.get(sid, Date.now());

      callback(null, row ? JSON.parse(row.sess) : null);
    } catch (err) {
      callback(err);
    }
  }

  set(sid, sess, callback = () => {}) {
    try {
      const expire = sess.cookie?.expires
        ? new Date(sess.cookie.expires).getTime()
        : Date.now() + 8 * 60 * 60 * 1000;

      this.sqlSet.run(sid, JSON.stringify(sess), expire);
      callback(null);
    } catch (err) {
      callback(err);
    }
  }

  destroy(sid, callback = () => {}) {
    try {
      this.sqlDestroy.run(sid);
      callback(null);
    } catch (err) {
      callback(err);
    }
  }

  touch(sid, sess, callback = () => {}) {
    try {
      const expire = sess.cookie?.expires
        ? new Date(sess.cookie.expires).getTime()
        : Date.now() + 8 * 60 * 60 * 1000;

      this.sqlTouch.run(expire, sid);
      callback(null);
    } catch (err) {
      callback(err);
    }
  }

  close() {
    clearInterval(this.cleanupTimer);
    this.db.close();
  }
}

module.exports = SQLiteSessionStore;