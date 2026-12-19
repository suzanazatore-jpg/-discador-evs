import twilio from 'twilio';
import { isPapoRequest, papoVoiceConfigured } from '@/lib/papo-reto-auth';
import { papoLead, phoneE164, unavailablePapoPhones } from '@/lib/papo-reto-leads';


// O token precisa ser criado em cada requisição. Se esta rota for
// pré-renderizada pela Next/Vercel, o token congela no build e expira.
export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const runtime = 'nodejs';

// Gera o token que autoriza o navegador da vendedora a ligar.
export async function GET(request) {
  const headers = { 'Cache-Control': 'no-store' };
  let identity = 'vendedora';
  let ttl = 3600;
  let lead;
  if (request.headers.has('authorization')) {
    if (!(await isPapoRequest(request))) return Response.json({ error: 'Acesso não autorizado.' }, { status: 401, headers });
    if (!papoVoiceConfigured()) return Response.json({ error: 'Telefonia compartilhada indisponível.' }, { status: 503, headers });
    const params = new URL(request.url).searchParams;
    const mode = params.get('mode');
    const phone = phoneE164(params.get('phone'));
    const event = params.get('event') || '';
    try {
      if (mode === 'queue') return Response.json({ phones: await unavailablePapoPhones() }, { headers });
      if (!phone || (mode !== 'inspect' && (mode !== 'prepare' || !/^[a-f0-9-]{36}$/i.test(event)))) {
        return Response.json({ error: 'Solicitação inválida.' }, { status: 400, headers });
      }
      const source = params.get('source') === 'manual' ? 'manual' : 'queue';
      // Apenas a ponte autenticada do Papo Reto informa a validação local.
      // O servidor de voz ainda exige evento reservado e revalida o telefone.
      const local = source === 'manual' && mode === 'prepare' &&
        params.get('policy') === 'crm-v1';
      lead = local ? { state: 'service' } : await papoLead(phone, params.get('lead'), source);
      if (mode === 'inspect' || ['blocked', 'ambiguous'].includes(lead.state)) return Response.json({ lead }, { headers });
    } catch {
      return Response.json({ error: 'Não foi possível verificar a Base_Geral.' }, { status: 503, headers });
    }
    identity = 'papo-' + event;
    ttl = 120;
  }

  try {
    const required = [
      'TWILIO_ACCOUNT_SID',
      'TWILIO_API_KEY_SID',
      'TWILIO_API_KEY_SECRET',
      'TWILIO_TWIML_APP_SID',
    ];
    const missing = required.filter((name) => !process.env[name]);

    if (missing.length) {
      console.error('Variáveis Twilio ausentes:', missing.join(', '));
      return Response.json(
        { error: 'A configuração do Twilio está incompleta.' },
        { status: 500, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const AccessToken = twilio.jwt.AccessToken;
    const VoiceGrant = AccessToken.VoiceGrant;


    const token = new AccessToken(
      process.env.TWILIO_ACCOUNT_SID,
      process.env.TWILIO_API_KEY_SID,
      process.env.TWILIO_API_KEY_SECRET,
      { identity, ttl }
    );

    token.addGrant(
      new VoiceGrant({
        outgoingApplicationSid: process.env.TWILIO_TWIML_APP_SID,
        incomingAllow: false,
      })
    );

    return Response.json(
      { token: token.toJwt(), identity, ...(lead ? { lead } : {}) },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Erro ao gerar token Twilio:', error);
    return Response.json(
      { error: 'Não foi possível gerar o token do Twilio.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
