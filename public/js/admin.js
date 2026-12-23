'use strict';

const $ = (id) => document.getElementById(id);

function mettreGraduation(input) {
  const valeur = Number(input.value);
  input.step =
    Number.isFinite(valeur) && valeur >= 0 && valeur <= 1
      ? '0.1'
      : '1';
}

$('a-stock').addEventListener('input', (event) => {
  mettreGraduation(event.target);
});

const etat = {
  tri: 'nom',
  ordre: 'asc'
};

const filtres = document.querySelectorAll('[data-filtre]');

let minuteur;
let articleIdEnEdition = null;
let jetonAuto = 0;

const FORMAT_FABRICANT = /^\d{7}[A-Z]{2}\d{5}[A-Z]{2}36\d{5}$/;

const normaliserCode = (brut) =>
  String(brut ?? '')
    .trim()
    .toUpperCase()
    .replace(/^[#$]/, '')
    .replace(/\s+/g, '');

const formatEuro = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR'
});

const enEuros = (centimes) =>
  formatEuro.format(centimes / 100);

const prixEnTexte = (centimes) =>
  centimes === null || centimes === undefined
    ? ''
    : (centimes / 100).toFixed(2).replace('.', ',');

function afficherMessage(texte, erreur = false) {
  const m = $('message');

  m.textContent = texte;
  m.className = texte
    ? `alert ${erreur ? 'alert-danger' : 'alert-success'} mt-3`
    : '';

  if (texte) {
    m.scrollIntoView({
      behavior: 'smooth',
      block: 'center'
    });
  }
}

async function api(url, options) {
  const rep = await fetch(url, options);

  if (rep.status === 401 || rep.status === 403) {
    window.location.href = '/';
    throw new Error('Accès refusé');
  }

  const donnees = await rep.json().catch(() => ({}));

  if (!rep.ok) {
    throw new Error(donnees.erreur || 'Erreur serveur');
  }

  return donnees;
}

// Suggestions
async function chargerSuggestions() {
  try {
    const suggestions = await api('/api/admin/suggestions');

    for (const cle of [
      'nom',
      'couleur',
      'finition',
      'texture',
      'fabricant'
    ]) {
      $('l-' + cle).replaceChildren(
        ...suggestions[cle].map((valeur) => {
          const option = document.createElement('option');
          option.value = valeur;
          return option;
        })
      );
    }
  } catch (_) {
    // Suggestions facultatives
  }
}

// Préremplissage à partir d'un code-barres
async function preremplir(brut) {
  const code = normaliserCode(brut);
  const jeton = ++jetonAuto;

  $('aide-code').textContent = '';

  if (articleIdEnEdition !== null || !code) {
    return;
  }

  if (FORMAT_FABRICANT.test(code)) {
    $('aide-code').textContent =
      'Code au format fabricant : saisie manuelle.';
    return;
  }

  if (!/^\d+$/.test(code) ||
      ![8, 12, 13].includes(code.length)) {
    return;
  }

  const vide = (id) => !$(id).value.trim();
  const rempli = [];

  try {
    if (code.length === 13) {
      const prefixe = await api(
        '/api/admin/prefixe/' + code
      );

      if (jeton !== jetonAuto) return;

      if (
        prefixe.fabricants.length === 1 &&
        vide('a-fabricant')
      ) {
        $('a-fabricant').value = prefixe.fabricants[0];
        rempli.push('fabricant');
      }
    }

    const resultat = await api(
      '/api/admin/recherche-code/' + code
    );

    if (jeton !== jetonAuto) return;

    if (resultat.trouve) {
      if (resultat.nom && vide('a-nom')) {
        $('a-nom').value = resultat.nom;
        rempli.push('nom');
      }

      if (resultat.fabricant && vide('a-fabricant')) {
        $('a-fabricant').value = resultat.fabricant;
        rempli.push('fabricant');
      }
    }
  } catch (_) {
    // Service indisponible
  }

  if (jeton !== jetonAuto) return;

  $('aide-code').textContent = rempli.length
    ? `Prérempli : ${rempli.join(', ')}. À vérifier.`
    : 'Aucune information trouvée : saisie manuelle.';
}

