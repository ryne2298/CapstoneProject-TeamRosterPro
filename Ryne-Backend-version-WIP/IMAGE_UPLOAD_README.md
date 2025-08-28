# Image Upload Functionality for TeamRosterPro

## Overview
This update adds professional headshot generation functionality to TeamRosterPro. When photos are uploaded, the system automatically processes them to create standardized, professional headshots with green background removal.

## Features

### 🎯 **AI-Powered Image Processing**
- **Automatic Cropping**: Centers and crops images to consistent headshot proportions
- **Green Background Removal**: Intelligently removes green backgrounds (common in sports photos)
- **Standardized Output**: All headshots are processed to 480x720 pixels for consistency
- **Professional Quality**: Uses advanced image processing algorithms for high-quality results

### 📁 **File Upload System**
- **Drag & Drop**: Simple file selection interface
- **Image Preview**: See the selected image before processing
- **Multiple Formats**: Supports JPG, PNG, and other common image formats
- **Size Limits**: 10MB maximum file size

### 🔄 **Automatic Processing**
- **Background Removal**: Detects and removes green backgrounds
- **Face-Centered Cropping**: Automatically crops to focus on the player's face
- **Consistent Sizing**: All headshots are standardized to the same dimensions
- **Quality Preservation**: Maintains image quality while optimizing for web display

## How It Works

### 1. **Upload Process**
1. Click "Add Player" button
2. Fill in player information
3. Click "Choose File" to select a photo
4. Preview the selected image
5. Submit the form

### 2. **Backend Processing**
1. **Image Upload**: File is sent to `/api/upload-image` endpoint
2. **Processing Pipeline**:
   - Auto-rotation based on EXIF data
   - Intelligent cropping to headshot proportions
   - Green background detection and removal
   - Standardization to 480x720 pixels
   - PNG output with transparency support
3. **Storage**: Processed headshot saved to `uploads/headshots/` directory
4. **Database**: Image path stored in player record

### 3. **Display**
- Processed headshots are served from `/headshots/` endpoint
- Images automatically display in player cards
- Fallback to placeholder if no image is available

## Technical Details

### **Dependencies**
- `sharp`: High-performance image processing
- `multer`: File upload handling
- `express`: Web framework

### **File Structure**
```
Ryne-Backend-version-WIP/
├── utils/
│   └── imageProcessor.js    # Image processing logic
├── uploads/
│   └── headshots/           # Processed headshots storage
├── server.js                # Main server with upload routes
└── public/
    ├── index.html           # Updated with file input
    └── script.js            # Frontend upload handling
```

### **API Endpoints**
- `POST /api/upload-image`: Upload and process player photos
- `GET /headshots/:filename`: Serve processed headshots

### **Image Processing Pipeline**
1. **Input Validation**: Check file type and size
2. **Metadata Extraction**: Get image dimensions and orientation
3. **Smart Cropping**: Center crop to headshot proportions
4. **Resizing**: Scale to standard dimensions (480x720)
5. **Background Removal**: Detect and remove green backgrounds
6. **Output**: Save as PNG with transparency

## Configuration

### **Green Removal Settings**
```javascript
const GREEN_REMOVAL_CONFIG = {
  tolerance: 15,          // Green detection sensitivity
  minGreen: 130,          // Minimum green threshold
  maxRed: 120,            // Maximum red tolerance
  maxBlue: 120,           // Maximum blue tolerance
  usePureGreen: true,     // Remove pure green pixels
  useGreenDominant: true, // Remove green-dominant pixels
  useGreenRatio: true,    // Use green ratio detection
};
```

### **Output Settings**
```javascript
const REFERENCE_CONFIG = {
  targetWidth: 480,       // Standard output width
  aspectRatio: 1.5,       // Height = width * aspectRatio
  cropWidth: 140,         // Reference crop width in pixels
  cropHeight: 210,        // Reference crop height in pixels  
  topPaddingRatio: 0.45,  // 45% whitespace above head for consistent spacing
};
```

## Usage Examples

### **Adding a Player with Photo**
```javascript
// Frontend form submission
const formData = new FormData();
formData.append("image", imageFile);
formData.append("playerName", "John_Doe");

const response = await fetch("/api/upload-image", {
  method: "POST",
  body: formData,
});

const result = await response.json();
// result.imagePath contains the processed headshot path
```

### **Displaying Processed Images**
```html
<img src="/headshots/John_Doe_1234567890_headshot.png" 
     alt="John Doe Headshot" 
     class="player-image" />
```

## Benefits

### **For Coaches & Administrators**
- **Professional Appearance**: Consistent, high-quality headshots
- **Time Savings**: Automatic processing eliminates manual editing
- **Standardization**: All players have uniform headshot dimensions
- **Easy Management**: Simple upload process with immediate preview

### **For Players & Parents**
- **Better Presentation**: Professional-looking team roster
- **Consistent Quality**: All photos look uniform and polished
- **Quick Updates**: Easy to replace or update player photos

### **For the System**
- **Scalability**: Handles multiple uploads efficiently
- **Quality Control**: Ensures consistent output standards
- **Storage Optimization**: Compressed, optimized image files
- **Performance**: Fast processing and delivery

## Troubleshooting

### **Common Issues**
1. **File Too Large**: Ensure images are under 10MB
2. **Unsupported Format**: Use JPG, PNG, or other common formats
3. **Processing Errors**: Check server logs for detailed error messages
4. **MongoDB Connection**: Ensure database is running for full functionality

### **Performance Tips**
- **Image Size**: Larger images take longer to process
- **Format**: PNG files are larger but support transparency
- **Background**: Images with complex backgrounds may take longer to process

## Future Enhancements

### **Planned Features**
- **Batch Processing**: Upload multiple images at once
- **Advanced AI**: Face detection for automatic positioning
- **Custom Filters**: Additional background removal options
- **Image Editing**: Basic adjustments (brightness, contrast, etc.)
- **Cloud Storage**: Integration with cloud storage services

### **AI Improvements**
- **Face Recognition**: Identify players in photos
- **Quality Assessment**: Automatic image quality scoring
- **Smart Cropping**: AI-powered face detection for perfect positioning

## Support

For technical support or feature requests, please refer to the main project documentation or contact the development team.

---

**Note**: This functionality requires the server to be running and accessible. Image processing is performed server-side for optimal performance and quality.
