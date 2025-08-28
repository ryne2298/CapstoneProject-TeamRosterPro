const sharp = require('sharp');
const path = require('path');
const tf = require('@tensorflow/tfjs');
const blazeface = require('@tensorflow-models/blazeface');

// ===== GREEN REMOVAL CONFIGURATION =====
const GREEN_REMOVAL_CONFIG = {
  tolerance: 25,          // Increased from 15 for less aggressive removal
  minGreen: 150,          // Increased from 130 for more conservative processing
  maxRed: 140,            // Increased from 120 for better skin tone protection
  maxBlue: 140,           // Increased from 120 for better skin tone protection
  usePureGreen: true,     // Remove pure green pixels
  useGreenDominant: true, // Remove green-dominant pixels
  useGreenRatio: true,    // Use green ratio detection
  enableMultiPass: false, // Disable multi-pass to prevent smearing
  enableEdgeCleanup: false, // Disable edge cleanup to prevent artifacts
};

// ===== REFERENCE STANDARD CONFIGURATION =====
// These values define the ideal headshot proportions based on a reference image
const REFERENCE_CONFIG = {
  faceWidth: 57,          // Reference face width in pixels
  faceHeight: 76,         // Reference face height in pixels
  cropWidth: 80,          // Much tighter - reduced from 120 to focus almost entirely on face
  cropHeight: 120,        // Much tighter - reduced from 180 to focus almost entirely on face
  topPaddingRatio: 0.15,  // Reduced from 0.2 for even tighter head positioning
  targetWidth: 480        // Standard output width for all headshots
};

// ===== HELPER FUNCTIONS =====

/**
 * Calculate average color from surrounding pixels for natural blending
 * Only uses pixels that are clearly part of the face/hair (not green background)
 */
function getSurroundingColorAverage(pixels, pixelIndex, width, height, channels) {
  const x = (pixelIndex / channels) % width;
  const y = Math.floor((pixelIndex / channels) / width);
  
  let totalR = 0, totalG = 0, totalB = 0, count = 0;
  
  // Check 8 surrounding pixels in a 3x3 grid
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue; // Skip the current pixel
      
      const nx = x + dx;
      const ny = y + dy;
      
      // Ensure we're within image bounds
      if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
        const neighborIndex = (ny * width + nx) * channels;
        
        // Only use pixels that are clearly part of the face/hair
        const nr = pixels[neighborIndex];
        const ng = pixels[neighborIndex + 1];
        const nb = pixels[neighborIndex + 2];
        const na = pixels[neighborIndex + 3];
        
        // Skip transparent pixels and pixels with any green dominance
        // This ensures we only use natural skin/hair colors for averaging
        if (na > 0 && ng <= nr && ng <= nb) {
          totalR += nr;
          totalG += ng;
          totalB += nb;
          count++;
        }
      }
    }
  }
  
  // If we found valid surrounding colors, return their average
  if (count > 0) {
    return {
      r: Math.round(totalR / count),
      g: Math.round(totalG / count),
      b: Math.round(totalB / count)
    };
  }
  
  // Fallback: return a neutral color if no valid surrounding pixels found
  return { r: 128, g: 128, b: 128 };
}

/**
 * Remove green background from image using conservative processing
 * Prevents over-processing and smearing while maintaining natural appearance
 */
