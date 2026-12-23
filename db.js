'use strict';

const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = process.env.DB_PATH ||
  path.join(__dirname, 'stock.db');

const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Création des tables pour une nouvelle installation
db.exec(`
CREATE TABLE IF NOT EXISTS utilisateur (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nom TEXT NOT NULL UNIQUE,
  mot_de_passe_hache TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('utilisateur','admin')),
  actif INTEGER NOT NULL DEFAULT 1,
  desactive_le TEXT
);

CREATE TABLE IF NOT EXISTS article (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code_barre TEXT UNIQUE,
  nom TEXT NOT NULL,
  couleur TEXT NOT NULL,
  finition TEXT NOT NULL,
  fabricant TEXT NOT NULL,
  texture TEXT NOT NULL DEFAULT '',
  prix_centimes INTEGER,
  actif INTEGER NOT NULL DEFAULT 1,
  a_verifier INTEGER NOT NULL DEFAULT 0,
  cree_par INTEGER
);

CREATE TABLE IF NOT EXISTS mouvement (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  article_id INTEGER NOT NULL REFERENCES article(id),
  quantite REAL NOT NULL CHECK (quantite <> 0),
  date TEXT NOT NULL DEFAULT (datetime('now')),
  utilisateur_id INTEGER NOT NULL REFERENCES utilisateur(id),
  motif TEXT,
  correctif INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS journal_suppression (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL DEFAULT (datetime('now')),
  code_barre TEXT NOT NULL,
  nom TEXT NOT NULL,
  mouvements INTEGER NOT NULL,
  stock REAL NOT NULL,
  utilisateur_id INTEGER NOT NULL REFERENCES utilisateur(id)
);

CREATE TABLE IF NOT EXISTS maintenance (
  cle TEXT PRIMARY KEY,
  valeur TEXT NOT NULL
);
`);

// Vérifier que la base utilise la nouvelle structure
function colonnes(table) {
  return db.prepare(`PRAGMA table_info(${table})`)
    .all()
    .map(c => c.name);
}

const colonnesArticle = colonnes('article');
const colonnesMouvement = colonnes('mouvement');

if (
  !colonnesArticle.includes('id') ||
  !colonnesMouvement.includes('article_id')
) {
  db.close();

  throw new Error(
    'Base SQLite non migrée. Exécuter la migration avant de démarrer cette version.'
  );
}

const typeQuantite = db.prepare(
  'PRAGMA table_info(mouvement)'
).all().find(colonne => colonne.name === 'quantite');

if (typeQuantite && typeQuantite.type.toUpperCase() !== 'REAL') {
  db.pragma('foreign_keys = OFF');
  db.exec(`
    ALTER TABLE mouvement RENAME TO mouvement_decimal_ancien;
    CREATE TABLE mouvement (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      article_id INTEGER NOT NULL REFERENCES article(id),
      quantite REAL NOT NULL CHECK (quantite <> 0),
      date TEXT NOT NULL DEFAULT (datetime('now')),
      utilisateur_id INTEGER NOT NULL REFERENCES utilisateur(id),
      motif TEXT,
      correctif INTEGER NOT NULL DEFAULT 0
    );
    INSERT INTO mouvement (
      id, article_id, quantite, date, utilisateur_id, motif, correctif
    )
    SELECT
      id, article_id, quantite, date, utilisateur_id, motif, correctif
    FROM mouvement_decimal_ancien;
    DROP TABLE mouvement_decimal_ancien;
  `);
  db.pragma('foreign_keys = ON');
}

// Index
db.exec(`
CREATE INDEX IF NOT EXISTS idx_article_code
ON article(code_barre);

CREATE INDEX IF NOT EXISTS idx_mouvement_article
ON mouvement(article_id);

CREATE INDEX IF NOT EXISTS idx_mouvement_date
ON mouvement(date);
`);

// Vérification de l'intégrité référentielle
const erreursFK = db.pragma('foreign_key_check');

if (erreursFK.length > 0) {
  db.close();

  throw new Error(
    'La base SQLite contient des relations invalides.'
  );
}

module.exports = db;