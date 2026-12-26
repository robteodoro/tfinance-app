// =============================================================================
// Seção "Análise técnica" da página de uma ação: preço diário com médias
// móveis e bandas de Bollinger, e os osciladores IFR, estocástico e MACD.
//
// Os pregões vêm de dados/tecnico/<código>.json (~20 meses: máxima, mínima,
// fechamento, volume), baixado só quando a página da ação é aberta. Os
// cálculos ficam em calc/tecnico.js.
// =============================================================================

import { botaoExplica } from '../../componentes/explica.js';
import { cartao, graficoPorDatas, diaNumero } from '../../componentes/blocos.js';
import { analiseTecnica } from '../../calc/tecnico.js';
import { carregarDados } from '../../util/dados.js';
import { formatarMoeda, formatarNumero, formatarData, formatarDecimal } from '../../util/formatar.js';

const PERIODOS = [
  { chave: '3m', nome: '3 meses', pregoes: 63 },
  { chave: '6m', nome: '6 meses', pregoes: 126 },
  { chave: '1a', nome: '1 ano', pregoes: 252 },
];

const MEDIAS = [
  { chave: 'mm21', nome: 'Média de 21 dias', cor: 'var(--cor-5)' },
  { chave: 'mm50', nome: 'Média de 50 dias', cor: 'var(--cor-2)' },
  { chave: 'mm200', nome: 'Média de 200 dias', cor: 'var(--cor-3)' },
];

const OSCILADORES = [
  { chave: 'ifr', nome: 'IFR', explica: 'ifr' },
  { chave: 'estocastico', nome: 'Estocástico', explica: 'estocastico' },
  { chave: 'macd', nome: 'MACD', explica: 'macd' },
];

/** HTML da seção; o conteúdo é montado depois por montarAnaliseTecnica. */
export function secaoTecnica() {
  return `
    <h2>Análise técnica ${botaoExplica('analise-tecnica')}</h2>
    <p class="nota">Indicadores calculados com os preços de cada pregão. Descrevem o comportamento
      recente do preço (tendência, força, exageros) e são mais usados por quem negocia no curto
      prazo; para o longo prazo, servem como complemento aos fundamentos acima.</p>
    <div class="secao-tecnica"><p class="nota">Carregando os pregões…</p></div>`;
}

/** Baixa os pregões da ação e monta leitura, gráficos e controles. */
export async function montarAnaliseTecnica(espaco, codigo) {
  if (!espaco) return;
  const serie = await carregarDados(`tecnico/${codigo}`);
  if (!serie || !serie.fechamentos || serie.fechamentos.length < 60) {
    espaco.innerHTML = '<p class="aviso">Os pregões diários desta ação não estão disponíveis no momento.</p>';
    return;
  }
  const { indicadores, leitura } = analiseTecnica(serie);
  const estado = { periodo: '6m', medias: new Set(['mm50', 'mm200']), bollinger: false, oscilador: 'ifr' };

  espaco.innerHTML = `
    <p class="nota">Leitura do pregão de ${formatarData(serie.datas[serie.datas.length - 1])}:</p>
    <div class="grade-indicadores compacta">${cartoesDeLeitura(leitura, serie.datas)}</div>

    <div class="abas" role="tablist" data-grupo="periodo">
      ${PERIODOS.filter((p) => p.pregoes <= serie.fechamentos.length || p.chave === '3m').map((p) => `
        <button role="tab" data-valor="${p.chave}" aria-selected="${p.chave === estado.periodo}">${p.nome}</button>`).join('')}
    </div>
    <div class="opcoes-tecnicas">
      ${MEDIAS.map((m) => `
        <label><input type="checkbox" data-media="${m.chave}" ${estado.medias.has(m.chave) ? 'checked' : ''}>
          <span class="amostra" style="background:${m.cor}"></span>${m.nome}</label>`).join('')}
      <label><input type="checkbox" data-bollinger>
        <span class="amostra" style="background:var(--cor-4)"></span>Bandas de Bollinger</label>
      ${botaoExplica('media-movel')}
    </div>
    <div class="espaco-grafico grafico-preco"></div>

    <div class="abas" role="tablist" data-grupo="oscilador">
      ${OSCILADORES.map((o) => `
        <button role="tab" data-valor="${o.chave}" aria-selected="${o.chave === estado.oscilador}">${o.nome}</button>`).join('')}
    </div>
    <p class="nota explicacao-oscilador"></p>
    <div class="espaco-grafico grafico-oscilador"></div>
    <p class="nota">Sinais técnicos falham com frequência, principalmente isolados. Não são
      recomendação de compra ou venda.</p>`;

  const desenhar = () => {
    const pregoes = PERIODOS.find((p) => p.chave === estado.periodo).pregoes;
    const inicio = Math.max(0, serie.datas.length - pregoes);
    const corte = (lista) => lista.slice(inicio);
    const datas = corte(serie.datas);
    desenharPreco(espaco.querySelector('.grafico-preco'), datas, corte(serie.fechamentos), indicadores, estado, corte);
    desenharOscilador(espaco.querySelector('.grafico-oscilador'), espaco.querySelector('.explicacao-oscilador'),
      datas, indicadores, estado.oscilador, corte);
  };

  // Abas de período e de oscilador.
  espaco.querySelectorAll('.abas').forEach((grupo) => {
    grupo.addEventListener('click', (evento) => {
      const botao = evento.target.closest('button');
      if (!botao) return;
      grupo.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b === botao)));
      estado[grupo.dataset.grupo] = botao.dataset.valor;
      desenhar();
    });
  });
  espaco.querySelector('.opcoes-tecnicas').addEventListener('change', (evento) => {
    const caixa = evento.target;
    if (caixa.dataset.media) {
      if (caixa.checked) estado.medias.add(caixa.dataset.media);
      else estado.medias.delete(caixa.dataset.media);
    } else if ('bollinger' in caixa.dataset) {
      estado.bollinger = caixa.checked;
    }
    desenhar();
  });
  desenhar();
}

