import { listarLeadsBaseGeral } from './base-geral.js';

export function phoneE164(value) {
  const digits = String(value || '').replace(/\D/g, '');
  const national = /^55\d{10,11}$/.test(digits) ? digits.slice(2) : digits;
  if (/^[1-9]\d[89]\d{7}$/.test(national)) {
    return "+55" + national.slice(0, 2) + "9" + national.slice(2);
  }
  return /^[1-9]\d(?:[2-5]\d{7}|9\d{8})$/.test(national) ? "+55" + national : "";
}

const key = (value) => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '_');

function blocked(row) {
  const labels = key([row.etiqueta, row.tags_pabbly, row.status, row.produto, row.motivo_bloqueio].filter(Boolean).join(' '));
  return key(row.pode_ligar).replace(/_+$/, '') !== 'sim'
    || row.data_agendamento || row.data_compra || row.produto || Number(row.tentativas) >= 3
    || /nao_ligar|nao_deseja_contato|pediu_sair|saiu_sele_meet|agend|reuniao|vendido|descartado|limite_de_tentativas/.test(labels);
}

function canCallScheduledContact(row) {
  const scheduling = /(?:^|_)(?:agendou|agendad[oa]|agendamento|reuniao)(?:_|$)/;
  const reason = key(row.motivo_bloqueio).replace(/^_+|_+$/g, '');
  const labels = key([row.etiqueta, row.tags_pabbly, row.status, row.motivo_bloqueio].filter(Boolean).join(' '));
  const otherBlock = /nao_ligar|nao_deseja_contato|nao_quer_contato|nao_autoriz|sem_consentimento|pediu_sair|saiu_sele_meet|opt_out|descadastrad|retirado_da_fila|numero_errado|telefone_errado|vendido|comprou|pagamento_aprovado|venda_aprovada|mentoria_impulso|descartado|limite_(?:de_)?tentativas/;
  return Boolean((row.data_agendamento || scheduling.test(labels)) &&
    !otherBlock.test(labels) && (!reason || scheduling.test(reason)) &&
    !row.data_compra && !row.produto && Number(row.tentativas || 0) < 3);
}

export async function papoLead(phone, leadId, source = 'queue') {
  const leads = (await listarLeadsBaseGeral()).filter((row) => phoneE164(row.telefone) === phone);
  const match = leadId ? leads.filter((row) => row.id_lead === leadId) : leads;
  if (!leads.length) return { state: 'missing' };
  if (match.length !== 1) return { state: 'ambiguous' };
  const row = match[0];
  if (blocked(row)) {
    return { state: source === 'manual' && canCallScheduledContact(row) ? 'scheduled' : 'blocked' };
  }
  return {
    state: 'matched', id: row.id, idLead: row.id_lead, row: row.sheet_row,
    phone: row.telefone, attempts: Number(row.tentativas || 0),
  };
}

export async function unavailablePapoPhones() {
  const groups = new Map();
  for (const row of await listarLeadsBaseGeral()) {
    const phone = phoneE164(row.telefone);
    if (!phone) continue;
    const current = groups.get(phone);
    groups.set(phone, Boolean(current !== undefined || blocked(row) || row.data_ultimo_contato || row.resultado));
  }
  return [...groups].filter(([, excluded]) => excluded).map(([phone]) => phone);
}