$('a-code').addEventListener('input', () => {
  preremplir($('a-code').value);
});

// Modes du formulaire
function modeCreation() {
  articleIdEnEdition = null;
  jetonAuto++;

  $('form-article').reset();
  $('aide-code').textContent = '';

  $('a-code').readOnly = false;
  $('a-stock').disabled = false;
  $('label-stock').hidden = false;

  $('titre-form').textContent = 'Ajouter un article';
  $('btn-enregistrer').textContent = 'Ajouter';
  $('btn-annuler').hidden = true;
}

function modeEdition(article) {
  articleIdEnEdition = article.id;
  jetonAuto++;

  $('a-code').value = article.code_barre ?? '';

  // Code existant non modifiable.
  // Code absent : ajout autorisé.
  $('a-code').readOnly = article.code_barre !== null;

  $('a-nom').value = article.nom;
  $('a-couleur').value = article.couleur;
  $('a-finition').value = article.finition;
  $('a-texture').value = article.texture;
  $('a-fabricant').value = article.fabricant;

  $('a-prix').value =
    prixEnTexte(article.prix_centimes);

  $('a-stock').disabled = true;
  $('label-stock').hidden = true;

  $('aide-code').textContent = article.code_barre
    ? 'Code-barres existant : non modifiable.'
    : 'Tu peux attribuer un code-barres à cet article.';

  $('titre-form').textContent =
    `Modifier ${article.reference}`;

  $('btn-enregistrer').textContent = 'Enregistrer';
  $('btn-annuler').hidden = false;

  $('section-article').open = true;

  $('section-article').scrollIntoView({
    behavior: 'smooth'
  });
}

function dupliquer(article) {
  modeCreation();

  $('section-article').open = true;

  $('a-nom').value = article.nom;
  $('a-couleur').value = article.couleur;
  $('a-finition').value = article.finition;
  $('a-texture').value = article.texture;
  $('a-fabricant').value = article.fabricant;

  $('a-prix').value =
    prixEnTexte(article.prix_centimes);

  $('aide-code').textContent =
    `Copie de « ${article.nom} ». ` +
    'Renseigne un nouveau code-barres ou laisse le champ vide.';

  $('section-article').scrollIntoView({
    behavior: 'smooth'
  });

  $('a-code').focus();
}

// Enregistrement
$('form-article').addEventListener(
  'submit',
  async (e) => {
    e.preventDefault();

    const donnees = Object.fromEntries(
      new FormData(e.target)
    );

    const modification = articleIdEnEdition !== null;

    try {
      const url = modification
        ? '/api/admin/articles/' + articleIdEnEdition
        : '/api/admin/articles';

      const resultat = await api(url, {
        method: modification ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(donnees)
      });

      afficherMessage(
        modification
          ? 'Article modifié.'
          : `Article ${resultat.reference} ajouté.`
      );

      modeCreation();

      if (modification) {
        $('section-article').open = false;
      }

      await charger();
      chargerSuggestions();

    } catch (err) {
      console.error(err);
      afficherMessage(err.message, true);
    }
  }
);

$('btn-annuler').addEventListener('click', () => {
  modeCreation();
  $('section-article').open = false;
  afficherMessage('');
});

// Boutons du tableau
function creerBouton(texte, action, classe = 'btn-outline-secondary') {
  const bouton = document.createElement('button');

  bouton.type = 'button';
  bouton.textContent = texte;
  bouton.className = `btn btn-sm ${classe}`;

  bouton.addEventListener('click', action);

  return bouton;
}

// Suppression simple
async function supprimer(article) {
  if (!confirm(
    `Supprimer « ${article.nom} » (${article.reference}) ?`
  )) {
    return;
  }

  try {
    await api(
      '/api/admin/articles/' + article.id,
      { method: 'DELETE' }
    );

    afficherMessage('Article supprimé.');

    if (articleIdEnEdition === article.id) {
      modeCreation();
    }

    charger();
    chargerSuggestions();

  } catch (err) {
    afficherMessage(err.message, true);
  }
}

