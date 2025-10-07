const mongoose = require("mongoose");
const dotenv = require("dotenv");
const bcrypt = require("bcryptjs");
const User = require("./models/User");
const Category = require("./models/Category");

dotenv.config();

const seedData = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });

    console.log("✅ MongoDB Connected...");

    // Hapus semua data dulu
    await User.deleteMany();
    await Category.deleteMany();

    const password = await bcrypt.hash("123456", 10);

    // Seed Users
    const users = [
      {
        name: "Admin User",
        username: "admin",
        email: "admin@example.com",
        password,
        role: "admin",
        isVerified: true,
      },
      {
        name: "Seller One",
        username: "seller1",
        email: "seller1@example.com",
        password,
        role: "seller",
        isVerified: true,
      },
      {
        name: "User One",
        username: "user1",
        email: "user1@example.com",
        password,
        role: "user",
        isVerified: true,
      },
      {
        name: "User Two",
        username: "user2",
        email: "user2@example.com",
        password,
        role: "user",
        isVerified: true,
      },
    ];

    await User.insertMany(users);
    console.log("✅ Dummy users seeded!");

    // Seed Categories
    const categories = [
      { name: "Elektronik", description: "Barang-barang elektronik bekas" },
      { name: "Pakaian", description: "Baju, celana, dan fashion bekas" },
      { name: "Buku", description: "Buku pelajaran, novel, komik bekas" },
      { name: "Perabotan", description: "Furniture dan peralatan rumah tangga" },
    ];

    await Category.insertMany(categories);
    console.log("✅ Dummy categories seeded!");

    process.exit();
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
};

seedData();