async function removeGreen(imageBuffer) {
  const config = GREEN_REMOVAL_CONFIG;
  
  // Convert buffer to RGBA array for processing
  const { data, info } = await sharp(imageBuffer)
    .raw()
    .toBuffer({ resolveWithObject: true });
  
  const { width, height, channels } = info;
  const pixels = new Uint8Array(data);
  
  // Process pixels to remove green
  for (let i = 0; i < pixels.length; i += channels) {
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    const a = pixels[i + 3];
    
    let shouldRemove = false;
    
    // Pure green detection (most conservative)
    if (config.usePureGreen) {
      const isPureGreen = g > config.minGreen && r < config.maxRed && b < config.maxBlue;
      if (isPureGreen) shouldRemove = true;
    }
    
    // Green dominant detection (more aggressive) - but with higher threshold
    if (config.useGreenDominant && !shouldRemove) {
      const isGreenDominant = g > r + config.tolerance && g > b + config.tolerance;
      // Additional check: only remove if green is significantly dominant
      if (isGreenDominant && (g - r > 40) && (g - b > 40)) {
        shouldRemove = true;
      }
    }
    
    // Green ratio detection (conservative)
    if (config.useGreenRatio && !shouldRemove) {
      const greenRatio = g / (r + b + 1);
      if (greenRatio > 1.5) shouldRemove = true; // Increased threshold from 1.3 to 1.5
    }
    
    if (shouldRemove) {
      pixels[i + 3] = 0; // Make transparent
    } else {
      // Replace ONLY very obvious green dominance with natural surrounding color average
      // Much more conservative to avoid smearing
      if (g > r + 35 && g > b + 35) { // Increased threshold from 25 to 35
        // Only replace if green is significantly dominant (high threshold)
        const surroundingColors = getSurroundingColorAverage(pixels, i, width, height, channels);
        
        // Only replace if we found valid surrounding colors (not fallback)
        if (surroundingColors.r !== 128 || surroundingColors.g !== 128 || surroundingColors.b !== 128) {
          pixels[i] = surroundingColors.r;     // Red channel - natural surrounding color
          pixels[i + 1] = surroundingColors.g; // Green channel - natural surrounding color
          pixels[i + 2] = surroundingColors.b; // Blue channel - natural surrounding color
          // Keep original alpha to maintain texture
        }
      }
    }
  }
  
  // Final pass: restore ONLY transparent pixels that are clearly surrounded by face/hair pixels
  // Conservative approach to prevent smearing
  console.log('  Performing conservative face pixel restoration...');
  
  for (let i = 0; i < pixels.length; i += channels) {
    const a = pixels[i + 3];
    
    // If pixel is transparent, check if it should be restored
    if (a === 0) {
      const surroundingColors = getSurroundingColorAverage(pixels, i, width, height, channels);
      
      // Only restore if we found valid surrounding colors (not fallback)
      // This ensures we only restore pixels that are clearly surrounded by face/hair
      if (surroundingColors.r !== 128 || surroundingColors.g !== 128 || surroundingColors.b !== 128) {
        // Restore with natural surrounding color and full opacity
        pixels[i] = surroundingColors.r;     // Red channel - natural surrounding color
        pixels[i + 1] = surroundingColors.g; // Green channel - natural surrounding color
        pixels[i + 2] = surroundingColors.b; // Blue channel - natural surrounding color
        pixels[i + 3] = 255; // Fully opaque - restored face pixel
      }
      // If no valid surrounding colors found, leave pixel transparent (likely background)
    }
  }
  
  // Convert back to Sharp image with transparency
  return sharp(pixels, { raw: { width, height, channels } })
    .png({ compressionLevel: 9, adaptiveFiltering: false })
    .toBuffer();
}

/**
 * Convert Sharp image to TensorFlow tensor for AI processing
 * Removes alpha channel as BlazeFace expects 3 channels (RGB)
 */
async function sharpToTensor(imageBuffer) {
  const { data, info } = await sharp(imageBuffer)
    .removeAlpha() // Remove alpha channel for AI processing
    .raw()
    .toBuffer({ resolveWithObject: true });
  
  const { width, height, channels } = info;
  console.log('  Tensor conversion: width:', width, 'height:', height, 'channels:', channels);
  const tensor = tf.tensor3d(data, [height, width, channels]);
  return tensor;
}

/**
 * Detect face in image using BlazeFace AI model
 * Returns face coordinates and dimensions for accurate cropping
 */