// Archivage / restauration
async function archiver(article, actif) {
  const question = actif
    ? `Restaurer « ${article.nom} » ?`
    : `Archiver « ${article.nom} » (${article.reference}) ?`;

  if (!confirm(question)) return;

  try {
    await api(
      '/api/admin/articles/' + article.id + '/archivage',
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ actif })
      }
    );

    afficherMessage(
      actif ? 'Article restauré.' : 'Article archivé.'
    );

    if (articleIdEnEdition === article.id) {
      modeCreation();
    }

    charger();
    chargerSuggestions();

  } catch (err) {
    afficherMessage(err.message, true);
  }
}

// Suppression définitive
async function supprimerDefinitivement(article) {
  const confirmation = confirm(
    `ATTENTION : suppression DÉFINITIVE de « ${article.nom} » ` +
    `(${article.reference}).\n\n` +
    `${article.mouvements} mouvement(s) seront effacés.\n` +
    `Stock actuel : ${article.quantite} kg.\n\n` +
    'Cette action est irréversible. Continuer ?'
  );

  if (!confirmation) return;

  const saisie = prompt(
    `Saisis la référence exacte pour confirmer :\n\n${article.reference}`
  );

  if (saisie === null) return;

  if (
    saisie.trim().toUpperCase() !== article.reference
  ) {
    afficherMessage(
      'Référence incorrecte : suppression annulée.',
      true
    );
    return;
  }

  try {
    const resultat = await api(
      '/api/admin/articles/' +
      article.id +
      '/suppression-definitive',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          confirmation: saisie.trim().toUpperCase()
        })
      }
    );

    afficherMessage(
      `Article supprimé définitivement ` +
      `(${resultat.mouvements} mouvement(s) effacé(s)).`
    );

    if (articleIdEnEdition === article.id) {
      modeCreation();
    }

    charger();
    chargerSuggestions();

  } catch (err) {
    afficherMessage(err.message, true);
  }
}

// Validation administrative
async function valider(article) {
  if (!confirm(
    `Valider la fiche « ${article.nom} » (${article.reference}) ?`
  )) {
    return;
  }

  try {
    await api(
      '/api/admin/articles/' +
      article.id +
      '/validation',
      { method: 'PATCH' }
    );

    afficherMessage('Fiche validée.');
    charger();

  } catch (err) {
    afficherMessage(err.message, true);
  }
}

// Création des lignes
function creerLigne(article) {
  const tr = document.createElement('tr');

  if (!article.actif) {
    tr.className = 'table-secondary';
  } else if (article.a_verifier) {
    tr.className = 'table-info';
  }

  const valeurs = [
    article.a_verifier
      ? `${article.nom} (à vérifier${
          article.cree_par_nom
            ? `, créé par ${article.cree_par_nom}`
            : ''
        })`
      : article.nom,

    article.couleur,
    article.finition,
    article.texture,
    article.fabricant,

    article.reference,

    article.code_barre ?? 'Sans code-barres',

    `${article.quantite} kg`,

    article.prix_centimes === null
      ? 'Non renseigné'
      : `${enEuros(article.prix_centimes)}/kg`,

    article.prix_centimes === null
      ? '—'
      : enEuros(article.valeur_centimes)
  ];

  valeurs.forEach((valeur) => {
    const td = document.createElement('td');
    td.textContent = valeur;
    tr.appendChild(td);
  });

  const groupe = document.createElement('div');
  groupe.className = 'd-flex flex-wrap gap-1';

  if (article.actif) {
    groupe.append(
      ...(article.a_verifier
        ? [
            creerBouton(
              'Valider',
              () => valider(article),
              'btn-success'
            )
          ]
        : []),

      creerBouton(
        'Modifier',
        () => modeEdition(article),
        'btn-outline-primary'
      ),

      creerBouton(
        'Dupliquer',
        () => dupliquer(article)
      ),

      article.mouvements === 0
        ? creerBouton(
            'Supprimer',
            () => supprimer(article),
            'btn-outline-danger'
          )
        : creerBouton(
            'Archiver',
            () => archiver(article, false),
            'btn-outline-warning'
          )
    );
  } else {
    groupe.append(
      creerBouton(
        'Restaurer',
        () => archiver(article, true),
        'btn-outline-success'
      )
    );
  }

  if (article.mouvements > 0 || !article.actif) {
    groupe.append(
      creerBouton(
        'Supprimer définitivement',
        () => supprimerDefinitivement(article),
        'btn-danger'
      )
    );
  }

  const actions = document.createElement('td');
  actions.appendChild(groupe);
  tr.appendChild(actions);

  return tr;
}

