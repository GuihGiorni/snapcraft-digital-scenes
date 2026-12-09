import {
  GatewayError,
  PaymentRequiredError,
  RateLimitError,
  streamResponse,
} from "@lovable.dev/ai-gateway";
import { buildInput, buildInstructions, sanitizeSpeech, toEmotion } from "@/kai/persona";
import type { KaiRequest, KaiResult } from "@/kai/types";

const schema = {
  type: "object",
  properties: {
    speech: { type: "string" },
    emotion: { type: "string", enum: ["idle", "happy", "frustrated", "scared", "celebrating"] },
  },
  required: ["speech", "emotion"],
  additionalProperties: false,
};

export async function runKai(req: KaiRequest): Promise<KaiResult> {
  try {
    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      instructions: buildInstructions(req.personality),
      input: [{ role: "user", content: buildInput(req) }],
      text: { format: { type: "json_schema", name: "kai_reply", schema, strict: true } },
    });
    let text = "";
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") text += event.delta;
    }
    const parsed = JSON.parse(text) as { speech?: unknown; emotion?: unknown };
    const speech = typeof parsed.speech === "string" ? sanitizeSpeech(parsed.speech, req.personality.maxChars) : "";
    if (!speech) return { ok: false, error: "KAI ficou sem palavras. Tente de novo." };
    return { ok: true, speech, emotion: toEmotion(parsed.emotion) };
  } catch (err) {
    if (err instanceof RateLimitError) return { ok: false, error: "Muitos pedidos seguidos. Espere alguns segundos." };
    if (err instanceof PaymentRequiredError) return { ok: false, error: "Os créditos de IA acabaram. Adicione créditos no workspace." };
    if (err instanceof GatewayError) {
      console.error("KAI gateway error", err.code, err.httpStatus);
      return { ok: false, error: "O cérebro do KAI falhou agora. Tente novamente." };
    }
    console.error("KAI error", err);
    return { ok: false, error: "Resposta inesperada do KAI. Tente novamente." };
  }
}
