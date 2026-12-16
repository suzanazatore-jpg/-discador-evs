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

function manualContactState(row) {
  const scheduling = /(?:^|_)(?:agendou|agendad[oa]|agendamento|reuniao)(?:_|$)/;
  const purchase = /^(?:(?:cliente_)?(?:ja_)?comprou(?:_mentoria)?|vendido|pagamento_aprovado|venda_aprovada)$/;
  const reason = key(row.motivo_bloqueio).replace(/^_+|_+$/g, '');
  const status = key(row.status);
  const outcome = key(row.resultado);
  const labels = key([row.etiqueta, row.tags_pabbly, row.status, row.resultado, row.motivo_bloqueio].filter(Boolean).join(' '));
  const otherBlock = /nao_deseja_contato|nao_quer_contato|nao_autoriz|sem_consentimento|pediu_sair|saiu_sele_meet|opt_out|descadastrad|retirado_da_fila|numero_errado|telefone_errado|sem_interesse|descartado|limite_(?:de_)?tentativas/;
  // The purchase workflow writes this combination, including the queue-only nao_ligar tag.
  const purchaseWorkflow = reason === 'comprou_mentoria' && status === 'vendido' &&
    outcome === 'vendido' && Boolean(row.data_compra) && !/nao_ligar/.test(key(row.etiqueta));
  // Pabbly uses nao_ligar to remove confirmed bookings from the commercial queue.
  const bookingWorkflow = reason === 'agendou_mentoria' && status === 'agendou' &&
    outcome === 'agendou_reuniao' && key(row.proxima_acao) === 'aguardar_reuniao' &&
    Boolean(row.data_agendamento) && !/nao_ligar/.test(key(row.etiqueta));
  const doNotCall = /nao_ligar/.test(labels) && !purchaseWorkflow && !bookingWorkflow;
  if (otherBlock.test(labels) || doNotCall || !(Number(row.tentativas || 0) < 3)) return 'blocked';

  const booked = row.data_agendamento || scheduling.test(labels);
  if (row.data_compra || purchase.test(status) || purchase.test(outcome) || purchase.test(reason)) {
    return !reason || purchase.test(reason) || (booked && scheduling.test(reason)) ? 'service' : 'blocked';
  }
  if (booked && (!reason || scheduling.test(reason)) && !row.produto) return 'scheduled';
  return 'blocked';
}

export async function papoLead(phone, leadId, source = 'queue') {
  const leads = (await listarLeadsBaseGeral()).filter((row) => phoneE164(row.telefone) === phone);
  const match = leadId ? leads.filter((row) => row.id_lead === leadId) : leads;
  if (!leads.length) return { state: 'missing' };
  if (match.length !== 1) return { state: 'ambiguous' };
  const row = match[0];
  if (blocked(row)) {
    return { state: source === 'manual' ? manualContactState(row) : 'blocked' };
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