// Compteur des fiches à vérifier
async function majAVerifier() {
  try {
    const { n } = await api('/api/admin/a-verifier');

    $('alerte-verifier').hidden = n === 0;

    $('nb-verifier').textContent =
      `${n} fiche(s) créée(s) au scan à vérifier.`;
  } catch (_) {}
}

// Chargement de l'inventaire
async function charger() {
  const params = new URLSearchParams({
    tri: etat.tri,
    ordre: etat.ordre
  });

  filtres.forEach((element) => {
    params.set(
      element.dataset.filtre,
      element.value.trim()
    );
  });

  try {
    const lignes = await api(
      '/api/admin/inventaire?' + params
    );

    $('corps').replaceChildren(
      ...lignes.map(creerLigne)
    );

    $('compteur').textContent =
      `${lignes.length} article(s)`;

    const total = lignes.reduce(
      (somme, ligne) =>
        somme + ligne.valeur_centimes,
      0
    );

    const sansPrix = lignes.filter(
      (ligne) =>
        ligne.prix_centimes === null &&
        ligne.quantite > 0
    ).length;

    $('valorisation').textContent =
      `Valeur du stock affiché : ${enEuros(total)}` +
      (sansPrix
        ? ` (${sansPrix} article(s) en stock sans prix, non valorisé(s))`
        : '');

    majAVerifier();

  } catch (err) {
    afficherMessage(err.message, true);
  }
}

// Tri
document.querySelectorAll('[data-tri]').forEach((bouton) => {
  bouton.addEventListener('click', () => {
    const colonne = bouton.dataset.tri;

    etat.ordre =
      etat.tri === colonne && etat.ordre === 'asc'
        ? 'desc'
        : 'asc';

    etat.tri = colonne;

    document.querySelectorAll(
      'th[aria-sort]'
    ).forEach((th) => {
      th.setAttribute('aria-sort', 'none');
    });

    bouton.parentElement.setAttribute(
      'aria-sort',
      etat.ordre === 'asc'
        ? 'ascending'
        : 'descending'
    );

    charger();
  });
});

// Filtres
filtres.forEach((element) => {
  element.addEventListener('input', () => {
    clearTimeout(minuteur);
    minuteur = setTimeout(charger, 300);
  });
});

$('raz').addEventListener('click', () => {
  setTimeout(charger, 0);
});

// Déconnexion
$('deconnexion').addEventListener('click', async () => {
  await fetch('/api/logout', {
    method: 'POST'
  });

  window.location.href = '/';
});

// Ouverture du formulaire
$('section-article').addEventListener('toggle', () => {
  if (
    $('section-article').open &&
    articleIdEnEdition === null
  ) {
    $('a-code').focus();
  }
});

// Voir les fiches à vérifier
$('voir-verifier').addEventListener('click', () => {
  document.querySelector(
    '[data-filtre="statut"]'
  ).value = 'verifier';

  charger();
});

// Démarrage
modeCreation();
charger();
chargerSuggestions();

// Arrivée depuis le scan
const codeUrl = normaliserCode(
  new URLSearchParams(window.location.search).get('code')
);

if (
  codeUrl &&
  (
    FORMAT_FABRICANT.test(codeUrl) ||
    /^\d{8,13}$/.test(codeUrl)
  )
) {
  $('a-code').value = codeUrl;

  preremplir(codeUrl);

  $('section-article').open = true;
}