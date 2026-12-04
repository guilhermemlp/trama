# Arquitetura do Trama

O Trama é uma aplicação estática, local-first e sem etapa de build. A estrutura mantém o projeto executável com um servidor HTTP simples e evita dependências externas no cliente.

## Estrutura

```text
trama/
├── index.html
├── manifest.webmanifest
├── sw.js
├── assets/
│   ├── css/
│   │   └── styles.css
│   ├── icons/
│   │   └── icon.svg
│   └── js/
│       ├── app.js
│       └── sync.js
├── docs/
│   └── ARCHITECTURE.md
├── tests/
│   └── qa-runner.html
└── supabase/
    └── migrations/
```

## Responsabilidades

- `index.html`: estrutura semântica das telas, formulários, navegação e pontos de montagem da interface.
- `assets/css/styles.css`: identidade visual, componentes, estados e adaptação responsiva.
- `assets/js/app.js`: fluxo principal da aplicação, registros, histórico, análises, relatórios e importação/exportação.
- `assets/js/sync.js`: autenticação, sessão, criptografia no cliente e sincronização opcional com Supabase.
- `manifest.webmanifest`: metadados e instalação como PWA.
- `sw.js`: cache dos recursos estáticos e suporte offline.
- `supabase/migrations/`: histórico versionado do esquema e das funções do banco.
- `tests/`: verificações funcionais assistidas. O runner usa o mesmo armazenamento local da aplicação; deve ser executado em janela anônima ou perfil separado.

## Fluxo de inicialização

1. O navegador carrega o HTML e o CSS.
2. `sync.js` prepara autenticação e sincronização.
3. `app.js` carrega os registros locais, conecta os eventos e renderiza as telas.
4. O service worker é registrado para armazenar os recursos estáticos e permitir abertura offline após a primeira visita.

## Dados e privacidade

- Os registros locais continuam na chave legada `diario-humor-contexto-v1`; a reorganização de pastas não altera nem migra dados.
- A sessão de autenticação fica no armazenamento local do navegador.
- A chave criptográfica local fica no IndexedDB.
- A sincronização remota é opcional e usa a tabela `public.trama_sync_v1`.
- O service worker permanece na raiz para manter o escopo da PWA e controlar as rotas do aplicativo.

## Direção de evolução

Esta etapa organiza os arquivos por responsabilidade física sem alterar a lógica de negócio ou o formato dos dados. A próxima refatoração pode extrair módulos menores de domínio — armazenamento e validação, registros, histórico, análises e relatórios — mantendo contratos explícitos entre eles. Essa divisão deve ser acompanhada por testes de regressão antes de remover o código antigo.
