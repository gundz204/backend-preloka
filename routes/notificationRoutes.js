const express = require("express");
const {getNotifications, markAllAsRead} = require("../controllers/notificationController");
const { protect } = require("../middleware/authMiddleware"); // import middleware auth

const router = express.Router();

// Semua route dilindungi dengan middleware protect
router.post("/mark-all", protect, markAllAsRead);
router.get("/", protect, getNotifications);

module.exports = router;
