import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import { createApp } from '../src/app';
import type { Database } from '../src/db/database';
import { createTestDatabase } from './pglite-database';

let db: Database;
let app: Express;

// Une seule base PostgreSQL (en mémoire) pour le fichier, vidée avant chaque test.
beforeAll(async () => {
  db = await createTestDatabase();
  app = createApp(db, { allowLocalAdmin: true });
});

beforeEach(async () => {
  await db.exec('TRUNCATE order_payment_attempts, simulation_events, payments, orders, products');
});

afterAll(async () => {
  await db.close();
});

async function createProduct(overrides: Partial<{ name: string; price: number; stock: number }> = {}) {
  const res = await request(app)
    .post('/api/products')
    .send({ name: 'Pagne wax', price: 35000, stock: 10, ...overrides });
  expect(res.status).toBe(201);
  return res.body as { id: string; stock: number };
}

async function createOrder(productId: string, quantity: number) {
  const res = await request(app).post('/api/orders').send({ productId, quantity });
  expect(res.status).toBe(201);
  return res.body as { id: string; total: number; status: string };
}

async function stockOf(productId: string): Promise<number> {
  const res = await request(app).get(`/api/products/${productId}`);
  return res.body.stock as number;
}

async function paymentCount(): Promise<number> {
  const { rows } = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM payments');
  return rows[0]!.n;
}

