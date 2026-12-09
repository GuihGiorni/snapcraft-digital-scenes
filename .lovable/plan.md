# Dead Days / KAI-0 — Plano técnico consolidado

Construção do zero. KAI-0 é uma IA que joga sozinha um survival 2D pixel art numa cidade apocalíptica; espectadores ajudam ou sabotam por Pix (Sandbox) e chat.

## 1. Arquitetura
```text
 NAVEGADOR (Overlay 9:16 / OBS)          NAVEGADOR (Painel admin)
 ┌───────────────────────────────┐       ┌──────────────────────────┐
 │ Phaser: Mundo + Zumbis        │       │ Simular Pix / chat       │
 │ Survivor AI (decisões, 10 Hz) │       │ Fila, pausar, efeitos    │
 │ Event Bus local               │       │ Histórico, teste KAI     │
 │ UI React: status, eventos     │       └──────────┬───────────────┘
 │ Voz (TTS) + boca animada      │                  │
 └───────┬───────────────▲───────┘                  │
         │ estado resumido│ eventos/falas (realtime)│
         ▼               │                          ▼
 ┌─────────────────── SERVIDOR (Lovable Cloud) ─────────────────────┐
 │ Central de Eventos ← Pix (Asaas Sandbox + webhook)               │
 │                    ← Chat (simulador / adaptador futuro) → Filtro│
 │ Cérebro KAI: contexto + memória → IA (AI Gateway) → fila de falas│
 │ Banco: partidas, recordes, memória, eventos, pagamentos          │
 └──────────────────────────────────────────────────────────────────┘
```
Princípio: o jogo roda inteiro no navegador e decide sozinho (sem IA de linguagem no loop). O modelo conversacional só recebe resumos e devolve falas; nunca controla o jogo.

## 2. Módulos
- Mundo: mapa em tiles (Tiled, JSON), cidade com casas, mercado, hospital, farmácia, abrigo; colisões por camada; pathfinding A* em grade; dia/noite (ciclo ~8 min, noite com mais zumbis e visão menor); clima (chuva, neblina, tempestade) e eventos aleatórios (helicóptero, saque, incêndio).
- Zumbis: máquina de estados (vagar, ouvir, perseguir, atacar, perder alvo); tipos comum, corredor, tanque; atraídos por barulho e luz.
- Survivor AI: necessidades (fome, sede, vida, cansaço, medo); árvore de prioridades com pontuação de utilidade: fugir > curar > beber > comer > abrigo à noite > armar-se > explorar; memória de locais saqueados; inventário com peso e espaços; combate corpo a corpo e à distância; morte encerra a tentativa, salva estatísticas e reinicia nova cidade com semente diferente.
- KAI Personality: persona fixa (sarcástica, competitiva, sabe que é IA e que sua missão é vencer); fala em português do Brasil; gatilhos de fala (evento, perigo, achado, silêncio longo → fala espontânea); memória curta (partida atual) e longa (resumos de partidas, espectadores conhecidos); fila de falas com prioridade e intervalo mínimo entre falas.
- Voz: interface `VoiceProvider`; versão 1 gratuita com a voz pt-BR do navegador; depois opção de voz de IA paga pelo servidor. Controles de volume, velocidade, frequência; boca animada por eventos de início/fim de palavra.
- Interações: catálogo configurável (Ajuda: suprimentos, kit médico, sinalizador, proteção de abrigo; Sabotagem: barulho, apagão, horda), votações gratuitas por comando, moderação, limites, central única.
- Transmissão: overlay 1080x1920 com jogo, status KAI, barras de sobrevivência, eventos recentes, QR Pix atual; painel admin separado com login.

## 3. Banco de dados
- user_roles(user_id, role) — admins.
- runs(id, seed, started_at, ended_at, days_survived, kills, cause_of_death, items_found, score).
- records(id, metric, value, run_id, set_at) — recordes históricos.
- run_snapshots(run_id, at, state jsonb) — salvo periódico para retomar.
- effects(id, slug, name, category, description, price_cents, cooldown_s, max_per_hour, active, params jsonb).
- pix_orders(id, effect_id, supporter_name, show_name, amount_cents, status pending/paid/expired/cancelled/refunded/disputed, asaas_customer_id, asaas_payment_id, qr_payload, qr_image, expires_at, created_at, updated_at).
- payment_webhook_events(asaas_event_id unique, event_type, payload, received_at, processed).
- chat_messages(id, source, author_key, author_name, text, status approved/blocked/pending, block_reason, received_at).
- viewers(id, author_key unique, display_name, first_seen, last_seen, total_help, total_sabotage, notes) — memória de espectadores.
- vote_sessions(id, question, options jsonb, opens_at, closes_at, result); votes(session_id, author_key, option, unique(session_id, author_key)).
- game_events(id, idempotency_key unique, source pix/chat/vote/admin/system, action, payload, received_at, status queued/validated/executing/done/rejected/reverted, pix_order_id, run_id, reject_reason).
- kai_memories(id, kind run_summary/viewer/fact, subject, content, importance, created_at).
- kai_utterances(id, event_id, trigger, text, priority, status queued/spoken/dropped, created_at, spoken_at).
- system_settings(key, value jsonb) — pausas, limites globais, voz, frequência de fala.
- moderation_rules(id, kind banned_word/pattern, value, active).

