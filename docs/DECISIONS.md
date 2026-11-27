# Choix techniques et décisions

Ce document explique, problème par problème, **ce que j'ai décidé, pourquoi, et ce que j'ai écarté**. Il sert aussi de support pour l'échange de 30 minutes.

Principe directeur, repris du sujet : *un projet simple et solide vaut mieux qu'un projet ambitieux et fragile.* À chaque choix, j'ai pris l'option la plus simple qui reste correcte, et j'ai mis la robustesse là où l'argent est en jeu : le paiement.

---

## Sommaire

1. [Choix de la stack](#1-choix-de-la-stack)
2. [Organisation du code serveur](#2-organisation-du-code-serveur)
3. [Modèle de données](#3-modèle-de-données)
4. [Problème 1 : créer un produit](#4-problème-1--créer-un-produit)
5. [Problème 2 : lister les produits](#5-problème-2--lister-les-produits)
6. [Problème 3 : passer une commande](#6-problème-3--passer-une-commande)
7. [Problème 4 : payer une commande sans jamais payer deux fois](#7-problème-4--payer-une-commande-sans-jamais-payer-deux-fois)
8. [Problème 5 : consulter une commande](#8-problème-5--consulter-une-commande)
9. [Gestion des erreurs](#9-gestion-des-erreurs)
10. [L'app mobile : les trois écrans](#10-lapp-mobile--les-trois-écrans)
11. [L'app mobile : le réseau qui coupe](#11-lapp-mobile--le-réseau-qui-coupe)
12. [Contraintes : format FC, petits écrans, iPhone et Android](#12-contraintes--format-fc-petits-écrans-iphone-et-android)
13. [Tests](#13-tests)
14. [Déploiement](#14-déploiement)
15. [Limites connues et suites](#15-limites-connues-et-suites)
16. [Script pour la vidéo](#16-script-pour-la-vidéo)

---

## 1. Choix de la stack

| Besoin | Choix | Pourquoi | Écarté |
|---|---|---|---|
| Serveur | **Express 5** | Petit, connu de tous, rien de magique : n'importe qui peut reprendre le code. Express 5 transmet les erreurs des fonctions `async` sans `try/catch` partout. | **NestJS** : excellent pour une grosse équipe, mais modules, décorateurs et injection de dépendances pour 6 routes, c'est plus de cérémonie que de valeur. |
| Accès base | **`pg` + SQL écrit à la main** | La partie critique (paiement) repose sur des mécanismes PostgreSQL précis : `FOR UPDATE`, `UPDATE … WHERE stock >= …`, contraintes `UNIQUE`. Écrits en SQL, ils sont visibles et vérifiables à la lecture. | **Prisma / TypeORM** : cachent le SQL, le verrouillage de ligne est moins direct, et ajoutent une étape de génération. **Drizzle** aurait été un bon compromis : à envisager si le projet grossit. |
| Validation | **zod** | Un schéma donne à la fois la validation à l'exécution et le type TypeScript (`z.infer`) : une seule source de vérité. | Validation à la main : verbeuse et facile à oublier. |
| App | **Expo + Expo Router** | Imposé (Expo). Expo Router est la navigation recommandée par Expo : un fichier = un écran, paramètres typés. | React Navigation configuré à la main : plus de code pour le même résultat. |
| Langage | **TypeScript strict** partout | Imposé. J'ai ajouté `noUncheckedIndexedAccess` : `rows[0]` est typé « peut-être absent », ce qui force à gérer le cas « introuvable ». | |

---

## 2. Organisation du code serveur

```
server/src/
├── app.ts                  assemble l'app Express (la base est injectée)
├── index.ts                point d'entrée : config → base → migrations → écoute
├── config.ts               variables d'environnement, lues une fois
├── db/
│   ├── database.ts         interface Database (query, transaction, exec)
│   ├── pg-database.ts      implémentation avec un pool `pg`
│   ├── schema.ts           tables et contraintes
│   └── seed.ts             produits de démonstration
├── http/                   erreurs, validation, gestionnaire d'erreurs
└── modules/
    ├── products/           types + service + routes
    └── orders/             types + service (dont le paiement) + routes
```

**Découpage par fonctionnalité** (`products`, `orders`), et dans chaque module **trois rôles** :

- `*.types.ts` : schémas zod (ce qui entre) et types (ce qui sort) ;
- `*.service.ts` : la logique métier et le SQL, sans rien savoir d'HTTP ;
- `*.routes.ts` : la traduction HTTP (lire la requête, appeler le service, répondre).

**Pourquoi une interface `Database`** plutôt qu'utiliser `pg` directement ? Pour brancher dans les tests un **vrai PostgreSQL en mémoire** (PGlite) au lieu d'un faux. Le code métier ne voit que `query()` et `transaction()`. C'est la seule abstraction du projet, et elle est justifiée par les tests.

**Conversion snake_case → camelCase** : la base parle `created_at`, l'API parle `createdAt`. Les fonctions `toProduct` / `toOrder` font la conversion à un seul endroit, avec deux types distincts (`ProductRow` et `Product`) pour que TypeScript empêche de renvoyer une ligne brute par erreur.

---

## 3. Modèle de données

```sql
products (id UUID, name, price INTEGER > 0, stock INTEGER >= 0, created_at)
orders   (id UUID, product_id → products, quantity > 0, unit_price, total,
          status 'PENDING' | 'PAID', created_at, paid_at)
payments (payment_id TEXT PRIMARY KEY, order_id UNIQUE → orders, amount, created_at)
```

Décisions :

- **Les prix sont des entiers** (`INTEGER`), en francs congolais. Pas de `float` pour de l'argent : `0.1 + 0.2 !== 0.3`. Le franc congolais n'a pas de centimes en pratique, et le sujet demande un entier. Les plafonds (prix ≤ 100 000 000 FC, quantité ≤ 1 000) garantissent que `prix × quantité` reste dans un `INTEGER` PostgreSQL.
- **Le prix est figé dans la commande** (`unit_price`, `total`). Si la boutique change le prix entre la commande et le paiement, le client paie ce qu'on lui a affiché.
- **Une table `payments` séparée**, plutôt qu'une colonne `payment_id` dans `orders`. Elle trace chaque paiement (qui, combien, quand), et surtout elle porte **les deux contraintes qui rendent le double paiement impossible** (voir §7).
- **Identifiants UUID** : impossibles à deviner (on ne peut pas consulter la commande n° 42 d'un autre en essayant 41, 42, 43…), et générables sans aller-retour.
- **Les règles critiques sont aussi dans la base** (`CHECK`, `UNIQUE`, `REFERENCES`). Le code les vérifie pour donner un message clair ; la base les garantit même si le code a un bug.
- **Migrations** : un script `CREATE TABLE IF NOT EXISTS` appliqué au démarrage. Suffisant pour un schéma qui ne bouge pas ; avec des évolutions, je passerais à des migrations versionnées (§15).

---

## 4. Problème 1 : créer un produit

`POST /products { name, price, stock }` : `201` + le produit.

- **Validation avec zod** : nom non vide (espaces retirés), 120 caractères max ; prix **entier** strictement positif ; stock entier ≥ 0. `12.5` ou `"35000"` (texte) sont refusés : on ne devine pas l'intention du client.
- **Toutes les erreurs sont renvoyées d'un coup**, champ par champ (`details: [{ field: "price", message: "…" }]`), pour qu'un formulaire puisse les afficher toutes.
- **Pas d'authentification** : le sujet ne la demande pas. En vrai, cette route serait réservée à la boutique (§15).

## 5. Problème 2 : lister les produits

`GET /products` : tableau trié par nom. `GET /products/:id` : fiche (utilisée par l'app pour avoir un stock à jour).

- **Recherche** (bonus) : `?search=` côté serveur (`ILIKE`, insensible à la casse, avec les caractères `%` et `_` échappés), **et** filtrage instantané côté app (insensible aux accents : « cafe » trouve « Café »). Pour quelques dizaines de produits, filtrer dans l'app évite un appel réseau à chaque lettre tapée, ce qui compte avec une connexion mobile lente. La route serveur est prête pour le jour où le catalogue sera trop grand.
- **Pas de pagination** : inutile à cette taille, et c'est simple à ajouter (§15).

## 6. Problème 3 : passer une commande

`POST /orders { productId, quantity }` : `201` + commande `PENDING`, ou `409 INSUFFICIENT_STOCK`.

- **Le stock est vérifié mais pas décompté** : le sujet dit que c'est le **paiement** qui fait baisser le stock. Une commande en attente ne bloque donc rien.
- **Conséquence assumée** : deux clients peuvent commander le dernier article ; le premier qui paie l'obtient, le second reçoit `INSUFFICIENT_STOCK` **au paiement** avec « Le paiement n'a pas été effectué ». C'est pourquoi le stock est **revérifié au moment de payer** (§7). L'alternative (réserver le stock avec expiration) est plus juste pour le client mais ajoute un mécanisme d'expiration ; je l'ai notée en amélioration.
- **Produit inconnu ou identifiant mal formé** : `404 PRODUCT_NOT_FOUND`. Un identifiant qui n'est pas un UUID ne peut correspondre à rien : je réponds 404 au lieu de laisser PostgreSQL lever une erreur de type (qui aurait donné une 500).

---

## 7. Problème 4 : payer une commande sans jamais payer deux fois

C'est le cœur du test. `POST /orders/:id/pay { paymentId }`.

### Les scénarios à couvrir

| # | Ce qui arrive | Ce qui doit se passer |
|---|---|---|
| A | Premier paiement | Payé, stock décompté **une fois** |
| B | **Même** paiement renvoyé : le réseau a coupé **après** que le serveur a enregistré le paiement, l'app réessaie | Rien de nouveau. On répond « déjà payé » **avec succès** |
| C | **Même** paiement envoyé deux fois **en même temps** (double appui, nouvel essai pendant que le premier est encore en cours) | Un seul est traité |
| D | Commande déjà payée, **autre** identifiant de paiement | Refus clair, rien de débité |
| E | Identifiant de paiement réutilisé sur une **autre** commande | Refus clair |
| F | Le stock a été vendu entre la commande et le paiement | Refus clair, rien de débité |

### La solution : trois couches

**Couche 1 : l'identifiant de paiement est une clé d'idempotence.**
L'app génère `paymentId` (UUID v4) **une seule fois**, **avant** le premier envoi, et renvoie **le même** à chaque nouvel essai. Côté serveur, « ce `paymentId` a-t-il déjà été traité ? » devient une question simple. C'est le même principe que l'en-tête `Idempotency-Key` de Stripe, et que la référence de transaction d'un opérateur Mobile Money.

**Couche 2 : une transaction qui verrouille la commande.**

```
BEGIN
  SELECT … FROM orders WHERE id = $1 FOR UPDATE       -- verrou sur la commande
  SELECT order_id FROM payments WHERE payment_id = $2
    → déjà traité pour CETTE commande  : renvoyer le résultat existant     (B, C)
    → déjà utilisé pour une AUTRE      : 409 PAYMENT_ID_ALREADY_USED        (E)
  commande déjà PAID                   : 409 ORDER_ALREADY_PAID             (D)
  UPDATE products SET stock = stock - q WHERE id = $p AND stock >= q
    → 0 ligne modifiée                 : 409 INSUFFICIENT_STOCK             (F)
  INSERT INTO payments (payment_id, order_id, amount)
  UPDATE orders SET status = 'PAID', paid_at = now()
COMMIT                                                                       (A)
```

- `FOR UPDATE` **met en file d'attente** toute autre requête de paiement sur la même commande. Dans le scénario C, la 2ᵉ requête attend que la 1ʳᵉ ait fini, puis voit le paiement déjà enregistré : elle renvoie `ALREADY_PROCESSED`.
- Le décompte du stock est **atomique** : la condition `stock >= q` est vérifiée et appliquée par la même instruction. Il n'y a pas de fenêtre « je lis le stock, puis je l'écris » où une autre vente pourrait s'intercaler.
- Enregistrement du paiement, passage à « payée » et baisse du stock sont **dans la même transaction** : tout réussit, ou rien n'est enregistré. Si le serveur plante au milieu, PostgreSQL annule tout, et un nouvel essai repart de zéro proprement.

**Couche 3 : les contraintes PostgreSQL comme filet de sécurité.**

- `payments.payment_id` est une **clé primaire** : impossible d'enregistrer deux fois le même paiement.
- `payments.order_id` est **unique** : impossible d'avoir deux paiements pour une commande.
- `products.stock` a un `CHECK (stock >= 0)` : impossible de vendre plus que le stock.

Ces contraintes couvrent aussi le dernier cas de course : le même `paymentId` envoyé **au même instant** sur deux commandes **différentes** (le verrou porte sur la commande, il ne les sérialise donc pas). La seconde insertion viole la clé primaire, sa transaction est annulée (stock compris), et je traduis l'erreur PostgreSQL `23505` en `409 PAYMENT_ID_ALREADY_USED`.

### Pourquoi `200` et pas une erreur pour un paiement renvoyé (B) ?

Du point de vue du client, **son paiement a réussi**. Renvoyer une erreur pousserait l'app à afficher un échec alors que l'argent est passé, ce qui est exactement ce qu'on veut éviter. Le serveur répond donc `200` avec `outcome: "ALREADY_PROCESSED"` (et l'en-tête `Idempotent-Replayed: true`) : c'est clair pour la machine, et l'app peut dire au client « Votre paiement avait déjà été reçu. Aucun nouveau débit n'a été effectué. »

En revanche, un **autre** identifiant sur une commande déjà payée (D) est une **vraie** tentative de second paiement : `409`, avec la commande dans la réponse pour que l'app affiche quand même « payée ».

### Alternatives écartées

- **Vérifier `status === 'PAID'` sans verrou** : deux requêtes simultanées lisent toutes deux `PENDING` et paient toutes les deux. C'est le bug classique.
- **Niveau d'isolation `SERIALIZABLE`** : correct aussi, mais il faut alors gérer les échecs de sérialisation et réessayer côté serveur. Le verrou de ligne fait la même chose, plus simplement et plus lisiblement.
- **Verrou en mémoire (mutex Node)** : ne marche plus dès qu'il y a deux instances du serveur. La base, elle, est partagée.
- **Faire générer le `paymentId` par le serveur** : si la réponse se perd, l'app ne connaît pas l'identifiant et ne peut pas réessayer « le même » paiement. Il doit exister côté client **avant** l'envoi.

### Le parcours Mobile Money simulé

Le client paie avec **M-Pesa, Orange Money ou Airtel Money** : il choisit l'opérateur et saisit le numéro à débiter. Il n'y a pas de vrai opérateur derrière : le serveur le **simule** (`modules/payments/mobile-money.ts`).

- **Une interface, une simulation.** Le paiement ne connaît que `MobileMoneyGateway.charge()`. Brancher un vrai opérateur revient à écrire une autre implémentation, sans toucher au reste.
- **Le numéro est vérifié des deux côtés** : 10 chiffres congolais (`081 234 5678`, `+243 81…`), et le préfixe doit correspondre à l'opérateur choisi (81-83 M-Pesa, 80/84/85/89 Orange, 97-99 Airtel). L'app présélectionne l'opérateur d'après le numéro. Le serveur ne renvoie jamais le numéro complet (`+243 81 •••• 678`).
- **Un délai réaliste** (`PAYMENT_PROCESSING_DELAY_MS`, 6 s sur Render, 0 dans les tests) représente le temps où le client confirme sur son téléphone. C'est ce délai qui rend **une vraie coupure d'internet** utile pour la démonstration : si le client passe en mode avion pendant l'attente, le serveur, qui a déjà reçu la demande, **termine quand même le paiement**. C'est exactement le cas « payé, mais la réponse n'est jamais arrivée ».
- **Le débit a lieu pendant que la commande est verrouillée**, dans la transaction. Un nouvel essai qui arrive pendant le traitement attend la fin du premier, puis reçoit `ALREADY_PROCESSED`. Contrepartie assumée : une connexion PostgreSQL reste occupée pendant ces secondes. Avec un vrai opérateur, je sortirais l'appel de la transaction (statut `PAYMENT_PENDING` + webhook, §15), car on ne garde pas un verrou pendant un appel réseau externe.
- **Refus de l'opérateur** : un numéro terminé par `0000` simule un solde insuffisant, comme les cartes de test des prestataires de paiement. Le serveur répond `402 PAYMENT_DECLINED`. L'exception annule la transaction : le stock déjà décompté est rendu et rien n'est enregistré.
- **Compatibilité** : `operator` et `phone` sont facultatifs dans l'API, pour que les versions de l'app déjà distribuées (qui n'envoient que `paymentId`) continuent de fonctionner.

---

## 8. Problème 5 : consulter une commande

`GET /orders/:id` : la commande avec le nom du produit, le statut, le `paymentId` s'il y en a un et la date de paiement, en **une seule requête** (jointure).

Elle sert aussi à l'app pour **reprendre un paiement interrompu** (§11) : si l'app redémarre avec une tentative en attente, elle demande d'abord au serveur où en est la commande.

---

## 9. Gestion des erreurs

**Un seul format** pour toutes les erreurs :

```json
{ "error": { "code": "INSUFFICIENT_STOCK", "message": "Stock insuffisant : il ne reste que 2 article(s).", "details": { "available": 2, "requested": 3 } } }
```

- `code` est **stable** et sert à la logique de l'app (jamais le texte du message) ;
- `message` est **en français, lisible par le client**, et l'app peut l'afficher tel quel ;
- `details` donne le contexte utile (champs invalides, stock restant, commande).

| Code | HTTP | Quand |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Données invalides ou JSON mal formé |
| `PRODUCT_NOT_FOUND` / `ORDER_NOT_FOUND` | 404 | Ressource introuvable |
| `INSUFFICIENT_STOCK` | 409 | Stock insuffisant (commande ou paiement) |
| `ORDER_ALREADY_PAID` | 409 | Second paiement sur une commande payée |
| `PAYMENT_ID_ALREADY_USED` | 409 | Identifiant de paiement réutilisé ailleurs |
| `PAYMENT_DECLINED` | 402 | Refus de l'opérateur (solde insuffisant) : rien n'est débité |
| `INTERNAL_ERROR` | 500 | Imprévu : journalisé côté serveur, message générique côté client (on ne divulgue pas de détails internes) |

Une classe `AppError(status, code, message, details)` est levée depuis les services ; **un seul middleware** la transforme en réponse HTTP. Les services n'écrivent jamais dans `res`.

---

## 10. L'app mobile : les trois écrans

```
mobile/src/
├── app/                        (Expo Router : un fichier = un écran)
│   ├── _layout.tsx             pile de navigation + en-tête
│   ├── index.tsx               1. liste des produits (+ recherche)
│   ├── products/[id].tsx       2. fiche produit
│   └── checkout/[productId].tsx 3. commande et paiement
├── api/                        client HTTP typé (client.ts, shop.ts, types.ts)
├── lib/
│   ├── useCheckout.ts          machine à états du paiement
│   ├── payment-attempts.ts     tentative en cours sauvegardée sur le téléphone
│   ├── connectivity.ts         état de la connexion (NetInfo)
│   ├── mobile-money.ts         opérateurs, vérification du numéro
│   ├── useAsync.ts             chargement / succès / erreur
│   └── format.ts               « 35 000 FC »
└── components/                 boutons, bandeaux, quantité, formulaire Mobile Money, écran d'attente
```

- **Les écrans affichent, les hooks décident.** Toute la logique du paiement est dans `useCheckout`, isolée de l'interface : plus facile à relire, et à tester plus tard.
- **Liste** : indicateur pendant le chargement ; si le serveur ne répond pas, un message clair et un bouton « Réessayer ». Tirer vers le bas recharge. La liste se **recharge quand on y revient** : après un paiement, le stock affiché est à jour.
- **Fiche** : rechargée depuis l'API (pas reprise de la liste) pour afficher le stock **actuel**. Bouton « Commander » désactivé en cas de rupture.
- **Commande** : quantité modifiable entre 1 et le stock, total recalculé immédiatement. Une fois la commande créée, la quantité est verrouillée : on paie ce qui a été commandé.
- **Pas de bibliothèque de gestion d'état** (Redux, React Query…) : trois écrans et un flux, `useState` + deux petits hooks suffisent. React Query deviendrait intéressant avec du cache partagé entre beaucoup d'écrans.

## 11. L'app mobile : le réseau qui coupe

### Deux types d'échec, deux réactions

Le client HTTP (`api/client.ts`) distingue :

- **`ApiError`** : le serveur a **répondu** avec un refus (stock, introuvable…). On **sait** ce qui s'est passé : c'est définitif.
- **`NetworkError`** : **pas de réponse exploitable** (réseau coupé, délai de 15 s dépassé, erreur 5xx). On **ne sait pas** si la requête a été traitée.

Ce second cas est le piège du paiement : la requête a pu arriver, le paiement être enregistré, et seule la **réponse** s'est perdue. L'app ne doit alors ni afficher « échec » (c'est peut-être payé), ni créer un nouveau paiement (double débit).

### La machine à états (`useCheckout`)

```
editing ──Payer──▶ creating-order ──▶ paying ──200──────────────▶ paid  (« reçu »)
   ▲                    │                │──409 déjà payée───────▶ paid  (« déjà reçu, aucun nouveau débit »)
   └──── erreur ────────┘                │──409 stock, 404…──────▶ rejected (« vous n'avez pas été débité »)
                                         │──pas de réponse───────▶ uncertain
                                                                     │
                                         ◀──Réessayer (même id)──────┘
```

- **`uncertain`** affiche : « Paiement non confirmé. Nous ne savons pas encore si votre paiement est passé. Vous pouvez réessayer sans crainte : c'est le même paiement qui sera renvoyé. » La **seule** action proposée est « Réessayer le paiement », qui renvoie **le même `paymentId` sur la même commande**.
- Le serveur répond alors soit `PAID` (le 1ᵉʳ envoi n'était jamais arrivé), soit `ALREADY_PROCESSED` (il était arrivé). Dans les deux cas, le client voit **« Commande payée »**, avec un message différent qui dit **ce qui s'est réellement passé**.
- Chaque état est un cas d'une **union TypeScript discriminée** (`phase`) : impossible d'afficher « Réessayer » sans avoir l'identifiant à renvoyer, car il n'existe que dans l'état `uncertain`.

### Les détails qui comptent

- **L'identifiant est sauvegardé sur le téléphone (AsyncStorage) _avant_ l'envoi.** Si l'app est fermée ou plante pendant le paiement, en revenant sur le produit elle retrouve la tentative, interroge le serveur (`GET /orders/:id`), et affiche « payée » ou propose de réessayer avec le même identifiant. Sans cette sauvegarde, le client relancerait un paiement neuf.
- **Verrou contre le double appui** (`useRef`) : un second appui pendant l'envoi est ignoré, même avant que le bouton soit visuellement désactivé.
- **Détection de la coupure (NetInfo).** L'app écoute l'état de la connexion du téléphone (`lib/connectivity.ts`) :
  - **avant l'envoi**, sans connexion, « Payer » est refusé tout de suite. On **sait** que rien n'est parti, donc on le dit clairement : « Aucune commande ni aucun paiement n'a été envoyé » ;
  - **pendant l'attente de l'opérateur**, dès que la connexion tombe, l'app **abandonne l'attente** (`AbortController`) au lieu de laisser le client devant un sablier pendant 45 s. Elle affiche « Connexion perdue pendant le paiement : nous ne savons pas encore si l'opérateur a validé votre paiement » ;
  - **tant qu'il n'y a pas de réseau**, le bouton devient « En attente du réseau… » et ne renvoie rien. Dès que la connexion revient, « Réessayer le paiement » renvoie **le même identifiant, le même opérateur et le même numéro** ;
  - on ne bloque le client que sur un « hors ligne » **certain**, jamais sur un doute (NetInfo peut répondre « inconnu » au démarrage).
- **Délais** (`AbortController`) : 15 s pour les lectures, 45 s pour le paiement (le temps de l'opérateur plus le réveil éventuel de Render). Sans limite, une connexion bloquée laisserait le client devant un indicateur infini.
- **Refus de l'opérateur** (`PAYMENT_DECLINED`) : état `rejected` avec « Paiement refusé par l'opérateur ». La tentative est effacée : un nouvel essai crée un nouvel identifiant, puisque l'ancien a été définitivement refusé.
- **Une erreur 5xx est traitée comme « incertaine »**, pas comme un refus : le serveur a pu planter après avoir enregistré le paiement.
- **Mode démo** (en complément de la vraie coupure) : un interrupteur sur l'écran Commande demande au serveur d'enregistrer le paiement **puis de couper la connexion sans répondre** (en-tête `X-Simulate-Network-Failure`, accepté seulement si le serveur a `ENABLE_FAILURE_SIMULATION=true`). C'est le pire cas, difficile à provoquer à la main avec le mode avion, et il permet de le montrer en vidéo de façon fiable. Sur une vraie boutique, on désactiverait les deux options.

## 12. Contraintes : format FC, petits écrans, iPhone et Android

- **« 35 000 FC »** : `formatFC` est écrit à la main plutôt qu'avec `Intl.NumberFormat`, dont le séparateur varie selon le moteur JavaScript et l'appareil (espace fine, espace normale, ou rien sur certains Android). J'utilise des **espaces insécables** : « 35 000 FC » ne se coupe jamais en fin de ligne sur un petit écran.
- **Petits écrans** : mises en page en `flex` (pas de largeurs fixes), contenu dans des `ScrollView`/`FlatList`, noms longs sur 2 lignes max, boutons d'au moins 48 px de haut (taille recommandée pour le doigt).
- **iPhone et Android** : uniquement des composants React Native de base et des modules inclus dans Expo Go (`expo-crypto`, AsyncStorage, NetInfo, Expo Router). Pas de code natif : l'app s'ouvre dans Expo Go via EAS Update, sans compilation. Bundles iOS et Android vérifiés avec `expo export`, `expo-doctor` : 20/20.
- **Accessibilité** : rôles et libellés sur les boutons (`accessibilityRole`, `accessibilityLabel`), bandeaux d'état annoncés (`alert`).

---

## 13. Tests

`server/test/api.test.ts` : **27 tests d'intégration** qui passent par HTTP (supertest) jusqu'à un **vrai PostgreSQL** en mémoire (PGlite, PostgreSQL compilé en WebAssembly). Aucun mock de la base : le SQL testé est celui de la production, contraintes et verrous compris. `npm test` tourne en ~8 s, sans rien installer.

Ce qui est couvert :

- produits : création, validation (prix décimal, stock négatif, nom vide), recherche, 404 ;
- commandes : statut `PENDING`, total figé, stock non décompté, stock insuffisant, 404 ;
- **paiement** : paiement simple ; **même paiement renvoyé** (stock et nombre de paiements inchangés) ; **10 envois simultanés** du même paiement (1 `PAID`, 9 `ALREADY_PROCESSED`, stock décompté une fois) ; second paiement refusé ; identifiant réutilisé sur une autre commande ; stock vendu entre-temps ; **réponse perdue puis nouvel essai** (simulation de coupure) ;
- **Mobile Money** : paiement M-Pesa avec référence opérateur et numéro masqué ; numéro invalide ou d'un autre opérateur ; solde insuffisant (402, stock intact) ; **client qui abandonne pendant la confirmation** (le serveur termine, le nouvel essai ne redébite pas) ; nouvel essai envoyé pendant que le premier est encore en traitement.

Vérifié à la main dans l'app (version web, taille mobile) : liste, fiche, total, paiement avec coupure simulée, « Réessayer », reprise après rechargement de l'app, stock mis à jour, serveur arrêté. Puis pour le parcours Mobile Money : opérateur détecté d'après le numéro, écran d'attente, **perte de connexion pendant la confirmation** (bandeau immédiat, bouton « En attente du réseau… », puis « déjà enregistré, aucun nouveau débit » au nouvel essai, stock décompté une seule fois), et refus pour solde insuffisant. Reste à confirmer sur un vrai téléphone en mode avion.

Limite : PGlite n'a qu'une connexion, donc les envois « simultanés » y sont sérialisés par la file de PGlite plutôt que par `FOR UPDATE`. Le test valide la logique d'idempotence ; la concurrence réelle repose sur le verrou PostgreSQL (comportement standard et documenté). Un test contre un PostgreSQL en Docker, en CI, le confirmerait.

## 14. Déploiement

- **Render** (gratuit) via `render.yaml` : base PostgreSQL + service web, `healthCheckPath: /health`. Les tables se créent au démarrage. Inconvénient de l'offre gratuite : mise en veille après 15 min (premier appel lent), d'où le délai de 15 s et le bouton « Réessayer » dans l'app.
- **Docker** (bonus) : `Dockerfile` en deux étapes (compilation, puis image avec seulement les dépendances de production, utilisateur non root) et `docker-compose.yml` qui lance PostgreSQL + API d'une commande.
- **EAS Update** : l'URL de l'API est une variable `EXPO_PUBLIC_API_URL` définie dans l'environnement EAS `production`, injectée au moment de la publication.

## 15. Limites connues et suites

Ce que je ferais ensuite, par ordre de priorité :

1. **Vrai Mobile Money** : appel à l'opérateur avec `paymentId` comme référence, statut intermédiaire `PAYMENT_PENDING`, confirmation par **webhook signé** (lui aussi idempotent), réconciliation quotidienne.
2. **Réservation du stock** à la commande avec expiration (ex. 15 min), pour ne pas découvrir la rupture au paiement.
3. **Idempotence de la création de commande** (`Idempotency-Key`) : aujourd'hui une coupure pendant `POST /orders` peut laisser une commande en attente orpheline. C'est sans conséquence financière (jamais payée), mais inutile.
4. **Authentification** : routes d'administration protégées, commandes rattachées à un client.
5. **Migrations versionnées**, logs structurés, suivi des erreurs, limitation de débit.
6. **Tests de l'app** (`useCheckout` avec React Native Testing Library) et **test end-to-end** du scénario de coupure (Maestro), plus un test de concurrence contre un vrai PostgreSQL en CI.

## 16. Script pour la vidéo

Durée cible : 3 min 30.

1. **(0:00) Parcours normal** : liste (montrer « 35 000 FC », la recherche), fiche, Commander, quantité 2 (le total change), Payer : « Commande payée ». Retour : le stock a baissé de 2.
2. **(1:00) Coupure pendant le paiement** : noter le stock, Commander, choisir M-Pesa et un numéro, Payer. Pendant « En attente de l'opérateur… », **passer en mode avion** : « Connexion perdue pendant le paiement », bouton « En attente du réseau… ». Attendre quelques secondes, remettre le réseau, « Réessayer le paiement » : « Votre paiement était déjà enregistré. Aucun nouveau débit. » Montrer que le stock n'a baissé **qu'une fois**.
3. **(2:00) Les autres cas** : mode avion avant de payer (« aucun paiement n'a été envoyé ») ; numéro finissant par 0000 (« Paiement refusé par l'opérateur », stock intact). Si la vraie coupure n'a pas marché, montrer le « Mode démo » à la place.
4. **(2:30) L'explication**, en quelques phrases :
   > « L'app crée un identifiant de paiement une seule fois, le sauvegarde sur le téléphone avant de l'envoyer, et renvoie toujours le même quand elle réessaie. Côté serveur, le paiement se fait dans une transaction qui verrouille la commande : deux requêtes ne peuvent pas la traiter en même temps. Si l'identifiant est déjà connu, le serveur renvoie le résultat existant sans rien redébiter. Et en dernier rempart, la base de données refuse physiquement un deuxième paiement pour la même commande, ou le même identifiant deux fois. »
