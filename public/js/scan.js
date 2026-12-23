'use strict';

// Accès aux éléments HTML
const $ = (id) => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Élément #${id} absent de scan.html`);
  return el;
};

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

$('quantite').addEventListener('input', (event) => {
  mettreGraduation(event.target);
});

// Scanner ZXing
const API = window.BarcodeDetectionAPI;
let detecteur = null;

if (API) {
  API.prepareZXingModule({
    overrides: {
      locateFile: (path, prefix) =>
        path.endsWith('.wasm')
          ? '/vendor/zxing_reader.wasm'
          : prefix + path,
    },
  });

  detecteur = new API.BarcodeDetector({
    formats: ['code_128', 'ean_13', 'ean_8', 'upc_a'],
  });
}

let flux = null;
let minuteur = null;
let enAnalyse = false;
let enCours = false;
let dernierRejet = '';
let role = null;
let suggestionsChargees = false;

// Identifiant permanent de l'article sélectionné
let articleCourantId = null;

// Recherche manuelle
let rechercheMinuteur = null;

// Messages
function afficherMessage(texte, erreur = false) {
  const m = $('message');
  m.textContent = texte;
  m.className = texte
    ? `alert ${erreur ? 'alert-danger' : 'alert-success'} mt-3`
    : '';
}

// Appels API
async function api(url, options) {
  const rep = await fetch(url, options);

  if (rep.status === 401) {
    window.location.href = '/';
    throw new Error('Non connecté');
  }

  const donnees = await rep.json().catch(() => ({}));

  if (!rep.ok) {
    throw new Error(donnees.erreur || 'Erreur serveur');
  }

  return donnees;
}

// Rôle utilisateur
async function lireRole() {
  try {
    role = (await api('/api/me')).role;
    $('nav-admin').hidden = role !== 'admin';
  } catch (_) {
    // Redirection gérée par api()
  }
}

// Codes-barres
const FORMAT_FABRICANT = /^\d{7}[A-Z]{2}\d{5}[A-Z]{2}36\d{5}$/;

