const crypto = require("crypto");
const bcrypt = require("bcrypt");
const pool = require("../config/db");
const transporter = require("../config/mailer");
exports.forgotPassword = async (req, res) => {
  const { email } = req.body;

  const genericMessage = {
    message: "Si el correo existe, te enviaremos instrucciones para restablecer tu contraseña."
  };

  try {
    const [rows] = await pool.query(
      "SELECT id, email, nombre FROM departamentos WHERE email = ? LIMIT 1",
      [email]
    );

    if (rows.length === 0) {
      return res.status(200).json(genericMessage);
    }

    const usuario = rows[0];

    await pool.query(
      "UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL",
      [usuario.id]
    );

    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = await bcrypt.hash(rawToken, 10);

    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await pool.query(
      `INSERT INTO password_resets (user_id, token_hash, expires_at)
       VALUES (?, ?, ?)`,
      [usuario.id, tokenHash, expiresAt]
    );

   const resetUrl = `${process.env.FRONTEND_URL}/reset-password?token=${rawToken}&uid=${usuario.id}`;

await transporter.sendMail({
  from: process.env.EMAIL_USER,
  to: usuario.email,
  subject: "Restablecer contraseña",
  html: `
    <p>Hola ${usuario.nombre || "usuario"},</p>
    <p>Haz clic en el siguiente enlace para restablecer tu contraseña:</p>
    <a href="${resetUrl}">${resetUrl}</a>
    <p>Este enlace vence en 15 minutos y solo se puede usar una vez.</p>
    <p>Si tú no solicitaste este cambio, ignora este correo.</p>
  `
});

return res.status(200).json(genericMessage);
  } catch (error) {
    console.error("forgotPassword error:", error);
    return res.status(500).json({ message: "Error del servidor" });
  }
};

exports.resetPassword = async (req, res) => {
  const { uid, token, newPassword } = req.body || {};

  if (!uid || !token || !newPassword) {
    return res.status(400).json({
      message: "uid, token y newPassword son obligatorios"
    });
  }

  if (newPassword.length < 8) {
    return res.status(400).json({
      message: "La nueva contraseña debe tener al menos 8 caracteres"
    });
  }

  try {
    const [resetRows] = await pool.query(
      `SELECT id, user_id, token_hash, expires_at, used_at
       FROM password_resets
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 1`,
      [uid]
    );

    if (resetRows.length === 0) {
      return res.status(400).json({ message: "Token inválido o expirado" });
    }

    const reset = resetRows[0];

    if (reset.used_at) {
      return res.status(400).json({ message: "Token inválido o ya usado" });
    }

    if (new Date(reset.expires_at) < new Date()) {
      return res.status(400).json({ message: "Token expirado" });
    }

    const tokenValido = await bcrypt.compare(token, reset.token_hash);

    if (!tokenValido) {
      return res.status(400).json({ message: "Token inválido" });
    }

    const newHash = await bcrypt.hash(newPassword, 10);

    await pool.query(
      `UPDATE departamentos
       SET password_hash = ?
       WHERE id = ?`,
      [newHash, uid]
    );

    await pool.query(
      `UPDATE password_resets
       SET used_at = NOW()
       WHERE id = ?`,
      [reset.id]
    );

    return res.status(200).json({
      message: "Contraseña restablecida correctamente"
    });
  } catch (error) {
    console.error("resetPassword error:", error);
    return res.status(500).json({ message: "Error del servidor" });
  }
};