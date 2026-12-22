'use strict';

const Database = require('better-sqlite3');
const { spawnSync } = require('child_process');

const fichier = process.env.DB_PATH;

if (!fichier) {
  console.error('DB_PATH manquant.');
  process.exit(1);
}

let db;

try {
  db = new Database(fichier, {
    readonly: true,
    fileMustExist: true
  });

  const article = db.pragma('table_info(article)')
    .map(c => c.name);

  const mouvement = db.pragma('table_info(mouvement)')
    .map(c => c.name);

  db.close();
  db = null;

  const nouveauSchema =
    article.includes('id') &&
    mouvement.includes('article_id');

  const ancienSchema =
    !article.includes('id') &&
    article.includes('code_barre') &&
    !mouvement.includes('article_id') &&
    mouvement.includes('code_barre');

  if (nouveauSchema) {
    console.log('Base déjà migrée.');
    process.exit(0);
  }

  if (!ancienSchema) {
    throw new Error('Structure SQLite inconnue.');
  }

  console.log('Migration SQLite nécessaire.');

  const resultat = spawnSync(
    process.execPath,
    ['migration-articles.js'],
    {
      env: {
        ...process.env,
        MIGRATION_DB_PATH: fichier
      },
      stdio: 'inherit'
    }
  );

  if (resultat.error || resultat.status !== 0) {
    throw new Error('Migration échouée.');
  }

  console.log('Migration terminée.');

} catch (erreur) {
  if (db) db.close();

  console.error(erreur);
  process.exit(1);
}