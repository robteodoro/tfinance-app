// =============================================================================
// Indicadores de análise técnica, calculados com os pregões diários de uma
// ação (máxima, mínima e fechamento; ver scripts/acoes.py → dados/tecnico/).
//
// Todas as funções recebem listas sem buracos (um valor por pregão) e
// devolvem listas do mesmo tamanho, com null nos primeiros pregões, onde
// ainda não há dados suficientes (a média de 200 dias só existe a partir do
// 200º pregão).
//
// Os períodos padrão são os mais usados no mercado:
//   médias móveis 21, 50 e 200 pregões; Bollinger 20 pregões e 2 desvios;
//   IFR 14; estocástico lento 14, 3, 3; MACD 12, 26, 9.
// =============================================================================

/** Média simples dos últimos `periodo` valores, pregão a pregão. */
export function mediaMovelSimples(valores, periodo) {
  const saida = valores.map(() => null);
  let soma = 0;
  for (let i = 0; i < valores.length; i++) {
    soma += valores[i];
    if (i >= periodo) soma -= valores[i - periodo];
    if (i >= periodo - 1) saida[i] = soma / periodo;
  }
  return saida;
}

/**
 * Média móvel exponencial: dá mais peso aos pregões recentes. Começa com a
 * média simples dos primeiros `periodo` valores; depois, a cada pregão,
 * média = anterior + α × (valor − anterior), com α = 2 ÷ (período + 1).
 * Aceita null no início da lista (útil para a linha de sinal do MACD).
 */
export function mediaMovelExponencial(valores, periodo) {
  const saida = valores.map(() => null);
  const inicio = valores.findIndex((v) => v !== null && v !== undefined);
  if (inicio < 0 || valores.length - inicio < periodo) return saida;
  const alfa = 2 / (periodo + 1);
  let media = 0;
  for (let i = inicio; i < inicio + periodo; i++) media += valores[i] / periodo;
  saida[inicio + periodo - 1] = media;
  for (let i = inicio + periodo; i < valores.length; i++) {
    media += alfa * (valores[i] - media);
    saida[i] = media;
  }
  return saida;
}

/**
 * Bandas de Bollinger: média de `periodo` pregões e, acima e abaixo, uma
 * distância de `desvios` desvios-padrão dos mesmos pregões. Também devolve:
 *   percentualB - onde o preço está entre as bandas (0 = na inferior,
 *                 1 = na superior; abaixo de 0 ou acima de 1 = fora delas);
 *   largura     - distância entre as bandas ÷ média (bandas estreitas =
 *                 preço calmo, o que costuma anteceder movimentos fortes).
 */
export function bandasBollinger(valores, periodo = 20, desvios = 2) {
  const media = mediaMovelSimples(valores, periodo);
  const superior = valores.map(() => null);
  const inferior = valores.map(() => null);
  const percentualB = valores.map(() => null);
  const largura = valores.map(() => null);
  for (let i = periodo - 1; i < valores.length; i++) {
    let somaQuadrados = 0;
    for (let j = i - periodo + 1; j <= i; j++) somaQuadrados += (valores[j] - media[i]) ** 2;
    // Desvio-padrão "populacional" (divide por n), como no cálculo original de Bollinger.
    const desvio = Math.sqrt(somaQuadrados / periodo);
    superior[i] = media[i] + desvios * desvio;
    inferior[i] = media[i] - desvios * desvio;
    percentualB[i] = desvio > 0 ? (valores[i] - inferior[i]) / (superior[i] - inferior[i]) : 0.5;
    largura[i] = media[i] ? (superior[i] - inferior[i]) / media[i] : null;
  }
  return { media, superior, inferior, percentualB, largura };
}

/**
 * IFR (Índice de Força Relativa, RSI em inglês), de 0 a 100: compara as
 * altas com as quedas recentes. Médias de altas e de quedas suavizadas pelo
 * método de Wilder (o original): média = (anterior × (n − 1) + atual) ÷ n.
 * IFR = 100 − 100 ÷ (1 + altas ÷ quedas).
 */
