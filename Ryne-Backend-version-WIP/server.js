const express = require('express');
const path = require('path');
const mongoose = require('mongoose');
const cors = require('cors');
const multer = require('multer');
const fs = require('fs');
require('dotenv').config();
const sharp = require('sharp'); // Added sharp for testing

const playerRoutes = require('./routes/players');
const { processPlayerImage } = require('./utils/imageProcessor');

const app = express();

// Configure multer for file uploads
const storage = multer.memoryStorage();
const upload = multer({ 
  storage: storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
  },
  fileFilter: (req, file, cb) => {
    // Accept only image files
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  }
});

app.use(cors());
app.use(express.json());

// Serve static frontend files (HTML, CSS, JS)
app.use(express.static(path.join(__dirname, 'public')));

// Serve uploaded images
app.use('/images', express.static(path.join(__dirname, 'public/images')));

// Serve processed headshots
app.use('/headshots', express.static(path.join(__dirname, 'uploads/headshots')));

// Ensure upload directories exist
const uploadsDir = path.join(__dirname, 'uploads');
const headshotsDir = path.join(uploadsDir, 'headshots');

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
if (!fs.existsSync(headshotsDir)) {
  fs.mkdirSync(headshotsDir, { recursive: true });
}

// Test endpoint to verify Sharp is working
app.get('/api/test-sharp', async (req, res) => {
  try {
    console.log('Testing Sharp library...');
    
    // Create a simple test image
    const testBuffer = await sharp({
      create: {
        width: 100,
        height: 100,
        channels: 4,
        background: { r: 255, g: 0, b: 0, alpha: 1 }
      }
    })
    .png()
    .toBuffer();
    
    console.log('Sharp test successful, buffer size:', testBuffer.length);
    res.json({ 
      success: true, 
      message: 'Sharp library is working',
      bufferSize: testBuffer.length 
    });
    
  } catch (error) {
    console.error('Sharp test failed:', error);
    res.status(500).json({ 
      error: 'Sharp library test failed', 
      details: error.message,
      stack: error.stack
    });
  }
});

// Image upload route
app.post('/api/upload-image', upload.single('image'), async (req, res) => {
  try {
    console.log('=== Image Upload Started ===');
    
    if (!req.file) {
      console.log('No file provided');
      return res.status(400).json({ error: 'No image file provided' });
    }

    const playerName = req.body.playerName || 'Unknown_Player';
    
    console.log(`Processing uploaded image for player: ${playerName}`);
    console.log('File details:', {
      originalname: req.file.originalname,
      mimetype: req.file.mimetype,
      size: req.file.size
    });
    
    // Test Sharp library first
    try {
      console.log('Testing Sharp with uploaded image...');
      const testImage = sharp(req.file.buffer);
      const metadata = await testImage.metadata();
      console.log('Sharp test successful, image metadata:', metadata);
    } catch (sharpError) {
      console.error('Sharp test failed:', sharpError);
      return res.status(500).json({ 
        error: 'Sharp library failed to process image', 
        details: sharpError.message 
      });
    }
    
    // Process the image using AI face detection and green removal to create headshot
    console.log('Starting image processing...');
    const { buffer, filename } = await processPlayerImage(req.file.buffer, playerName);
    console.log('Image processing completed, filename:', filename);
    
    // Save the processed headshot (not the original photo)
    const headshotPath = path.join(headshotsDir, filename);
    console.log('Saving headshot to:', headshotPath);
    fs.writeFileSync(headshotPath, buffer);
    console.log('Headshot saved successfully');
    
    // Return the headshot filename and path for the frontend
    const response = {
      success: true,
      filename: filename,
      imagePath: `/headshots/${filename}`,
      message: 'Photo processed into professional headshot successfully!',
      originalSize: req.file.size,
      headshotSize: buffer.length,
      compression: Math.round((1 - buffer.length / req.file.size) * 100) + '%'
    };
    
    console.log('Upload response:', response);
    res.json(response);
    
  } catch (error) {
    console.error('=== Image Upload Error ===');
    console.error('Error details:', error);
    console.error('Error stack:', error.stack);
    res.status(500).json({ 
      error: 'Failed to process image into headshot', 
      details: error.message,
      stack: error.stack
    });
  }
});

// API routes
app.use('/api/players', playerRoutes);

// Fallback route to serve index.html for any other non-API routes
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start server after MongoDB connects
mongoose
    .connect(process.env.MONGO_URI, { useNewUrlParser: true, useUnifiedTopology: true })
    .then(() =>
        app.listen(5000, () => {
            console.log('✅ Server running at http://localhost:5000');
        })
    )
    .catch((err) => console.error('❌ MongoDB connection error:', err));
