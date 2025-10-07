const Notification = require("../models/Notification");

// ==================== GET NOTIFICATIONS ====================
exports.getNotifications = async (req, res) => {
  try {
    const notifications = await Notification.find({ user: req.user._id })
      .sort({ createdAt: -1 });
    res.status(200).json(notifications);
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: "Gagal mengambil notifikasi" });
  }
};

exports.markAllAsRead = async (req, res) => {
  try {
    await Notification.updateMany(
      { user: req.user._id, isRead: false },
      { $set: { isRead: true } }
    );
    res.status(200).json({ msg: "Semua notifikasi telah dibaca" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: "Gagal menandai notifikasi" });
  }
};