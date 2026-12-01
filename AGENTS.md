# Dynamic Dashboard — guia do projeto para agentes

## Objetivo do produto

Este repositório contém um plugin comunitário do Obsidian chamado **Dynamic Dashboard**. O objetivo é calcular, atualizar e futuramente exibir métricas dinâmicas do Vault, incluindo:

- quantidade de arquivos Markdown, arquivos em geral, anexos e pastas;
- palavras, caracteres, “sentenças”, tamanho do Vault e média de palavras por arquivo;
- tempo estimado de leitura e de fala;
- tags mais/menos frequentes, arquivos órfãos, pasta mais ativa e arquivos recentes;
- métricas diárias, sessões, tempo ativo e sequências de uso;
- métricas do arquivo que está sendo editado ou visualizado.

O projeto ainda está em desenvolvimento. A camada de coleta e estado está parcialmente implementada; há uma aba de configuração e um comando de atualização manual, mas ainda não há dashboard de apresentação.

## Tecnologia e execução

- Plataforma: Obsidian Community Plugin.
- Linguagem: TypeScript.
- API externa de runtime: pacote `obsidian`.
- Gerenciador obrigatório: npm.
- Bundler: esbuild.
- Entrada: `src/main.ts`.
- Artefato gerado: `main.js` na raiz.
- CSS de release: `styles.css`.
- Módulos internos usam imports absolutos relativos a `src/`, habilitados por `baseUrl: "src"` no `tsconfig.json`.
- O bundle é CommonJS, tem alvo ES2018 e mantém `obsidian`, Electron, CodeMirror, Lezer e módulos nativos do Node como externos.
- O manifesto declara `isDesktopOnly: true`, embora a maior parte do código use apenas APIs do Obsidian e do navegador.

Comandos:

```bash
npm install
npm run dev
npm run build
npm run lint
```

`npm run dev` mantém o esbuild em watch e gera source map inline. `npm run build` executa primeiro o TypeScript sem emitir arquivos e depois cria um `main.js` minificado. Não edite `main.js`: ele é gerado e ignorado pelo Git.

## Arquitetura atual

O desenho predominante é uma separação em camadas:

```text
Obsidian / eventos do Vault
        |
        v
src/main.ts ---> ServiceContainer
                    |
                    +--> VaultService --------+
                    +--> MetadataAnalyzer      |
                    +--> SessionService        +--> StatsCalculator
                    |                                  |
                    +--> StateManager <-------- StatProcessor
                              |
                              v
                    Plugin.saveData(data.json)
```

Responsabilidades:

- `DashboardPlugin` controla o ciclo de vida e o bootstrap.
- `ServiceContainer` instancia e conecta as dependências.
- `VaultEventListener` traduz eventos do Obsidian em operações do domínio.
- `VaultService` lê arquivos, conteúdo, metadados e estrutura do Vault.
- `MetadataAnalyzer` concentra análises de tags e conexões.
- `StatsCalculator` monta métricas tipadas a partir dos serviços.
- `StatProcessor` orquestra cálculos, atualizações incrementais e estado.
- `StateManager` mantém estado em memória, cache por arquivo e persistência com debounce.
- modelos e value objects definem os contratos de dados.
- mappers criam valores vazios e normalizam patches parciais.

Evite colocar regras novas em `main.ts`. A direção preferida é:

1. leitura bruta do Obsidian em `services/` ou `analyzer/`;
2. composição da métrica em `StatsCalculator`;
3. coordenação e atualização de estado em `StatProcessor`;
4. reação a eventos em `VaultEventListener`;
5. contratos em `models/` e valores padrão em `mappers/` ou `datas/`.

## Fluxo de inicialização

Ao carregar o plugin, `DashboardPlugin.onload()`:

