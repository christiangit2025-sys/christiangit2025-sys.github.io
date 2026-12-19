# Romaneio de Reposição

App web para montar os **pedidos de reposição do quiosque** e gerar um **romaneio em PDF** pronto para conferência, direto no navegador (computador ou celular). Não precisa de servidor, de login nem de banco de dados pago.

Abre num **menu inicial**: você preenche quiosque/unidade, responsável e nº do pedido **uma vez só**, e escolhe um dos **4 menus**, cada um com o seu rascunho e o seu PDF:

| Menu | Exemplo de linha | PDF gerado |
|---|---|---|
| Escritório | Sacola grande · 20 | `romaneio-escritorio-AAAA-MM-DD.pdf` |
| Acessórios | Cabo USB-A para Lightning · Agold CB77-2 · 5 | `romaneio-acessorios-AAAA-MM-DD.pdf` |
| Capas | Evoclear MagSafe · IP 18 PM · 3 | `romaneio-capas-AAAA-MM-DD.pdf` |
| Películas | Cerâmica HD · IP 17 PM · 3 | `romaneio-peliculas-AAAA-MM-DD.pdf` |

> **No ar em: https://christiangit2025-sys.github.io/romaneio/**
> Esta pasta faz parte do site `christiangit2025-sys.github.io`: qualquer `git push` na branch `main` atualiza o app.
> As seções "Subir para o GitHub" e "Publicar de graça" mais abaixo servem para publicar o app como um repositório próprio, se um dia você quiser.

---

## Funcionalidades

**Menu inicial**
- Quiosque/unidade, responsável, nº do pedido e data/hora preenchidos uma vez, valendo para os 4 menus e para todos os PDFs. O nº do pedido é sugerido (`PED-AAAAMMDD-01`) e pode ser trocado.
- Os menus só abrem depois que esses dados estão preenchidos.
- Botões grandes para os 4 menus, com a contagem de itens de cada um.
- **Começar novo pedido**: gera um número novo e limpa os 4 menus, com opção de desfazer.
- O botão **voltar** do celular volta dos menus para o início.

**Preenchimento rápido e sem erro**
- Caixa de **exemplo** em cada menu, mostrando o padrão certo. Cada campo também tem um exemplo no placeholder e uma dica embaixo.
- **Vários modelos ou cores de uma vez**: `IP 16, IP 16 PRO` ou `Preto, Azul` cria uma linha para cada, com a quantidade de cada uma ("1 de cada").
- **Padronização automática** dos modelos: `Ip 18pm`, `IP18PM` e `iphone 18 pro max` viram todos `IP 18 PM`; `S26fe` vira `S26 FE`.
- **Chips tocáveis** com os modelos e as cores mais usados, além de sugestões que aprendem com o que você já digitou.
- **Aviso de item repetido**, com a opção de somar a quantidade em vez de duplicar a linha.
- Opção **"Manter produto e foto"**: depois de adicionar, só troca o modelo e a quantidade.

**Fotos**
- **Catálogo de capas embutido**: 16 linhas de capa já com foto. No menu Capas, toque na foto da capa para preencher o nome e a foto. Digitar o nome também puxa a foto sozinho.
- **Capa nova pela câmera**: o primeiro cartão do catálogo ("Capa nova") abre a câmera. Tire a foto, escreva o nome e adicione: a capa passa a aparecer no catálogo com a sua foto, com um × para tirá-la de lá.
- **Foto lembrada por produto**: a foto que você usa num produto (em qualquer menu) volta sozinha na próxima vez que digitar o mesmo nome. Assim você só tira a foto uma vez.
- Itens antigos ou importados sem foto ganham a foto do catálogo automaticamente.
- Câmera (no celular), galeria/arquivo, **Ctrl+V** ou botão **Colar**, arrastar e soltar, e uma **biblioteca** com o catálogo e as fotos já usadas.
- Prévia antes de adicionar. A foto é comprimida no aparelho (cerca de 900 px), e no PDF vai uma versão de 400 px, nítida e leve.
- No PDF, quando o grupo inteiro usa a mesma foto, ela aparece **uma vez só**, numa célula mesclada (como no pedido em papel).

**Rascunho**
- Salvo automaticamente no navegador: os itens no `localStorage` e as fotos no `IndexedDB`.
- Editar, duplicar, remover (com **Desfazer**), alterar a quantidade direto na lista e **Limpar pedido** (também com Desfazer).
- **Exportar e importar JSON**: um menu só ou todos (backup), com ou sem fotos. Serve para reaproveitar catálogos ou passar o pedido para outro aparelho.

**PDF (romaneio)**
- Cabeçalho: "Pedido *Unidade*", categoria, nº do pedido, data/hora, responsável e totais.
- Tabela com **Nº, Foto, Produto, Tipo/Especificação, Qtd, caixa de Conferência e Obs.**, agrupada por produto com subtotal.
- Rodapé com o **total do pedido** (itens e unidades), as linhas de assinatura (solicitado, separado, conferido) e "Página X de Y".
- A quebra de página nunca separa o nome do produto dos itens dele (num grupo maior que uma página, o nome se repete com "continuação"). O app também evita deixar o total sozinho numa página.
- Botões **Baixar**, **Abrir** e **Compartilhar** (no celular, manda direto para o WhatsApp ou o e-mail).

