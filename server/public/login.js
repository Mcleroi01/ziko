// Affiche l'erreur renvoyée par le serveur après un code incorrect (/connexion?erreur=1).
if (new URLSearchParams(window.location.search).has('erreur')) {
  document.getElementById('error').hidden = false;
  document.getElementById('code').focus();
}

// Empêche le double envoi du formulaire.
document.querySelector('form').addEventListener('submit', (event) => {
  const button = event.target.querySelector('button[type="submit"]');
  button.disabled = true;
  button.textContent = 'Connexion…';
});