1. chama `loadSettings()` e reconstrói `vaultMetricData`;
2. cria o `ServiceContainer`;
3. inicializa estado, serviços, calculadora e processador;
4. cria `VaultEventListener`;
5. registra imediatamente ribbon, comandos e settings, liberando a interface sem aguardar a varredura do Vault;
6. aguarda `Workspace.onLayoutReady()` para não interpretar os eventos `create` da carga inicial como novos arquivos;
7. registra listeners, inicia o rastreamento de sessão e a atualização periódica do tempo ativo;
8. em segundo plano, preenche e persiste datas ausentes dos 30 dias anteriores pela data de modificação ou, como fallback, pela criação dos arquivos, sem substituir valores diários existentes;
9. registra a sessão diária atual preservando valores e minutos ativos já rastreados para hoje (ou semeando um novo dia somente com arquivos criados hoje), executa `statsProcessor.vaultLoad("all")` e força a persistência do resultado.

`vaultLoad("all")`:

1. calcula e armazena `FileMetrics` de cada nota Markdown (excluindo `.excalidraw.md`) no cache em memória em uma única passagem de leitura;
2. deriva `volume` e `estimates` em memória a partir dos `FileMetrics` recém-calculados e carrega `appears`, `streak` e `storageValues` em paralelo;
3. publica cada grupo assim que seu cálculo termina, sem impedir os demais quando um deles falha;
4. como a sessão diária já foi registrada, os cálculos históricos incluem o dia atual.

Mesmo com leitura única por arquivo, trate alterações nessa etapa como sensíveis a desempenho em Vaults grandes.

## Estado e persistência

O Obsidian persiste os dados pelo par `Plugin.loadData()` / `Plugin.saveData()`, normalmente no `data.json` local do plugin. `data.json` contém dados do usuário, está no `.gitignore` e não deve ser versionado, sobrescrito ou usado como fixture.

Contrato persistido em `StorageData`:

```ts
interface StorageData {
	vaultMetrics: VaultMetrics;
	dailyHistory: Record<string, DailyMetrics>;
	settings: DashboardSettings;
}
```

- `vaultMetrics`: snapshot agregado atual.
- `dailyHistory`: histórico indexado por data no formato `YYYY-MM-DD`.
- no primeiro carregamento sem histórico, os 30 dias locais anteriores são criados, inclusive os dias vazios; arquivos Markdown modificados nesse intervalo contribuem com suas métricas atuais para o dia do respectivo `mtime`. Essa reconstrução é uma estimativa, pois o Obsidian não disponibiliza o conteúdo histórico das notas.
- `settings`: contém `idleLimitMinutes`, com padrão de 5 minutos, aplicado ao `SessionService`.
- `fileStatsCacheState`: cache `Map<path, FileMetrics>` somente em memória; não é persistido.

O `StateManager` normaliza o snapshot e cada registro diário carregado, aceita patches e agenda gravação após 2 segundos. Chamadas sucessivas reiniciam o timer. Ao adicionar novos campos persistidos:

As gravações são enfileiradas para preservar sua ordem. O backfill inicial e a carga completa também são explicitamente descarregados para o disco, evitando que o fechamento do Vault durante ou logo após o bootstrap perca os valores calculados.

1. atualize o modelo;
2. atualize `DEFAULT_STORAGE_DATA`;
3. atualize o mapper vazio e o merge;
4. preserve compatibilidade com `data.json` antigo;
5. confirme que o valor é serializável.

Não persista instâncias complexas do Obsidian (`TFile`, `TFolder`, `App`, elementos DOM). Prefira caminhos, nomes, IDs, números, strings e objetos simples.

## Semântica atual das métricas

As definições abaixo descrevem o código existente, não necessariamente a definição final do produto:

