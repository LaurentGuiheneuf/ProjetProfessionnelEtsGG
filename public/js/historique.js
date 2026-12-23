'use strict';

const $ = (id) => document.getElementById(id);

function quantiteValide(q) {
  if (!Number.isFinite(q) || q === 0 || Math.abs(q) > 1000000) {
    return false;
  }
  const valeur = Math.abs(q);
  if (valeur <= 1) {
    const dixiemes = valeur * 10;
    return Math.abs(dixiemes - Math.round(dixiemes)) < 1e-9;
  }
  return Number.isInteger(valeur);
}

function mettreGraduation(input) {
  const valeur = Number(input.value);
  input.step =
    Number.isFinite(valeur) && valeur >= 0 && valeur <= 1
      ? '0.1'
      : '1';
}

$('c-quantite').addEventListener('input', (event) => {
  mettreGraduation(event.target);
});

const etat = {
  page: 1,
  pages: 1
};

let articleCorrectionId = null;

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

// SQLite stocke les dates en UTC
function formaterDate(texte) {
  if (!texte) return '';

  const date = new Date(
    texte.replace(' ', 'T') + 'Z'
  );

  return date.toLocaleString('fr-FR');
}

// Préparer une contre-passation
function preparerContrePassation(mouvement) {
  articleCorrectionId = mouvement.article_id;

  $('c-code').value =
    mouvement.reference +
    ' - ' +
    mouvement.nom;

  $('c-sens').value =
    mouvement.quantite > 0 ? '-1' : '1';

  $('c-quantite').value =
    Math.abs(mouvement.quantite);
  mettreGraduation($('c-quantite'));

  $('c-motif').value =
    `Annulation du mouvement n°${mouvement.id}`;

  $('section-correction').scrollIntoView({
    behavior: 'smooth'
  });

  $('c-motif').focus();
}

// Création d'une ligne d'historique
function creerLigne(mouvement) {
  const tr = document.createElement('tr');

  if (mouvement.correctif) {
    tr.className = 'table-warning';
  }

  const libelle =
    `${mouvement.nom} (` +
    [
      mouvement.couleur,
      mouvement.finition,
      mouvement.texture,
      mouvement.fabricant
    ].filter(Boolean).join(', ') +
    ')';

  const quantite =
    (mouvement.quantite > 0 ? '+' : '') +
    mouvement.quantite;

  const valeurs = [
    mouvement.id,
    formaterDate(mouvement.date),
    libelle,
    mouvement.reference,
    mouvement.code_barre ?? 'Sans code-barres',
    mouvement.utilisateur,
    quantite,
    mouvement.motif ?? ''
  ];

  valeurs.forEach((valeur) => {
    const td = document.createElement('td');
    td.textContent = valeur;
    tr.appendChild(td);
  });

  const tdAction = document.createElement('td');

  const bouton = document.createElement('button');
  bouton.type = 'button';
  bouton.className =
    'btn btn-sm btn-outline-secondary';

  bouton.textContent = 'Contre-passer';

  bouton.addEventListener('click', () => {
    preparerContrePassation(mouvement);
  });

  tdAction.appendChild(bouton);
  tr.appendChild(tdAction);

  return tr;
}

// Charger les mouvements
async function charger() {
  const params = new URLSearchParams({
    page: etat.page
  });

  document.querySelectorAll(
    '[data-filtre]'
  ).forEach((element) => {
    const valeur = element.value.trim();

    if (valeur) {
      params.set(
        element.dataset.filtre,
        valeur
      );
    }
  });

  try {
    const resultat = await api(
      '/api/admin/mouvements?' + params
    );

    etat.pages = Math.max(
      1,
      Math.ceil(resultat.total / resultat.limite)
    );

    $('corps').replaceChildren(
      ...resultat.lignes.map(creerLigne)
    );

    $('page-info').textContent =
      `Page ${resultat.page} / ${etat.pages} ` +
      `(${resultat.total} mouvement(s))`;

    $('precedent').disabled =
      etat.page <= 1;

    $('suivant').disabled =
      etat.page >= etat.pages;

  } catch (err) {
    afficherMessage(err.message, true);
  }
}

// Filtres
$('filtres').addEventListener('submit', (e) => {
  e.preventDefault();

  etat.page = 1;
  charger();
});

$('raz').addEventListener('click', () => {
  etat.page = 1;

  setTimeout(charger, 0);
});

// Pagination
$('precedent').addEventListener('click', () => {
  if (etat.page > 1) {
    etat.page--;
    charger();
  }
});

$('suivant').addEventListener('click', () => {
  if (etat.page < etat.pages) {
    etat.page++;
    charger();
  }
});

// Enregistrer une correction
$('form-correction').addEventListener(
  'submit',
  async (e) => {
    e.preventDefault();

    if (!articleCorrectionId) {
      return afficherMessage(
        'Sélectionne un mouvement à contre-passer.',
        true
      );
    }

    const quantite = Number(
      $('c-quantite').value
    );

    if (
        !quantiteValide(quantite) ||
        quantite < 0.1
    ) {
      return afficherMessage(
        'Quantité invalide.',
        true
      );
    }

    try {
      const resultat = await api(
        '/api/admin/mouvements/correction',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            article_id: articleCorrectionId,
            quantite:
              Number($('c-sens').value) *
              quantite,
            motif: $('c-motif').value.trim()
          })
        }
      );

      afficherMessage(
        `Correction enregistrée. ` +
        `Nouveau stock : ${resultat.stock}`
      );

      e.target.reset();
      articleCorrectionId = null;

      etat.page = 1;
      charger();

    } catch (err) {
      afficherMessage(err.message, true);
    }
  }
);

// Déconnexion
$('deconnexion').addEventListener(
  'click',
  async () => {
    await fetch('/api/logout', {
      method: 'POST'
    });

    window.location.href = '/';
  }
);

// Initialisation
charger();