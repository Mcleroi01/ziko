async function json(path) {
  const response = await fetch(path, { signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error('Réponse indisponible');
  return response.json();
}

const health = document.getElementById('health');
void json('/api/health').then(({ status }) => {
  if (status !== 'ok') throw new Error('État inattendu');
  health.textContent = 'API et PostgreSQL opérationnels';
  health.dataset.state = 'ok';
}).catch(() => {
  health.textContent = 'Connexion à l’API ou à PostgreSQL indisponible';
  health.dataset.state = 'error';
});

void json('/api').then(({ simulation }) => {
  if (simulation === '/simulation') document.getElementById('simulation').hidden = false;
}).catch(() => {});
