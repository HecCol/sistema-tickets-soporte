const express = require("express");
const router = express.Router();
const pool = require("../config/db");
const { verifyToken, requireDepartamento } = require("../middleware/authMiddleware");
const { analizarTicket } = require("../utils/analizadorIA");

router.post(
  "/tickets",
  verifyToken,
  requireDepartamento,
  async (req, res) => {
    try {
      const { asunto, descripcion, tipo, prioridad_usuario, sistema_afectado, usar_ia } = req.body;
      const departamento_id = req.usuario.id;

      if (!asunto || !descripcion || !tipo || !prioridad_usuario) {
        return res.status(400).json({ message: "Faltan campos requeridos" });
      }

      let resultadoIA = null;
      let prioridadFinal = prioridad_usuario;
      let urgencia = 0;

      if (usar_ia) {
        try {
          resultadoIA = await analizarTicket({
            asunto,
            descripcion,
            tipo,
            prioridad_usuario,
            sistema_afectado,
          });

          if (resultadoIA?.urgenciaDetectada) {
            prioridadFinal = resultadoIA.prioridadSugerida || "Alta";
            urgencia = 1;
          } else if (resultadoIA?.prioridadSugerida) {
            prioridadFinal = resultadoIA.prioridadSugerida;
          }
        } catch (iaError) {
          console.error("Error IA:", iaError.message);
        }
      }

      const [result] = await pool.query(
        `INSERT INTO tickets
        (departamento_id, asunto, descripcion, tipo, prioridad_usuario, prioridad, sistema_afectado, urgencia_detectada)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          departamento_id,
          asunto,
          descripcion,
          tipo,
          prioridad_usuario,
          prioridadFinal,
          sistema_afectado || null,
          urgencia,
        ]
      );

      const ticketId = result.insertId;

      if (resultadoIA) {
        await pool.query(
          `INSERT INTO log_ia
          (ticket_id, tipo_sugerido, prioridad_sugerida, urgencia_detectada, palabras_clave)
          VALUES (?, ?, ?, ?, ?)`,
          [
            ticketId,
            resultadoIA.tipo_sugerido || tipo,
            resultadoIA.prioridadSugerida || prioridad_usuario,
            urgencia,
            resultadoIA.palabrasClave || "",
          ]
        );
      }

      const [[ticketCreado]] = await pool.query(
        `SELECT t.*, d.nombre AS departamento
         FROM tickets t
         JOIN departamentos d ON t.departamento_id = d.id
         WHERE t.id = ?`,
        [ticketId]
      );

      const io = req.app.get("io");
      if (io) {
        io.emit("nuevoTicket", ticketCreado);
      }

      res.status(201).json({
        message: "Ticket creado correctamente",
        ticketId,
        prioridad_original: prioridad_usuario,
        prioridad_final: prioridadFinal,
        urgencia_detectada: Boolean(urgencia),
        analisis_ia: resultadoIA
          ? {
            tipo_sugerido: resultadoIA.tipo_sugerido || tipo,
            prioridad_sugerida: resultadoIA.prioridadSugerida || prioridad_usuario,
            urgencia_detectada: Boolean(urgencia),
            palabras_clave: resultadoIA.palabrasClave || "",
          }
          : null,
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Error al crear ticket" });
    }
  }
);

// ===============================
// Obtener mis tickets
// ===============================
router.get(
  "/mis-tickets",
  verifyToken,
  requireDepartamento,
  async (req, res) => {
    try {
      const departamento_id = req.usuario.id;

      const [tickets] = await pool.query(
        `
        SELECT 
          id,
          asunto,
          estado,
          prioridad_usuario,
          prioridad,
          urgencia_detectada,
          fecha_creacion,
          fecha_cierre
        FROM tickets
        WHERE departamento_id = ?
        ORDER BY fecha_creacion DESC
        `,
        [departamento_id]
      );

      res.json(tickets);

    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Error al obtener tickets" });
    }
  }
);

// ===============================
// Obtener detalle de mi ticket
// ===============================
router.get(
  "/tickets/:id",
  verifyToken,
  requireDepartamento,
  async (req, res) => {
    try {
      const { id } = req.params;
      const departamento_id = req.usuario.id;

      const [[ticket]] = await pool.query(
        `
        SELECT *
        FROM tickets
        WHERE id = ? AND departamento_id = ?
        `,
        [id, departamento_id]
      );

      if (!ticket) {
        return res.status(404).json({ message: "Ticket no encontrado" });
      }

      const [respuestas] = await pool.query(
        `
        SELECT id, autor, contenido, es_respuesta_ti, fecha_respuesta
        FROM respuestas
        WHERE ticket_id = ?
        ORDER BY fecha_respuesta ASC
        `,
        [id]
      );

      res.json({ ticket, respuestas });

    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Error al obtener ticket" });
    }
  }
);


// ===============================
// Responder ticket (Usuario) - REALTIME
// ===============================
router.post(
  "/tickets/:id/responder",
  verifyToken,
  requireDepartamento,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { contenido } = req.body;
      const departamento_id = req.usuario.id;

      if (!contenido || !contenido.trim()) {
        return res.status(400).json({ message: "Contenido vacío" });
      }

      const [[ticket]] = await pool.query(
        `
        SELECT estado 
        FROM tickets 
        WHERE id = ? AND departamento_id = ?
        `,
        [id, departamento_id]
      );

      if (!ticket) {
        return res.status(404).json({ message: "Ticket no encontrado" });
      }

      if (ticket.estado === "Cerrado") {
        return res.status(400).json({
          message: "No se puede responder un ticket cerrado"
        });
      }

      // 1️⃣ Insertar respuesta
      const [result] = await pool.query(
        `
        INSERT INTO respuestas
        (ticket_id, autor, contenido, es_respuesta_ti)
        VALUES (?, 'Departamento', ?, FALSE)
        `,
        [id, contenido]
      );

      // 2️⃣ Obtener la respuesta recién creada
      const [[nuevaRespuesta]] = await pool.query(
        `
        SELECT id, autor, contenido, es_respuesta_ti, fecha_respuesta
        FROM respuestas
        WHERE id = ?
        `,
        [result.insertId]
      );

      // 3️⃣ Emitir evento por socket
      const io = req.app.get("io");
      io.to(id.toString()).emit("nuevaRespuesta", nuevaRespuesta);

      // 4️⃣ Respuesta HTTP normal
      res.json({ message: "Respuesta enviada correctamente" });

    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Error al responder" });
    }
  }
);


module.exports = router;
