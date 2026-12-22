// Recebe os avisos do portal mesmo com ele fechado. Não guarda páginas nem dados.

self.addEventListener('push', (evento) => {
  let a = {};
  try { a = evento.data.json(); } catch { /* mostra o texto padrão */ }
  evento.waitUntil((async () => {
    await self.registration.showNotification(a.titulo || 'Abrantes Estética', {
      body: a.corpo || 'Abra a agenda para ver.',
      icon: 'assets/icone-gestora-192.png',
      badge: 'assets/icone-aviso.png',
      tag: a.tag,
      lang: 'pt-BR',
      data: { dia: a.dia || '' },
    });
    // Se a agenda estiver aberta, ela se atualiza sozinha.
    for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) {
      c.postMessage({ tipo: 'reserva', dia: a.dia || '' });
    }
  })());
});

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  const dia = evento.notification.data?.dia || '';
  const agenda = new URL('painel.html', self.registration.scope).href;
  evento.waitUntil((async () => {
    const abertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const aberta = abertas.find((c) => c.url.split('#')[0] === agenda);
    if (aberta) {
      aberta.postMessage({ tipo: 'abrir', dia });
      return aberta.focus();
    }
    return self.clients.openWindow(dia ? `${agenda}#dia-${dia}` : agenda);
  })());
});
