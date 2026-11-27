const byId = (id) => document.getElementById(id);
const form = byId('order-filters');
const number = new Intl.NumberFormat('fr-CD');
const date = new Intl.DateTimeFormat('fr-CD', { dateStyle: 'short', timeStyle: 'medium' });
const outcomes = {
  PAID: 'Paiement enregistré',
  ALREADY_PROCESSED: 'Réessai reconnu · aucun nouveau débit',
  REJECTED: 'Tentative refusée',
  ERROR: 'Erreur de traitement',
};
const errors = {
  ORDER_ALREADY_PAID: 'Cette commande est déjà payée.',
  PAYMENT_ID_ALREADY_USED: 'Cette référence a déjà servi pour une autre commande.',
  PAYMENT_DECLINED: 'L’opérateur a refusé le paiement.',
  INSUFFICIENT_STOCK: 'Le stock ne permet plus de payer cette commande.',
};
let page = 1;
let selected;
let filters = new URLSearchParams();
let snapshot = '';
let detailSnapshot = '';
let listRequest = 0;
let detailRequest = 0;

async function get(path) {
  const response = await fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (response.status === 401) window.location.assign('/connexion?suivant=commandes');
  if (!response.ok) throw new Error('Données indisponibles');
  return response.json();
}

function element(tag, value, className) {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}

function amount(value) {
  return number.format(value) + ' FC';
}

function statusLabel(status) {
  return status === 'PAID' ? 'Payée' : 'En attente';
}

function countLabel(value, singular, plural) {
  return number.format(value) + ' ' + (value < 2 ? singular : plural);
}

function showOrders(result) {
  const state = JSON.stringify(result.orders);
  if (state !== snapshot) {
    snapshot = state;
    byId('order-list').replaceChildren(...result.orders.map((order) => {
      const row = element('li', '', 'order-item');
      const heading = element('div', '', 'order-item-heading');
      const status = element('span', statusLabel(order.status), 'order-badge');
      status.dataset.status = order.status;
      heading.append(element('strong', order.productName), status);

      const identifiers = element('p', order.id, 'order-reference');
      const summary = element('p', [
        date.format(new Date(order.createdAt)), amount(order.total),
        countLabel(order.attempts, 'requête journalisée', 'requêtes journalisées'),
        countLabel(order.recordedPayments, 'paiement enregistré', 'paiements enregistrés'),
        ...(order.replays ? [countLabel(order.replays, 'réessai reconnu', 'réessais reconnus')] : []),
        ...(order.rejectedAttempts ? [number.format(order.rejectedAttempts) + ' refus'] : []),
      ].join(' · '), 'order-note');
      const button = element('button', 'Voir le détail');
      button.type = 'button';
      button.setAttribute('aria-label', 'Voir le détail de ' + order.productName + ', ' + order.id);
      button.addEventListener('click', () => {
        selected = order.id;
        void loadDetail(true);
      });
      row.append(heading, identifiers, summary, button);
      return row;
    }));
  }
  byId('orders-status').hidden = result.orders.length > 0;
  byId('orders-status').textContent = 'Aucune commande pour cette recherche.';
  byId('page-number').textContent = 'Page ' + result.page;
  byId('previous-page').disabled = page <= 1;
  byId('next-page').disabled = !result.hasNext;
}

async function loadOrders() {
  const request = ++listRequest;
  const query = new URLSearchParams(filters);
  query.set('page', String(page));
  try {
    const result = await get('/api/admin/orders?' + query);
    if (request === listRequest) showOrders(result);
  } catch {
    if (request !== listRequest) return;
    byId('orders-status').hidden = false;
    byId('orders-status').textContent = 'Impossible d’actualiser les commandes.';
  }
}

async function loadDetail(moveFocus = false) {
  if (!selected) return;
  const reference = selected;
  const request = ++detailRequest;
  const section = byId('order-detail');
  section.hidden = false;
  if (moveFocus) {
    detailSnapshot = '';
    byId('detail-reference').textContent = reference;
    byId('order-summary').replaceChildren();
    byId('attempt-list').replaceChildren();
    byId('detail-status').textContent = 'Chargement du détail…';
    byId('detail-heading').focus();
    section.scrollIntoView({ block: 'nearest' });
  }
  try {
    const { order, attempts } = await get('/api/admin/orders/' + encodeURIComponent(reference));
    if (request !== detailRequest) return;
    byId('detail-status').textContent = '';
    const state = JSON.stringify({ order, attempts });
    if (state === detailSnapshot) return;
    detailSnapshot = state;
    byId('detail-reference').textContent = order.id;
    byId('order-summary').replaceChildren(...[
      ['Produit', order.productName],
      ['Statut', statusLabel(order.status)],
      ['Quantité', number.format(order.quantity)],
      ['Total', amount(order.total)],
      ['Paiements enregistrés', order.paymentId ? '1' : '0'],
      ['Unités décomptées', order.paymentId ? number.format(order.quantity) : '0'],
      ['Référence de paiement', order.paymentId ?? '—'],
      ['Payée le', order.paidAt ? date.format(new Date(order.paidAt)) : '—'],
    ].map(([label, value]) => {
      const entry = element('div', '');
      entry.append(element('dt', label), element('dd', value));
      return entry;
    }));

    byId('attempt-list').replaceChildren(...attempts.map((attempt) => {
      const row = element('li', '', 'attempt-item');
      row.append(element('strong', outcomes[attempt.outcome] ?? 'Requête reçue · résultat en attente'));
      row.append(element('p', date.format(new Date(attempt.receivedAt)) + ' · ' + attempt.paymentId, 'order-reference'));
      if (attempt.connectionClosedAt) {
        row.append(element('p', 'Connexion fermée avant la fin de la réponse', 'order-note'));
      }
      if (attempt.errorCode) row.append(element('p', errors[attempt.errorCode] ?? attempt.errorCode, 'order-note'));
      return row;
    }));
    if (attempts.length === 0) {
      byId('attempt-list').append(element('li', 'Aucune tentative journalisée. Les commandes anciennes peuvent n’avoir aucun historique de requêtes.', 'order-note'));
    }
  } catch {
    if (request === detailRequest) byId('detail-status').textContent = 'Impossible d’actualiser cette commande.';
  }
}

function refresh() {
  void loadOrders();
  void loadDetail();
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  filters = new URLSearchParams([...new FormData(form)].filter(([, value]) => value));
  page = 1;
  refresh();
});
byId('reload-orders').addEventListener('click', refresh);
byId('previous-page').addEventListener('click', () => { page--; refresh(); });
byId('next-page').addEventListener('click', () => { page++; refresh(); });
void get('/api/admin/session').then(({ requiresToken }) => {
  byId('orders-logout').hidden = !requiresToken;
}).catch(() => {});
refresh();
setInterval(() => { if (!document.hidden) refresh(); }, 5000);
