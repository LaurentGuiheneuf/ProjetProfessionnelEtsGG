const Database = require('better-sqlite3');
const path = require('path');

const ancienne = new Database(
  path.join(__dirname, 'stock-avant-migration.db'),
  { readonly: true, fileMustExist: true }
);

const nouvelle = new Database(
  path.join(__dirname, 'stock-migration-test.db'),
  { readonly: true, fileMustExist: true }
);

try {
  const anciensStocks = ancienne.prepare(`
    SELECT
      a.code_barre,
      a.nom,
      COALESCE(SUM(m.quantite), 0) AS stock
    FROM article a
    LEFT JOIN mouvement m
      ON m.code_barre = a.code_barre
    GROUP BY a.code_barre
    ORDER BY a.code_barre
  `).all();

  const nouveauxStocks = nouvelle.prepare(`
    SELECT
      a.id,
      a.code_barre,
      a.nom,
      COALESCE(SUM(m.quantite), 0) AS stock
    FROM article a
    LEFT JOIN mouvement m
      ON m.article_id = a.id
    GROUP BY a.id
    ORDER BY a.code_barre
  `).all();

  let erreurs = 0;

  for (const ancien of anciensStocks) {
    const nouveau = nouveauxStocks.find(
      a => a.code_barre === ancien.code_barre
    );

    if (!nouveau) {
      console.error(`Article manquant : ${ancien.nom}`);
      erreurs++;
      continue;
    }

    if (ancien.stock !== nouveau.stock) {
      console.error(
        `Stock incorrect : ${ancien.nom} (${ancien.stock} -> ${nouveau.stock})`
      );
      erreurs++;
    } else {
      console.log(
        `OK : ${ancien.nom} - ${nouveau.stock} kg - ART-${String(nouveau.id).padStart(6, '0')}`
      );
    }
  }

  if (anciensStocks.length !== nouveauxStocks.length) {
    console.error('Nombre d’articles différent.');
    erreurs++;
  }

  const mouvementsAvant = ancienne.prepare(`
    SELECT id, code_barre, quantite, date, utilisateur_id, motif, correctif
    FROM mouvement
    ORDER BY id
  `).all();

  const mouvementsApres = nouvelle.prepare(`
    SELECT
      m.id, a.code_barre, m.quantite, m.date,
      m.utilisateur_id, m.motif, m.correctif
    FROM mouvement m
    JOIN article a ON a.id = m.article_id
    ORDER BY m.id
  `).all();

  if (JSON.stringify(mouvementsAvant) !== JSON.stringify(mouvementsApres)) {
    console.error('Différence détectée dans les mouvements.');
    erreurs++;
  }

  const integrite = nouvelle.pragma('foreign_key_check');

  if (integrite.length > 0) {
    console.error('Erreurs de clés étrangères :', integrite);
    erreurs++;
  }

  console.log('');

  if (erreurs === 0) {
    console.log('VERIFICATION REUSSIE : articles, stocks et mouvements conserves.');
  } else {
    console.error(`VERIFICATION ECHOUEE : ${erreurs} anomalie(s).`);
    process.exitCode = 1;
  }

} finally {
  ancienne.close();
  nouvelle.close();
}