export function ifr(valores, periodo = 14) {
  const saida = valores.map(() => null);
  if (valores.length <= periodo) return saida;
  let altas = 0;
  let quedas = 0;
  for (let i = 1; i <= periodo; i++) {
    const variacao = valores[i] - valores[i - 1];
    if (variacao > 0) altas += variacao / periodo;
    else quedas -= variacao / periodo;
  }
  const calcular = () => (quedas === 0 ? (altas === 0 ? 50 : 100) : 100 - 100 / (1 + altas / quedas));
  saida[periodo] = calcular();
  for (let i = periodo + 1; i < valores.length; i++) {
    const variacao = valores[i] - valores[i - 1];
    altas = (altas * (periodo - 1) + Math.max(variacao, 0)) / periodo;
    quedas = (quedas * (periodo - 1) + Math.max(-variacao, 0)) / periodo;
    saida[i] = calcular();
  }
  return saida;
}

/**
 * Estocástico lento, de 0 a 100: onde o fechamento está entre a mínima e a
 * máxima dos últimos `periodo` pregões (100 = fechou na máxima do período).
 *   %K rápido = 100 × (fechamento − menor mínima) ÷ (maior máxima − menor mínima)
 *   %K lento  = média de `suavizacao` pregões do %K rápido
 *   %D        = média de `periodoD` pregões do %K lento (linha de sinal)
 */
export function estocastico(maximas, minimas, fechamentos, periodo = 14, suavizacao = 3, periodoD = 3) {
  const rapido = fechamentos.map(() => null);
  for (let i = periodo - 1; i < fechamentos.length; i++) {
    const maior = Math.max(...maximas.slice(i - periodo + 1, i + 1));
    const menor = Math.min(...minimas.slice(i - periodo + 1, i + 1));
    rapido[i] = maior > menor ? (100 * (fechamentos[i] - menor)) / (maior - menor) : 50;
  }
  const k = mediaComNulos(rapido, suavizacao);
  return { k, d: mediaComNulos(k, periodoD) };
}

/** Média simples que ignora o trecho inicial sem valores (null). */
function mediaComNulos(valores, periodo) {
  const inicio = valores.findIndex((v) => v !== null);
  if (inicio < 0) return valores.map(() => null);
  const parte = mediaMovelSimples(valores.slice(inicio), periodo);
  return valores.slice(0, inicio).map(() => null).concat(parte);
}

/**
 * MACD: diferença entre a média exponencial curta (12) e a longa (26) do
 * preço. A linha de sinal é a média exponencial de 9 pregões do próprio MACD,
 * e o histograma, a diferença entre os dois (positivo = MACD acima do sinal).
 */
export function macd(valores, curta = 12, longa = 26, periodoSinal = 9) {
  const rapida = mediaMovelExponencial(valores, curta);
  const lenta = mediaMovelExponencial(valores, longa);
  const linha = valores.map((_, i) => (rapida[i] !== null && lenta[i] !== null ? rapida[i] - lenta[i] : null));
  const sinal = mediaMovelExponencial(linha, periodoSinal);
  const histograma = linha.map((v, i) => (v !== null && sinal[i] !== null ? v - sinal[i] : null));
  return { macd: linha, sinal, histograma };
}

// ----------------------------------------------------------------------------
// Leitura do último pregão
// ----------------------------------------------------------------------------

/** Último valor que não é null de uma lista. */
function ultimo(lista) {
  for (let i = lista.length - 1; i >= 0; i--) if (lista[i] !== null) return lista[i];
  return null;
}

/**
 * Último cruzamento da série `a` com a série `b` nos `janela` pregões finais:
 * { indice, para: 'cima' | 'baixo' } ('cima' = `a` passou para cima de `b`)
 * ou null se não houve.
 */
