import { protectPhone } from '@/lib/papo-denial';
import { isPapoRequest } from '@/lib/papo-reto-auth';
import { getSupabaseAdmin } from '@/lib/supabase';
import {
  baseGeralMustBeAvailable,
  isBaseGeralConfigured,
  listarHistoricoBaseGeral,
  registrarLigacaoBaseGeral,
} from '@/lib/base-geral';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Retorna o histórico para a aba Histórico do painel.
export async function GET() {
  try {
    let baseGeralFallback = false;

    if (isBaseGeralConfigured()) {
      try {
        const ligacoes = await listarHistoricoBaseGeral();
        return Response.json(
          { ligacoes, source: 'Base_Geral' },
          { headers: { 'Cache-Control': 'no-store', 'X-Discador-Source': 'Base_Geral' } }
        );
      } catch (sheetsError) {
        if (baseGeralMustBeAvailable()) {
          return Response.json({ error: sheetsError.message || 'Base_Geral indisponível.' },
            { status: 503, headers: { 'Cache-Control': 'no-store' } });
        }
        baseGeralFallback = true;
        console.warn('Histórico da Base_Geral indisponível; lendo fallback Supabase:', sheetsError);
      }
    } else if (baseGeralMustBeAvailable()) {
      return Response.json(
        { error: 'BASE_GERAL_APPS_SCRIPT_URL não foi configurada.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data, error } = await supabaseAdmin
      .from('ligacoes')
      .select('*')
      .limit(500);

    if (error) throw new Error(error.message);

    return Response.json(
      {
        ligacoes: data || [],
        source: 'Supabase',
        ...(baseGeralFallback ? { fallback: 'Base_Geral' } : {}),
      },
      {
        headers: {
          'Cache-Control': 'no-store',
          'X-Discador-Source': 'Supabase',
          ...(baseGeralFallback ? { 'X-Discador-Fallback': 'Base_Geral' } : {}),
        },
      }
    );
  } catch (error) {
    console.error('Erro ao carregar histórico de ligações:', error);
    return Response.json(
      { error: 'Não foi possível carregar o histórico de ligações.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

// Registra o resultado de uma ligacao e atualiza o status do lead.
export async function POST(request) {
  try {
    const body = await request.json();
    const {
      event_id,
      lead_id,
      id_lead,
      sheet_row,
      nome,
      telefone,
      resultado,
      duracao_seg,
      nota,
      twilio_sid,
      proxima_acao,
      data_retorno,
      data_agendamento,
      tentativa,
    } = body;

    if (request.headers.has('authorization')) {
      const headers = { 'Cache-Control': 'no-store' };
      if (!(await isPapoRequest(request))) return Response.json({ error: 'Acesso não autorizado.' }, { status: 401, headers });
      if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(event_id || '')
        || !/^CA[a-f0-9]{32}$/i.test(twilio_sid || '')
        || !['reuniao', 'interessado', 'retornar', 'nao_atendeu', 'caixa', 'numero_errado', 'sem_interesse', 'caiu'].includes(resultado)
        || !isBaseGeralConfigured()) {
        return Response.json({ error: 'Resultado do Papo Reto inválido ou Base_Geral indisponível.' }, { status: 400, headers });
      }
    }

    if (!lead_id || !resultado) {
      return Response.json(
        { error: 'lead_id e resultado são obrigatórios.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (resultado === 'numero_errado' && !request.headers.has('authorization')) {
      try { await protectPhone(body); }
      catch { return Response.json({ error: 'Bloqueio não confirmado no Papo Reto. Atualize a fila e tente novamente.' }, { status: 503 }); }
    }
    if (isBaseGeralConfigured()) {
      try {
        const sheetsResult = await registrarLigacaoBaseGeral({
          event_id,
          lead_id,
          id_lead: id_lead || lead_id,
          sheet_row,
          nome,
          telefone,
          resultado,
          duracao_seg,
          nota,
          twilio_sid,
          proxima_acao,
          data_retorno,
          data_agendamento,
          tentativa,
        });

        const ligacao = sheetsResult.ligacao || sheetsResult.history || {
          id: sheetsResult.history_id || `${lead_id}-${Date.now()}`,
          lead_id,
          resultado,
          duracao_seg: duracao_seg || 0,
          nota: nota || '',
          created_at: new Date().toISOString(),
        };

        return Response.json(
          { ok: true, source: 'Base_Geral', ligacao, kabam: sheetsResult.kabam || null },
          { headers: { 'Cache-Control': 'no-store', 'X-Discador-Source': 'Base_Geral' } }
        );
      } catch (sheetsError) {
        console.error('Falha ao salvar o resultado na Base_Geral:', sheetsError);
        if (baseGeralMustBeAvailable()) {
          return Response.json(
            { error: sheetsError.message || 'Não foi possível atualizar a Base_Geral.' },
            { status: 502, headers: { 'Cache-Control': 'no-store' } }
          );
        }
      }
    } else if (baseGeralMustBeAvailable()) {
      return Response.json(
        { error: 'BASE_GERAL_APPS_SCRIPT_URL não foi configurada.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (event_id) {
      return Response.json({ error: 'O salvamento recuperável exige a Base_Geral configurada.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }

    const supabaseAdmin = getSupabaseAdmin();

    // 1) grava a ligacao no historico
    const { error: e1 } = await supabaseAdmin.from('ligacoes').insert({
      lead_id,
      resultado,
      duracao_seg: duracao_seg || 0,
      nota: nota || null,
      twilio_sid: twilio_sid || null,
    });
    if (e1) throw new Error(`Falha ao registrar a ligação: ${e1.message}`);

    // 2) traduz o resultado da ligacao no novo status do lead
    const mapa = {
      reuniao: 'reuniao',
      interessado: 'retornar',
      retornar: 'retornar',
      nao_atendeu: 'retornar',
      caixa: 'retornar',
      numero_errado: 'descartado',
      sem_interesse: 'descartado',
      caiu: 'novo',
    };
    const novoStatus = mapa[resultado] || 'contatado';

    const { error: e2 } = await supabaseAdmin
      .from('leads')
      .update({ status: novoStatus })
      .eq('id', lead_id);
    if (e2) throw new Error(`Falha ao atualizar o lead: ${e2.message}`);

    const kabam = nota
      ? {
          evento: 'discador.comentario',
          versao: 1,
          status: 'pendente',
          sincronizado: false,
          id_evento: twilio_sid || `${lead_id}-${Date.now()}`,
          id_lead: lead_id,
          comentario: nota,
          resultado,
          duracao_segundos: duracao_seg || 0,
          data_hora: new Date().toISOString(),
          proxima_acao: proxima_acao || '',
          data_retorno: data_retorno || '',
          data_agendamento: data_agendamento || '',
          tentativa: tentativa || 0,
          origem: 'Discador EVS',
          destino: 'Kabam / BotConversa',
        }
      : null;

    return Response.json(
      { ok: true, kabam },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Erro na rota /api/ligacoes:', error);
    return Response.json(
      { error: 'Não foi possível salvar o resultado da ligação.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