- intervalo `today`: arquivos com `mtime` desde o início do dia;
- intervalo `week`: últimos 7 dias contando hoje;
- intervalo `month`: últimos 30 dias contando hoje;
- intervalo `quarter`: últimos 90 dias contando hoje;
- intervalo `semester`: últimos 180 dias contando hoje;
- intervalo `year`: últimos 365 dias contando hoje;
- intervalo `all`: todas as notas Markdown de texto (excluindo desenhos `.excalidraw.md`, tratados como anexos);
- palavras, caracteres e sentenças usam `ContentAnalyzer`, tanto no snapshot quanto no cache e preview;
- BOM UTF-8, frontmatter inicial (inclusive vazio `---\n---`), comentários (`%%...%%`, `<!--...-->`), embeds de imagem, URLs puras e marcações estruturais de Markdown são removidos antes da análise, preservando rótulos visíveis de links e aliases de wikilinks;
- caracteres: conteúdo normalizado sem espaços;
- palavras: grupos Unicode de letras/números, aceitando conectores internos comuns;
- sentenças: segmentos separados por pontuação final ou quebra de linha;
- leitura estimada: 200 palavras por minuto;
- fala estimada: 130 palavras por minuto;
- média diária (`dailyAverageWords`): média móvel de 30 dias (ou da janela do intervalo limitado) considerando dias sem escrita como zero, alinhada entre estado persistido e gráfico da UI;
- sequência de escrita (`Writing streak`): contabiliza apenas dias com conteúdo escrito (`words > 0`, `characters > 0` ou `sentences > 0`), mantendo alinhamento com o heatmap;
- tags (`mostAppearsTag`, `mostAppearsTagInFrontMatter`, `minorAppearsTag`, `totalUniqueTags`): agregação case-insensitive unificada em `MetadataAnalyzer` com suporte a `frontmatter.tags` e `frontmatter.tag`; `minorAppearsTag` avalia conteúdo + frontmatter;
- anexo: qualquer arquivo que não seja nota Markdown de texto (incluindo `.excalidraw.md` e `.canvas`);
- arquivo órfão: sem tags (`tags`/`tag` no frontmatter ou inline), links de saída e backlinks resolvidos; reconciliado em memória em `refreshMetadataMetrics()`;
- pasta mais ativa: caminho da pasta com mais notas Markdown diretas dentro do intervalo solicitado, atualizada também em eventos debounced de `create`, `delete` e `rename`;
- `totalVaultSize`: soma de `file.stat.size` de todos os arquivos, armazenada e retornada em bytes; qualquer conversão para KB, MB ou GB pertence à camada de apresentação;
- tempo ocioso pretendido: 5 minutos;
- heartbeat da sessão: 10 segundos.

Essas definições são inconsistentes em alguns pontos (especialmente palavras e sentenças). Antes de criar cálculos incrementais, centralize ou reutilize a mesma regra para evitar divergência entre a varredura inicial, cache, preview e eventos.

## Eventos registrados

Depois de `Workspace.onLayoutReady()`, `VaultEventListener.init()` usa `plugin.registerEvent()` para garantir limpeza automática e para ignorar os eventos `create` emitidos pelo carregamento inicial do Vault:

- `workspace.quick-preview`: marca atividade e, com debounce de 150ms, atualiza palavras/caracteres/sentenças no cache de preview para projeção ao vivo na UI sem alterar o estado persistido;
- `vault.modify`: aplica o delta serializado de Markdown (atualizando cache antes de emitir `volume`, `estimates`, `dailyHistory[today]`, `streak` e `storageValues`) ou reconcilia o tamanho de anexos;
- `vault.create`: processa Markdown, anexo ou pasta criada;
- `vault.delete`: processa Markdown, anexo ou pasta removida;
- `vault.rename`: move a entrada de cache de Markdown, notifica a view e reconcilia pastas;
- `dispose()`: limpa timers pendentes de debounce (`metadataChangedTimer` e `previewTimer`) no `onunload()`.

Ao adicionar listeners, sempre use `registerEvent`, `registerDomEvent` ou outra API de registro do `Plugin`. Operações frequentes como `modify` devem usar debounce/throttle ou cálculo incremental confiável.

