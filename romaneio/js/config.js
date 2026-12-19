/**
 * Configuração das 4 categorias de pedido.
 * Para mudar rótulos, exemplos ou sugestões, edite só este arquivo.
 */

export const APP_VERSION = '1.0.0';

/** Modelos de aparelho mais pedidos (usados em Capas e Películas). */
export const MODELOS_APARELHO = [
  'IP 11', 'IP 11 PM', 'IP 14 PM', 'IP 15', 'IP 15 PRO', 'IP 16', 'IP 16E',
  'IP 16 PRO', 'IP 16 PM', 'IP 17', 'IP 17 PRO', 'IP 17 PM', 'IP 18 PRO',
  'IP 18 PM', 'S24 ULTRA', 'S25 FE', 'S26', 'S26 PLUS', 'S26 ULTRA', 'S26 FE',
  'A07', 'A17', 'A57',
];

const CORES = [
  'Preto', 'Branco', 'Azul', 'Rosa', 'Roxo', 'Cinza', 'Marrom', 'Verde',
  'Vermelho', 'Laranja', 'Transparente', 'Feminina', 'Masculina',
];

export const CATEGORIES = [
  {
    id: 'escritorio',
    label: 'Escritório',
    pdfTitle: 'ESCRITÓRIO',
    prefix: 'ESC',
    color: '#4f46e5',
    deviceModels: false,
    chips: [], // atalhos tocáveis abaixo dos campos
    fields: {
      produto: {
        label: 'Item',
        placeholder: 'Ex.: Sacola grande',
        hint: 'Nome do material, sem a quantidade.',
      },
      tipo: {
        label: 'Tipo / especificação',
        placeholder: 'Ex.: HD',
        hint: 'Opcional. Tamanho, tipo ou referência.',
      },
      variacao: {
        label: 'Variação',
        placeholder: 'Ex.: Branca',
        hint: 'Opcional. Várias? Separe por vírgula.',
      },
    },
    examples: [
      { produto: 'Sacola grande', tipo: '', variacao: '', qtd: 20 },
      { produto: 'Hidrogel celular', tipo: 'HD', variacao: '', qtd: 7 },
    ],
    exampleNote: 'Escreva a quantidade só no campo "Qtd", nunca junto do nome.',
    suggestions: {
      produto: [
        'Sacola grande', 'Sacola média', 'Sacola pequena',
        'Pano para aplicação de película', 'Hidrogel celular',
        'Bobina para maquininha', 'Etiqueta de preço', 'Fita adesiva', 'Caneta',
      ],
      tipo: ['HD', 'Fosco', 'Privacidade'],
      variacao: [],
    },
  },
  {
    id: 'acessorios',
    label: 'Acessórios',
    pdfTitle: 'ACESSÓRIOS',
    prefix: 'ACE',
    color: '#c2410c',
    deviceModels: false,
    chips: ['variacao'], // atalhos tocáveis abaixo dos campos
    fields: {
      produto: {
        label: 'Produto',
        placeholder: 'Ex.: Cabo USB-A para Lightning',
        hint: 'O que é o produto. Marca e código vão no campo de baixo.',
      },
      tipo: {
        label: 'Marca · código · medida',
        placeholder: 'Ex.: Agold CB77-2 · 1 m',
        hint: 'Copie o código da embalagem para não ter dúvida na separação.',
      },
      variacao: {
        label: 'Cor / variação',
        placeholder: 'Ex.: Preto',
        hint: 'Opcional. Várias cores? "Preto, Branco" cria uma linha para cada.',
      },
    },
    examples: [
      { produto: 'Fone', tipo: 'KD780', variacao: 'Preto', qtd: 1 },
      { produto: 'Cabo USB-A para Lightning', tipo: 'Agold CB77-2', variacao: '', qtd: 5 },
    ],
    exampleNote: 'Pendrive e cartão de memória são itens diferentes: lance cada um separado.',
    suggestions: {
      produto: [
        'Powerbank indução 5.000 mAh', 'Powerbank indução 10.000 mAh', 'Fone',
        'Kit carregador com cabo USB-C 18W', 'Kit carregador com cabo USB-C 40W',
        'Fonte 50W', 'Fonte 65W com cabo USB-C', 'Fonte original Apple',
        'Cabo USB-C para Lightning', 'Cabo USB-A para Lightning',
        'Cabo USB-A para USB-C', 'Cabo USB-A para Micro-USB',
        'Adaptador universal', 'Iluminador LED', 'Pendrive', 'Cartão de memória',
      ],
      tipo: [
        'Fancy', 'KD780', 'KD-111C', "H'Maston LR28-4", 'KD-665CC', 'Agold CA40-5',
        'Kimaster CB837L · 2 m', 'Agold CB77-2', 'Kimaster · 2 m', '1 m', '2 m',
        'D7', '16 GB', '32 GB', '64 GB', '128 GB',
      ],
      variacao: CORES,
    },
  },
  {
    id: 'capas',
    label: 'Capas',
    pdfTitle: 'CAPAS',
    prefix: 'CAP',
    color: '#be123c',
    deviceModels: true,
    chips: ['tipo', 'variacao'], // atalhos tocáveis abaixo dos campos
    fields: {
      produto: {
        label: 'Linha da capa',
        placeholder: 'Ex.: Evoclear MagSafe',
        hint: 'Mesmo nome sempre: o pedido agrupa as linhas por ele.',
      },
      tipo: {
        label: 'Modelo do aparelho',
        placeholder: 'Ex.: IP 18 PM',
        hint: 'Padrão: IP 16 PRO, IP 17 PM, S26 FE. Vários modelos com a mesma qtd? Separe por vírgula.',
      },
      variacao: {
        label: 'Cor / variação',
        placeholder: 'Ex.: Preto, Azul',
        hint: '"Preto, Azul" com Qtd 1 = 1 de cada (cria 2 linhas).',
      },
    },
    examples: [
      { produto: 'Evoclear MagSafe', tipo: 'IP 18 PM', variacao: '', qtd: 3 },
      { produto: 'Capa de vidro', tipo: 'IP 18 PM', variacao: 'Roxo, Azul', qtd: 1, note: '1 de cada = 2 linhas' },
    ],
    exampleNote: 'Escreva "1 de cada" assim: as cores na Variação e a quantidade de CADA cor no campo Qtd.',
    suggestions: {
      produto: [
        'Evoclear', 'Evoclear MagSafe', 'Capa fininha',
        'Nova Evoclear com cor e suporte MagSafe', 'Nova Evoclear com cor na borda',
        'Capa texturizada', 'Capa texturizada com suporte',
        'Capa com furo para alça original', 'Capa de vidro', 'Mag Ret',
        'Space Color', 'Original Silicone', 'VipTop', 'Courino', 'Emborrachada',
        'Bumper glitter',
      ],
      tipo: MODELOS_APARELHO,
      variacao: CORES,
    },
  },
  {
    id: 'peliculas',
    label: 'Películas',
    pdfTitle: 'PELÍCULAS',
    prefix: 'PEL',
    color: '#0f766e',
    deviceModels: true,
    chips: ['tipo'], // atalhos tocáveis abaixo dos campos
    fields: {
      produto: {
        label: 'Tipo de película',
        placeholder: 'Ex.: Cerâmica HD',
        hint: 'Mesmo nome sempre: o pedido agrupa as linhas por ele.',
      },
      tipo: {
        label: 'Modelo do aparelho',
        placeholder: 'Ex.: IP 17 PM',
        hint: 'Padrão: IP 16 PRO, IP 17 PM, S26 ULTRA. Vários modelos com a mesma qtd? Separe por vírgula.',
      },
      variacao: {
        label: 'Variação',
        placeholder: 'Ex.: Laranja',
        hint: 'Opcional (cor da película de câmera, por exemplo).',
      },
    },
    examples: [
      { produto: 'Cerâmica HD', tipo: 'IP 17 PM', variacao: '', qtd: 3 },
      { produto: 'Película de câmera inteira', tipo: 'IP 17 PM', variacao: 'Laranja', qtd: 3 },
    ],
    exampleNote: 'Um modelo por linha. A quantidade vai sempre no campo Qtd (sem "Und").',
    suggestions: {
      produto: [
        '3D', 'Cerâmica HD', 'Cerâmica fosca', 'Cerâmica privacidade lisa',
        'Cerâmica privacidade fosca', 'Película de câmera inteira', 'Hidrogel',
      ],
      tipo: MODELOS_APARELHO,
      variacao: ['Laranja', 'Preto', 'Prata', 'Azul', 'Rosa'],
    },
  },
];

export const CATEGORY_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
