Je vais d’abord analyser la structure et le contenu actuel du dépôt afin de rédiger un README adapté au projet, pas un modèle générique.

Le dépôt confirme une application locale Node.js/Express avec SQLite, une interface mobile de scan et des espaces administrateur. Je vérifie maintenant les commandes et fonctionnalités exactes avant de figer le README.

# Gestionnaire de stock EtsGG

Application web interne développée pour **Ets Guihéneuf-Gicquiaud** afin de gérer les stocks de peinture en poudre.

Les ouvriers peuvent enregistrer les entrées et sorties de stock depuis un téléphone grâce au scan des codes-barres. Les administrateurs disposent d’une interface complète pour gérer les articles, les mouvements, les utilisateurs et l’inventaire.

Ce projet a été réalisé par **L. Guihéneuf** dans le cadre de la formation **STUDI — Graduate Développeur Web, Web Mobile & IA**, entre octobre et décembre 2026.

## Fonctionnalités

### Utilisateurs

- Authentification par nom d’utilisateur et mot de passe.
- Hashage des mots de passe avec BCrypt.
- Protection des sessions et des actions contre les attaques CSRF.
- Deux rôles : utilisateur et administrateur.

### Scan et mouvements

- Lecture des codes-barres depuis un appareil mobile.
- Ajout ou retrait de stock.
- Interdiction des stocks négatifs.
- Prise en charge des codes EAN 8, 12 et 13 chiffres.
- Prise en charge de certains codes-barres fabricant.
- Vérification de la clé des codes EAN.

### Administration

- Création et modification des articles.
- Gestion du nom, fabricant, couleur, finition, texture et prix.
- Gestion des stocks initiaux.
- Consultation de l’inventaire et de sa valeur estimée.
- Recherche et filtrage des articles.
- Archivage des articles dont le stock est à zéro.
- Suppression définitive ou temporaire des articles.
- Mouvements correctifs avec motif obligatoire.
- Historique détaillé des mouvements avec filtres et pagination.
- Recherche automatique de certaines informations via Open Products Facts.
- Création, désactivation et modification des comptes utilisateurs.
- Réinitialisation des mots de passe.

### Sécurité et données

- Protection des en-têtes HTTP avec Helmet.
- Limitation du nombre de tentatives de connexion.
- Jetons CSRF.
- Données stockées dans une base SQLite locale.
- Rétention automatique des données anciennes.
- Anonymisation des mouvements et suppression des comptes désactivés après le délai prévu.
- Sauvegarde préventive avant certaines opérations de maintenance.

## Technologies utilisées

- Node.js
- Express 5
- SQLite via `better-sqlite3`
- Express Session
- BCrypt
- Helmet
- Express Rate Limit
- HTML, CSS et JavaScript
- API Open Products Facts
- Détection de codes-barres côté navigateur avec `barcode-detector`

## Prérequis

- Node.js 20 ou supérieur.
- npm.
- Un navigateur récent compatible avec l’accès à la caméra.
- Windows pour utiliser le fichier `Lancer-stock.bat`.

> L’accès à la caméra est généralement limité aux connexions sécurisées HTTPS ou aux adresses locales comme `localhost`.

## Installation

Cloner le dépôt :

```bash
git clone https://github.com/LaurentGuiheneuf/ProjetProfessionnelEtsGG.git
cd ProjetProfessionnelEtsGG
```

Installer les dépendances :

```bash
npm install
```

## Configuration

L’application exige une clé secrète pour les sessions.

Sous Windows PowerShell :

```powershell
$env:SESSION_SECRET="remplacer-par-une-cle-secrete-longue"
$env:PORT="3000"
node server.js
```

Sous Linux/macOS :

```bash
export SESSION_SECRET="remplacer-par-une-cle-secrete-longue"
export PORT=3000
node server.js
```

Le serveur démarre ensuite sur :

```text
http://localhost:3000
```

## Création d’un utilisateur

Créer un compte administrateur :

```bash
node seed.js administrateur MotDePasse12Caractères admin
```

Créer un compte utilisateur :

```bash
node seed.js ouvrier MotDePasse12Caractères utilisateur
```

Format :

```bash
node seed.js NOM_D_UTILISATEUR MOT_DE_PASSE [utilisateur|admin]
```

Les mots de passe créés depuis l’interface administrateur doivent contenir au moins 12 caractères.

## Démarrage sous Windows

Le dépôt contient le lanceur `Lancer-stock.bat`.

Celui-ci cherche un fichier local `start.ps1`, qui doit définir la variable `SESSION_SECRET` et lancer le serveur avant d’ouvrir automatiquement l’application dans le navigateur.

Exemple minimal de `start.ps1` :

```powershell
$env:SESSION_SECRET = "remplacer-par-une-cle-secrete-longue"
$env:PORT = "3000"

node server.js
```

Puis double-cliquer sur `Lancer-stock.bat`.

## Structure du projet

```text
.
├── public/
│   ├── assets/        # Images et feuilles de styles
│   ├── js/            # JavaScript de l’interface et du scan
│   ├── index.html     # Page de connexion
│   ├── scan.html      # Interface de scan
│   └── ...
├── private/
│   ├── admin.html     # Gestion des articles
│   ├── historique.html
│   └── utilisateurs.html
├── db.js              # Initialisation et migrations SQLite
├── server.js          # Serveur Express et API REST
├── retention.js       # Rétention et maintenance des données
├── seed.js            # Création d’utilisateurs
├── stock.db           # Base de données SQLite
├── package.json
└── Lancer-stock.bat   # Lanceur Windows
```

## Base de données

La base SQLite est créée automatiquement dans `stock.db` au démarrage.

Principales tables :

- `utilisateur` : comptes, rôles et état d’activation.
- `article` : fiches articles et informations techniques.
- `mouvement` : entrées, sorties et corrections de stock.
- `journal_suppression` : historique des suppressions définitives.
- `maintenance` : suivi des opérations de maintenance.

## Routes principales

- `/` : connexion.
- `/scan.html` : saisie et scan des mouvements.
- `/admin` : inventaire et gestion des articles.
- `/admin/historique` : historique des mouvements.
- `/admin/utilisateurs` : gestion des utilisateurs.
- `/mentions-legales.html` : mentions légales.
- `/confidentialite.html` : politique de confidentialité.

## Maintenance

Inspecter les données qui pourraient être concernées par la rétention :

```bash
node retention.js --simulation
```

Exécuter immédiatement la maintenance :

```bash
node retention.js --maintenant
```

Il est recommandé de sauvegarder régulièrement les fichiers `stock.db`, `stock.db-shm` et `stock.db-wal`.

## Sécurité et utilisation

Cette application est destinée à un usage interne. Pour une mise en production :

- Utiliser HTTPS.
- Conserver `SESSION_SECRET` hors du dépôt.
- Utiliser une clé secrète unique et suffisamment longue.
- Sauvegarder régulièrement la base SQLite.
- Restreindre l’accès réseau au serveur.
- Mettre en place des sauvegardes externes.
- Ne pas déployer les fichiers ignorés contenant les secrets ou la base locale.

## Auteur

**L. Guihéneuf**  
Ets Guihéneuf-Gicquiaud  
Projet professionnel — STUDIO GDWWM&IA — 2026
