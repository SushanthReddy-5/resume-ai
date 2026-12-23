type AIOptions = {
  prompt: string;
  system?: string;
  json?: boolean;
  temperature?: number;
};

export async function generateAI(
  options: AIOptions
): Promise<string> {
  const {
    prompt,
    system = "You are ResumeAI, a professional AI career assistant supporting every profession and industry worldwide.",
    json = false,
    temperature = 0.3,
  } = options;

  const apiKey = process.env.ANTHROPIC_API_KEY;
  const cloudModel = process.env.ANTHROPIC_MODEL;
  const production = process.env.VERCEL === "1";

  if (production || process.env.AI_PROVIDER === "anthropic") {
    if (!apiKey || !cloudModel) {
      throw new Error("Cloud AI is not configured.");
    }

    const response = await fetch(
      "https://api.anthropic.com/v1/messages",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: cloudModel,
          max_tokens: 4096,
          temperature,
          system: json
            ? system + " Return valid JSON only."
            : system,
          messages: [
            { role: "user", content: prompt },
          ],
        }),
        signal: AbortSignal.timeout(60000),
      }
    );

    if (!response.ok) {
      throw new Error(`Cloud AI error: ${response.status}`);
    }

    const data = await response.json();

    return (data.content || [])
      .filter((item: { type: string }) => item.type === "text")
      .map((item: { text: string }) => item.text)
      .join("\n");
  }

  const response = await fetch(
    `${process.env.OLLAMA_URL || "http://localhost:11434"}/api/generate`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.OLLAMA_MODEL || "qwen2.5:7b",
        system,
        prompt,
        stream: false,
        ...(json ? { format: "json" } : {}),
        options: { temperature },
      }),
      signal: AbortSignal.timeout(60000),
    }
  );

  if (!response.ok) {
    throw new Error(`Local AI error: ${response.status}`);
  }

  const data = await response.json();
  return data.response || "";
}

export async function generateJSON<T>(
  options: AIOptions
): Promise<T> {
  const result = await generateAI({
    ...options,
    json: true,
  });

  const cleaned = result
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  return JSON.parse(cleaned) as T;
}