function normaliserCode(brut) {
  return String(brut ?? '')
    .trim()
    .toUpperCase()
    .replace(/^[#$]/, '')
    .replace(/\s+/g, '');
}

function codeEanValide(code) {
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(code)) return false;

  const chiffres = code.split('').map(Number);
  const cle = chiffres.pop();

  const somme = chiffres
    .reverse()
    .reduce(
      (s, n, i) => s + n * (i % 2 === 0 ? 3 : 1),
      0
    );

  return (10 - (somme % 10)) % 10 === cle;
}

function codeValide(code) {
  return FORMAT_FABRICANT.test(code) || codeEanValide(code);
}

// Caméra
function memoCamera() {
  try {
    return localStorage.getItem('cameraId') || '';
  } catch (_) {
    return '';
  }
}

function sauverCamera(id) {
  try {
    localStorage.setItem('cameraId', id);
  } catch (_) {}
}

function oublierCamera() {
  try {
    localStorage.removeItem('cameraId');
  } catch (_) {}
}

async function ouvrirCamera(deviceId) {
  const video = {
    width: { ideal: 1920 },
    height: { ideal: 1080 },
  };

  if (deviceId) {
    video.deviceId = { exact: deviceId };
  } else {
    video.facingMode = 'environment';
  }

  flux = await navigator.mediaDevices.getUserMedia({
    video,
    audio: false,
  });

  const piste = flux.getVideoTracks()[0];

  try {
    await piste.applyConstraints({
      advanced: [{ focusMode: 'continuous' }],
    });
  } catch (_) {}

  $('lecteur').srcObject = flux;
  await $('lecteur').play();
}

async function listerCameras() {
  const peripheriques =
    await navigator.mediaDevices.enumerateDevices();

  const cameras = peripheriques.filter(
    (d) => d.kind === 'videoinput'
  );

  if (!cameras.length) {
    throw new Error('Aucune caméra détectée');
  }

  $('choix-camera').replaceChildren(
    ...cameras.map((c, i) => {
      const option = document.createElement('option');
      option.value = c.deviceId;
      option.textContent = c.label || `Caméra ${i + 1}`;
      return option;
    })
  );
}

function arreterScan() {
  clearInterval(minuteur);
  minuteur = null;

  if (flux) {
    flux.getTracks().forEach((t) => t.stop());
    flux = null;
  }

  $('lecteur').srcObject = null;
}

function boucleAnalyse() {
  clearInterval(minuteur);

  let images = 0;
  let erreurAffichee = false;

  minuteur = setInterval(async () => {
    const video = $('lecteur');

    if (enAnalyse || enCours || video.readyState < 2) {
      return;
    }

    enAnalyse = true;

    try {
      const resultats = await detecteur.detect(video);
      images++;

      if (!resultats.length) {
        if (images % 20 === 0) {
          $('etat-camera').textContent =
            `Analyse en cours… (${images} images sans code)`;
        }
        return;
      }

      for (const resultat of resultats) {
        const code = normaliserCode(resultat.rawValue);

        if (codeValide(code)) {
          await chargerArticleParCode(code);
          return;
        }

        if (code !== dernierRejet) {
          dernierRejet = code;

          const detail =
            `${resultat.format}, ${resultat.rawValue.length} caractères`;

          console.log('Lecture rejetée :', detail);

          afficherMessage(
            `Lecture invalide (${detail})`,
            true
          );
        }
      }
    } catch (e) {
      console.error(e);

      if (!erreurAffichee) {
        erreurAffichee = true;

        $('etat-camera').textContent =
          'Moteur de lecture indisponible. Utilise la saisie manuelle.';
      }
    } finally {
      enAnalyse = false;
    }
  }, 120);
}

async function demarrerScan() {
  articleCourantId = null;

  $('fiche').hidden = true;
  $('zone-scan').hidden = false;
  $('creation').hidden = true;
  $('btn-reprise').hidden = true;
  $('creation-article').hidden = true;

  $('etat-camera').textContent =
    'Démarrage de la caméra…';

  if (!detecteur) {
    $('etat-camera').textContent =
      'Moteur de lecture non chargé. Utilise la saisie manuelle.';
    return;
  }

  try {
    arreterScan();

    await ouvrirCamera(
      $('choix-camera').value || memoCamera()
    );

    await listerCameras();

    const actuel =
      flux.getVideoTracks()[0].getSettings().deviceId;

    if (
      actuel &&
      [...$('choix-camera').options].some(
        (o) => o.value === actuel
      )
    ) {
      $('choix-camera').value = actuel;
      sauverCamera(actuel);
    }

    boucleAnalyse();

    $('etat-camera').textContent =
      'Place le code-barres dans le cadre.';
  } catch (e) {
    console.error(e);
    arreterScan();

    $('etat-camera').textContent =
      'Caméra indisponible : ' + e;

    oublierCamera();
  }
}

// Suggestions de saisie
async function chargerSuggestions() {
  if (suggestionsChargees) return;

  try {
    const suggestions = await api('/api/suggestions');

    for (const cle of [
      'nom',
      'couleur',
      'finition',
      'texture',
      'fabricant',
    ]) {
      $('ls-' + cle).replaceChildren(
        ...suggestions[cle].map((valeur) => {
          const option = document.createElement('option');
          option.value = valeur;
          return option;
        })
      );
    }

    suggestionsChargees = true;
  } catch (_) {
    // Suggestions facultatives
  }
}

// Création d'article
function proposerCreation(code = '') {
  arreterScan();

  $('zone-scan').hidden = true;
  $('fiche').hidden = true;

  $('form-creation').reset();
  $('n-code').value = code;

  $('creation-article').hidden = false;

  $('creation-article').scrollIntoView({
    behavior: 'smooth',
  });

  $('n-nom').focus();

  chargerSuggestions();
}

// Affichage d'une fiche
function afficherFicheArticle(article) {
  articleCourantId = article.id;

  $('f-nom').textContent = article.nom;
  $('f-couleur').textContent = article.couleur;
  $('f-finition').textContent = article.finition;
  $('f-texture').textContent = article.texture;
  $('f-fabricant').textContent = article.fabricant;

  $('f-code').textContent =
    article.code_barre || article.reference;

  $('f-stock').textContent = article.stock;

  $('quantite').value = 1;
  mettreGraduation($('quantite'));

  $('zone-scan').hidden = true;
  $('creation').hidden = true;
  $('creation-article').hidden = true;
  $('fiche').hidden = false;

  afficherMessage('');
}

// Recherche par code-barres
async function chargerArticleParCode(code) {
  if (enCours) return;

  enCours = true;

  try {
    arreterScan();

    const article = await api(
      '/api/articles/' + encodeURIComponent(code)
    );

    afficherFicheArticle(article);
  } catch (e) {
    afficherMessage(
      `${e.message} (code lu : ${code})`,
      true
    );

    if (e.message === 'Article inconnu') {
      proposerCreation(code);

      if (role === 'admin') {
        $('lien-creation').href =
          '/admin?code=' + encodeURIComponent(code);

        $('creation').hidden = false;
      }

      return;
    }

    if (e.message === 'Article archivé') {
      $('etat-camera').textContent = 'Scan arrêté.';
      $('btn-reprise').hidden = false;
      return;
    }

    await demarrerScan();
  } finally {
    enCours = false;
  }
}

// Recherche par identifiant
async function chargerArticleParId(id) {
  if (enCours) return;

  enCours = true;

  try {
    arreterScan();

    const article = await api(
      '/api/article-id/' + encodeURIComponent(id)
    );

    afficherFicheArticle(article);
  } catch (e) {
    afficherMessage(e.message, true);
  } finally {
    enCours = false;
  }
}

// Recherche manuelle des articles
async function rechercherArticles() {
  const recherche = $('recherche-article').value.trim();
  const liste = $('resultats-recherche');

  liste.replaceChildren();

  if (recherche.length < 2) {
    return;
  }

  try {
    const articles = await api(
      '/api/recherche-articles?q=' +
      encodeURIComponent(recherche)
    );

    if (!articles.length) {
      const message = document.createElement('p');
      message.textContent = 'Aucun article trouvé.';
      liste.appendChild(message);
      return;
    }

    for (const article of articles) {
      const bouton = document.createElement('button');

      bouton.type = 'button';
      bouton.className = 'btn btn-outline-primary w-100 mb-2';

      bouton.textContent =
        `${article.reference} - ${article.nom}` +
        (article.code_barre
          ? ` (${article.code_barre})`
          : ' (sans code-barres)');

      bouton.addEventListener('click', async () => {
        liste.replaceChildren();
        await chargerArticleParId(article.id);
      });

      liste.appendChild(bouton);
    }
  } catch (e) {
    afficherMessage(e.message, true);
  }
}

// Mouvements de stock
async function envoyerMouvement(signe) {
  if (!articleCourantId) {
    return afficherMessage(
      'Aucun article sélectionné.',
      true
    );
  }

  const quantite = Number($('quantite').value);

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
    const resultat = await api('/api/mouvements', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        article_id: articleCourantId,
        quantite: signe * quantite,
      }),
    });

    $('f-stock').textContent = resultat.stock;

    afficherMessage(
      `Enregistré. Nouveau stock : ${resultat.stock}`
    );
  } catch (e) {
    afficherMessage(e.message, true);
  }
}