// ----------------------------------------------------------------------------
// Leitura de hoje
// ----------------------------------------------------------------------------

const NOMES_ZONA = {
  sobrecompra: 'sobrecomprado',
  sobrevenda: 'sobrevendido',
  neutra: 'neutro',
};

function cartoesDeLeitura(l, datas) {
  const quando = (cruzamento) => formatarData(datas[cruzamento.indice]);

  // Tendência pelas médias de 50 e 200 dias.
  const tendencia = {
    alta: ['Alta', 'preço e média de 50 dias acima da de 200'],
    baixa: ['Baixa', 'preço e média de 50 dias abaixo da de 200'],
    indefinida: ['Indefinida', 'preço e médias sem a mesma direção'],
  }[l.tendencia] || ['—', 'histórico curto para a média de 200 dias'];
  let detalheTendencia = tendencia[1];
  if (l.cruzamentoMedias) {
    detalheTendencia = l.cruzamentoMedias.para === 'cima'
      ? `cruz dourada em ${quando(l.cruzamentoMedias)}`
      : `cruz da morte em ${quando(l.cruzamentoMedias)}`;
  }

  // Bollinger: onde o preço está entre as bandas.
  const b = l.percentualB;
  let posicao = '—';
  if (b !== null) {
    if (b > 1) posicao = 'Acima da banda';
    else if (b < 0) posicao = 'Abaixo da banda';
    else if (b >= 0.8) posicao = 'Perto do topo';
    else if (b <= 0.2) posicao = 'Perto do fundo';
    else posicao = 'Entre as bandas';
  }
  const detalheBandas = `%B ${formatarNumero(b * 100, 0)}%${l.bandasApertadas ? ' · bandas apertadas' : ''}`;

  // MACD: acima ou abaixo da linha de sinal, e cruzamento recente.
  let detalheMacd = l.macd > l.sinalMacd ? 'acima da linha de sinal' : 'abaixo da linha de sinal';
  if (l.cruzamentoMacd) {
    detalheMacd = `cruzou o sinal para ${l.cruzamentoMacd.para} em ${quando(l.cruzamentoMacd)}`;
  }

  return [
    cartao('Tendência', tendencia[0], detalheTendencia, 'cruzamento-medias'),
    cartao('Média de 200 dias', formatarMoeda(l.mm200),
      l.mm200 ? `preço ${l.preco >= l.mm200 ? 'acima' : 'abaixo'}: ${formatarNumero((l.preco / l.mm200 - 1) * 100, 1)}%` : '',
      'media-movel'),
    cartao('IFR (14)', formatarDecimal(l.ifr, 1), l.zonaIfr ? `${NOMES_ZONA[l.zonaIfr]} (limites 30 e 70)` : '', 'ifr'),
    cartao('Estocástico (14, 3, 3)', formatarDecimal(l.estocasticoK, 1),
      l.zonaEstocastico ? `%D ${formatarDecimal(l.estocasticoD, 1)} · ${NOMES_ZONA[l.zonaEstocastico]}` : '', 'estocastico'),
    cartao('Bollinger (20, 2)', posicao, b !== null ? detalheBandas : '', 'bandas-bollinger'),
    cartao('MACD (12, 26, 9)', formatarDecimal(l.macd, 2), detalheMacd, 'macd'),
  ].join('');
}

