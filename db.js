const Database = require('better-sqlite3');
const path = require('path');

// Emplacement de la base de données
// En local : stock.db
// Sur Fly.io : /data/stock.db

const DB_PATH = process.env.DB_PATH ||
  path.join(__dirname, 'stock.db');

const db = new Database(DB_PATH);

// Configuration SQLite
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS utilisateur (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nom TEXT NOT NULL UNIQUE,
  mot_de_passe_hache TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('utilisateur','admin'))
);
CREATE TABLE IF NOT EXISTS article (
  code_barre TEXT PRIMARY KEY,
  nom TEXT NOT NULL,
  couleur TEXT NOT NULL,
  finition TEXT NOT NULL,
  fabricant TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS mouvement (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code_barre TEXT NOT NULL REFERENCES article(code_barre),
  quantite INTEGER NOT NULL CHECK (quantite <> 0),
  date TEXT NOT NULL DEFAULT (datetime('now')),
  utilisateur_id INTEGER NOT NULL REFERENCES utilisateur(id)
);
`);

// Migration : colonnes ajoutées pour l'historique et les corrections
const colonnes = db.prepare('PRAGMA table_info(mouvement)').all().map((c) => c.name);
if (!colonnes.includes('motif')) {
  db.exec('ALTER TABLE mouvement ADD COLUMN motif TEXT');
}
if (!colonnes.includes('correctif')) {
  db.exec('ALTER TABLE mouvement ADD COLUMN correctif INTEGER NOT NULL DEFAULT 0');
}

db.exec('CREATE INDEX IF NOT EXISTS idx_mouvement_code ON mouvement(code_barre)');
db.exec('CREATE INDEX IF NOT EXISTS idx_mouvement_date ON mouvement(date)');

const colonnesUtilisateur = db.prepare('PRAGMA table_info(utilisateur)').all().map((c) => c.name);
if (!colonnesUtilisateur.includes('actif')) {
  db.exec('ALTER TABLE utilisateur ADD COLUMN actif INTEGER NOT NULL DEFAULT 1');
}

const colonnesArticle = db.prepare('PRAGMA table_info(article)').all().map((c) => c.name);
if (!colonnesArticle.includes('texture')) {
  db.exec("ALTER TABLE article ADD COLUMN texture TEXT NOT NULL DEFAULT ''");
}
if (!colonnesArticle.includes('prix_centimes')) {
  db.exec('ALTER TABLE article ADD COLUMN prix_centimes INTEGER');
}

if (!colonnesArticle.includes('actif')) {
  db.exec('ALTER TABLE article ADD COLUMN actif INTEGER NOT NULL DEFAULT 1');
}
if (!colonnesUtilisateur.includes('desactive_le')) {
  db.exec('ALTER TABLE utilisateur ADD COLUMN desactive_le TEXT');
  // Comptes déjà désactivés : le délai d'un an court à partir d'aujourd'hui
  db.exec("UPDATE utilisateur SET desactive_le = datetime('now') WHERE actif = 0");
}

module.exports = db;

db.exec(`
CREATE TABLE IF NOT EXISTS journal_suppression (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL DEFAULT (datetime('now')),
  code_barre TEXT NOT NULL,
  nom TEXT NOT NULL,
  mouvements INTEGER NOT NULL,
  stock INTEGER NOT NULL,
  utilisateur_id INTEGER NOT NULL REFERENCES utilisateur(id)
);
`);

if (!colonnesArticle.includes('a_verifier')) {
  db.exec('ALTER TABLE article ADD COLUMN a_verifier INTEGER NOT NULL DEFAULT 0');
}
if (!colonnesArticle.includes('cree_par')) {
  db.exec('ALTER TABLE article ADD COLUMN cree_par INTEGER');
}