export function ultimoCruzamento(a, b, janela) {
  for (let i = a.length - 1; i > Math.max(0, a.length - janela - 1); i--) {
    if ([a[i], b[i], a[i - 1], b[i - 1]].some((v) => v === null)) return null;
    const antes = a[i - 1] - b[i - 1];
    const agora = a[i] - b[i];
    if (antes <= 0 && agora > 0) return { indice: i, para: 'cima' };
    if (antes >= 0 && agora < 0) return { indice: i, para: 'baixo' };
  }
  return null;
}

/** Zona de um oscilador de 0 a 100: 'sobrecompra', 'sobrevenda' ou 'neutra'. */
export function zona(valor, limiteInferior, limiteSuperior) {
  if (valor === null || !Number.isFinite(valor)) return null;
  if (valor >= limiteSuperior) return 'sobrecompra';
  if (valor <= limiteInferior) return 'sobrevenda';
  return 'neutra';
}

/**
 * Todos os indicadores de uma ação e a leitura do último pregão.
 *   serie: { datas, maximas, minimas, fechamentos } (pregões em ordem)
 * Devolve { indicadores: {...listas}, leitura: {...valores e classificações} }.
 */
export function analiseTecnica(serie) {
  const { fechamentos, maximas, minimas } = serie;
  const indicadores = {
    mm21: mediaMovelSimples(fechamentos, 21),
    mm50: mediaMovelSimples(fechamentos, 50),
    mm200: mediaMovelSimples(fechamentos, 200),
    bollinger: bandasBollinger(fechamentos, 20, 2),
    ifr: ifr(fechamentos, 14),
    estocastico: estocastico(maximas, minimas, fechamentos, 14, 3, 3),
    macd: macd(fechamentos, 12, 26, 9),
  };
  const preco = fechamentos[fechamentos.length - 1];
  const mm50 = ultimo(indicadores.mm50);
  const mm200 = ultimo(indicadores.mm200);

  // Tendência de longo prazo: preço e média de 50 dias, ambos do mesmo lado
  // da média de 200 dias. Se discordam, a tendência não está clara.
  let tendencia = null;
  if (mm200 !== null && mm50 !== null) {
    if (preco > mm200 && mm50 > mm200) tendencia = 'alta';
    else if (preco < mm200 && mm50 < mm200) tendencia = 'baixa';
    else tendencia = 'indefinida';
  }
  // Largura das bandas hoje comparada com os últimos 120 pregões: entre as
  // 10% menores = bandas "apertadas".
  const larguras = indicadores.bollinger.largura.slice(-120).filter((v) => v !== null);
  const larguraHoje = ultimo(indicadores.bollinger.largura);
  const apertadas = larguras.length >= 60
    && larguras.filter((v) => v < larguraHoje).length / larguras.length <= 0.1;

  const valorIfr = ultimo(indicadores.ifr);
  const est = indicadores.estocastico;
  const m = indicadores.macd;
  return {
    indicadores,
    leitura: {
      preco,
      mm21: ultimo(indicadores.mm21),
      mm50,
      mm200,
      tendencia,
      // Cruzamento da média de 50 com a de 200 nos últimos ~3 meses:
      // para cima = "cruz dourada"; para baixo = "cruz da morte".
      cruzamentoMedias: ultimoCruzamento(indicadores.mm50, indicadores.mm200, 63),
      ifr: valorIfr,
      zonaIfr: zona(valorIfr, 30, 70),
      estocasticoK: ultimo(est.k),
      estocasticoD: ultimo(est.d),
      zonaEstocastico: zona(ultimo(est.k), 20, 80),
      percentualB: ultimo(indicadores.bollinger.percentualB),
      larguraBandas: larguraHoje,
      bandasApertadas: apertadas,
      macd: ultimo(m.macd),
      sinalMacd: ultimo(m.sinal),
      // Cruzamento do MACD com a linha de sinal nos últimos 10 pregões.
      cruzamentoMacd: ultimoCruzamento(m.macd, m.sinal, 10),
    },
  };
}
