import { listarLeadsBaseGeral } from './base-geral.js';
import { phoneE164 } from './papo-reto-leads.js';

export async function protectPhone(body) {
  const phone = phoneE164(body.telefone);
  const id = String(body.id_lead || body.lead_id || '').trim();
  if (!phone || !id) throw Error('Atualize a fila e confira o telefone antes de bloquear.');
  const url = new URL(process.env.PAPO_RETO_VOICE_URL);
  if (url.protocol !== 'https:' || !(process.env.PAPO_RETO_API_TOKEN?.length >= 32)) throw Error('Ponte de bloqueio indisponível.');
  // Confere a identidade na operação de bloqueio, nunca no clique de ligar.
  const rows = (await listarLeadsBaseGeral()).filter(row =>
    (!body.sheet_row || Number(body.sheet_row) === Number(row.sheet_row)) &&
    String(row.id_lead || row.id).trim() === id && phoneE164(row.telefone) === phone);
  if (rows.length !== 1) throw Error('Atualize a fila e confira o cadastro antes de bloquear.');
  const response = await fetch(url, {
    method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(6000),
    headers: { Authorization: 'Bearer ' + process.env.PAPO_RETO_API_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'legacy_deny', phone }),
  });
  if (!response.ok || (await response.json()).saved !== true) throw Error('Bloqueio não confirmado.');
}
