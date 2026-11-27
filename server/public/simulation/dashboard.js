const byId = (id) => document.getElementById(id);
const connection = byId('connection');
const refresh = byId('refresh');
const filter = byId('filter');
const number = new Intl.NumberFormat('fr-CD');
const date = new Intl.DateTimeFormat('fr-CD', { dateStyle: 'short', timeStyle: 'medium' });
const metricIds = ['pendingOrders', 'payments', 'lostResponses', 'replays'];
const errors = {
  ORDER_ALREADY_PAID: 'Commande déjà payée',
  PAYMENT_ID_ALREADY_USED: 'Identifiant de paiement déjà utilisé',
  INSUFFICIENT_STOCK: 'Stock insuffisant',
  ORDER_NOT_FOUND: 'Commande introuvable',
};
const outcomes = {
  ORDER_CREATED: ['Commande en attente', 'neutral'],
  PAID: ['Paiement enregistré', 'ok'],
  ALREADY_PROCESSED: ['Paiement déjà traité', 'ok'],
  REJECTED: ['Paiement refusé', 'error'],
};

let state;
let refreshing = false;

function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function showConnection(status, message) {
  if (connection.textContent === message) return;
  connection.dataset.state = status;
  connection.textContent = message;
}

function eventRow(event) {
  const [label, tone] = outcomes[event.outcome];
  const title = element('span', event.responseLost ? label + ' · Réponse coupée' : label, 'event-title');
  title.dataset.tone = event.responseLost ? 'warning' : tone;
  const timestamp = element('time', date.format(new Date(event.createdAt)));
  timestamp.dateTime = event.createdAt;
  const heading = element('div', '', 'event-heading');
  heading.append(title, timestamp);

  const details = [];
  if (event.productName) details.push(event.productName);
  if (event.total !== null) details.push(number.format(event.total) + ' FC');
  if (event.outcome === 'ORDER_CREATED') {
    details.push('Quantité commandée ' + number.format(event.quantity));
  } else if (event.unitsDebited > 0) {
    details.push('Stock décompté de ' + number.format(event.unitsDebited));
  } else {
    details.push('Aucun décompte de stock');
  }
  if (event.errorCode) details.push(errors[event.errorCode] ?? event.errorCode);

  const ids = element('div', '', 'event-ids');
  const orderId = element('span', 'Commande ');
  orderId.append(element('code', event.orderId));
  ids.append(orderId);
  if (event.paymentId) {
    const paymentId = element('span', 'Paiement ');
    paymentId.append(element('code', event.paymentId));
    ids.append(paymentId);
  }

  const row = element('li', '');
  row.append(heading, element('p', details.join(' · '), 'event-details'), ids);
  return row;
}

function renderEvents() {
  if (!state) return;
  const selection = filter.value;
  const visible = state.events.filter((event) =>
    selection === 'all' || (selection === 'responseLost' ? event.responseLost : event.outcome === selection),
  );
  byId('events').replaceChildren(...visible.map(eventRow));
  const empty = byId('empty-events');
  empty.hidden = visible.length > 0;
  empty.textContent = state.events.length
    ? 'Aucun événement ne correspond à ce filtre.'
    : 'Passez une commande dans l’app pour démarrer le suivi.';
}

function renderStock() {
  const rows = state.products.map((product) => {
    const quantity = element('strong', number.format(product.stock), product.stock === 0 ? 'out-of-stock' : '');
    const row = element('li', '');
    row.append(element('span', product.name), quantity);
    return row;
  });
  byId('stock').replaceChildren(...rows);
  const empty = byId('empty-stock');
  empty.hidden = rows.length > 0;
  empty.textContent = 'Aucun produit dans le catalogue.';
}

async function refreshState() {
  if (refreshing) return;
  refreshing = true;
  refresh.disabled = true;
  try {
    const response = await fetch('/simulation/state', { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('Simulation indisponible');
    const current = await response.json();
    if (JSON.stringify(current) !== JSON.stringify(state)) {
      state = current;
      for (const id of metricIds) byId(id).textContent = number.format(state.totals[id]);
      renderEvents();
      renderStock();
    }
    showConnection('ok', 'Suivi en direct');
  } catch {
    showConnection('error', state ? 'Serveur injoignable · données précédentes' : 'Serveur injoignable');
    if (!state) {
      byId('empty-events').textContent = 'Journal indisponible.';
      byId('empty-stock').textContent = 'Stock indisponible.';
    }
  } finally {
    refreshing = false;
    refresh.disabled = false;
  }
}

refresh.addEventListener('click', refreshState);
filter.addEventListener('change', renderEvents);
setInterval(refreshState, 2500);
void refreshState();