**PWA**: dá para "instalar" na tela inicial do celular e funciona sem internet depois do primeiro acesso.

---

## Como usar

1. No **menu inicial**, preencha a unidade (ex.: *Shopping Ibirapuera*), o responsável e o nº do pedido. Isso fica salvo e vale para os 4 menus.
2. Toque no menu (Escritório, Acessórios, Capas ou Películas).
3. Preencha o produto, o modelo, a variação e a quantidade. A foto é opcional. Toque em **Adicionar**.
4. Confira a lista à direita (ou abaixo, no celular). Ajuste as quantidades com − / +.
5. Toque em **Gerar PDF** e depois em **Baixar** ou **Compartilhar**.

Para testar com dados reais, use **Importar** com um dos arquivos da pasta `exemplos/` do pacote `.zip` original. Ela não foi publicada aqui porque traz pedidos e fotos reais.

---

## Estrutura de pastas

```
romaneio-reposicao/
├── index.html              # página única do app
├── manifest.webmanifest    # PWA (nome, ícones, cor)
├── sw.js                   # service worker: cache para funcionar offline
├── css/
│   └── styles.css          # estilos (mobile primeiro, 2 colunas a partir de 960px)
├── js/
│   ├── app.js              # controlador: menus, formulário, lista, ações
│   ├── config.js           # as 4 categorias: rótulos, exemplos, sugestões, cores
│   ├── store.js            # localStorage: rascunhos, configurações, histórico, nº do pedido
│   ├── images.js           # fotos: compressão + IndexedDB + biblioteca
│   ├── normalize.js        # padronização de texto e de modelos (IP 18 PM, S26 FE...)
│   ├── pdf.js              # geração do romaneio com jsPDF (layout e paginação)
│   ├── io.js               # exportar/importar JSON
│   └── ui.js               # toast, diálogos e ícones SVG
├── vendor/
│   ├── jspdf.umd.min.js    # jsPDF 4.2.1 (incluído no repositório, sem CDN)
│   └── jspdf.LICENSE
├── assets/                 # ícones do app
├── catalogo/
│   └── capas/              # fotos do catálogo de capas (JPEG, ~30 KB cada)
├── LICENSE
└── README.md
```

**Por que não React/Vite?** Para 4 formulários e um gerador de PDF, JavaScript puro em módulos ES resolve sem etapa de build: o GitHub Pages publica a pasta como ela está, o app carrega rápido no celular e não há dependências para atualizar.

---

## Rodar no computador

Os módulos ES não funcionam abrindo o `index.html` com dois cliques (`file://`). Use qualquer servidor local:

```bash
# opção 1: Python (já vem no Mac/Linux; no Windows, instale pelo python.org)
python -m http.server 8080

# opção 2: Node
npx serve .
```

Depois, abra `http://localhost:8080`. No VS Code, a extensão **Live Server** também funciona.

---

## Subir para o GitHub

### Opção A: pelo terminal (Git)

```bash
cd romaneio-reposicao
git init
git add .
git commit -m "Romaneio de Reposição: primeira versão"
git branch -M main
git remote add origin https://github.com/christiangit2025-sys/romaneio-reposicao.git
git push -u origin main
```

Antes do `push`, crie o repositório vazio em <https://github.com/new> com o nome `romaneio-reposicao`, sem README (o projeto já tem um).

### Opção B: pelo site, sem terminal

1. Crie o repositório em <https://github.com/new>.
2. Clique em **uploading an existing file**.
3. Arraste **o conteúdo** da pasta (não a pasta em si), incluindo `css/`, `js/`, `vendor/` etc.
4. Clique em **Commit changes**.

> O arquivo `.nojekyll` começa com ponto e alguns sistemas escondem esse tipo de arquivo. Se ele não subir, crie pelo site: **Add file → Create new file**, com o nome `.nojekyll` e o conteúdo vazio.

---

## Publicar de graça

### GitHub Pages (recomendado)

1. No repositório: **Settings → Pages**.
2. Em **Build and deployment**, selecione **Source: Deploy from a branch**.
3. Escolha **Branch: `main`** e a pasta **`/ (root)`**, depois clique em **Save**.
4. Em 1 ou 2 minutos, o endereço aparece no topo da página:
   `https://christiangit2025-sys.github.io/romaneio-reposicao/`

### Vercel

1. Entre em <https://vercel.com> com a conta do GitHub.
2. **Add New → Project →** escolha `romaneio-reposicao` **→ Import**.
3. Em **Framework Preset**, deixe **Other**. Não precisa de comando de build nem de pasta de saída.
4. Clique em **Deploy**. A cada `git push`, a Vercel publica de novo sozinha.

### Netlify (alternativa)

