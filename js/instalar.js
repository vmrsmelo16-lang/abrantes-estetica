// "Colocar no meu celular": instala o site da cliente como aplicativo.
import { $, html, pintar, recado } from './ui.js';

const ua = navigator.userAgent;
const ehApple = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const ehAndroid = /Android/.test(ua);
const dentroDeRede = /Instagram|FBAN|FBAV|FB_IAB|TikTok|BytedanceWebview/.test(ua); // navegador interno das redes não instala
export const instalado = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

let pedido = null; // o Android oferece a instalação por este evento

function passos() {
  if (dentroDeRede) return ['Toque nos três pontinhos no canto da tela.', `Escolha abrir no ${ehApple ? 'Safari' : 'navegador'}.`, 'No site, toque de novo em “Colocar no meu celular”.'];
  if (ehApple) return ['No Safari, toque em Compartilhar, o quadrado com a seta para cima.', 'Role e escolha “Adicionar à Tela de Início”.', 'Toque em Adicionar. O ícone rosa da flor aparece na sua tela.'];
  return ['Toque nos três pontinhos no canto do navegador.', 'Escolha “Instalar aplicativo” ou “Adicionar à tela inicial”.', 'Confirme. O ícone rosa da flor aparece na sua tela.'];
}

export function prepararInstalacao() {
  const secao = $('#aplicativo');
  if (instalado) return;
  secao.hidden = !(ehApple || ehAndroid);

  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    pedido = e;
    secao.hidden = false;
  });
  addEventListener('appinstalled', () => {
    pedido = null;
    secao.hidden = true;
    recado('Pronto! O ícone da Abrantes está no seu celular.');
  });
  $('#instalar').addEventListener('click', async () => {
    if (pedido) {
      const p = pedido;
      pedido = null; // cada pedido só pode ser mostrado uma vez
      await p.prompt();
      return;
    }
    pintar($('#passos-instalar'), passos().map((t) => html`<li>${t}</li>`));
    $('#janela-instalar').showModal();
  });
}
