const express = require("express");
const router = express.Router();
const Player = require("../models/Player");

// GET all players
router.get("/", async (req, res) => {
  const players = await Player.find();
  res.json(players);
});

// POST new players in bulk (from CSV)
router.post("/bulk", async (req, res) => {
  try {
    if (!Array.isArray(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: "Invalid data: Expected non-empty array of players" });
    }

    // Validate each player object
    const validPlayers = req.body.filter(player => {
      return player && player.name && player.lastName;
    });

    if (validPlayers.length === 0) {
      return res.status(400).json({ error: "No valid players found in data" });
    }

    console.log(`Processing ${validPlayers.length} players for bulk upload`);

    await Player.deleteMany(); // Optional: reset DB each upload
    const players = await Player.insertMany(validPlayers);
    
    console.log(`Successfully uploaded ${players.length} players`);
    res.status(201).json(players);
  } catch (error) {
    console.error("Bulk upload error:", error);
    
    // Provide more specific error messages
    if (error.name === 'ValidationError') {
      res.status(400).json({ 
        error: "Data validation failed", 
        details: Object.values(error.errors).map(e => e.message)
      });
    } else if (error.code === 11000) {
      res.status(400).json({ 
        error: "Duplicate data found", 
        details: "Some players may have duplicate information"
      });
    } else {
      res.status(500).json({ 
        error: "Failed to save players", 
        details: error.message 
      });
    }
  }
});

// POST single player
router.post("/", async (req, res) => {
  try {
    const player = new Player({
      number: req.body.number,
      name: req.body.name,
      lastName: req.body.lastName,
      grade: req.body.grade,
      position: req.body.position,
      weight: req.body.weight,
      imagePath: req.body.imagePath,
      division: req.body.division, // <-- Add this
    });
    const saved = await player.save();
    res.json(saved);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PUT update a player
router.put("/:id", async (req, res) => {
  try {
    const updated = await Player.findByIdAndUpdate(
      req.params.id,
      {
        number: req.body.number,
        name: req.body.name,
        lastName: req.body.lastName,
        grade: req.body.grade,
        position: req.body.position,
        weight: req.body.weight,
        imagePath: req.body.imagePath,
        division: req.body.division, // <-- Add this
      },
      { new: true }
    );
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE a player
router.delete("/:id", async (req, res) => {
  try {
    const deletedPlayer = await Player.findByIdAndDelete(req.params.id);
    if (!deletedPlayer) {
      return res.status(404).json({ message: "Player not found" });
    }
    res.status(200).json({ message: "Player deleted successfully" });
  } catch (error) {
    console.error("Delete error:", error);
    res.status(500).json({ message: "Server error deleting player" });
  }
});

module.exports = router;
