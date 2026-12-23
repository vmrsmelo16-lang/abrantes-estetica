// Único lugar das configurações públicas do site.
// Use somente a chave PUBLISHABLE (sb_publishable_...). Nunca coloque aqui
// chave secret, service_role, senha do banco ou token administrativo.
export const CONFIG = {
  SUPABASE_URL: 'https://iehjttkfytifxhuxdyzp.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_dHYYcAbDaeDm1Yfh90lJoA_r6HKUUKc',

  WHATSAPP: '',                   // país + DDD + número, só dígitos. ex.: 5531999999999
  ENDERECO: '',                   // ex.: Rua Tal, 100, sala 2, Bairro, Cidade/UF
  HORARIO: 'De segunda a sexta, e aos sábados até as 13h, com hora marcada.',
  INSTAGRAM: '',                  // opcional, sem @. ex.: abrantesestetica
};
