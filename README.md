# Boutique Kin : API + app mobile

Une boutique de Kinshasa qui vend sur mobile : une **API** (TypeScript, Express, PostgreSQL) qui gère produits, commandes et paiements, et une **app Expo** (React Native, TypeScript) branchée dessus.

**Règle d'or : un client ne paie jamais deux fois**, même quand le réseau coupe et que l'app réessaie.

| | |
|---|---|
| Gestion des produits | [Serveur Boutique Kin](https://ziko-tr1i.onrender.com/) |
| API mobile | [Catalogue public](https://ziko-tr1i.onrender.com/api/products) · [État de l’API](https://ziko-tr1i.onrender.com/api/health) |
| Projet Expo | [@mcleroi/ziko-boutique](https://expo.dev/accounts/mcleroi/projects/ziko-boutique) |
| Choix techniques détaillés | [docs/DECISIONS.md](docs/DECISIONS.md) |

```
.
├── server/            API Express + PostgreSQL (TypeScript)
│   ├── src/
│   │   ├── modules/products/   création, liste, fiche
│   │   ├── modules/orders/     commandes + paiement idempotent
│   │   ├── db/                 accès base, schéma, données de démo
│   │   └── http/               erreurs, validation
│   ├── test/          tests d'intégration (vrai PostgreSQL en mémoire)
│   └── Dockerfile
├── mobile/            App Expo (Expo Router)
│   └── src/
│       ├── app/                les 3 écrans (liste, fiche, commande)
│       ├── api/                client HTTP typé
│       └── lib/                useCheckout (machine à états du paiement), format FC
├── docker-compose.yml PostgreSQL + API en une commande
└── render.yaml        déploiement Render (base + API)
```

---

## Lancer le projet

Utilisez Node.js 22.13 ou plus récent pour lancer le serveur et l’app Expo. Docker est facultatif.

### 1. Le serveur

**Option A : Docker (une seule commande, PostgreSQL inclus)**

```bash
docker compose up --build
docker compose exec api node dist/db/seed.js   # produits de démonstration
```

L'API répond sur http://localhost:3000.

**Option B : sans rien installer (base en mémoire)**

```bash
cd server
npm install
npm run dev:memory
```

PostgreSQL tourne en mémoire (PGlite), avec 4 produits de démo. Les données disparaissent à l'arrêt.

**Option C : avec votre propre PostgreSQL**

```bash
cd server
npm install
cp .env.example .env        # à faire si .env n'existe pas encore
npm run seed                # crée les tables + produits de démo
npm run dev
```

Créez la base `ziko` dans PostgreSQL, puis renseignez les identifiants dans `server/.env` avec `DATABASE_URL` ou les champs `DB_*` indiqués dans l'exemple. Avec Node.js 20.12 ou plus récent, `npm run dev` et `npm run seed` utilisent ce fichier en priorité lorsqu'il existe. Les tables sont créées automatiquement au démarrage.

Si le port 3000 est déjà utilisé, ouvrez [l'état de l'API](http://localhost:3000/health). Quand il affiche `{"status":"ok"}`, continuez avec le serveur déjà démarré.

**Tests** (aucune base à installer) :

```bash
cd server
npm test
```

### 2. L'app mobile

Expo exige Node.js 22.13.0 ou plus récent. Vérifiez la version active avec `node --version`.

```bash
cd mobile
npm install
cp .env.example .env.local  # à faire si .env.local n'existe pas encore
# Dans .env.local, mettre l'adresse du serveur :
#   - serveur en ligne : EXPO_PUBLIC_API_URL=https://ziko-tr1i.onrender.com/api
#   - serveur local    : EXPO_PUBLIC_API_URL=http://<IP-de-votre-PC>:3000/api
npm start
```

Sous Windows, depuis le dossier `mobile`, `demarrer.cmd` lance Expo avec le Node.js portable du projet s'il est installé.

Scanner le QR code avec Expo Go sur Android ou avec l’appareil photo sur iPhone. Sur un iPhone physique, connectez Expo Go et Expo CLI au même compte avec `npx expo login` si nécessaire.

---

## L'API

Ouvrez la racine `/` pour créer, modifier, rechercher et retirer les produits de l’app mobile. Le catalogue est enregistré dans PostgreSQL et le retrait d’un produit conserve les commandes existantes. En développement, lancez `npm run dev` et ouvrez la page depuis le PC. Sur Render, configurez `ADMIN_TOKEN` dans **Environment**, puis entrez ce code sur [la page de connexion](https://ziko-tr1i.onrender.com/connexion). La session utilise un cookie signé de huit heures, `HttpOnly`, `Secure` sur Render et `SameSite=Strict`. Le point d’entrée JSON est `/api`.

Toutes les erreurs ont la même forme : `{ "error": { "code", "message", "details" } }`. L'app s'appuie sur `code` (stable), et affiche `message` (en français).

| Méthode | Route | Rôle |
|---|---|---|
| `POST` | `/api/products` | Créer un produit `{ name, price, stock }` (prix entier en FC) |
| `GET` | `/api/products?search=` | Lister les produits (recherche par nom facultative) |
| `GET` | `/api/products/:id` | Fiche produit |
| `PUT` | `/api/products/:id` | Modifier le nom, le prix et le stock avec la `version` du produit |
| `DELETE` | `/api/products/:id` | Retirer du catalogue |
| `POST` | `/api/orders` | Passer commande `{ productId, quantity }` : statut `PENDING` |
| `GET` | `/api/orders/:id` | Consulter une commande et son statut |
| `POST` | `/api/orders/:id/pay` | Payer `{ paymentId, operator, phone }` via Mobile Money (simulé) : statut `PAID`, stock décompté |
| `GET` | `/api/health` | Santé du serveur et de PostgreSQL |

Les anciens chemins restent disponibles pour les versions mobiles déjà distribuées et le contrôle Render sur `/health`.
Sur Render, les écritures produit demandent une session administrateur. Les scripts peuvent utiliser l’en-tête `Authorization: Bearer <ADMIN_TOKEN>`. Une mise à jour dont la version a changé renvoie `409 PRODUCT_CHANGED`.

Réponses de `POST /api/orders/:id/pay` :

| Cas | HTTP | Corps |
|---|---|---|
| Premier paiement | `200` | `{ outcome: "PAID", order }` |
| Même `paymentId` renvoyé (nouvel essai) | `200` | `{ outcome: "ALREADY_PROCESSED", order }` : rien n'est redébité |
| Commande déjà payée, autre `paymentId` | `409` | `ORDER_ALREADY_PAID` + la commande |
| `paymentId` déjà utilisé sur une autre commande | `409` | `PAYMENT_ID_ALREADY_USED` |
| Stock épuisé entre la commande et le paiement | `409` | `INSUFFICIENT_STOCK` : rien n'est débité |
| Refus de l'opérateur (solde insuffisant) | `402` | `PAYMENT_DECLINED` : rien n'est débité |
| Commande inconnue / données invalides | `404` / `400` | `ORDER_NOT_FOUND` / `VALIDATION_ERROR` |

Exemple :

```bash
curl -X POST localhost:3000/api/products -H 'content-type: application/json' \
  -d '{"name":"Pagne wax","price":35000,"stock":10}'
curl -X POST localhost:3000/api/orders -H 'content-type: application/json' \
  -d '{"productId":"<id>","quantity":2}'
curl -X POST localhost:3000/api/orders/<orderId>/pay -H 'content-type: application/json' \
  -d '{"paymentId":"pay-0001-abcd","operator":"MPESA","phone":"081 234 5678"}'
# Relancer la même commande : outcome = ALREADY_PROCESSED, le stock ne bouge pas.
```

---

## Comment le double paiement est empêché (en bref)

1. **L'app** génère l'identifiant de paiement **une seule fois**, le sauvegarde sur le téléphone **avant** l'envoi, et renvoie **le même** à chaque nouvel essai, même après une fermeture de l'app.
2. **Le serveur** traite le paiement dans **une transaction** qui **verrouille la commande** (`SELECT … FOR UPDATE`) : deux envois simultanés passent l'un après l'autre. Si ce `paymentId` est déjà connu, il renvoie le résultat existant sans rien refaire.
3. **PostgreSQL** a le dernier mot : `payment_id` est une clé primaire, `order_id` est unique dans `payments`, et le stock a un `CHECK (stock >= 0)`. Un double débit est physiquement impossible à enregistrer.

Le détail, les alternatives écartées et les cas limites sont dans [docs/DECISIONS.md](docs/DECISIONS.md).

### Le parcours de paiement Mobile Money (simulé)

Sur l'écran Commande, le client choisit **M-Pesa, Orange Money ou Airtel Money** et saisit son numéro. L'opérateur est présélectionné d'après le numéro (081… : M-Pesa, 085… : Orange, 097… : Airtel), et un numéro qui ne correspond pas est refusé.

Après la saisie, toucher **Terminé** pour fermer le clavier numérique. Sur iPhone, le bouton apparaît au-dessus du clavier. Sur Android et sur le web, il apparaît à côté du libellé pendant la saisie. Faire défiler le formulaire permet aussi d’accéder aux autres champs.

Après « Payer », un écran d'attente montre les étapes : commande créée, demande envoyée à l'opérateur, confirmation sur le téléphone. L'opérateur est **simulé par le serveur** : il prend `PAYMENT_PROCESSING_DELAY_MS` (6 s sur Render) avant de valider. Aucun argent réel ne circule.

- Un numéro qui se termine par **0000** simule un **solde insuffisant** : « Paiement refusé par l'opérateur », rien n'est débité, le stock ne bouge pas.

### Démontrer une coupure réseau

- **Vraie coupure pendant le paiement (le cas dangereux)** : appuyer sur « Payer », puis **passer en mode avion pendant les 6 secondes d'attente**. L'app détecte tout de suite la perte de connexion : « Connexion perdue pendant le paiement », avec le bouton « En attente du réseau… ». Pendant ce temps, le serveur, qui a déjà reçu la demande, **termine le paiement**. Réactiver le réseau, puis « Réessayer le paiement » : « Votre paiement était déjà enregistré. Aucun nouveau débit. » Le stock n'a baissé qu'une fois.
- **Coupure avant l'envoi** : en mode avion, « Payer » est refusé tout de suite : « Pas de connexion internet. Aucune commande ni aucun paiement n'a été envoyé. »
- **Réponse perdue, sans toucher au réseau** (interrupteur « Mode démo » sur l'écran Commande) : le serveur **enregistre** le paiement puis coupe la connexion sans répondre. L'app ne sait pas si c'est passé. « Réessayer » renvoie le même identifiant : le serveur répond « déjà traité », le stock n'a baissé qu'une fois. Ce mode n'existe que si `ENABLE_FAILURE_SIMULATION=true` côté serveur (et `EXPO_PUBLIC_DEMO_TOOLS` côté app).

Pour suivre ce scénario depuis le PC qui héberge l'API, ouvrez [le suivi de la simulation](http://localhost:3000/simulation) pendant la démonstration. Le tableau se rafraîchit automatiquement et affiche le paiement enregistré avec la réponse coupée, puis le réessai avec le même identifiant et un décompte de zéro. Le journal couvre les événements enregistrés depuis l'ajout du suivi en mode démo.

---

## Mise en ligne

### Serveur sur Render (gratuit)

1. Pousser le dépôt sur GitHub.
2. Sur https://dashboard.render.com : **New → Blueprint**, choisir le dépôt. `render.yaml` crée la base PostgreSQL et le service web.
3. Pour charger les produits de démo sur l'offre gratuite, ajoutez `SEED_PRODUCTS=true` dans **Environment**, puis choisissez **Save and deploy**. Pour un service Docker, laissez le champ **Docker Command** vide afin d'utiliser le démarrage défini dans le Dockerfile. Le seed ajoute les produits de démo manquants lors de sa première exécution et conserve les produits existants.
4. Vérifier [l’état du serveur](https://ziko-tr1i.onrender.com/api/health) et [le catalogue public](https://ziko-tr1i.onrender.com/api/products).

> Sur l'offre gratuite, le service s'endort après 15 min d'inactivité et peut mettre environ une minute à se réveiller. L'app attend jusqu'à 75 s pour les lectures sur Render. Les écritures gardent un délai de 15 s et le réessai d'un paiement réutilise son identifiant.

### App avec EAS Update

```bash
cd mobile
npx eas-cli@latest login
npx eas-cli@latest env:set --environment production --name EXPO_PUBLIC_API_URL --value https://ziko-tr1i.onrender.com/api --visibility plaintext
npx eas-cli@latest env:set --environment production --name EXPO_PUBLIC_DEMO_TOOLS --value true --visibility plaintext
npx eas-cli@latest update --channel production --environment production --message "Version du test"
```

Le projet Expo est déjà lié dans `mobile/app.json`. La publication utilise les variables de l’environnement EAS **production**. Dans les paramètres du projet Expo, ouvrir **Members** pour gérer l’accès de **jonathankgd**.

---

## Ce que j'améliorerais avec plus de temps

- **Vrai opérateur Mobile Money** (M-Pesa, Orange Money, Airtel Money) : paiement asynchrone confirmé par webhook signé, statut intermédiaire `PAYMENT_PENDING`, et réconciliation avec les relevés de l'opérateur.
- **Réserver le stock à la commande** (avec expiration) plutôt qu'au paiement, pour qu'un client ne découvre pas une rupture au moment de payer.
- **Idempotence aussi sur la création de commande** (clé `Idempotency-Key`), pour éviter les commandes en double, aujourd'hui inoffensives (jamais payées) mais inutiles.
- **Migrations versionnées** (node-pg-migrate ou Drizzle) au lieu d'un schéma `IF NOT EXISTS`.
- **Comptes clients** : rattacher les commandes à leur propriétaire et limiter la consultation de leur historique.
- **Tests de l'app** (React Native Testing Library sur `useCheckout`) et tests end-to-end (Maestro) du scénario de coupure.
- Logs structurés (pino), suivi des erreurs (Sentry), limitation de débit sur le paiement.
- Pagination de la liste des produits, images produits.

---

## Ce que l'IA a écrit, et ce que j'ai fait moi-même

> ⚠️ **Carlo : section à compléter honnêtement avant l'envoi.** Le sujet exige cette transparence, et le recruteur te posera des questions dessus.

- **IA (Claude Code et Codex)** : Claude Code a contribué à l’architecture et à la première version du serveur, de l’app, des tests et des documents. Codex a contribué aux mises à jour de l’interface, au catalogue administrateur, au déploiement et aux vérifications.
- **Moi** : *[à compléter : ce que tu as relu, modifié, testé sur ton téléphone, déployé (Render, EAS), les décisions que tu as validées ou changées, la vidéo…]*

Je suis capable d'expliquer chaque partie et de la faire évoluer en direct : voir [docs/DECISIONS.md](docs/DECISIONS.md).
