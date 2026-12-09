# Dead Days / KAI-0 — Arquitetura revisada (Pix + Chat)

## Observação sobre o estado atual
Este projeto do Lovable está vazio (nenhum app criado ainda). Os módulos de sobrevivência, personalidade do KAI-0 e mundo apocalíptico não existem aqui. Se estiverem em outro projeto, envie o nome ou o código para que sejam importados e preservados; caso contrário, a primeira etapa cria uma base mínima deles.

## Visão geral

```text
 Espectador ──Pix──> Asaas (Sandbox) ──webhook──┐
                                                ▼
 Chat (simulador / adaptador futuro) ──> Filtro ──> CENTRAL DE EVENTOS (fila única)
                                                         │ valida, limita, ordena
                                                         ▼
                                                  Motor do jogo ──> Mundo
                                                         │
                                                         ▼
                                                  KAI-0 (reação verbal)
 Painel admin: simular, pausar, ativar efeitos, ver fila e histórico
```

## Módulos
1. Pix (Asaas Sandbox): cria uma cobrança Pix por ação, mostra QR Code e código copia-e-cola, confirma pelo webhook e por verificação periódica.
2. Catálogo de interações: efeitos configuráveis (Ajuda: Suprimentos, Kit médico, Sinalizador, Proteção de abrigo; Sabotagem: Barulho, Apagão, Horda de zumbis), cada um com preço, efeito fixo descrito ao pagador, intervalo mínimo e ativo/inativo.
3. Chat: simulador de comentários, filtros (spam, repetição, palavras proibidas, tamanho), moderação manual, votações gratuitas (ex.: !votar abrigo), adaptador neutro para futura conexão oficial a plataformas de live. Sem scraping.
4. Central de eventos: fila única; todo evento passa por ela antes do motor.
5. KAI-0: recebe evento + contexto do mundo e gera fala via IA, mantendo a personalidade.
6. Painel de controle: protegido por login de administrador.

## Banco de dados (Lovable Cloud)
- effects: id, slug, nome, categoria (ajuda/sabotagem), descrição do efeito, preço em centavos, cooldown_segundos, limite_por_hora, ativo, parâmetros (json).
- pix_orders: id (referência externa enviada ao Asaas), effect_id, nome do apoiador (opcional, com consentimento de exibição), valor em centavos, status (pending, paid, expired, cancelled, refunded, disputed), asaas_customer_id, asaas_payment_id, qr_payload, expira_em, criado/atualizado.
- payment_webhook_events: id do evento Asaas (único), tipo, payload, recebido_em, processado — garante idempotência.
- chat_messages: id, fonte (simulador/plataforma), autor, texto, status (aprovada, bloqueada, pendente), motivo do bloqueio, recebida_em.
- votes / vote_sessions: votação aberta, opções, votos por autor (um voto por autor por sessão).
- game_events (central): id, fonte (pix, chat, voto, admin), tipo de ação, payload, recebido_em, status (queued, validated, executing, done, rejected, reverted), pix_order_id (quando houver), chave de idempotência única, motivo de rejeição.
- kai_responses: event_id, texto, contexto usado, criado_em.
- system_settings: interações pausadas, pix pausado, chat pausado, limites globais.
- user_roles: papéis de administrador (separados do perfil).

## Fluxo de pagamento
```text
1. Espectador escolhe efeito → servidor calcula valor pelo catálogo (nunca do navegador)
2. Cria pix_order "pending" → cria cobrança PIX no Asaas com externalReference = id do pedido
3. Mostra QR Code / copia-e-cola; página consulta o próprio pedido (Asaas no máx. a cada 15-30s)
4. Asaas envia webhook → confere token secreto → busca o pagamento no Asaas
5. Confere status RECEIVED/CONFIRMED e valor exato → update protegido pending→paid
6. Só se a linha mudou: cria game_event (chave = id do pedido) na central
7. Vencido: expired. Cancelado/excluído: cancelled. Estorno: refunded + evento de reversão quando possível
```
Uma verificação diária confirma pagamentos que o webhook perdeu.

## Fluxo de eventos
```text
Entrada → validação (efeito ativo? sistema pausado? cooldown? limite/hora?)
       → fila ordenada por chegada → motor aplica efeito determinístico
       → KAI-0 comenta → status done / rejected
```
Evento pago rejeitado por cooldown fica em espera na fila (não é descartado), pois já foi pago.

## Segurança
- Chaves do Asaas e da IA só no servidor (conexão Asaas + segredos); nada no navegador.
- Webhook em rota pública que exige token secreto no cabeçalho; resposta 401 se não bater.
- Status do pagamento sempre re-consultado no Asaas, nunca confiado só no corpo do webhook.
- Idempotência em três níveis: id do evento do webhook, update protegido do pedido, chave única do game_event.
- Valor sempre calculado no servidor.
- Painel e ações administrativas restritos a administradores (papéis em tabela própria, regras de acesso no banco).
- Filtros de chat antes de qualquer texto chegar ao KAI-0; textos de usuários tratados como dados, não instruções.
- Apenas Sandbox nesta fase; nenhuma cobrança real.

## Ordem de implementação
1. Criar o app e importar/criar base dos módulos de sobrevivência, KAI-0 e mundo.
2. Ativar Lovable Cloud; tabelas, papéis de admin e login do painel.
3. Catálogo de efeitos + central de eventos + motor aplicando efeitos (testável só pelo painel).
4. Painel: fila, histórico, pausar, ativar/desativar efeitos, simular pagamento.
5. Módulo de chat: simulador, filtros, moderação, votações.
6. KAI-0 reagindo aos eventos via IA, com teste no painel.
7. Conectar Asaas Sandbox: cobrança Pix, tela de QR Code, consulta periódica.
8. Publicar o app e registrar o webhook; verificação diária; estornos e expirações.
9. Adaptador de plataformas de live (apenas interface, sem conexão).

## Detalhes técnicos
- Stack: TanStack Start + Lovable Cloud; funções de servidor para Asaas; rota `/api/public/asaas-webhook`.
- Asaas via conector Lovable (ambiente definido pela conexão, Sandbox).
- IA via Lovable AI Gateway com o modelo padrão.
- Atualização ao vivo da fila e do jogo via realtime.
- Testes para: cálculo de preço, cooldown/limite, idempotência do webhook e transições de status.
