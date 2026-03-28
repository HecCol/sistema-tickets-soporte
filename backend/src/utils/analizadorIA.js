const PRIORIDADES = ["Baja", "Media", "Alta"];
const TIPOS = ["Soporte General", "Problema Técnico", "Consulta", "Sugerencia"];

function limpiarTexto(texto = "", max = 1000) {
  return String(texto).replace(/[<>]/g, "").trim().slice(0, max);
}

function extraerJSON(texto) {
  const match = texto.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("La IA no devolvió JSON válido");
  return JSON.parse(match[0]);
}

async function llamarOpenRouter(prompt) {
  if (!process.env.OPENROUTER_API_KEY) {
    throw new Error("Falta OPENROUTER_API_KEY en el .env");
  }

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "HTTP-Referer": "http://localhost:3001",
      "X-Title": "Sistema Tickets Soporte"
    },
    body: JSON.stringify({
      model: "openrouter/free",
      messages: [
        {
          role: "user",
          content: prompt
        }
      ],
      temperature: 0.1,
      max_tokens: 500
    })
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`OpenRouter respondió ${res.status}: ${err}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content?.trim() || "";
  return extraerJSON(content);
}

async function analizarTicket({ asunto, descripcion, tipo, prioridad_usuario, sistema_afectado }) {
  const asuntoLimpio = limpiarTexto(asunto, 200);
  const descripcionLimpia = limpiarTexto(descripcion, 1000);
  const tipoLimpio = limpiarTexto(tipo, 100);
  const sistemaLimpio = limpiarTexto(sistema_afectado, 100) || "No especificado";
  const prioridadUsuario = PRIORIDADES.includes(prioridad_usuario) ? prioridad_usuario : "Media";

  const prompt = `
Eres un analizador de tickets de soporte técnico.

Analiza el ticket y responde SOLO con JSON válido, sin texto extra.

Ticket:
- Asunto: ${asuntoLimpio}
- Descripción: ${descripcionLimpia.slice(0, 400)}
- Tipo declarado: ${tipoLimpio}
- Prioridad del usuario: ${prioridadUsuario}
- Sistema afectado: ${sistemaLimpio}

Devuelve exactamente este formato:
{
  "tipo_sugerido": "Soporte General | Problema Técnico | Consulta | Sugerencia",
  "prioridad_sugerida": "Baja | Media | Alta",
  "urgencia_detectada": true,
  "palabras_clave": "palabra1, palabra2, palabra3"
}

Reglas:
- Si menciona caída total, producción, servidor caído, sistema detenido, múltiples usuarios afectados o algo crítico, la prioridad debe ser "Alta".
- Si es duda informativa o mejora estética, la prioridad debe ser "Baja" o "Media".
- No inventes campos fuera del JSON.
`;

  const analisis = await llamarOpenRouter(prompt);

  return {
    tipo_sugerido: TIPOS.includes(analisis.tipo_sugerido)
      ? analisis.tipo_sugerido
      : (tipoLimpio || "Soporte General"),
    prioridadSugerida: PRIORIDADES.includes(analisis.prioridad_sugerida)
      ? analisis.prioridad_sugerida
      : prioridadUsuario,
    urgenciaDetectada: Boolean(analisis.urgencia_detectada),
    palabrasClave: limpiarTexto(analisis.palabras_clave || "", 255),
  };
}

module.exports = { analizarTicket };