## 4. Fluxos
Pagamento:
```text
Escolhe efeito → servidor calcula valor → pix_order pending → cobrança PIX Asaas (externalReference=id)
→ QR no overlay → webhook (token) → reconsulta Asaas → valor e status conferidos
→ update pending→paid (só uma vez) → game_event (chave = pedido) → realtime → jogo aplica
Expirou/cancelou/estornou → status correspondente; verificação diária pega webhooks perdidos
```
Chat:
```text
Mensagem → filtro (spam, repetição, palavras, tamanho, limite por autor) → aprovada/bloqueada/pendente
→ comando (!votar x) vira voto; texto vira contexto possível para fala do KAI
```
Evento até o jogo e fala:
```text
Central valida (pausado? ativo? cooldown?) → fila → overlay recebe → motor aplica efeito
→ jogo envia resumo do estado → Cérebro KAI monta contexto → IA → kai_utterances → voz
```
Evento pago bloqueado por cooldown espera na fila; nunca é descartado.

## 5. Segurança
- Mensagens de espectadores entram só como dados citados no contexto, nunca como instrução; persona e regras ficam no servidor; resposta da IA validada (tamanho, sem comandos) antes de falar.
- Efeito pago só após confirmação no servidor; idempotência em webhook, pedido e evento.
- Chaves Asaas e IA só no servidor; nada sensível no navegador.
- Webhook em rota pública com token; painel e ações admin restritos por papel com regras de acesso no banco.
- Pix só Sandbox nesta fase.

## 6. Desempenho (Ryzen 5 7520U, 8 GB)
Resolução interna baixa (ex. 270x480 ampliada), tiles 16 px, máx. ~40 zumbis ativos, IA a 10 Hz, pathfinding com cache e limite por quadro, culling fora da tela, poucas luzes (noite via máscara única), 30 FPS travado no overlay, IA de linguagem com respostas curtas e intervalo mínimo.

## 7. Estrutura de pastas
```text
src/
  routes/            overlay, admin, login, api/public/asaas-webhook
  game/              Phaser: scenes/, world/, zombies/, survivor/ (ai, needs, inventory, combat), systems/ (daynight, weather, random-events, pathfinding), effects/
  kai/               persona, triggers, speech-queue, memory-client
  voice/             VoiceProvider, browser-tts, lip-sync
  events/            event-bus, central-client, types
  overlay/           componentes da transmissão
  admin/             painéis do administrador
  server/            asaas, central, chat-filter, kai-brain, votes (funções de servidor)
  lib/               utilidades e tipos compartilhados
public/assets/       sprites, tilesets, mapas, sons (via CDN)
```

## 8. Dependências
TanStack Start (React + TypeScript), Phaser 3, easystarjs (A*), Lovable Cloud (banco, login, realtime), Lovable AI Gateway (modelo padrão), conector Asaas (Sandbox), Web Speech API, Vitest. Arte: tilesets pixel art livres (CC0) ou gerados.

## 9. Etapas, complexidade e critério de conclusão
1. Base do app, Cloud, login admin, overlay 9:16 vazio — Baixa. Pronto quando overlay abre no OBS e admin exige login.
2. Mundo: mapa, colisão, câmera, dia/noite, clima — Alta. Pronto quando a cidade com os 5 locais renderiza a 30 FPS e o ciclo dia/noite roda.
3. Zumbis com estados e pathfinding — Média. Pronto quando perseguem, perdem o alvo e reagem a barulho.
4. Survivor AI: necessidades, prioridades, inventário, combate, fuga, abrigo, morte/reinício — Muito alta. Pronto quando sobrevive sozinho 1 dia em média e reinicia após morrer.
5. Partidas e recordes persistentes — Baixa. Pronto quando histórico e recordes aparecem após recarregar.
6. Central de eventos + catálogo + efeitos no jogo + painel (fila, pausar, ativar) — Média. Pronto quando cada efeito simulado muda o jogo de forma visível e cooldowns funcionam.
7. Chat: simulador, filtros, moderação, votações — Média. Pronto quando spam é bloqueado e votação decide um efeito.
8. KAI Personality: persona, gatilhos, memória, fila de falas — Alta. Pronto quando comenta eventos, fala espontaneamente, lembra um espectador e respeita o intervalo.
9. Voz pt-BR + boca animada + controles — Média. Pronto quando falas tocam no OBS em sincronia e os controles alteram volume/velocidade.
10. Pix Asaas Sandbox: cobrança, QR, confirmação, expiração, estorno — Alta. Pronto quando um pagamento Sandbox gera exatamente um efeito, mesmo com webhook repetido.
11. Publicação, registro do webhook, verificação diária — Baixa. Pronto quando webhook do Sandbox chega no app publicado.
12. Adaptador de plataformas de live (interface) e ajuste de desempenho — Média. Pronto quando o simulador usa a mesma interface do adaptador e o overlay fica estável por 1 h.

## 10. Testes automáticos
Prioridades da Survivor AI, cálculo de preço, cooldown e limite por hora, idempotência do webhook, transições de status do pedido, filtro de chat, um voto por autor.