async function detectFace(imageBuffer) {
  try {
    console.log('  Loading BlazeFace model...');
    const model = await blazeface.load();
    
    console.log('  Converting image to tensor...');
    const tensor = await sharpToTensor(imageBuffer);
    
    console.log('  Running face detection...');
    const predictions = await model.estimateFaces(tensor, false);
    
    // Clean up tensor to free memory
    tensor.dispose();
    
    if (predictions.length > 0) {
      // Get the first (most prominent) face
      const face = predictions[0];
      console.log('  Face detected:', face);
      
      return {
        success: true,
        face: {
          x: face.topLeft[0],
          y: face.topLeft[1],
          width: face.bottomRight[0] - face.topLeft[0],
          height: face.bottomRight[1] - face.topLeft[1]
        }
      };
    } else {
      console.log('  No faces detected');
      return { success: false, face: null };
    }
  } catch (error) {
    console.error('  Face detection error:', error);
    return { success: false, face: null, error: error.message };
  }
}

/**
 * Calculate crop area based on detected face with proportional scaling
 * Uses the working approach from process-images.js
 */
function calculateProportionalCropArea(face, imageWidth, imageHeight) {
  console.log('  Calculating proportional crop area...');
  console.log('  Face dimensions - width:', face.width, 'height:', face.height);
  console.log('  Face center point:', face.x + face.width/2, face.y + face.height/2);
  
  // Use reference proportions for consistent headshot sizing
  const { faceWidth: refFaceWidth, faceHeight: refFaceHeight, cropWidth: refCropWidth, cropHeight: refCropHeight, topPaddingRatio } = REFERENCE_CONFIG;
  
  // Calculate scaling factors to match reference proportions
  const widthScale = face.width / refFaceWidth;
  const heightScale = face.height / refFaceHeight;
  
  // Apply reference crop ratios to this face
  const targetFaceWidth = Math.round(refCropWidth * widthScale);
  const targetFaceHeight = Math.round(refCropHeight * heightScale);
  
  console.log('  Reference scaling - width scale:', widthScale.toFixed(2), 'height scale:', heightScale.toFixed(2));
  console.log('  Target crop dimensions:', targetFaceWidth, '×', targetFaceHeight);
  
  // Center horizontally on the detected face for perfect centering
  let faceRegionX = Math.round(face.x + face.width/2 - targetFaceWidth / 2);
  console.log('  Horizontal centering - face center X:', face.x + face.width/2, 'crop center X:', faceRegionX + targetFaceWidth/2);
  
  // Calculate consistent spacing above head for all headshots
  const topPadding = Math.round(targetFaceHeight * topPaddingRatio);
  
  // Calculate Y position with padding above the head
  let faceRegionY = Math.round(face.y - topPadding);
  
  console.log('  Reference model -', (topPaddingRatio * 100) + '% whitespace above head for all headshots');
  console.log('  Top padding above head:', topPadding, 'pixels');
  console.log('  Calculated Y position with padding:', faceRegionY);
  
  // Ensure we don't go above the image bounds
  if (faceRegionY < 0) {
    faceRegionY = 0;
    console.log('  Adjusted Y position to image boundary:', faceRegionY);
  }
  
  // Ensure crop region is within image bounds
  let faceRegionWidth = Math.min(targetFaceWidth, imageWidth - faceRegionX);
  let faceRegionHeight = Math.min(targetFaceHeight, imageHeight - faceRegionY);
  
  // Adjust if we're going out of bounds
  if (faceRegionX < 0) {
    faceRegionX = 0;
    faceRegionWidth = Math.min(targetFaceWidth, imageWidth);
  }
  if (faceRegionY < 0) {
    faceRegionY = 0;
    faceRegionHeight = Math.min(targetFaceHeight, imageHeight);
  }
  
  console.log('  AI crop region calculated:', faceRegionX, faceRegionY, faceRegionWidth, faceRegionHeight);
  
  return {
    x: faceRegionX,
    y: faceRegionY,
    width: faceRegionWidth,
    height: faceRegionHeight
  };
}

/**
 * Process uploaded image to create professional headshot
 * Uses the working approach from process-images.js
 */
