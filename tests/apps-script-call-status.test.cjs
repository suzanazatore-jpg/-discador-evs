const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = readFileSync(path.resolve(__dirname, '../apps-script/DiscadorEVS_BaseGeral_Endpoint.gs'), 'utf8');
const script = vm.createContext({});
vm.runInContext(source, script);

test('a dropped call stays eligible for another call and keeps its outcome', () => {
  assert.equal(script.discStatus_('caiu', false), 'Retornar');
  assert.equal(script.discTag_('caiu', false), 'discador_caiu');
  assert.equal(script.discResultadoLabel_('caiu'), 'caiu');
});

test('negative outcomes, attempt limits and confirmed appointments retain their statuses', () => {
  assert.equal(script.discStatus_('sem_interesse', false), 'Descartado');
  assert.equal(script.discStatus_('numero_errado', false), 'Descartado');
  assert.equal(script.discStatus_('nao_atendeu', true), 'Limite de tentativas');
  assert.equal(script.discStatus_('reuniao', false), 'Agendou');
});
