const byId = (id) => document.getElementById(id);
const editor = byId('editor');
const form = byId('product-form');
const search = byId('search');
const formatter = new Intl.NumberFormat('fr-CD');

let products = [];
let canManage = false;
let token = '';
let editing = null;
let saving = false;
let listRequest = 0;

async function request(path, { method = 'GET', body, accessToken = token } = {}) {
  const response = await fetch(path, {
    method,
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
    headers: {
      ...(accessToken && { Authorization: 'Bearer ' + accessToken }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  });
  if (response.status === 204) return;
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload === null) {
    const error = new Error(payload?.error?.message ?? 'Le serveur est indisponible. Réessayez dans un instant.');
    error.code = payload?.error?.code;
    error.details = payload?.error?.details;
    throw error;
  }
  return payload;
}

function notice(message, error = false) {
  const status = byId('notice');
  status.textContent = message;
  status.dataset.error = String(error);
  status.hidden = false;
}

function normalize(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

function cell(text, label) {
  const td = document.createElement('td');
  td.textContent = text;
  if (label) td.dataset.label = label;
  return td;
}

function action(label, name, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.setAttribute('aria-label', label + ' ' + name);
  button.addEventListener('click', onClick);
  return button;
}

function render() {
  const query = normalize(search.value);
  const visible = products.filter((product) => normalize(product.name).includes(query));
  byId('count').textContent = visible.length + (visible.length === 1 ? ' produit' : ' produits');
  byId('inventory').hidden = visible.length === 0;
  byId('empty').hidden = visible.length > 0;
  byId('empty').textContent = query ? 'Aucun produit ne correspond à cette recherche.' : 'Le catalogue est vide.';
  byId('rows').replaceChildren(...visible.map((product) => {
    const row = document.createElement('tr');
    const stock = cell(product.stock === 0 ? 'Rupture' : formatter.format(product.stock), 'Stock');
    if (product.stock === 0) stock.className = 'out-of-stock';
    const actions = cell('');
    if (canManage) {
      const controls = document.createElement('div');
      const remove = action('Retirer', product.name, () => removeProduct(product));
      remove.className = 'danger';
      controls.className = 'row-actions';
      controls.append(action('Modifier', product.name, () => openEditor(product)), remove);
      actions.append(controls);
    }
    row.append(cell(product.name), cell(formatter.format(product.price) + ' FC', 'Prix'), stock, actions);
    return row;
  }));
}

async function loadProducts() {
  const attempt = ++listRequest;
  byId('refresh').disabled = true;
  try {
    const latest = await request('/api/products', { accessToken: '' });
    if (attempt !== listRequest) return;
    products = latest;
    render();
  } catch {
    if (attempt !== listRequest) return;
    notice('Impossible d’actualiser le catalogue.', true);
    byId('empty').textContent = 'Impossible de charger les produits.';
  } finally {
    if (attempt === listRequest) byId('refresh').disabled = false;
  }
}

function setAccess(status) {
  canManage = status.canManage;
  byId('add').disabled = !canManage;
  byId('access').hidden = canManage;
  byId('connect').hidden = !status.requiresToken;
  byId('access-message').textContent = status.requiresToken
    ? 'Connecte-toi pour gérer le catalogue.'
    : 'Catalogue en lecture seule. Configure ADMIN_TOKEN sur le serveur pour modifier les produits.';
  render();
}

function fillForm(product) {
  form.elements.namedItem('name').value = product?.name ?? '';
  form.elements.namedItem('price').value = product?.price ?? '';
  form.elements.namedItem('stock').value = product?.stock ?? '';
}

function openEditor(product) {
  if (!canManage) return;
  editing = product ?? null;
  byId('editor-title').textContent = editing ? 'Modifier le produit' : 'Ajouter un produit';
  byId('editor-error').hidden = true;
  fillForm(editing);
  editor.showModal();
}

async function removeProduct(product) {
  if (!window.confirm('Retirer « ' + product.name + ' » du catalogue mobile ?')) return;
  try {
    await request('/api/products/' + encodeURIComponent(product.id), { method: 'DELETE' });
    notice('Produit retiré du catalogue.');
    void loadProducts();
  } catch (error) {
    notice(error.message, true);
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (saving) return;
  saving = true;
  byId('save').disabled = true;
  byId('cancel').disabled = true;
  byId('editor-error').hidden = true;
  const fields = new FormData(form);
  const body = {
    name: fields.get('name'),
    price: Number(fields.get('price')),
    stock: Number(fields.get('stock')),
    ...(editing && { version: editing.version }),
  };
  try {
    await request(editing ? '/api/products/' + encodeURIComponent(editing.id) : '/api/products', {
      method: editing ? 'PUT' : 'POST',
      body,
    });
    editor.close();
    notice(editing ? 'Produit modifié.' : 'Produit ajouté.');
    void loadProducts();
  } catch (error) {
    if (error.code === 'PRODUCT_CHANGED' && error.details?.product) {
      editing = error.details.product;
      fillForm(editing);
      void loadProducts();
    }
    byId('editor-error').textContent = error.message;
    byId('editor-error').hidden = false;
  } finally {
    saving = false;
    byId('save').disabled = false;
    byId('cancel').disabled = false;
  }
});

byId('connect').addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = byId('token');
  const submit = event.submitter;
  if (submit) submit.disabled = true;
  try {
    const candidate = input.value.trim();
    const session = await request('/api/admin/session', { accessToken: candidate });
    if (!session.canManage) {
      notice('Code d’accès incorrect.', true);
      input.focus();
      return;
    }
    token = candidate;
    input.value = '';
    setAccess(session);
    notice('Gestion du catalogue activée.');
    byId('add').focus();
  } catch {
    notice('Impossible de vérifier le code d’accès.', true);
  } finally {
    if (submit) submit.disabled = false;
  }
});

byId('add').addEventListener('click', () => openEditor());
byId('cancel').addEventListener('click', () => editor.close());
editor.addEventListener('cancel', (event) => { if (saving) event.preventDefault(); });
search.addEventListener('input', render);
byId('refresh').addEventListener('click', loadProducts);

void loadProducts();
void request('/api/admin/session').then(setAccess).catch(() => notice('Impossible de vérifier l’accès administrateur.', true));
void request('/api', { accessToken: '' }).then(({ simulation }) => {
  if (simulation === '/simulation') byId('simulation').hidden = false;
}).catch(() => {});