Arraste a pasta do projeto em <https://app.netlify.com/drop>.

### Instalar no celular

Abra o endereço publicado:
- **Android/Chrome**: menu **⋮ → Instalar app** (ou "Adicionar à tela inicial").
- **iPhone/Safari**: **Compartilhar → Adicionar à Tela de Início**.

---

## Publicar uma atualização

1. Altere os arquivos.
2. Em `sw.js`, aumente a versão: `const CACHE_VERSION = 'romaneio-v1.0.1';`
3. Em `js/config.js`, atualize `APP_VERSION` (aparece no rodapé do app).
4. Faça `git add . && git commit -m "..." && git push`.

Quem já usa o app recebe a versão nova no **segundo** carregamento: o primeiro ainda abre o que está no cache.

---

## Personalizar

Quase tudo fica em **`js/config.js`**:
- os rótulos e placeholders de cada campo (`fields`);
- as linhas da caixa de exemplo (`examples`) e a dica abaixo dela (`exampleNote`);
- as sugestões de produto, modelo e cor (`suggestions`) e a lista de modelos de aparelho (`MODELOS_APARELHO`);
- a cor de cada menu (`color`);
- os chips tocáveis embaixo dos campos (`chips`).

Para adicionar um 5º menu, copie um bloco de `CATEGORIES` e mude o `id`, o `label` e a cor.

---

## Catálogo de fotos

As fotos ficam em `catalogo/<menu>/` e a lista fica em `js/config.js`, no campo `catalog` de cada menu:

```js
catalog: [
  { produto: 'Evoclear MagSafe', foto: 'catalogo/capas/evoclear-magsafe.jpg' },
  // ...
],
```

**Para adicionar uma capa nova** (dá para fazer pelo celular, no site do GitHub):
1. Envie a foto para `catalogo/capas/` (**Add file → Upload files**). Use JPEG, de preferência com até ~700 px no lado maior e nome sem acento nem espaço (ex.: `capa-couro-premium.jpg`).
2. Em `js/config.js`, adicione uma linha no `catalog` de Capas: `{ produto: 'Capa couro premium', foto: 'catalogo/capas/capa-couro-premium.jpg' },`
3. Em `sw.js`, adicione `'catalogo/capas/capa-couro-premium.jpg',` à lista `ASSETS` e aumente o `CACHE_VERSION`.

O mesmo vale para os outros menus: crie `catalogo/peliculas/` (por exemplo) e preencha o `catalog` de Películas.

Mesmo sem mexer no catálogo, o app lembra a última foto que você usou em cada produto, neste aparelho.

---

## Formato do JSON

```json
{
  "app": "romaneio-reposicao",
  "formato": 1,
  "exportadoEm": "2026-12-19T13:15:00.000Z",
  "pedidos": {
    "peliculas": {
      "numero": "PED-20261219-01",
      "observacao": "",
      "items": [
        { "produto": "Cerâmica HD", "tipo": "IP 17 PM", "variacao": "", "qtd": 3, "obs": "", "imageId": null }
      ]
    }
  },
  "imagens": { "img-...": "data:image/jpeg;base64,..." }
}
```

- `pedidos` pode ter 1 menu (exportação de um menu) ou os 4 (backup). O backup também traz `configuracoes` (unidade e responsável), que só são usadas se o aparelho ainda não tiver esses dados.
- `imagens` é opcional. Sem ele, os itens entram sem foto.
- Também é aceita uma lista simples `[{ "produto": "...", "tipo": "...", "qtd": 1 }]`, que entra no menu aberto.
- Ao importar num menu que já tem itens, você escolhe entre **Substituir** e **Somar aos itens atuais**. Os itens repetidos têm as quantidades somadas.

---

## Limitações conhecidas

- **Os dados ficam no navegador em que foram digitados.** Celular e computador não sincronizam: para levar o pedido de um para o outro, use Exportar/Importar JSON. Limpar os dados do navegador apaga o rascunho.
- **Fotos HEIC (iPhone)**: o Safari converte automaticamente; o Chrome no Windows não abre HEIC. Se aparecer o aviso, no iPhone vá em *Ajustes → Câmera → Formatos → Mais compatível* ou mande um print da foto.
- **Aba anônima**: alguns navegadores não guardam o IndexedDB, e as fotos somem ao fechar a página. O app mostra um aviso quando isso acontece.
- **Botão Colar**: depende da permissão do navegador. Se não funcionar, use Ctrl+V (computador) ou toque e segure → Colar.
- **PDF**: usa a fonte Helvetica embutida no jsPDF. Acentos do português funcionam; emojis e símbolos especiais não aparecem no PDF.
- **Compartilhar** só aparece onde o navegador permite enviar arquivos (Android, iPhone e alguns navegadores de computador). Nos outros, use Baixar.

---

## Privacidade

Nada é enviado para servidor: os pedidos e as fotos ficam só no aparelho.

---

## Licença

MIT, ver [LICENSE](LICENSE). Inclui o [jsPDF](https://github.com/parallax/jsPDF) (MIT).
