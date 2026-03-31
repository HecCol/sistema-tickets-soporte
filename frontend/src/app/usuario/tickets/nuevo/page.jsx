"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";

export default function NuevoTicketPage() {
  const router = useRouter();

  const [form, setForm] = useState({
    asunto: "",
    descripcion: "",
    tipo: "Soporte General",
    prioridad_usuario: "Media",
    sistema_afectado: "",
  });

  const [analisisIA, setAnalisisIA] = useState(true);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [iaFeedback, setIaFeedback] = useState(null); // Para mostrar feedback de IA

  const handleChange = (e) => {
    setForm({
      ...form,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setIaFeedback(null);
    setLoading(true);

    try {
      // 🔥 Incluir el flag de IA en el payload
      const payload = {
        asunto: form.asunto,
        descripcion: form.descripcion,
        tipo: form.tipo,
        prioridad_usuario: form.prioridad_usuario,
        sistema_afectado: form.sistema_afectado || null,
        usar_ia: analisisIA, // ← Campo clave
      };

      const res = await fetch("http://localhost:3001/api/usuario/tickets", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.message || "Error al crear ticket");
        setLoading(false);
        return;
      }

      // ✅ Mostrar feedback del análisis IA si está activado y hay cambios
      if (analisisIA && data.analisis_ia) {
        const prioridadCambio = data.prioridad_original !== data.prioridad_final;
        
        setIaFeedback({
          prioridadOriginal: data.prioridad_original,
          prioridadFinal: data.prioridad_final,
          urgenciaDetectada: data.urgencia_detectada,
          ajustoPrioridad: prioridadCambio,
          palabrasClave: data.analisis_ia.palabras_clave,
        });
        
        // Mostrar feedback por 3 segundos antes de redirigir
        setTimeout(() => {
          router.push("/usuario");
          router.refresh();
        }, 2000);
      } else {
        router.push("/usuario");
        router.refresh();
      }
    } catch (err) {
      setError("Error del servidor");
      setLoading(false);
    }
  };

  const prioridadColor = {
    Baja: "bg-gray-500",
    Media: "bg-orange-500",
    Alta: "bg-red-600",
  };

  return (
    <div className="min-h-screen bg-linear-to-br from-slate-100 to-slate-200 p-8">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-3xl mx-auto bg-white p-8 rounded-2xl shadow-xl"
      >
        <h1 className="text-3xl font-bold mb-8 text-slate-800">
          🎫 Crear Nuevo Ticket
        </h1>

        {error && (
          <div className="bg-red-100 text-red-700 p-3 rounded-lg mb-6 text-sm">
            {error}
          </div>
        )}

        {/* Feedback de IA */}
        {iaFeedback && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className={`mb-6 p-4 rounded-lg ${
              iaFeedback.ajustoPrioridad 
                ? "bg-amber-50 border border-amber-200" 
                : "bg-blue-50 border border-blue-200"
            }`}
          >
            <div className="flex items-start gap-3">
              <span className="text-2xl">✨</span>
              <div className="flex-1">
                <p className="font-semibold text-slate-800">
                  Análisis de IA completado
                </p>
                {iaFeedback.ajustoPrioridad ? (
                  <p className="text-sm text-amber-700 mt-1">
                    ⚠️ La IA ha ajustado la prioridad de <strong>{iaFeedback.prioridadOriginal}</strong> a <strong>{iaFeedback.prioridadFinal}</strong> debido a urgencia detectada.
                  </p>
                ) : (
                  <p className="text-sm text-blue-700 mt-1">
                    ✓ La IA ha confirmado la prioridad <strong>{iaFeedback.prioridadFinal}</strong> para este ticket.
                  </p>
                )}
                {iaFeedback.urgenciaDetectada && (
                  <p className="text-sm text-red-600 mt-1">
                    🚨 Se ha detectado urgencia en tu solicitud
                  </p>
                )}
                {iaFeedback.palabrasClave && (
                  <p className="text-xs text-slate-500 mt-2">
                    Palabras clave detectadas: {iaFeedback.palabrasClave}
                  </p>
                )}
              </div>
            </div>
          </motion.div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Asunto */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">
              Asunto
            </label>
            <input
              type="text"
              name="asunto"
              placeholder="Describe brevemente el problema"
              className="w-full p-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none transition text-slate-800"
              value={form.asunto}
              onChange={handleChange}
              required
            />
          </div>

          {/* Descripción */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">
              Descripción
            </label>
            <textarea
              name="descripcion"
              placeholder="Explica detalladamente la situación"
              rows={4}
              className="w-full p-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none transition text-slate-800"
              value={form.descripcion}
              onChange={handleChange}
              required
            />
          </div>

          {/* Tipo */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">
              Tipo de Solicitud
            </label>
            <select
              name="tipo"
              className="w-full p-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none transition text-slate-800"
              value={form.tipo}
              onChange={handleChange}
            >
              <option>Soporte General</option>
              <option>Problema Técnico</option>
              <option>Consulta</option>
              <option>Sugerencia</option>
            </select>
          </div>

          {/* Prioridad */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">
              Prioridad
            </label>
            <div className="flex gap-4">
              {["Baja", "Media", "Alta"].map((nivel) => (
                <button
                  type="button"
                  key={nivel}
                  onClick={() =>
                    setForm({ ...form, prioridad_usuario: nivel })
                  }
                  className={`flex-1 py-2 rounded-lg text-white font-semibold transition-all duration-300 ${
                    form.prioridad_usuario === nivel
                      ? `${prioridadColor[nivel]} scale-105 shadow-lg`
                      : "bg-slate-300 text-slate-700"
                  }`}
                >
                  {nivel}
                </button>
              ))}
            </div>
          </div>

          {/* Sistema afectado */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">
              Sistema Afectado (Opcional)
            </label>
            <input
              type="text"
              name="sistema_afectado"
              placeholder="Ej: Sistema de ventas"
              className="w-full p-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none transition text-slate-800"
              value={form.sistema_afectado}
              onChange={handleChange}
            />
          </div>

          {/* ── Toggle: Análisis con IA ── */}
          <div
            className={`rounded-lg px-4 py-3 border transition-colors duration-200 ${
              analisisIA
                ? "bg-[#F0F9FF] border-[#BAE6FD]"
                : "bg-slate-50 border-slate-200"
            }`}
          >
            <label
              className="flex items-center justify-between gap-3 cursor-pointer select-none"
              htmlFor="chkIA"
            >
              <div className="flex flex-col gap-0.5">
                <span
                  className={`text-[13px] font-semibold transition-colors duration-200 ${
                    analisisIA ? "text-[#0369A1]" : "text-slate-400"
                  }`}
                >
                  <span
                    className={`mr-1.5 text-[14px] transition-colors duration-200 ${
                      analisisIA ? "text-[#0369A1]" : "text-slate-400"
                    }`}
                  >
                    ✦
                  </span>
                  {analisisIA ? "Análisis con IA activado" : "Análisis con IA desactivado"}
                </span>
                <span className="text-[11px] text-slate-400">
                  {analisisIA
                    ? "La IA ajustará la prioridad y detectará urgencias"
                    : "Se enviará con la prioridad que seleccionaste"}
                </span>
              </div>

              <div className="relative shrink-0">
                <input
                  type="checkbox"
                  id="chkIA"
                  checked={analisisIA}
                  onChange={(e) => setAnalisisIA(e.target.checked)}
                  className="sr-only"
                />
                <div
                  onClick={() => setAnalisisIA(!analisisIA)}
                  className={`w-10.5 h-6 rounded-full relative transition-colors duration-200 cursor-pointer ${
                    analisisIA ? "bg-[#0EA5E9]" : "bg-slate-300"
                  }`}
                >
                  <div
                    className={`absolute top-0.75 w-4.5 h-4.5 bg-white rounded-full shadow transition-transform duration-200 ${
                      analisisIA ? "translate-x-5.25" : "translate-x-0.75"
                    }`}
                  />
                </div>
              </div>
            </label>
          </div>

          {/* Botón */}
          <motion.button
            whileTap={{ scale: 0.95 }}
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 text-white py-3 rounded-lg hover:bg-blue-700 transition-all duration-300 font-semibold shadow-md"
          >
            {loading ? "Creando ticket..." : "Crear Ticket"}
          </motion.button>
        </form>
      </motion.div>
    </div>
  );
}