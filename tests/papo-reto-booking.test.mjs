import assert from 'node:assert/strict';
import { test } from 'node:test';
import { papoLead, unavailablePapoPhones } from '../lib/papo-reto-leads.js';

const phone = '+5511999990000';
const booked = {
  id: 'booked-lead',
  id_lead: 'booked-lead',
  telefone: phone,
  etiqueta: 'Isca_gratis_ebook',
  status: 'Agendou',
  tags_pabbly: 'nao_ligar',
  pode_ligar: 'NÃO',
  motivo_bloqueio: 'Agendou mentoria',
  resultado: 'Agendou reunião',
  proxima_acao: 'Aguardar reunião',
  data_agendamento: '01/12/26',
  tentativas: 0,
};

test('booking tags only block the commercial dialer queue', async (t) => {
  const savedEndpoint = process.env.BASE_GERAL_APPS_SCRIPT_URL;
  process.env.BASE_GERAL_APPS_SCRIPT_URL = 'https://example.test/base';
  t.after(() => {
    if (savedEndpoint === undefined) delete process.env.BASE_GERAL_APPS_SCRIPT_URL;
    else process.env.BASE_GERAL_APPS_SCRIPT_URL = savedEndpoint;
  });

  let rows = [booked];
  t.mock.method(globalThis, 'fetch', async () => Response.json({ leads: rows }));

  assert.deepEqual(await papoLead(phone, booked.id, 'manual'), { state: 'scheduled' });
  assert.deepEqual(await papoLead(phone, booked.id, 'queue'), { state: 'blocked' });
  assert.deepEqual(await unavailablePapoPhones(), [phone]);

  const blocks = [
    { tags_pabbly: 'nao_ligar, nao_deseja_contato' },
    { etiqueta: 'nao_ligar' },
    { motivo_bloqueio: 'Etiqueta nao_ligar' },
    { status: 'Descartado' },
    { resultado: 'Número errado' },
    { proxima_acao: 'Sem ação' },
    { data_agendamento: '' },
    { tentativas: 3 },
  ];
  for (const overrides of blocks) {
    rows = [{ ...booked, ...overrides }];
    assert.deepEqual(await papoLead(phone, booked.id, 'manual'), { state: 'blocked' },
      JSON.stringify(overrides));
  }

  rows = [{ ...booked, tags_pabbly: 'agendou_mentoria_meet' }];
  assert.deepEqual(await papoLead(phone, booked.id, 'manual'), { state: 'scheduled' });
  rows.push({ ...booked, id_lead: 'duplicate-lead' });
  assert.deepEqual(await papoLead(phone, '', 'manual'), { state: 'ambiguous' });
});
