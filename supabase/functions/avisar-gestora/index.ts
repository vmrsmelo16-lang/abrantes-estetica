// Envia ao celular da gestora o aviso de uma reserva nova (Web Push).
// Quem chama é o banco, com o número secreto de um aviso da fila; cada número vale uma vez.
// Sem bibliotecas externas: a criptografia segue as RFCs 8291 e 8292 com o Web Crypto.

const URL_PROJETO = Deno.env.get("SUPABASE_URL")!;
const CHAVE_SERVIDOR = lerChaveServidor();

function lerChaveServidor(): string {
  try {
    const nova = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
    if (nova) return nova;
  } catch { /* usa a chave antiga */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
}

type Dispositivo = { endpoint: string; p256dh: string; auth: string };
type Retirada = {
  aviso: Record<string, string>;
  chave_publica: string | null;
  chave_privada: string | null;
  dispositivos: Dispositivo[];
} | null;

async function banco<T>(funcao: string, parametros: unknown): Promise<T> {
  const r = await fetch(`${URL_PROJETO}/rest/v1/rpc/${funcao}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: CHAVE_SERVIDOR,
      // A chave antiga é um JWT e também precisa ir aqui; a nova (sb_secret_) não.
      ...(CHAVE_SERVIDOR.startsWith("sb_") ? {} : { Authorization: `Bearer ${CHAVE_SERVIDOR}` }),
    },
    body: JSON.stringify(parametros),
  });
  if (!r.ok) throw new Error(`${funcao} respondeu ${r.status}`);
  const texto = await r.text();
  return (texto ? JSON.parse(texto) : null) as T;
}

/* ---------- criptografia ---------- */

const codificar = (t: string) => new TextEncoder().encode(t);
const paraB64 = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const deB64 = (t: string) =>
  Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const juntar = (...partes: Uint8Array[]) => {
  const tudo = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of partes) { tudo.set(p, i); i += p.length; }
  return tudo;
};
const P256 = (nome: "ECDH" | "ECDSA") => ({ name: nome, namedCurve: "P-256" });

async function derivar(sal: Uint8Array, segredo: Uint8Array, info: Uint8Array, bytes: number) {
  const chave = await crypto.subtle.importKey("raw", segredo as BufferSource, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: sal as BufferSource, info: info as BufferSource }, chave, bytes * 8));
}

// RFC 8291: só o aparelho que se inscreveu consegue ler o conteúdo.
export async function cifrar(texto: string, d: Dispositivo) {
  const doAparelho = deB64(d.p256dh);
  const par = await crypto.subtle.generateKey(P256("ECDH"), true, ["deriveBits"]) as CryptoKeyPair;
  const minha = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const outra = await crypto.subtle.importKey("raw", doAparelho, P256("ECDH"), false, []);
  const comum = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: outra }, par.privateKey, 256));
  const material = await derivar(deB64(d.auth), comum, juntar(codificar("WebPush: info\0"), doAparelho, minha), 32);
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const chave = await derivar(sal, material, codificar("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await derivar(sal, material, codificar("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", chave as BufferSource, "AES-GCM", false, ["encrypt"]);
  const corpo = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce as BufferSource }, aes, juntar(codificar(texto), new Uint8Array([2])) as BufferSource));
  return juntar(sal, new Uint8Array([0, 0, 16, 0, minha.length]), minha, corpo); // registro de 4096 bytes
}

// RFC 8292: identifica este site para o serviço de notificações.
async function assinar(endpoint: string, publica: string, privada: string) {
  const chave = await crypto.subtle.importKey("jwk", JSON.parse(privada), P256("ECDSA"), false, ["sign"]);
  const parte = (o: unknown) => paraB64(codificar(JSON.stringify(o)));
  const corpo = `${parte({ typ: "JWT", alg: "ES256" })}.${parte({
    aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: URL_PROJETO,
  })}`;
  const assinatura = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, chave, codificar(corpo));
  return `vapid t=${corpo}.${paraB64(new Uint8Array(assinatura))}, k=${publica}`;
}

async function criarChaves() {
  const par = await crypto.subtle.generateKey(P256("ECDSA"), true, ["sign", "verify"]) as CryptoKeyPair;
  const publica = paraB64(new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey)));
  const { kty, crv, x, y, d } = await crypto.subtle.exportKey("jwk", par.privateKey);
  await banco("aviso_guardar_chaves", { p_publica: publica, p_privada: JSON.stringify({ kty, crv, x, y, d }) });
}

/* ---------- envio ---------- */

async function enviar(d: Dispositivo, texto: string, publica: string, privada: string) {
  const r = await fetch(d.endpoint, {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
    headers: {
      Authorization: await assinar(d.endpoint, publica, privada),
      "Content-Type": "application/octet-stream",
      "Content-Encoding": "aes128gcm",
      TTL: "86400", // celular desligado: o aviso espera até um dia
      Urgency: "high",
    },
    body: await cifrar(texto, d) as BodyInit,
  });
  await r.body?.cancel();
  if (r.status === 404 || r.status === 410) { // o aparelho não recebe mais
    await banco("aviso_remover_dispositivo", { p_endpoint: d.endpoint });
  } else if (!r.ok) {
    throw new Error(`${new URL(d.endpoint).host} respondeu ${r.status}`);
  }
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

Deno.serve(async (pedido) => {
  if (pedido.method !== "POST") return new Response(null, { status: 405 });
  const dados = await pedido.json().catch(() => null);
  try {
    if (dados?.preparar === true) {
      await criarChaves();
    } else if (typeof dados?.aviso === "string" && UUID.test(dados.aviso)) {
      const r = await banco<Retirada>("aviso_retirar", { p_id: dados.aviso });
      if (r?.chave_publica && r.chave_privada) {
        const texto = JSON.stringify(r.aviso);
        const envios = await Promise.allSettled(
          r.dispositivos.map((d) => enviar(d, texto, r.chave_publica!, r.chave_privada!)));
        for (const e of envios) if (e.status === "rejected") console.error("Aviso não entregue:", String(e.reason));
      }
    } else {
      return new Response(null, { status: 400 });
    }
    return new Response(null, { status: 204 }); // não conta nada sobre a fila a quem chama
  } catch (e) {
    console.error("Falha ao avisar:", String(e));
    return new Response(null, { status: 500 });
  }
});