// ----------------------------------------------------------------------------
// Gráficos
// ----------------------------------------------------------------------------

function desenharPreco(espaco, datas, fechamentos, indicadores, estado, corte) {
  const series = [{ nome: 'Preço de fechamento', cor: 'var(--cor-1)', valores: fechamentos }];
  for (const media of MEDIAS) {
    if (estado.medias.has(media.chave)) {
      series.push({ nome: media.nome, cor: media.cor, espessura: 1.6, valores: corte(indicadores[media.chave]) });
    }
  }
  const faixas = [];
  if (estado.bollinger) {
    const b = indicadores.bollinger;
    const superior = corte(b.superior);
    const inferior = corte(b.inferior);
    series.push({ nome: 'Banda superior', cor: 'var(--cor-4)', espessura: 1, valores: superior, semLegenda: true });
    series.push({ nome: 'Média de 20 dias', cor: 'var(--cor-4)', espessura: 1, tracejado: true, valores: corte(b.media), semLegenda: true });
    series.push({ nome: 'Banda inferior', cor: 'var(--cor-4)', espessura: 1, valores: inferior, semLegenda: true });
    const pontos = (lista) => datas.map((d, i) => ({ x: diaNumero(d), y: lista[i] })).filter((p) => p.y !== null);
    faixas.push({ cor: 'var(--cor-4)', opacidade: 0.1, superior: pontos(superior), inferior: pontos(inferior) });
  }
  graficoPorDatas(espaco, datas, series, {
    formatarY: (v) => formatarMoeda(v),
    formatarEixoY: (v) => formatarNumero(v, 2),
    faixas,
  });
}

function desenharOscilador(espaco, explicacao, datas, indicadores, qual, corte) {
  const comum = { alturaMaxima: 210, formatarY: (v) => formatarNumero(v, 1), formatarEixoY: (v) => formatarNumero(v, 0) };
  if (qual === 'ifr') {
    explicacao.innerHTML = `Índice de Força Relativa de 14 pregões, de 0 a 100. Acima de 70, o preço
      subiu muito em pouco tempo (sobrecomprado); abaixo de 30, caiu muito (sobrevendido). ${botaoExplica('ifr')}`;
    graficoPorDatas(espaco, datas, [{ nome: 'IFR (14)', cor: 'var(--cor-2)', espessura: 1.8, valores: corte(indicadores.ifr) }],
      { ...comum, limitesY: [0, 100], referencias: [{ y: 30 }, { y: 70 }] });
  } else if (qual === 'estocastico') {
    const e = indicadores.estocastico;
    explicacao.innerHTML = `Onde o fechamento ficou entre a mínima e a máxima dos últimos 14 pregões
      (100 = na máxima). Acima de 80, sobrecomprado; abaixo de 20, sobrevendido. O cruzamento da linha
      %K com a %D (a média dela) costuma ser lido como sinal de virada. ${botaoExplica('estocastico')}`;
    graficoPorDatas(espaco, datas, [
      { nome: '%K', cor: 'var(--cor-2)', espessura: 1.8, valores: corte(e.k) },
      { nome: '%D', cor: 'var(--cor-3)', espessura: 1.4, tracejado: true, valores: corte(e.d) },
    ], { ...comum, limitesY: [0, 100], referencias: [{ y: 20 }, { y: 80 }] });
  } else {
    const m = indicadores.macd;
    explicacao.innerHTML = `Diferença entre as médias exponenciais de 12 e 26 pregões. Positivo: a média
      curta está acima da longa (força de alta). As colunas mostram a distância até a linha de sinal;
      quando trocam de lado, o MACD cruzou o sinal. ${botaoExplica('macd')}`;
    graficoPorDatas(espaco, datas, [
      { nome: 'Histograma', cor: 'var(--cor-1)', corNegativa: 'var(--cor-6)', barras: true, valores: corte(m.histograma) },
      { nome: 'MACD', cor: 'var(--cor-2)', espessura: 1.8, valores: corte(m.macd) },
      { nome: 'Sinal', cor: 'var(--cor-3)', espessura: 1.4, tracejado: true, valores: corte(m.sinal) },
    ], { ...comum, formatarY: (v) => formatarNumero(v, 2), formatarEixoY: (v) => formatarNumero(v, 2), referencias: [{ y: 0 }] });
  }
}
