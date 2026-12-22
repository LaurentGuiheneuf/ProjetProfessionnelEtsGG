'use strict';

const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

// Chemin obligatoire : aucun fichier par défaut
const fichier = process.env.MIGRATION_DB_PATH;

if (!fichier || !path.isAbsolute(fichier)) {
  console.error(
    'ERREUR : MIGRATION_DB_PATH doit contenir un chemin absolu.'
  );
  process.exit(1);
}

if (!fs.existsSync(fichier)) {
  console.error('ERREUR : base introuvable :', fichier);
  process.exit(1);
}

const db = new Database(fichier, {
  fileMustExist: true
});

function colonnes(table) {
  return db.pragma(`table_info(${table})`)
    .map(c => c.name);
}

function compter(table) {
  return db.prepare(
    `SELECT COUNT(*) AS n FROM ${table}`
  ).get().n;
}

function verifierIntegrite() {
  const resultat = db.pragma('integrity_check');

  if (
    resultat.length !== 1 ||
    resultat[0].integrity_check !== 'ok'
  ) {
    throw new Error('Échec du contrôle d’intégrité SQLite.');
  }
}

function verifierClesEtrangeres() {
  const erreurs = db.pragma('foreign_key_check');

  if (erreurs.length > 0) {
    console.error(erreurs);
    throw new Error('Relations SQLite invalides.');
  }
}

function stocksAnciens() {
  return db.prepare(`
    SELECT
      a.code_barre,
      COALESCE(SUM(m.quantite), 0) AS stock
    FROM article a
    LEFT JOIN mouvement m
      ON m.code_barre = a.code_barre
    GROUP BY a.code_barre
  `).all();
}

function stocksNouveaux() {
  return db.prepare(`
    SELECT
      a.code_barre,
      COALESCE(SUM(m.quantite), 0) AS stock
    FROM article a
    LEFT JOIN mouvement m
      ON m.article_id = a.id
    GROUP BY a.id
  `).all();
}

function comparerStocks(avant, apres) {
  if (avant.length !== apres.length) {
    throw new Error('Nombre d’articles différent.');
  }

  const stocks = new Map(
    avant.map(a => [a.code_barre, a.stock])
  );

  for (const article of apres) {
    if (
      !stocks.has(article.code_barre) ||
      stocks.get(article.code_barre) !== article.stock
    ) {
      throw new Error(
        `Stock incorrect pour ${article.code_barre}`
      );
    }
  }
}

async function main() {
  try {
    console.log('Base :', fichier);

    // Vérification du schéma initial
    const ca = colonnes('article');
    const cm = colonnes('mouvement');

    if (ca.includes('id') || cm.includes('article_id')) {
      throw new Error('Base déjà migrée ou structure inattendue.');
    }

    if (
      !ca.includes('code_barre') ||
      !cm.includes('code_barre')
    ) {
      throw new Error('Structure initiale incompatible.');
    }

    verifierIntegrite();
    verifierClesEtrangeres();

    const avant = stocksAnciens();
    const nbArticles = compter('article');
    const nbMouvements = compter('mouvement');

    console.log('Articles avant :', nbArticles);
    console.log('Mouvements avant :', nbMouvements);

    // Sauvegarde SQLite cohérente avant modification
    const dossier = path.dirname(fichier);
    const nomSauvegarde =
      'stock-pre-migration-' +
      new Date().toISOString().replace(/[:.]/g, '-') +
      '.db';

    const sauvegarde = path.join(dossier, nomSauvegarde);

    await db.backup(sauvegarde);

    console.log('Sauvegarde créée :', sauvegarde);

    // Reconstruction des tables
    db.pragma('foreign_keys = OFF');

    const migrer = db.transaction(() => {
      db.exec(`
        CREATE TABLE article_v2 (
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

        INSERT INTO article_v2 (
          id, code_barre, nom, couleur, finition,
          fabricant, texture, prix_centimes,
          actif, a_verifier, cree_par
        )
        SELECT
          rowid, code_barre, nom, couleur, finition,
          fabricant, texture, prix_centimes,
          actif, a_verifier, cree_par
        FROM article;

        CREATE TABLE mouvement_v2 (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          article_id INTEGER NOT NULL
            REFERENCES article_v2(id),
          quantite INTEGER NOT NULL
            CHECK (quantite <> 0),
          date TEXT NOT NULL DEFAULT (datetime('now')),
          utilisateur_id INTEGER NOT NULL
            REFERENCES utilisateur(id),
          motif TEXT,
          correctif INTEGER NOT NULL DEFAULT 0
        );

        INSERT INTO mouvement_v2 (
          id, article_id, quantite, date,
          utilisateur_id, motif, correctif
        )
        SELECT
          m.id, a.id, m.quantite, m.date,
          m.utilisateur_id, m.motif, m.correctif
        FROM mouvement m
        JOIN article_v2 a
          ON a.code_barre = m.code_barre;
      `);

      if (
        compter('article_v2') !== nbArticles ||
        compter('mouvement_v2') !== nbMouvements
      ) {
        throw new Error('Perte de données pendant la copie.');
      }

      db.exec(`
        DROP TABLE mouvement;
        DROP TABLE article;

        ALTER TABLE article_v2 RENAME TO article;
        ALTER TABLE mouvement_v2 RENAME TO mouvement;

        CREATE INDEX idx_mouvement_article
          ON mouvement(article_id);

        CREATE INDEX idx_mouvement_date
          ON mouvement(date);

        CREATE INDEX idx_article_code
          ON article(code_barre);
      `);

      comparerStocks(avant, stocksNouveaux());
      verifierClesEtrangeres();
      verifierIntegrite();
    });

    try {
      migrer();
    } finally {
      db.pragma('foreign_keys = ON');
    }

    verifierClesEtrangeres();
    verifierIntegrite();

    console.log('');
    console.log('MIGRATION RÉUSSIE');
    console.log('Articles :', compter('article'));
    console.log('Mouvements :', compter('mouvement'));
    console.log('Stocks vérifiés article par article.');

  } catch (erreur) {
    console.error('MIGRATION ÉCHOUÉE :', erreur.message);
    process.exitCode = 1;

  } finally {
    db.close();
  }
}

main();