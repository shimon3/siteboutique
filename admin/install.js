// Makes the admin installable on Android and shows "התקנה" when the browser offers it.
(function(){
  if ('serviceWorker' in navigator) navigator.serviceWorker.register(location.pathname.indexOf('/admin') === 0 ? '/admin/sw.js' : '/gestion/sw.js').catch(function(){});
  var button = document.getElementById('install'), offer = null;
  window.addEventListener('beforeinstallprompt', function(e){ e.preventDefault(); offer = e; button.hidden = false; });
  window.addEventListener('appinstalled', function(){ button.hidden = true; });
  button.addEventListener('click', function(){ if (offer) { offer.prompt(); offer = null; button.hidden = true; } });
})();