describe('Accueil de l’API', () => {
  it('affiche la page serveur à la racine et décrit les routes sur /api', async () => {
    await request(app)
      .get('/')
      .expect('Cross-Origin-Resource-Policy', 'same-origin')
      .expect('Content-Type', /html/)
      .expect(200, /Gestion des produits/);
    await request(app)
      .get('/api')
      .expect(200, { api: 'Ziko Shop', health: '/api/health', products: '/api/products' });
  });

  it('conserve les anciens chemins pour la santé Render et le catalogue mobile', async () => {
    await request(app).get('/api/health').expect(200, { status: 'ok' });
    await request(app).get('/health').expect(200, { status: 'ok' });
    await request(app).get('/products').expect(200, []);
  });

  it('répond à la requête automatique du navigateur pour le favicon', async () => {
    const response = await request(app)
      .get('/favicon.ico')
      .expect('Cross-Origin-Resource-Policy', 'cross-origin')
      .expect('Content-Type', 'image/png')
      .expect(200);
    expect(response.body.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  });
});

describe('Connexion à la gestion du catalogue', () => {
  const code = 'code-reserve-aux-tests';

  it('redirige vers la page de connexion tant qu’on n’est pas connecté', async () => {
    const protectedApp = createApp(db, { adminToken: code });
    await request(protectedApp).get('/').expect('Cache-Control', 'no-store').expect(303).expect('Location', '/connexion');
    await request(protectedApp).get('/connexion').expect('Content-Type', /html/).expect('Referrer-Policy', 'same-origin')
      .expect(200, /Connecte-toi pour gérer le catalogue/);
  });

  it('refuse un code incorrect sans ouvrir de session', async () => {
    const protectedApp = createApp(db, { adminToken: code });
    const res = await request(protectedApp).post('/connexion').type('form').send({ code: 'mauvais' })
      .expect(303).expect('Location', '/connexion?erreur=1');
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('ouvre une session avec le bon code, puis la ferme à la déconnexion', async () => {
    const protectedApp = createApp(db, { adminToken: code });
    const login = await request(protectedApp).post('/connexion').type('form').send({ code })
      .expect(303).expect('Location', '/');
    const cookie = login.headers['set-cookie'] as unknown as string[];
    expect(cookie[0]).toMatch(/^boutique_admin=.+HttpOnly; Secure; SameSite=Strict/);

    await request(protectedApp).get('/').set('Cookie', cookie).expect(200, /Gestion des produits/);
    await request(protectedApp).get('/connexion').set('Cookie', cookie).expect(303).expect('Location', '/');
    await request(protectedApp).get('/api/admin/session').set('Cookie', cookie).expect(200, { canManage: true, requiresToken: true });
    await request(protectedApp).post('/api/products').set('Cookie', cookie)
      .send({ name: 'Riz de démo', price: 35000, stock: 4 }).expect(201);
    // Le cookie ne sert pas depuis un autre site.
    await request(protectedApp).post('/api/products').set('Cookie', cookie).set('Origin', 'https://autre-site.example')
      .send({ name: 'Intrus', price: 1000, stock: 1 }).expect(401);

    const logout = await request(protectedApp).post('/deconnexion').set('Cookie', cookie)
      .expect(303).expect('Location', '/connexion');
    expect((logout.headers['set-cookie'] as unknown as string[])[0]).toMatch(/boutique_admin=;/);
  });

  it('refuse un cookie de session falsifié', async () => {
    const protectedApp = createApp(db, { adminToken: code });
    const forged = `boutique_admin=${Date.now() + 60_000}.signature-inventee`;
    await request(protectedApp).get('/').set('Cookie', forged).expect(303).expect('Location', '/connexion');
    await request(protectedApp).get('/').set('Cookie', 'boutique_admin=%E0%A4%A')
      .expect(303).expect('Location', '/connexion');
  });

  it('accepte la session sur Render derrière le proxy HTTPS et bloque la connexion intersite', async () => {
    const hosted = createApp(db, { adminToken: code });
    const origin = 'https://boutique.example';
    const proxy = { Host: 'boutique.example', 'X-Forwarded-Proto': 'https', Origin: origin };
    await request(hosted).post('/connexion').set({ ...proxy, Origin: 'https://autre-site.example' })
      .type('form').send({ code }).expect(403);
    const login = await request(hosted).post('/connexion').set(proxy).type('form').send({ code }).expect(303);
    const session = (login.headers['set-cookie'] as unknown as string[])[0]!;
    expect(session).toMatch(/HttpOnly; Secure; SameSite=Strict/);
    const cookie = session.split(';')[0]!;
    await request(hosted).post('/api/products').set(proxy).set('Cookie', cookie)
      .send({ name: 'Riz de démo', price: 35000, stock: 4 }).expect(201);
    await request(hosted).post('/deconnexion').set({ ...proxy, Origin: 'https://autre-site.example' })
      .set('Cookie', cookie).expect(403);
    const logout = await request(hosted).post('/deconnexion').set(proxy).set('Cookie', cookie).expect(303);
    expect((logout.headers['set-cookie'] as unknown as string[])[0]).toMatch(/boutique_admin=;.*HttpOnly; Secure; SameSite=Strict/);
  });
});

describe('Produits', () => {
  it('protège les écritures publiques et permet la gestion avec le code administrateur', async () => {
    const protectedApp = createApp(db, { adminToken: 'code-reserve-aux-tests' });
    const data = { name: 'Riz de démo', price: 35000, stock: 4 };
    await request(protectedApp).get('/api/products').expect(200, []);
    await request(protectedApp).get('/api/admin/session').expect(200, { canManage: false, requiresToken: true });
    await request(protectedApp).post('/api/products').send(data).expect(401);
    await request(app).post('/api/products').set('Origin', 'https://public.example').send(data).expect(403);
    const authorized = { Authorization: 'Bearer code-reserve-aux-tests' };
    await request(protectedApp).get('/api/admin/session').set(authorized).expect(200, { canManage: true, requiresToken: true });
    const created = await request(protectedApp).post('/api/products').set(authorized).send(data).expect(201);
    const path = '/api/products/' + created.body.id;
    await request(protectedApp).put(path).send({ ...data, version: 1 }).expect(401);
    await request(protectedApp).delete(path).expect(401);
    const updated = await request(protectedApp).put(path).set(authorized)
      .send({ ...data, price: 42000, stock: 5, version: 1 }).expect(200);
    expect(updated.body).toMatchObject({ price: 42000, stock: 5, version: 2 });
    await request(protectedApp).delete(path).set(authorized).expect(204);
    await request(protectedApp).get(path).expect(404);
    await request(protectedApp).get('/api/products').expect(200, []);
  });

  it('conserve les commandes et bloque une modification de stock devenue obsolète', async () => {
    const product = await createProduct({ stock: 4 });
    const order = await createOrder(product.id, 1);
    await request(app).post(`/api/orders/${order.id}/pay`).send({ paymentId: 'qa_crud_stock' }).expect(200);
    const path = '/api/products/' + product.id;
    const stale = await request(app).put(path).send({ name: 'Nouveau nom', price: 42000, stock: 4, version: 1 }).expect(409);
    expect(stale.body.error).toMatchObject({ code: 'PRODUCT_CHANGED', details: { product: { stock: 3, version: 2 } } });
    await request(app).delete(path).expect(204);
    await request(app).post('/api/orders').send({ productId: product.id, quantity: 1 }).expect(404);
    const history = await request(app).get(`/api/orders/${order.id}`).expect(200);
    expect(history.body.status).toBe('PAID');
    const replay = await request(app).post(`/api/orders/${order.id}/pay`).send({ paymentId: 'qa_crud_stock' }).expect(200);
    expect(replay.body.outcome).toBe('ALREADY_PROCESSED');
  });

  it('crée puis liste les produits', async () => {
    await createProduct({ name: 'Sac de riz', price: 62000, stock: 3 });
    const res = await request(app).get('/api/products');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      expect.objectContaining({ name: 'Sac de riz', price: 62000, stock: 3 }),
    ]);
  });

  it('refuse un prix décimal, un stock négatif et un nom vide', async () => {
    const res = await request(app).post('/api/products').send({ name: ' ', price: 12.5, stock: -1 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const fields = (res.body.error.details as { field: string }[]).map((d) => d.field).sort();
    expect(fields).toEqual(['name', 'price', 'stock']);
  });

  it('cherche par nom sans tenir compte de la casse', async () => {
    await createProduct({ name: 'Pagne wax' });
    await createProduct({ name: 'Huile de palme' });
    const res = await request(app).get('/api/products').query({ search: 'PAGNE' });
    expect(res.body).toHaveLength(1);
    expect(res.body[0].name).toBe('Pagne wax');
  });

  it('renvoie 404 pour un produit inconnu ou un identifiant mal formé', async () => {
    expect((await request(app).get('/api/products/pas-un-uuid')).body.error.code).toBe('PRODUCT_NOT_FOUND');
    const res = await request(app).get('/api/products/00000000-0000-4000-8000-000000000000');
    expect(res.status).toBe(404);
  });
});

describe('Commandes', () => {
  it('protège la liste administrative et permet de filtrer une commande par sa référence', async () => {
    const product = await createProduct({ name: 'Riz catalogue' });
    const order = await createOrder(product.id, 1);
    const protectedApp = createApp(db, { adminToken: 'test-commandes' });
    await request(protectedApp).get('/commandes').expect(303).expect('Location', '/connexion?suivant=commandes');
    await request(protectedApp).get('/api/admin/orders').expect(401);
    await request(protectedApp).get(`/api/admin/orders/${order.id}`).expect(401);
    await request(protectedApp).post('/connexion').type('form').send({ code: 'test-commandes', suivant: 'commandes' })
      .expect(303).expect('Location', '/commandes');
    const admin = { Authorization: 'Bearer test-commandes' };
    await request(protectedApp).get('/commandes').set(admin).expect(200, /Détail de la commande/);
    const pending = await request(protectedApp).get('/api/admin/orders').set(admin)
      .query({ search: order.id.slice(0, 8), status: 'PENDING' }).expect('Cache-Control', 'no-store').expect(200);
    expect(pending.body).toMatchObject({
      page: 1, hasNext: false,
      orders: [{ id: order.id, status: 'PENDING', attempts: 0, recordedPayments: 0, unitsDebited: 0 }],
    });
    const paid = await request(protectedApp).get('/api/admin/orders').set(admin).query({ status: 'PAID' }).expect(200);
    expect(paid.body.orders).toEqual([]);
  });

  it('crée une commande en attente avec le total figé', async () => {
    const product = await createProduct({ price: 35000, stock: 10 });
    const order = await createOrder(product.id, 3);
    expect(order).toMatchObject({ status: 'PENDING', total: 105000 });
    // Passer commande ne décompte pas le stock : c'est le paiement qui le fait.
    expect(await stockOf(product.id)).toBe(10);
  });

  it('refuse une commande si le stock est insuffisant', async () => {
    const product = await createProduct({ stock: 2 });
    const res = await request(app).post('/api/orders').send({ productId: product.id, quantity: 3 });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'INSUFFICIENT_STOCK', details: { available: 2, requested: 3 } });
  });

  it('refuse une quantité invalide et un produit introuvable', async () => {
    const product = await createProduct();
    expect((await request(app).post('/api/orders').send({ productId: product.id, quantity: 0 })).status).toBe(400);
    const res = await request(app)
      .post('/api/orders')
      .send({ productId: '00000000-0000-4000-8000-000000000000', quantity: 1 });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('PRODUCT_NOT_FOUND');
  });

  it('renvoie 404 pour une commande introuvable', async () => {
    const res = await request(app).get('/api/orders/00000000-0000-4000-8000-000000000000');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('ORDER_NOT_FOUND');
  });
});

describe('Paiement : jamais deux fois', () => {
  it('paie la commande et décompte le stock', async () => {
    const product = await createProduct({ stock: 10 });
    const order = await createOrder(product.id, 4);

    const res = await request(app).post(`/api/orders/${order.id}/pay`).send({ paymentId: 'pay_abc12345' });
    expect(res.status).toBe(200);
    expect(res.body.outcome).toBe('PAID');
    expect(res.body.order).toMatchObject({ status: 'PAID', paymentId: 'pay_abc12345' });
    expect(await stockOf(product.id)).toBe(6);

    const consult = await request(app).get(`/api/orders/${order.id}`);
    expect(consult.body.status).toBe('PAID');
  });

  it('le même paiement renvoyé (coupure réseau) ne débite ni ne décompte une seconde fois', async () => {
    const product = await createProduct({ stock: 10 });
    const order = await createOrder(product.id, 4);

    const first = await request(app).post(`/api/orders/${order.id}/pay`).send({ paymentId: 'pay_retry_001' });
    const retry = await request(app).post(`/api/orders/${order.id}/pay`).send({ paymentId: 'pay_retry_001' });

    expect(first.body.outcome).toBe('PAID');
    expect(retry.status).toBe(200);
    expect(retry.body.outcome).toBe('ALREADY_PROCESSED');
    expect(retry.headers['idempotent-replayed']).toBe('true');
    expect(retry.body.order.status).toBe('PAID');
    expect(await stockOf(product.id)).toBe(6);
    expect(await paymentCount()).toBe(1);
  });

  it('refuse un second paiement avec un autre identifiant sur une commande déjà payée', async () => {
    const product = await createProduct({ stock: 10 });
    const order = await createOrder(product.id, 1);
    await request(app).post(`/api/orders/${order.id}/pay`).send({ paymentId: 'pay_first_01' });

    const res = await request(app).post(`/api/orders/${order.id}/pay`).send({ paymentId: 'pay_second_02' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ORDER_ALREADY_PAID');
    expect(res.body.error.details.order.status).toBe('PAID');
    expect(await stockOf(product.id)).toBe(9);
    expect(await paymentCount()).toBe(1);
  });

  it('dix envois simultanés du même paiement ne débitent qu\'une fois', async () => {
    const product = await createProduct({ stock: 10 });
    const order = await createOrder(product.id, 2);

    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app).post(`/api/orders/${order.id}/pay`).send({ paymentId: 'pay_parallel_1' }),
      ),
    );

    const outcomes = responses.map((r) => r.body.outcome as string);
    expect(outcomes.filter((o) => o === 'PAID')).toHaveLength(1);
    expect(outcomes.filter((o) => o === 'ALREADY_PROCESSED')).toHaveLength(9);
    expect(await stockOf(product.id)).toBe(8);
    expect(await paymentCount()).toBe(1);
  });

  it('refuse de réutiliser un identifiant de paiement sur une autre commande', async () => {
    const product = await createProduct({ stock: 10 });
    const a = await createOrder(product.id, 1);
    const b = await createOrder(product.id, 1);
    await request(app).post(`/api/orders/${a.id}/pay`).send({ paymentId: 'pay_shared_01' });

    const res = await request(app).post(`/api/orders/${b.id}/pay`).send({ paymentId: 'pay_shared_01' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PAYMENT_ID_ALREADY_USED');
    expect((await request(app).get(`/api/orders/${b.id}`)).body.status).toBe('PENDING');
    expect(await stockOf(product.id)).toBe(9);
  });

  it('refuse le paiement si le stock a été vendu entre la commande et le paiement', async () => {
    const product = await createProduct({ stock: 2 });
    const a = await createOrder(product.id, 2);
    const b = await createOrder(product.id, 2);
    await request(app).post(`/api/orders/${a.id}/pay`).send({ paymentId: 'pay_stock_a1' });

    const res = await request(app).post(`/api/orders/${b.id}/pay`).send({ paymentId: 'pay_stock_b1' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');
    expect((await request(app).get(`/api/orders/${b.id}`)).body.status).toBe('PENDING');
    expect(await stockOf(product.id)).toBe(0);
    expect(await paymentCount()).toBe(1);
  });

  it('valide l\'identifiant de paiement et la commande', async () => {
    const product = await createProduct();
    const order = await createOrder(product.id, 1);
    expect((await request(app).post(`/api/orders/${order.id}/pay`).send({})).status).toBe(400);
    expect((await request(app).post(`/api/orders/${order.id}/pay`).send({ paymentId: 'x' })).status).toBe(400);
    const res = await request(app)
      .post('/api/orders/00000000-0000-4000-8000-000000000000/pay')
      .send({ paymentId: 'pay_unknown_1' });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('ORDER_NOT_FOUND');
  });

  it('simulation de coupure : la réponse est perdue, mais le nouvel essai confirme sans redébiter', async () => {
    const demoApp = createApp(db, { enableFailureSimulation: true, allowLocalAdmin: true });
    const product = await createProduct({ stock: 5 });
    const created = await request(demoApp).post('/api/orders').send({ productId: product.id, quantity: 1 }).expect(201);
    const order = created.body as { id: string };
    await request(demoApp).get('/simulation').expect(200).expect(/Suivi de la simulation/);
    await request(demoApp).get('/simulation/state').set('Host', 'public.example').expect(404);
    await request(app).get('/simulation/state').expect(404);

    await expect(
      request(demoApp)
        .post(`/api/orders/${order.id}/pay`)
        .set('X-Simulate-Network-Failure', 'drop-response')
        .send({ paymentId: 'pay_dropped_1' }),
    ).rejects.toThrow();

    const retry = await request(demoApp).post(`/api/orders/${order.id}/pay`).send({ paymentId: 'pay_dropped_1' });
    expect(retry.body.outcome).toBe('ALREADY_PROCESSED');
    expect(await stockOf(product.id)).toBe(4);
    expect(await paymentCount()).toBe(1);

    const dashboard = await request(demoApp).get('/simulation/state').expect('Cache-Control', 'no-store').expect(200);
    expect(dashboard.body.totals).toEqual({ pendingOrders: 0, payments: 1, replays: 1, lostResponses: 1 });
    expect(dashboard.body.events).toEqual([
      expect.objectContaining({ orderId: order.id, paymentId: 'pay_dropped_1', outcome: 'ALREADY_PROCESSED', unitsDebited: 0, responseLost: false }),
      expect.objectContaining({ orderId: order.id, paymentId: 'pay_dropped_1', outcome: 'PAID', unitsDebited: 1, responseLost: true }),
      expect.objectContaining({ orderId: order.id, outcome: 'ORDER_CREATED' }),
    ]);
    expect(dashboard.body.products).toEqual([expect.objectContaining({ id: product.id, stock: 4 })]);

    const overview = await request(demoApp).get('/api/admin/orders').query({ search: 'pay_dropped_1' }).expect(200);
    expect(overview.body.orders[0]).toMatchObject({
      id: order.id, status: 'PAID', attempts: 2, replays: 1, recordedPayments: 1, unitsDebited: 1,
    });
    const detail = await request(demoApp).get(`/api/admin/orders/${order.id}`).expect(200);
    expect(detail.body.attempts).toEqual([
      expect.objectContaining({ paymentId: 'pay_dropped_1', outcome: 'ALREADY_PROCESSED', connectionClosedAt: null }),
      expect.objectContaining({ paymentId: 'pay_dropped_1', outcome: 'PAID', connectionClosedAt: expect.any(String) }),
    ]);
  });
});

describe('Paiement Mobile Money (opérateur simulé)', () => {
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it("paie via M-Pesa et renvoie la référence opérateur avec un numéro masqué", async () => {
    const product = await createProduct({ stock: 5 });
    const order = await createOrder(product.id, 1);
    const res = await request(app)
      .post(`/api/orders/${order.id}/pay`)
      .send({ paymentId: 'pay_mpesa_0001', operator: 'MPESA', phone: '081 234 5678' });
    expect(res.status).toBe(200);
    expect(res.body.order.payment).toEqual({
      operator: 'MPESA',
      phone: '+243 81 •••• 678',
      operatorReference: 'MPESA-PAY_MPES',
    });
  });

  it('refuse un numéro invalide ou qui ne correspond pas à l’opérateur', async () => {
    const product = await createProduct();
    const order = await createOrder(product.id, 1);
    const invalid = await request(app)
      .post(`/api/orders/${order.id}/pay`)
      .send({ paymentId: 'pay_bad_phone1', operator: 'MPESA', phone: '12' });
    expect(invalid.status).toBe(400);
    const wrongOperator = await request(app)
      .post(`/api/orders/${order.id}/pay`)
      .send({ paymentId: 'pay_bad_phone2', operator: 'AIRTEL_MONEY', phone: '0812345678' });
    expect(wrongOperator.status).toBe(400);
    expect(wrongOperator.body.error.details[0].message).toMatch(/Airtel Money/);
    expect(await paymentCount()).toBe(0);
  });

  it('solde insuffisant : paiement refusé, rien de débité, stock intact', async () => {
    const product = await createProduct({ stock: 5 });
    const order = await createOrder(product.id, 2);
    const res = await request(app)
      .post(`/api/orders/${order.id}/pay`)
      .send({ paymentId: 'pay_declined_1', operator: 'ORANGE_MONEY', phone: '0841230000' });
    expect(res.status).toBe(402);
    expect(res.body.error.code).toBe('PAYMENT_DECLINED');
    expect(await stockOf(product.id)).toBe(5);
    expect((await request(app).get(`/api/orders/${order.id}`)).body.status).toBe('PENDING');
    expect(await paymentCount()).toBe(0);
  });

  it('internet coupé pendant la confirmation : le serveur termine, le nouvel essai ne redébite pas', async () => {
    const slowApp = createApp(db, { allowLocalAdmin: true, paymentProcessingDelayMs: 300 });
    const product = await createProduct({ stock: 5 });
    const order = await createOrder(product.id, 1);
    const body = { paymentId: 'pay_cut_00001', operator: 'AIRTEL_MONEY', phone: '+243 97 123 4567' };

    // Le téléphone abandonne au bout de 50 ms, comme si le réseau avait lâché.
    await expect(request(slowApp).post(`/api/orders/${order.id}/pay`).timeout(50).send(body)).rejects.toThrow();
    await wait(500);

    const retry = await request(slowApp).post(`/api/orders/${order.id}/pay`).send(body);
    expect(retry.body.outcome).toBe('ALREADY_PROCESSED');
    expect(await stockOf(product.id)).toBe(4);
    expect(await paymentCount()).toBe(1);
  });

  it('un nouvel essai envoyé pendant que le premier est en cours attend, puis confirme sans redébiter', async () => {
    const slowApp = createApp(db, { allowLocalAdmin: true, paymentProcessingDelayMs: 200 });
    const product = await createProduct({ stock: 5 });
    const order = await createOrder(product.id, 1);
    const body = { paymentId: 'pay_overlap_01', operator: 'MPESA', phone: '0821112222' };

    const first = request(slowApp).post(`/api/orders/${order.id}/pay`).send(body).then((r) => r);
    await wait(50);
    const second = await request(slowApp).post(`/api/orders/${order.id}/pay`).send(body);
    const outcomes = [(await first).body.outcome, second.body.outcome].sort();
    expect(outcomes).toEqual(['ALREADY_PROCESSED', 'PAID']);
    expect(await stockOf(product.id)).toBe(4);
    expect(await paymentCount()).toBe(1);
  });
});

describe('Robustesse HTTP', () => {
  it('renvoie une erreur claire pour un JSON mal formé et une route inconnue', async () => {
    const bad = await request(app).post('/api/products').set('Content-Type', 'application/json').send('{"name":');
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    expect((await request(app).get('/nope')).status).toBe(404);
  });
});
