# Trama — Humor e contexto

Versão 0.14.2 de um diário pessoal de humor e contexto, com armazenamento local-first e sincronização criptografada opcional via Supabase. O nome Trama representa os fios que podem ligar situações, pensamentos, emoções, respostas e consequências ao longo do tempo — sem presumir que exista uma explicação única para eles.

## Executar localmente

Com Python instalado, na pasta do projeto execute:

```bash
python -m http.server 8000
```

Abra `http://localhost:8000`. O modo PWA/offline exige servir os arquivos por HTTP e realizar a primeira visita online.

A estrutura de pastas e as responsabilidades dos arquivos estão descritas em [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Funcionalidades

- Registro diário de humor, energia, tensão, intensidade emocional, emoções, acontecimentos, fatores do dia e observações.
- Registro opcional de até cinco momentos por dia, organizados como situação, pensamentos, emoções/sensações, vontade/impulso, resposta, consequência e apoio/necessidade. Cada etapa pode ficar vazia.
- Edição, consulta e exclusão de registros; calendário e busca no histórico.
- Navegação adaptada para telas pequenas, com acesso visível às configurações e rótulos acessíveis nos controles principais.
- Resumo dos últimos sete dias e análises de 14, 30 ou 90 dias.
- Comparações exploratórias entre contextos, acontecimentos e emoções e as médias de humor, energia, tensão e intensidade da vontade/impulso, com amostras mínimas e sem inferência causal.
- Sequência temporal de dias com momentos de intensidade 4 ou 5, com o registro do dia anterior e do dia seguinte.
- Identificação de expressões literais que se repetem em dias diferentes.
- Exploração de cada recorrência com a sequência completa disponível: registro anterior, todos os momentos do dia da ocorrência (com a expressão destacada) e registro posterior.
- Relatório imprimível do período selecionado, que pode ser salvo como PDF pelo navegador. As sequências de recorrências no relatório são limitadas às expressões e ocorrências mais frequentes para evitar duplicação excessiva.
- Exportação JSON e CSV; importação com validação e confirmação de substituições. Alterar a data de um registro o move para a nova data, pedindo confirmação se já existir outro registro no destino.
- Armazenamento local-first e cache PWA isolado para uso offline após a primeira visita; a atualização não remove caches de outras aplicações no mesmo domínio.
- Login por e-mail e senha com sessão persistente neste navegador; a sessão é renovada automaticamente sem pedir login a cada abertura.
- Sincronização criptografada opcional entre dispositivos. O conteúdo é cifrado no navegador com AES-GCM antes de ser enviado; a chave é derivada com PBKDF2-SHA-256 (310 mil iterações) a partir de uma frase de recuperação que não é enviada ao servidor.
- Sincronização automática ao abrir/retomar o app, voltar a ficar online e após alterações locais; botão para sincronizar manualmente também disponível.
- Exclusões são sincronizadas por marcadores de remoção; conflitos de edição por data usam o registro com `updatedAt` mais recente.

## Identidade visual

A identidade Trama mantém a paleta suave já usada pelo projeto: verde-sálvia (`#577b6e`), verde profundo (`#3f6256`), fundo areia (`#f6f4ef`) e superfícies claras (`#fffefa`). O símbolo entrelaçado representa diferentes partes de uma experiência que podem ser observadas em conjunto.

## Privacidade e limites

- Sem ativar a sincronização, os dados ficam apenas no armazenamento local do navegador. Limpar os dados do site pode apagá-los; mantenha backups JSON.
- Com sincronização, os dados enviados ao Supabase ficam cifrados no cliente; o servidor guarda ciphertext, salt e IV. A frase de recuperação não é transmitida.
- A sessão de autenticação fica neste navegador; cada aparelho exige um login inicial. Os registros e a chave de criptografia local são separados por conta neste dispositivo. Sair encerra a sessão, sem apagar os registros locais nem a cópia remota.
- Guarde a frase de recuperação fora do dispositivo. Se perdê-la e não houver uma cópia local já desbloqueada, os dados remotos não poderão ser recuperados.
- O acesso offline continua disponível. Alterações feitas offline são enviadas quando a conexão voltar e a sessão continuar válida.
- O conteúdo local não é criptografado pelo Trama. Proteja o aparelho e a conta do sistema operacional.
- O aplicativo não envia registros ao servidor quando a sincronização está desativada. Quando ativada, somente o conteúdo criptografado é enviado ao Supabase. O aplicativo não substitui acompanhamento profissional.
- As recorrências são comparações literais, não interpretação semântica. Textos parecidos escritos de formas diferentes não são agrupados.
- “Antes” e “depois” referem-se a datas do calendário, não a horários exatos. Dias sem registro são apresentados como ausência de informação, não como ausência de experiência.
- As sequências descrevem o contexto registrado e não estabelecem causa ou efeito.

## Compatibilidade de dados

O formato de dados continua na versão 3. A chave de armazenamento local foi mantida para que os registros e as preferências existentes sejam preservados ao atualizar o projeto. Backups anteriores continuam compatíveis; registros antigos recebem uma lista de momentos vazia.

## Sincronização e concorrência

- Cada conta tem seu próprio conjunto de registros locais e sua própria chave criptográfica no IndexedDB.
- Ao alternar de conta no mesmo navegador, o conjunto local anterior é preservado e o conjunto da conta seguinte é carregado sem mesclagem automática.
- A gravação remota usa `trama_sync_save_v1` com revisão esperada. Uma gravação concorrente desatualizada é rejeitada e o cliente tenta reler e mesclar até três vezes.
- A sessão é renovada usando Web Locks quando disponíveis, reduzindo corridas de refresh entre abas. Navegadores sem Web Locks usam fallback sem coordenação distribuída.

## Verificação funcional

Com o servidor local em execução, abra `http://localhost:8000/tests/qa-runner.html` para executar a bateria assistida de verificações de compatibilidade, registro estruturado, recorrências, sequências e relatório. **Execute em uma janela anônima ou perfil separado:** o runner grava dados de teste no armazenamento local do mesmo domínio e pode substituir os registros desse navegador.