`VaultEventListener.initActivityEvents()` registra atividade por teclado, ponteiro e foco da janela. Ainda não existem listeners dedicados para mudanças do `metadataCache`, abertura de arquivo, blur ou visibilidade da janela.

## Estrutura e inventário arquivo por arquivo

### Raiz

- `AGENTS.md`: este guia. Atualize-o quando a arquitetura, comandos, persistência ou estrutura mudar.
- `README.md`: ainda é majoritariamente o README do sample oficial; não descreve corretamente o produto atual.
- `package.json`: scripts, versão npm e dependências. O nome e descrição ainda são do sample.
- `package-lock.json`: lockfile npm; mantenha sincronizado com `package.json`.
- `manifest.json`: metadados carregados pelo Obsidian, incluindo o link de apoio via Ko-fi em `fundingUrl`.
- `versions.json`: mapeia versão do plugin para versão mínima do Obsidian.
- `version-bump.mjs`: sincroniza a versão npm com manifesto e `versions.json`.
- `esbuild.config.mjs`: bundle de `src/main.ts` para `main.js`.
- `tsconfig.json`: configuração TypeScript, imports absolutos, verificações estritas e bibliotecas `DOM`/`ES2022` para tipar corretamente APIs padrão usadas pelo dashboard.
- `eslint.config.mts`: flat config do ESLint com regras `obsidianmd` e bloqueio de atribuições `any`/`unknown` inseguras.
- `styles.css`: dimensões responsivas e estilos globais da view do dashboard.
- `LICENSE`: licença 0-BSD.
- `.editorconfig`: UTF-8, LF, newline final e tabs de largura 4.
- `.npmrc`: remove o prefixo `v` das tags geradas pelo npm.
- `.gitignore`: ignora dependências, build, mapas e dados locais.
- `.github/workflows/lint.yml`: instala, compila e executa lint em Node 20 e 22 para pushes e PRs.
- `.github/workflows/release.yml`: em tags, compila com Node 24, atesta artefatos e cria draft release com `main.js`, `manifest.json` e CSS opcional.
- `main.js`: bundle local gerado; não editar nem commitar.
- `data.json`: estado local real do plugin; ignorado e potencialmente privado.

### Entrada e configuração

- `src/main.ts`: classe `DashboardPlugin`, carregamento/gravação dos dados e bootstrap. Deve permanecer pequeno e focado no lifecycle.
- `src/settings.ts`: aba de configuração do limite de inatividade.
- `src/commands/DashboardCommands.ts`: registra o comando para abrir o dashboard obrigatoriamente no painel lateral esquerdo; o ID legado da direita permanece como alias para preservar atalhos existentes.
- `src/commands/VaultCommands.ts`: registra o comando `refresh-vault-metrics`.

### Eventos e orquestração

- `src/events/VaultEventListener.ts`: registra eventos do workspace/Vault e encaminha alterações ao processador.
- `src/orchestrators/StatsProcessor.ts`: coordena carga inicial, carregamento individual dos grupos de `VaultMetrics`, métricas diárias, preview e processamento de criação/exclusão. O nome exportado é singular: `StatProcessor`.

### Views

