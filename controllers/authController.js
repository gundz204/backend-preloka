const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const sendEmail = require("../utils/sendEmail");

exports.register = async (req, res) => {
  try {
    const { name, email, password, username, phone_number, address } = req.body;

    const userExist = await User.findOne({ email });
    if (userExist) return res.status(400).json({ msg: "Email already exists" });

    const hashedPassword = await bcrypt.hash(password, 10);
    const verificationToken = jwt.sign({ email }, process.env.JWT_SECRET, { expiresIn: "1d" });

    const user = await User.create({
      name,
      username,
      email,
      password: hashedPassword,
      phone_number,
      address,
      role: "user",          // 🚨 force jadi user
      poin: 0,               // default poin
      isVerified: false,     // default belum verifikasi
      isSeller: false,       // default bukan seller
      verificationToken
    });

    const verifyUrl = `http://localhost:${process.env.PORT}/api/auth/verify/${verificationToken}`;
    await sendEmail(
      email,
      "Verify your account",
      `<p>Please verify your account by clicking the link below:</p>
       <a href="${verifyUrl}">${verifyUrl}</a>`
    );

    res.status(201).json({ msg: "User registered, check email for verification link" });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
};

exports.verifyEmail = async (req, res) => {
  try {
    const { token } = req.params;
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await User.findOne({ email: decoded.email });
    if (!user) return res.status(400).json({ msg: "Invalid token" });

    user.isVerified = true;
    user.verificationToken = null;
    await user.save();

    res.json({ msg: "Email verified successfully" });
  } catch (err) {
    res.status(400).json({ msg: "Invalid or expired token" });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ msg: "User not found" });

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(400).json({ msg: "Invalid credentials" });

    if (!user.isVerified) return res.status(401).json({ msg: "Please verify your email first" });

    const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: "1d" });

    res.json({ token });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
};

// User request to become seller
exports.requestSeller = async (req, res) => {
  try {
    const userId = req.user.id;

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ msg: "User not found" });

    if (user.role === "seller") {
      return res.status(400).json({ msg: "You are already a seller" });
    }

    if (user.sellerRequest === "pending") {
      return res.status(400).json({ msg: "You already requested to become seller, please wait for admin approval" });
    }

    user.sellerRequest = "pending"; // status pending
    await user.save();

    res.status(200).json({ msg: "Request to become seller submitted, waiting for admin approval" });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
};

exports.getSellerRequests = async (req, res) => {
  try {
    const requests = await User.find({ sellerRequest: "pending", role: "user" }).select("-password");
    res.json(requests);
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
};

exports.approveSeller = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) return res.status(404).json({ msg: "User not found" });

    user.role = "seller";
    user.sellerRequest = "approved";
    await user.save();

    res.json({ msg: "User berhasil diubah menjadi seller" });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
};

exports.rejectSeller = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) return res.status(404).json({ msg: "User not found" });

    user.sellerRequest = "approved";
    await user.save();

    res.json({ msg: "Request seller ditolak" });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
};

exports.deleteUser = async (req, res) => {
  try {
    const { id } = req.params; // ambil ID dari URL

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({ msg: "User not found" });
    }

    await User.findByIdAndDelete(id);

    res.status(200).json({ msg: "User deleted successfully" });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
};

exports.getUserByToken = async (req, res) => {
  try {
    // Ambil token dari header
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ msg: 'Token tidak ditemukan' });
    }

    const token = authHeader.split(' ')[1];

    // Verifikasi token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const userId = decoded.id; // pastikan payload token berisi field "id"

    // Cari user di database
    const user = await User.findById(userId).select('-password'); // exclude password
    if (!user) {
      return res.status(404).json({ msg: 'User tidak ditemukan' });
    }

    res.status(200).json({ user });
  } catch (err) {
    res.status(401).json({ msg: 'Token tidak valid atau sudah kadaluarsa' });
  }
};