async function processPlayerImage(imageBuffer, playerName = 'Unknown') {
  try {
    console.log(`Processing image for ${playerName}...`);
    
    // Load image and get metadata
    let image = sharp(imageBuffer);
    const metadata = await image.metadata();
    
    console.log(`  Image metadata: ${metadata.width}x${metadata.height}, format: ${metadata.format}`);
    console.log(`  EXIF orientation: ${metadata.orientation || 'none'}`);
    
    // Auto-rotate image based on EXIF orientation - FIXES ROTATION ISSUE
    console.log('  Auto-rotating image based on EXIF orientation...');
    image = image.rotate(); // This automatically rotates based on EXIF data
    
    // Resize for faster processing (keep aspect ratio) - KEY STEP FROM WORKING VERSION
    console.log('  Resizing for processing...');
    const maxDimension = 800;
    const processScale = Math.min(maxDimension / metadata.width, maxDimension / metadata.height);
    const processWidth = Math.round(metadata.width * processScale);
    const processHeight = Math.round(metadata.height * processScale);
    
    console.log('  About to resize to:', processWidth, 'x', processHeight);
    let resizedBuffer;
    try {
      resizedBuffer = await image
        .resize(processWidth, processHeight, { fit: 'inside' })
        .ensureAlpha() // Ensure alpha channel exists
        .png()
        .toBuffer();
      console.log('  Resize successful');
    } catch (resizeError) {
      console.log('  Resize error:', resizeError.message);
      throw resizeError;
    }
    console.log('  Resized to:', processWidth, 'x', processHeight);
    
    // AI face detection ONLY - no fallback for consistent proportions
    console.log(`  Attempting AI face detection for ${playerName}...`);
    const faceDetection = await detectFace(resizedBuffer);
    
    if (!faceDetection.success || !faceDetection.face) {
      throw new Error(`AI face detection failed for ${playerName}. Cannot create consistent headshot without face detection.`);
    }
    
    console.log(`  AI face detection successful for ${playerName}, using proportional cropping`);
    const cropArea = calculateProportionalCropArea(faceDetection.face, processWidth, processHeight);
    
    console.log(`  Final crop area:`, cropArea);
    
    // Crop the resized image to focus on the detected face area
    console.log('  Cropping image to detected face region...');
    const croppedBuffer = await sharp(resizedBuffer)
      .extract({
        left: cropArea.x,
        top: cropArea.y,
        width: cropArea.width,
        height: cropArea.height
      })
      .ensureAlpha() // Ensure alpha channel exists
      .png()
      .toBuffer();
    
    console.log('  Image cropped to face region');
    
    // Scale to consistent width while preserving aspect ratio
    console.log('  Scaling to consistent width...');
    const targetWidth = REFERENCE_CONFIG.targetWidth;
    const targetHeight = Math.round((targetWidth * cropArea.height) / cropArea.width); // Calculate exact height for consistency
    
    console.log(`  Target dimensions: ${targetWidth}x${targetHeight} for perfect consistency`);
    
    const scaledBuffer = await sharp(croppedBuffer)
      .resize(targetWidth, targetHeight, { 
        fit: 'fill', // Force exact dimensions instead of 'inside'
        kernel: 'lanczos3' // High quality resizing
      })
      .ensureAlpha() // Ensure alpha channel exists
      .png()
      .toBuffer();
    
    console.log('  Face region scaled to exact dimensions for perfect consistency');
    
    // Remove green background - ADDED BACK
    console.log('  Removing green background...');
    const finalBuffer = await removeGreen(scaledBuffer);
    console.log('  Green background removed');
    
    // Generate filename for the processed headshot
    const timestamp = Date.now();
    const filename = `${playerName}_${timestamp}_headshot.png`;
    
    console.log(`  Processing complete for ${playerName}, output size:`, finalBuffer.length, 'bytes');
    console.log(`  Generated filename: ${filename}`);
    
    // Return both buffer and filename as expected by server
    return {
      buffer: finalBuffer,
      filename: filename
    };
    
  } catch (error) {
    console.error(`Error processing image for ${playerName}:`, error);
    throw error;
  }
}

module.exports = {
  processPlayerImage
};