- `src/views/DashboardView.ts`: orquestrador enxuto da `ItemView` responsável pelo ciclo de vida da view, alternância de modo (painel lateral vs. workspace central), `ResizeObserver` nos cards `daily-average` e `streak`, debounce de eventos do Vault (`create`, `delete`, `rename`, `modify`) e assinatura reativa do `StateManager`; mantém a re-exportação de `DASHBOARD_VIEW_TYPE`, `DASHBOARD_ICON_ID` e `openDashboardView` para compatibilidade com `main.ts` e `DashboardCommands.ts`. Registra a view e o layout-base compacto do dashboard, seus identificadores e a abertura em qualquer painel lateral; a aba pode ser movida pelo drag-and-drop nativo do Obsidian.
- `src/views/config/DashboardLayoutConfig.ts`: concentra constantes e contratos visuais da view (`DASHBOARD_VIEW_TYPE`, `DASHBOARD_ICON_ID`, `DASHBOARD_CARD_LAYOUT`, tipos `DashboardCardModifier`/`DashboardCardKey`/`DashboardCardDefinition`/`DashboardCardElements`, paletas de cores e rótulos de tipos de arquivo).
- `src/views/controllers/DashboardViewLauncher.ts`: controlador de abertura/revelação com guarda singleton (`openDashboardView`); a abertura pela ribbon ou por comando é serializada, usa obrigatoriamente a sidebar esquerda e sempre revela a folha existente, inclusive quando ela está recolhida; falhas de abertura são registradas e exibidas ao usuário.
- `src/views/formatters/DashboardFormatters.ts`: helpers puros de formatação e escala para apresentação (`getPaletteColor`, `formatRelativeTime`, `formatSummaryRatio`, `formatTrendPercentage`, `formatStorageSize`, `getEstimatedTimeSeconds`, `formatEstimatedTime`, `getDailyWordsAxisMaximum`, `formatDailyWordsAxisValue`, `parseDailyWordsDate`).
- `src/views/DashboardViewData.ts`: barrel de compatibilidade que re-exporta os tipos e provedores de dados transitórios exclusivos da apresentação a partir de `views/data/DashboardActivityData` e `views/data/DashboardVaultData`; esses dados não integram nem são persistidos em `VaultMetrics`.
- `src/views/data/DashboardActivityData.ts`: deriva métricas transitórias de atividade diária e histórico recente (`getDashboardDailyAverageWords`, `getDashboardRecentActivities`).
- `src/views/data/DashboardVaultData.ts`: deriva métricas transitórias do Vault e arquivos (`getDashboardFileTypes`, `getDashboardTopFolders`, `getDashboardTopNotes`, `getDashboardLastModifiedFiles`).
- `src/views/components/`: renderizadores DOM puros e sem estado para o cabeçalho e os cards do dashboard:
  - `DashboardOverviewHeader.ts`: cabeçalho de visão geral exibido no modo de workspace central;
  - `SummaryMetricCard.ts`: renderizador compartilhado para `Words`, `Folders`, `Vault size`, `Characters`, `Files` e `Words per file`;
  - `EstimatedTimeCard.ts`: card combinado de tempo estimado com barras segmentadas proporcionais para leitura e fala;
  - `DailyAverageWordsCard.ts`: gráfico diário de 30 dias com eixos, variação percentual e barras proporcionais à largura do card;
  - `WritingStreakCard.ts`: calendário heatmap de sequência de escrita responsivo a largura e altura;
  - `FileTypesCard.ts`: distribuição por tipos de arquivo (`Markdown`, `Canvas`, `Excalidraw`, `Other`);
  - `TagInsightsCard.ts`: insights de tags do Vault e frontmatter com bloco inferior separado no workspace central;
  - `VaultInsightsCard.ts`: pasta mais ativa persistida e notas Markdown modificadas mais recentemente;
  - `RecentActivityCard.ts`: lista de atividades recentes com alternância de 1/2 colunas e botão inferior no workspace central;
  - `RankingListCard.ts`: cards de ranking `Top folders` e `Top notes`.
