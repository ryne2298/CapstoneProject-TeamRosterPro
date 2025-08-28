const mongoose = require("mongoose");

const playerSchema = new mongoose.Schema({
  number: String,
  name: String,
  lastName: String,
  grade: String,
  position: String,
  weight: Number,
  imagePath: String,
  division: String, 
});

module.exports = mongoose.model("Player", playerSchema);
