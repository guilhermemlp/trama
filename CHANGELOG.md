# Changelog

## 0.14.2 — orientação de cadastro

- Ajusta a mensagem após solicitação de cadastro para não afirmar que um e-mail foi enviado quando o Auth pode estar tratando uma conta já existente.
- Orienta o usuário a entrar caso já possua conta.

## 0.14.1 — correção visual da sincronização

- Reorganiza o cartão de sincronização para ocupar a largura disponível, sem comprimir status, formulário ou painel da conta.
- Ajusta campos e botões para telas pequenas, com quebra responsiva e prevenção de transbordamento.
- Atualiza o cache do service worker para garantir que os arquivos novos sejam carregados.

## 0.13.0 — Sincronização criptografada opcional

- Adicionada autenticação Supabase por e-mail e senha com sessão persistente e renovação automática.
- Adicionada sincronização opcional entre dispositivos com criptografia AES-GCM no navegador.
- A chave é derivada de uma frase de recuperação via PBKDF2-SHA-256 (310.000 iterações); a frase nunca é enviada ao Supabase.
- Sincronização automática ao iniciar/retomar o app, recuperar conexão e após alterações locais.
- Exclusões sincronizadas por marcadores de remoção e conflitos por data resolvidos pelo `updatedAt` mais recente.
- Mantido o armazenamento local e o formato de registros v3; sincronização não é obrigatória para usar o diário.
- Criada tabela `public.trama_sync_v1` com RLS e políticas por `auth.uid()`.

## 0.12.0 — auditoria de fluxo, proteção de dados e acessibilidade

- Evita sobrescrita silenciosa quando um novo registro é direcionado para uma data já ocupada; solicita confirmação antes de substituir.
- Ao corrigir a data de um registro existente, move o registro e remove a data original, evitando duplicação involuntária.
- Isola a leitura e limpeza do cache PWA aos caches desta aplicação e de suas versões antigas; não limpa caches de outros aplicativos no mesmo domínio.
- Atualiza os rótulos do eixo horizontal dos gráficos para dia/mês, evitando confusão entre meses.
- Identifica o grupo de humor para tecnologias assistivas e torna o controle de modo simplificado nomeado e alcançável por teclado.
- Nomeia a observação diária, os controles de navegação do calendário e o acesso às configurações; o ícone de configurações fica mais reconhecível em telas estreitas.
- Melhora a legibilidade de informações auxiliares em telas estreitas.
- Mantém chave de armazenamento e formato de dados, sem migração.


## 0.11.0 — Trama: identidade e exploração de recorrências

- Renomeia a experiência para **Trama — Humor e contexto**, com símbolo entrelaçado e identidade visual baseada na paleta verde-sálvia e areia já utilizada.
- Mantém a estrutura visual e a paleta de cores, atualizando marca, ícone, título, manifesto PWA, nome de exportações e identificação do relatório.
- Em cada expressão recorrente, permite abrir a sequência completa de cada ocorrência: dia anterior, todos os momentos do dia correspondente e dia seguinte.
- Destaca visualmente o campo e o momento em que a expressão recorrente foi encontrada.
- Inclui as sequências no relatório imprimível, com limite de até oito expressões e três ocorrências por expressão para manter o documento utilizável.
- Mantém a chave de armazenamento local e a versão do formato de dados, preservando registros e preferências existentes.
- Atualiza o cache do service worker para evitar servir arquivos antigos após a atualização.


## 0.10.0 — 04/12/2026
- Identifica frases literalmente repetidas nos campos dos momentos, exigindo ocorrência em pelo menos dois dias distintos.
- Normaliza somente maiúsculas/minúsculas e espaços; não agrupa textos semanticamente parecidos nem altera os registros originais.
- Permite abrir cada expressão para conferir datas e o restante do contexto registrado.
- Inclui as recorrências no relatório imprimível e atualiza o cache PWA.
- Mantém o formato de dados, o armazenamento local e a compatibilidade com backups anteriores.

## 0.9.0 — 04/12/2026
- Adiciona uma linha do tempo em torno dos dias com momentos pontuados em intensidade 4 ou 5: dia anterior, descrição do momento e dia seguinte.
- Compara médias de humor, energia e tensão nas três etapas, exibindo a quantidade de dias com dados em cada média.
- Usa o registro da data imediatamente anterior e posterior; não presume horários nem interpreta ausência de registro como ausência de acontecimentos.
- Inclui a sequência temporal no relatório imprimível e atualiza o cache PWA.
- Mantém o formato de dados e a compatibilidade com backups anteriores.
- Corrige a identificação do botão de relatório para que ele continue disponível após a impressão.

## 0.8.0 — 04/12/2026
- Adiciona comparações exploratórias entre marcadores de contexto, acontecimentos e emoções e as médias de humor, energia, tensão e intensidade média das vontades/impulsos registrados.
- Exige ao menos três dias em cada grupo e diferença mínima de 0,5 ponto; campos vazios não entram como ausência do marcador.
- Resume a quantidade de momentos observados e a intensidade das vontades/impulsos informadas.
- Inclui as comparações exploratórias no relatório imprimível e atualiza o cache PWA.
- Corrige transbordamento horizontal em telas estreitas na lista recente e na navegação inferior.
- Mantém o armazenamento local e a compatibilidade com backups anteriores.

## 0.7.0 — 04/12/2026
- Adiciona registro opcional de até cinco momentos por dia, com sequência situação → pensamentos → emoções/sensações → vontade/impulso → resposta → depois → apoio/necessidade.
- Permite preencher somente as etapas que fizerem sentido; não rotula experiências nem sugere diagnóstico.
- Exibe os momentos no detalhe do registro e inclui seus conteúdos na busca do histórico e nas exportações CSV/JSON.
- Adiciona relatório imprimível do período selecionado (14, 30 ou 90 dias), com resumo descritivo e registros diários; pode ser salvo como PDF pelo navegador.
- Atualiza o formato de dados para versão 3, mantendo compatibilidade com backups anteriores.
- Atualiza o cache PWA.

## 0.6.0 — preservação e exportação
- Exportação CSV e melhorias na validação de importação.

## 0.5.0 — diferenciação de dimensões
- Diferencia humor, emoções, intensidade, energia, tensão, acontecimentos e fatores do dia.
- Atualiza o formato de backup mantendo compatibilidade com cópias anteriores.

## 0.4.0 — acompanhamento temporal
- Resumo dos últimos sete dias e análise por períodos de 14, 30 ou 90 dias.

## 0.3.0 — simplificação do registro
- Campos opcionais recolhíveis, busca no histórico e calendário visual.

## 0.2.0 — segurança dos registros
- Validação de importação, datas e operações de edição e exclusão.

## 0.1.0 — base inicial
- Registro diário, histórico, calendário, gráficos básicos e armazenamento local.