- o layout-base possui seis regiões em duas colunas e quatro linhas; entre 350px e 469px e somente com pelo menos 680px de altura, as duas linhas superiores e a fileira de detalhes preservam seus cards e recebem um terceiro card de insights de tags, formando um grid intermediário de três colunas; ao alcançar 850px de altura, o estado lateral completo também adiciona um segundo card largo antes dos detalhes; as linhas superiores mantêm 110px.
- o calendário de `Writing streak` adiciona semanas conforme a largura disponível, limitado visualmente aos últimos 365 dias; na área central, depois de acomodar o ano, as células crescem conforme a largura e a altura disponíveis.
- `Daily average words` deriva do histórico persistido duas janelas consecutivas de 30 dias, incluindo dias sem atividade como zero; a janela atual produz o valor e as barras, e a anterior produz a variação percentual. O valor numérico ocupa uma linha acima do gráfico, que usa toda a largura útil do card; a quantidade de barras estreitas acompanha o tamanho real do card, limitada aos 30 dias atuais.
- `Estimated time` lê `estimatedReadingTime` e `estimatedSpeakingTime` do grupo persistido `estimates` e divide o card lateral igualmente entre leitura e fala; cada tempo possui uma barra de vinte segmentos, preenchida proporcionalmente ao maior dos dois tempos. No workspace central, o card combinado permanece oculto porque as duas métricas ocupam resumos próprios, preservando suas barras.
- a primeira fileira começa com `Words` de `volume.snapshot.totalWords`, `Folders` de `volume.totalFolders` e, quando a terceira coluna está disponível, `Vault size` de `volume.totalVaultSize`; a segunda exibe `Characters` de `volume.snapshot.totalCharacters`, `Files` de `volume.totalFiles` e `Words per file` de `volume.averageWordsPerFile`. Todos reutilizam o mesmo renderizador, formatação numérica e escala tipográfica baseada no tamanho do card; seus rodapés apresentam razões derivadas, incluindo palavras por sentença em `Words`, notas Markdown por pasta em `Folders` e todos os arquivos por pasta em `Files`. O card de média reutiliza a tendência de escrita dos períodos atual e anterior de 30 dias.
- `Recent activity` começa com uma lista vertical; entre 320px e 469px, enquanto a fileira ainda tiver dois cards, distribui os dez registros em duas colunas de cinco. Quando altura e largura permitem revelar o terceiro card, retorna a uma lista vertical. O botão inferior apenas visual para consultar toda a atividade aparece exclusivamente no workspace completo; nos layouts laterais, a lista continua ocupando o espaço disponível.
- `Tag insights` lê do grupo persistido `appears` as tags mais usadas no Vault e no frontmatter, a tag menos usada e o total de tags únicas. Nos estados laterais de três colunas, as quatro métricas usam o mesmo formato de lista; no workspace completo, o total sai da lista e ocupa um bloco inferior separado, com divisor e valor destacado.
- próximo ao limite visual, a partir de 470px internos, o estado expandido usa três colunas: seis resumos, dois cards largos, três detalhes e o streak completo; sua página tem altura própria e rolagem quando necessário.
- quando a view está na área central, a hierarquia do `WorkspaceLeaf` ativa um cabeçalho com título e subtítulo seguido por cinco linhas de cards em uma malha de 24 colunas: duas fileiras de quatro resumos; gráfico diário, insights de tags, insights do Vault e atividade recente; streak; e três cards de ranking. `Vault insights` mostra a pasta mais ativa persistida e deriva do `mtime` os três arquivos Markdown modificados mais recentemente. Na última linha, o primeiro card mostra as cinco pastas com mais arquivos, incluindo arquivos das subpastas; o último mostra as cinco notas com mais caracteres. As listas derivadas na apresentação não integram `VaultMetrics`, e seus botões inferiores ainda são apenas visuais. O dashboard completo e seu grid são centralizados, possuem moldura arredondada e são limitados a 1000px de largura, impedindo novas expansões visuais acima desse limite. O card lateral de tempo estimado é desmembrado visualmente nos cards de leitura e fala, enquanto `File types` fica oculto nesse modo. Mover a aba entre a área central e os painéis recalcula esse modo.
- nos painéis laterais, a largura visual do dashboard é limitada a 480px; a área central não usa esse limite.

### Serviços e análise

