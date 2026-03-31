const { Groq } = require("groq-sdk");

const PRIORIDADES = ["Baja", "Media", "Alta"];
const TIPOS = [
  "Soporte General",
  "Problema Técnico",
  "Consulta",
  "Sugerencia",
];

// ===============================
// Helpers
// ===============================
function limpiarTexto(texto = "", max = 1000) {
  return String(texto)
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, max);
}

function extraerJSON(texto) {
  const match = texto.match(/\{[\s\S]*\}/);
  if (!match) {
    throw new Error("La IA no devolvió JSON válido");
  }
  return JSON.parse(match[0]);
}

// ===============================
// LLAMADA REAL A IA (GROQ)
// ===============================
async function llamarIA(prompt) {
  const apiKey = process.env.GROQ_API_KEY;

  if (!apiKey) {
    throw new Error("GROQ_API_KEY no definida en .env");
  }

  const groq = new Groq({
    apiKey: apiKey,
  });

  try {
    const chatCompletion = await groq.chat.completions.create({
      messages: [
        {
          role: "system",
          content: "Eres un analizador experto de tickets de soporte TI. Responde SOLO JSON válido, sin texto adicional fuera del JSON."
        },
        {
          role: "user",
          content: prompt,
        },
      ],
      model: "llama-3.3-70b-versatile", // Modelo de Groq (rápido y potente)
      temperature: 0.1,
      max_tokens: 400,
      response_format: { type: "json_object" }, // Groq soporta JSON mode
    });

    const content = chatCompletion.choices[0]?.message?.content?.trim() || "";

    if (!content) {
      throw new Error("Respuesta vacía de Groq");
    }

    return extraerJSON(content);

  } catch (error) {
    console.error("Error llamando a Groq:", error.message);
    throw new Error(`Error en IA Groq: ${error.message}`);
  }
}

// ===============================
// FUNCIÓN PRINCIPAL (MISMA INTERFAZ)
// ===============================
async function analizarTicket({
  asunto,
  descripcion,
  tipo,
  prioridad_usuario,
  sistema_afectado,
}) {
  const asuntoLimpio = limpiarTexto(asunto, 200);
  const descripcionLimpia = limpiarTexto(descripcion, 800);
  const tipoLimpio = limpiarTexto(tipo, 100);
  const sistemaLimpio = limpiarTexto(sistema_afectado, 100) || "No especificado";

  const prioridadUsuario = PRIORIDADES.includes(prioridad_usuario)
    ? prioridad_usuario
    : "Media";

  const prompt = `
Analiza este ticket de soporte TI y responde SOLO con el JSON solicitado, sin explicaciones adicionales:

Ticket:
- Asunto: ${asuntoLimpio}
- Descripción: ${descripcionLimpia}
- Tipo seleccionado por usuario: ${tipoLimpio}
- Prioridad seleccionada por usuario: ${prioridadUsuario}
- Sistema afectado: ${sistemaLimpio}

Instrucciones:
1. Analiza la urgencia real del problema
2. Detecta palabras clave que indiquen criticidad
3. Sugiere una prioridad más adecuada si el usuario la subestimó
4. Si detectas urgencia real (ej: "no funciona", "crítico", "emergencia", "todos los usuarios"), prioridad debe ser "Alta"

Responde EXACTAMENTE con este formato JSON:
{
  "tipo_sugerido": "Soporte General | Problema Técnico | Consulta | Sugerencia",
  "prioridad_sugerida": "Baja | Media | Alta",
  "urgencia_detectada": true,
  "palabras_clave": "palabra1, palabra2"
}
`;

  try {
    const analisis = await llamarIA(prompt);

    // ===============================
    // NORMALIZACIÓN (NO ROMPER BACKEND)
    // ===============================
    return {
      tipo_sugerido: TIPOS.includes(analisis.tipo_sugerido)
        ? analisis.tipo_sugerido
        : tipoLimpio,

      prioridadSugerida: PRIORIDADES.includes(analisis.prioridad_sugerida)
        ? analisis.prioridad_sugerida
        : prioridadUsuario,

      urgenciaDetectada: Boolean(analisis.urgencia_detectada),

      palabrasClave: limpiarTexto(analisis.palabras_clave || "", 255),
    };

  } catch (error) {
    console.error("Error en análisis IA, usando valores por defecto:", error.message);

    // Fallback seguro si la IA falla
    const textoCompleto = `${asuntoLimpio} ${descripcionLimpia}`.toLowerCase();
    const palabrasUrgentes = ['urgente', 'crítico', 'emergencia', 'no funciona', 'caída', 'error fatal', 'producción'];
    const urgenciaDetectada = palabrasUrgentes.some(p => textoCompleto.includes(p));

    return {
      tipo_sugerido: tipoLimpio,
      prioridadSugerida: urgenciaDetectada ? "Alta" : prioridadUsuario,
      urgenciaDetectada: urgenciaDetectada,
      palabrasClave: palabrasUrgentes.filter(p => textoCompleto.includes(p)).join(", "),
    };
  }
}

module.exports = { analizarTicket };