// Événements caméra
$('choix-camera').addEventListener('change', () => {
  sauverCamera($('choix-camera').value);
  demarrerScan();
});

$('actualiser-cameras').addEventListener('click', () => {
  $('choix-camera').replaceChildren();
  demarrerScan();
});

// Mouvements
$('btn-ajout').addEventListener(
  'click',
  () => envoyerMouvement(+1)
);

$('btn-retrait').addEventListener(
  'click',
  () => envoyerMouvement(-1)
);

// Autre article
$('btn-autre').addEventListener('click', () => {
  afficherMessage('');
  dernierRejet = '';
  demarrerScan();
});

$('btn-reprise').addEventListener('click', () => {
  afficherMessage('');
  dernierRejet = '';
  demarrerScan();
});

// Saisie manuelle du code-barres
$('saisie-manuelle').addEventListener(
  'submit',
  (e) => {
    e.preventDefault();

    const code = normaliserCode(
      $('code-manuel').value
    );

    if (!code) return;

    if (!codeValide(code)) {
      return afficherMessage(
        'Code invalide : format fabricant ou EAN attendu.',
        true
      );
    }

    chargerArticleParCode(code);
  }
);

// Recherche manuelle
$('recherche-article').addEventListener('input', () => {
  clearTimeout(rechercheMinuteur);

  rechercheMinuteur = setTimeout(
    rechercherArticles,
    300
  );
});

// Création d'article sans code-barres
$('btn-creation-sans-code').addEventListener(
  'click',
  () => proposerCreation('')
);

// Enregistrement d'un nouvel article
$('form-creation').addEventListener(
  'submit',
  async (e) => {
    e.preventDefault();

    const donnees = Object.fromEntries(
      new FormData(e.target)
    );

    try {
      const resultat = await api('/api/articles', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(donnees),
      });

      $('creation-article').hidden = true;
      $('creation').hidden = true;

      await chargerArticleParId(resultat.id);

      afficherMessage(
        `Article ${resultat.reference} créé. ` +
        'Indique la quantité : un administrateur vérifiera la fiche.'
      );
    } catch (err) {
      afficherMessage(err.message, true);
    }
  }
);

// Annulation
$('n-annuler').addEventListener('click', () => {
  $('creation-article').hidden = true;
  $('creation').hidden = true;

  afficherMessage('');
  dernierRejet = '';

  demarrerScan();
});

// Déconnexion
$('deconnexion').addEventListener(
  'click',
  async () => {
    arreterScan();

    await fetch('/api/logout', {
      method: 'POST',
    });

    window.location.href = '/';
  }
);

// Initialisation
lireRole();
demarrerScan();