- `src/services/ServiceContainer.ts`: composition root/DI manual do plugin.
- `src/services/VaultService.ts`: consultas ao Vault, leitura de conteúdo e cálculos de baixo nível. É o maior arquivo e deve ser dividido se continuar crescendo.
- `src/services/StatsCalculator.ts`: produz `FileMetrics`, `DailyMetrics` e os grupos internos de `VaultMetrics`.
- `src/services/SessionService.ts`: heartbeat e atividade/ociosidade da sessão.
- `src/analyzer/ContentAnalyzer.ts`: regra única e pura para palavras, caracteres e sentenças.
- `src/analyzer/MetadataAnalyzer.ts`: tags de frontmatter, tags únicas e detecção de arquivo órfão.

### Estado, dados e conversão

- `src/state/StateManager.ts`: fonte de verdade em memória, cache por caminho (base + preview), getters projetados ao vivo (`getLiveVaultMetricsState`, `getLiveDailyMetricsState`, `getLiveFilesStats`) e persistência com debounce.
- `src/state/LiveMetricsProjector.ts`: projeção pura e não destrutiva dos deltas de `quick-preview` sobre `VaultMetrics`, `dailyHistory[today]` e `FileMetrics` sem disparar gravação em disco.
- `src/utils/Logger.ts`: logger estruturado para lifecycle, eventos e emissões de estado; não deve registrar conteúdo de notas.
- `src/datas/VaultMetricData.ts`: `StorageData` e valores persistidos padrão; reutiliza `VaultMapper.getEmptyVaultMetrics()` como fonte única do snapshot vazio.
- `src/mappers/VaultMapper.ts`: objeto vazio e merge seguro de grupos de `VaultMetrics`.
- `src/mappers/DailyMapper.ts`: objetos vazios e normalização de `DailyMetrics`/`FileMetrics`.

### Modelos

- `src/models/ActivityMetrics.ts`: contratos normalizados de métricas diárias datadas e períodos agregados de atividade.
- `src/models/VaultMetrics.ts`: contrato agregado, dividido em `volume`, `estimates`, `appears`, `streak` e `storageValues`.
- `src/models/DailyMetrics.ts`: totais e tempo de uma data.
- `src/models/FileMetrics.ts`: métricas e identidade de um arquivo.
- `src/models/DashboardSettings.ts`: contrato e padrão das configurações.
- `src/models/value_objects/ReadingTime.ts`: horas, minutos, segundos e total em segundos.
- `src/models/value_objects/TagType.ts`: nome e contagem de tag. O tipo atual se chama `tagType`.
- `src/models/value_objects/TimeRange.ts`: fonte única dos intervalos predefinidos, suas quantidades de dias, o tipo `TimeRange` e `DateBounds`.

### Recursos

- `src/assets/icons/DashboardIcon.ts`: registra o cristal roxo com barras de métricas usado de forma consistente na view, ribbon, comandos e cabeçalho.

## Estado conhecido e débitos técnicos

Não esconda, contorne silenciosamente nem confunda estes problemas com regressões introduzidas por uma tarefa nova. Confirme o baseline antes de corrigi-los.

### Build e lint

No estado atual, `npm run build` e `npm run lint` passam. Preserve esse baseline.

### Lifecycle e composição

- comandos, settings tab e ícone estão registrados; `Words`, `Folders`, `Vault size`, `Characters`, `Files`, `Words per file`, `Estimated time`, `Daily average words`, `File types`, `Tag insights`, `Recent activity` e `Writing streak` já possuem apresentação no layout-base;
- timers e eventos possuem cleanup pelo lifecycle do plugin;
- mudanças no limite de inatividade afetam a sessão atual sem exigir reload.

### Estado e atualização incremental

