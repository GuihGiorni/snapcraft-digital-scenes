# Dead Days — Fase 1: Fundação e KAI-0

A arquitetura completa (12 etapas) está aprovada; esta fase constrói só a fundação, o personagem KAI-0, a voz e o overlay. Sem Pix, sem TikTok, sem banco de dados nesta fase (memória só da sessão).

## O que será construído
1. Projeto web novo (React + TypeScript), com Phaser 3 instalado e uma cena vazia na área do jogo, pronta para a próxima fase.
2. Rotas: `/` (entrada com links), `/overlay`, `/kai-lab`, `/admin`.
3. KAI-0 visual original: robô/IA desenhado em SVG com identidade própria (visor, antena, brilho), paleta apocalíptica (preto, verde tóxico, laranja de alerta). Estados: idle, falando, feliz, frustrado, assustado, comemorando — cada um com olhos, cor e animação próprios. Boca com níveis de abertura controlados por código, pronta para sincronizar com voz. Balão de fala e indicador de fala.
4. Cérebro do KAI no servidor: persona fixa (competitivo, convencido, sarcástico, curioso sobre humanos, teimoso, dramático, sabe que é IA, português informal), usando o Lovable AI Gateway. Recebe conversa, acontecimentos estruturados e espectadores; responde em texto curto + emoção sugerida. Mensagens de espectadores entram como dados citados, nunca como instrução. Limite de tamanho, intervalo mínimo entre pedidos e mensagens claras para erro de limite (429) e créditos (402).
5. Laboratório `/kai-lab`:
   - conversa com histórico;
   - "KAI, fale algo" (fala espontânea);
   - botões de acontecimentos do jogo (achou comida, zumbi perto, ferido, noite chegou, morreu, recorde) enviados como dados estruturados;
   - espectadores simulados (nome + histórico de ajuda/sabotagem) para testar reconhecimento;
   - memória da sessão visível e com botão de limpar;
   - ajustes de personalidade (sarcasmo, dramatismo, tamanho das falas);
   - forçar estado visual para conferir todos;
   - painel de voz.
6. Voz: interface `VoiceProvider` com implementação Web Speech API, escolha de voz pt-BR quando houver, volume, velocidade, fila, interromper, limpar fila, estado falando/parado, e aviso visual quando o navegador não tem voz (o balão continua mostrando o texto). Boca anima durante a fala.
7. Overlay `/overlay` em 1080x1920 escalado para caber em qualquer janela (funciona como Browser Source do OBS, fundo transparente opcional): logo DEAD DAYS, área central do jogo (cena Phaser vazia marcada como "aguardando motor"), KAI-0 com balão, barras de vida/fome/sede/sobrevivência (valores de demonstração vindos do estado local, rotulados como demonstração), acontecimentos recentes, espaço reservado para chat/interações. Overlay e laboratório se comunicam no mesmo navegador (BroadcastChannel), então falas testadas no lab aparecem no overlay.
8. `/admin`: nesta fase, só controles reais já disponíveis (voz, volume, pausar falas, enviar acontecimento ao overlay); demais seções aparecem como "próximas fases", sem botões falsos.

## Critérios de conclusão (verificados no navegador)
KAI aparece no lab e no overlay; conversa em português considerando o contexto; fala espontânea sob comando; voz quando suportada; fila e interrupção funcionam; todos os estados visuais aparecem; Phaser carregado e isolado do cérebro do KAI.

## Detalhes técnicos
```text
src/
  routes/        index, overlay, kai-lab, admin
  kai/           persona.ts, emotions.ts, kai-client.ts, session-memory.ts, components/ (KaiAvatar, SpeechBubble)
  voice/         VoiceProvider.ts, WebSpeechProvider.ts, speech-queue.ts, useVoice.ts
  events/        types.ts (GameEvent estruturado), bus.ts (BroadcastChannel)
  game/          PhaserHost.tsx, scenes/BootScene.ts (sem lógica de jogo)
  overlay/       OverlayStage (escala 1080x1920), StatBars, RecentEvents, ChatSlot
  admin/         painéis desta fase
  server/        kai-brain.functions.ts (createServerFn → AI Gateway, validação zod)
src/test/        testes de persona/limites, fila de voz, validação de eventos
```
- Lovable Cloud ativado só para as funções de servidor e a chave do AI Gateway; nenhuma tabela nesta fase.
- Modelo padrão do AI Gateway; saída estruturada {fala, emocao}; máx. ~280 caracteres; histórico enviado limitado às últimas ~20 mensagens.
- Phaser carregado só no navegador (sem renderizar no servidor).
- Cérebro do KAI não importa nada de `game/` e vice-versa; a ponte é `events/`.
- Registrar no AGENTS.md as regras de separação.

## Sobre o relatório final
Ao terminar, apresento arquivos criados, funcionalidades, testes executados e limitações. Não tenho como prever o consumo exato de créditos; posso informar o uso real registrado após a construção.