- o carregamento aceita a chave atual `vaultMetrics` e a chave legada `vaultMetricData`;
- modificações, criações, exclusões e renomeações de Markdown são serializadas em fila (`mutationQueue`) e só aplicam deltas incrementais após a carga inicial popular o cache, atualizando `fileStatsCacheState` antes de emitir estado;
- edições, criações e exclusões de Markdown atualizam incrementalmente `volume`, `estimates`, `dailyHistory[today]`, `streak` e `storageValues`;
- criação, exclusão, modificação de anexos, pastas e rename possuem tratamento;
- o cache de preview é separado do cache-base usado nos deltas, projetado ao vivo para a view via `LiveMetricsProjector` e limpo automaticamente ao confirmar `setFileCache`;
- `activeMinutes` acumula entre múltiplas sessões no mesmo dia e reinicia o acumulador na virada de meia-noite;
- `StateManager.flushPendingSave()` e `VaultEventListener.dispose()` são chamados no unload;
- datas persistidas usam chave ISO (`YYYY-MM-DD`).

### Cálculos

- streak, maior streak, média diária (janela móvel de 30 dias alinhada com a UI) e dias/semanas/meses mais ativos são calculados a partir do histórico diário persistido e atualizados incrementalmente nas mutações de conteúdo.
- `vaultLoad` lê cada nota Markdown uma única vez para popular o cache e derivar `volume` e `estimates` em memória.
- tags, pasta mais ativa e contagem de órfãos são reconciliados via `refreshMetadataMetrics()` em eventos debounced de `metadataCache`, `create`, `delete` e `rename`.

### Metadados e release

- o ID definitivo atual é `dynamic-dashboard`; a pasta local de desenvolvimento ainda se chama `obsidian-sample-plugin`;
- `README.md` e `styles.css` ainda carregam conteúdo do sample;
- `package.json`, `manifest.json` e `versions.json` estão alinhados em `1.0.3`, com Obsidian mínimo `1.7.2` (mantendo o registro histórico `1.0.0`: `1.6.6` em `versions.json`).
- preserve o ID definitivo depois do primeiro release e use SemVer sem prefixo `v`.

## Regras para alterações futuras

- Leia este arquivo e os módulos envolvidos antes de editar.
- Preserve alterações existentes do usuário; não reverta arquivos fora do escopo.
- Mantenha `main.ts` apenas como lifecycle/composition root.
- Prefira interfaces com nomes em PascalCase (`TagType`, `StatusBarMetrics`) em código novo.
- Evite `any`; modele settings e payloads persistidos.
- Use `boolean`, não o wrapper `Boolean`.
- Mantenha IDs de comandos estáveis depois de publicados.
- Use mensagens de UI curtas, em sentence case e consistentes no mesmo idioma.
- Não adicione rede, telemetria ou serviços externos sem necessidade visível, opt-in e documentação.
- Não leia/escreva fora do Vault para funcionalidades do plugin.
- Não execute código remoto nem implemente atualização fora do fluxo normal de releases.
- Registre todos os eventos, DOM listeners e timers com mecanismos que permitam cleanup.
- Para métricas caras, leia cada arquivo uma vez por ciclo quando possível e derive vários valores do mesmo conteúdo.
- Separe arquivos que ultrapassem aproximadamente 200–300 linhas.
- Ao mudar semântica de métrica, documente a definição e adicione teste para limites (Vault vazio, Unicode, frontmatter, arquivos sem conteúdo e intervalos de data).
- Não edite artefatos gerados nem dados do usuário.

## Checklist de validação

Depois de uma mudança:

1. execute `npm run build`;
2. execute `npm run lint`;
3. diferencie erros preexistentes de erros introduzidos;
4. para mudanças de persistência, teste carga com dados ausentes e dados antigos;
5. para eventos, teste create/modify/delete/rename e unload/reload sem listeners ou timers duplicados;
6. para métricas, teste Vault vazio e pelo menos um arquivo Markdown com frontmatter, tags e links;
7. valide manualmente copiando `main.js`, `manifest.json` e `styles.css` para a pasta do plugin e recarregando o Obsidian.

Artefatos obrigatórios de release: `main.js`, `manifest.json` e `styles.css` quando presente. A tag do GitHub deve ser exatamente a versão do manifesto, sem `v`.
