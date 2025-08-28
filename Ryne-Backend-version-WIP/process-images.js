import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import * as tf from '@tensorflow/tfjs';
import * as blazeface from '@tensorflow-models/blazeface';

/**
 * AI-Powered Face Detection System for Professional Headshots
 * 
 * This system automatically generates professional, standardized headshots from sports team photos
 * using BlazeFace AI for accurate face detection and Sharp for high-performance image processing.
 */

// ===== GREEN REMOVAL CONFIGURATION =====
const GREEN_REMOVAL_CONFIG = {
  tolerance: 15,          // Conservative threshold to avoid over-removal
  minGreen: 130,          // Higher green threshold to prevent over-processing
  maxRed: 120,            // Lower red tolerance for conservative removal
  maxBlue: 120,           // Lower blue tolerance for conservative removal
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
  cropWidth: 126,         // Reference crop width in pixels
  cropHeight: 190,        // Reference crop height in pixels
  topPaddingRatio: 0.2,   // 20% whitespace above head for consistent spacing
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
    
    // Green dominant detection (more aggressive)
    if (config.useGreenDominant && !shouldRemove) {
      const isGreenDominant = g > r + config.tolerance && g > b + config.tolerance;
      if (isGreenDominant) shouldRemove = true;
    }
    
    // Green ratio detection (conservative)
    if (config.useGreenRatio && !shouldRemove) {
      const greenRatio = g / (r + b + 1);
      if (greenRatio > 1.3) shouldRemove = true; // Conservative threshold
    }
    
    if (shouldRemove) {
      pixels[i + 3] = 0; // Make transparent
    } else {
      // Replace ONLY very obvious green dominance with natural surrounding color average
      // Much more conservative to avoid smearing
      if (g > r + 25 && g > b + 25) {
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

// ===== UTILITY FUNCTIONS =====

/**
 * Escape CSV values to prevent parsing issues
 */
function csvEscape(v) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Convert rows array to CSV format
 */
function rowsToCSV(rows) {
  return rows.map(r => r.map(csvEscape).join(',')).join('\n') + '\n';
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

// ===== MAIN PROCESSING FUNCTION =====

/**
 * Main function to process all images in the input directory
 * Uses AI face detection to generate professional headshots
 */
async function main(inputDir) {
  console.log('Initializing AI-Powered Face Detection System...');
  console.log('Loading BlazeFace model for accurate face detection...\n');
  
  // Load BlazeFace model
  const model = await blazeface.load();
  console.log('BlazeFace model loaded successfully!\n');

  const files = fs.readdirSync(inputDir).filter(f => /\.(jpg|jpeg|png)$/i.test(f) && !f.includes('-headshot'));
  if (files.length === 0) {
    console.warn('No images found in the directory.');
    return;
  }

  const results = [];
  let processed = 0, skippedNoFace = 0;

  console.log(`Starting processing of ${files.length} file(s)...\n`);
  console.log(`Processing all ${files.length} images with AI face detection...\n`);
  
  for (const [idx, file] of files.entries()) {
    const t0 = Date.now();
    const filePath = path.join(inputDir, file);
    process.stdout.write(`[${idx + 1}/${files.length}] ${file} -> `);

    try {
      // Load image with Sharp and auto-rotate based on EXIF orientation
      console.log('  Loading image...');
      const imageBuffer = fs.readFileSync(filePath);
      const image = sharp(imageBuffer).rotate(); // Auto-rotate based on EXIF data
      const metadata = await image.metadata();
      console.log('  Image loaded, size:', metadata.width, 'x', metadata.height);
      console.log('  EXIF orientation:', metadata.orientation || 'none');

      // Resize for faster processing (keep aspect ratio)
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
      
      // AI Face Detection for accurate headshot positioning
      console.log('  Starting AI face detection with BlazeFace...');
      
      const imageWidth = processWidth;
      const imageHeight = processHeight;
       
       console.log('  Image dimensions:', imageWidth, 'x', imageHeight);
       
      // Convert Sharp image to TensorFlow tensor
      console.log('  Converting image for AI processing...');
      const tensor = await sharpToTensor(resizedBuffer);
      
      // Detect faces using BlazeFace
      console.log('  Detecting faces with AI...');
      const predictions = await model.estimateFaces(tensor, false);
      
      if (!predictions || predictions.length === 0) {
        console.log('  No faces detected by AI, using fallback mathematical cropping...');
         // Fallback to mathematical approach if no face detected
         const faceRegionWidth = Math.round(imageWidth * 0.36);
         const faceRegionHeight = Math.round(imageHeight * 0.35);
         const faceRegionX = Math.round((imageWidth - faceRegionWidth) / 2);
         const faceRegionY = Math.round(imageHeight * 0.03);
         
         console.log('  Fallback face region:', faceRegionX, faceRegionY, faceRegionWidth, faceRegionHeight);
        
        // Crop using Sharp
        const croppedBuffer = await sharp(resizedBuffer)
          .extract({ left: faceRegionX, top: faceRegionY, width: faceRegionWidth, height: faceRegionHeight })
          .png()
          .toBuffer();
        
         console.log('  Fallback crop completed');
         
        // Scale to consistent width
        const targetWidth = REFERENCE_CONFIG.targetWidth;
        const scaledBuffer = await sharp(croppedBuffer)
          .resize(targetWidth, null, { fit: 'inside' })
          .png()
          .toBuffer();
        
        console.log('  Fallback scaling completed');
        
        // Remove green background
        const finalBuffer = await removeGreen(scaledBuffer);
        
        // Save the result
         const [division, numFromName, lastNameWithExt] = file.split(' ');
         const lastName = path.parse(lastNameWithExt).name;
         const filenameNumber = parseInt(numFromName);
         const outputFileName = `${division} ${filenameNumber} ${lastName}-headshot.png`;
         const outputPath = path.join(inputDir, outputFileName);
        
        fs.writeFileSync(outputPath, finalBuffer);
         
         processed++;
         const ms = Date.now() - t0;
         console.log(`done (FALLBACK) → ${outputFileName} [${ms}ms]`);
         results.push([file, filenameNumber, 'FALLBACK', outputFileName]);
         continue;
       }
       
       // Get the first detected face
      const prediction = predictions[0];
      console.log('  Face detected by AI with confidence:', prediction.probability[0].toFixed(3));
       
       // Extract face bounding box
      const { topLeft, bottomRight } = prediction;
      const [x1, y1] = topLeft;
      const [x2, y2] = bottomRight;
      
      // Convert coordinates to pixel coordinates (handle both normalized and absolute)
      let faceX, faceY, faceWidth, faceHeight;
      
      if (x1 <= 1 && y1 <= 1 && x2 <= 1 && y2 <= 1) {
        // Normalized coordinates (0-1)
        faceX = Math.round(x1 * imageWidth);
        faceY = Math.round(y1 * imageHeight);
        faceWidth = Math.round((x2 - x1) * imageWidth);
        faceHeight = Math.round((y2 - y1) * imageHeight);
      } else {
        // Absolute coordinates, scale them down to image size
        const scaleX = imageWidth / 800; // Assuming original image was 800x600
        const scaleY = imageHeight / 600;
        faceX = Math.round(x1 * scaleX);
        faceY = Math.round(y1 * scaleY);
        faceWidth = Math.round((x2 - x1) * scaleX);
        faceHeight = Math.round((y2 - y1) * scaleY);
      }
      
      console.log('  AI detected face bounding box:', faceX, faceY, faceWidth, faceHeight);
      
      // Calculate crop region based on detected face with consistent positioning
      console.log('  Face dimensions - width:', faceWidth, 'height:', faceHeight);
      console.log('  Face center point:', faceX + faceWidth/2, faceY + faceHeight/2);
      
      // Use reference proportions for consistent headshot sizing
      const { faceWidth: refFaceWidth, faceHeight: refFaceHeight, cropWidth: refCropWidth, cropHeight: refCropHeight, topPaddingRatio } = REFERENCE_CONFIG;
      
      // Calculate scaling factors to match reference proportions
      const widthScale = faceWidth / refFaceWidth;
      const heightScale = faceHeight / refFaceHeight;
      
      // Apply reference crop ratios to this face
      const targetFaceWidth = Math.round(refCropWidth * widthScale);
      const targetFaceHeight = Math.round(refCropHeight * heightScale);
      
      console.log('  Reference scaling - width scale:', widthScale.toFixed(2), 'height scale:', heightScale.toFixed(2));
      console.log('  Target crop dimensions:', targetFaceWidth, '×', targetFaceHeight);
      
      // Center horizontally on the detected face for perfect centering
      let faceRegionX = Math.round(faceX + faceWidth/2 - targetFaceWidth / 2);
      console.log('  Horizontal centering - face center X:', faceX + faceWidth/2, 'crop center X:', faceRegionX + targetFaceWidth/2);
      
      // Calculate consistent spacing above head for all headshots
      const topPadding = Math.round(targetFaceHeight * topPaddingRatio);
      
      // Calculate Y position with padding above the head
      let faceRegionY = Math.round(faceY - topPadding);
      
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
      
      // Crop the image to focus on the detected face area using Sharp
      const croppedBuffer = await sharp(resizedBuffer)
        .extract({ left: faceRegionX, top: faceRegionY, width: faceRegionWidth, height: faceRegionHeight })
        .ensureAlpha() // Ensure alpha channel exists
        .png()
        .toBuffer();
      
      console.log('  Image cropped to AI-detected face region');
      
      // Scale to consistent width while preserving aspect ratio
      const targetWidth = REFERENCE_CONFIG.targetWidth;
      const scaledBuffer = await sharp(croppedBuffer)
        .resize(targetWidth, null, { fit: 'inside' })
        .ensureAlpha() // Ensure alpha channel exists
        .png()
        .toBuffer();
      
      console.log('  Face region scaled to consistent width with preserved aspect ratio');
      
      // Remove green background
         console.log('  Removing green background...');
      const finalBuffer = await removeGreen(scaledBuffer);
         console.log('  Green background removed');
         
      // Debug: Check if transparency is working
      console.log('  Checking final image transparency...');
      const finalImage = sharp(finalBuffer);
      const finalMetadata = await finalImage.metadata();
      console.log('  Final image format:', finalMetadata.format, 'channels:', finalMetadata.channels);
      
      // Save the result
         const [division, numFromName, lastNameWithExt] = file.split(' ');
         const lastName = path.parse(lastNameWithExt).name;
         const filenameNumber = parseInt(numFromName);
      const outputFileName = `${division} ${filenameNumber} ${lastName}-headshot.png`;
         const outputPath = path.join(inputDir, outputFileName);
         
      fs.writeFileSync(outputPath, finalBuffer);
         console.log('  PNG saved successfully');
         
         processed++;
         const ms = Date.now() - t0;
      console.log(`done (AI_DETECTION) → ${outputFileName} [${ms}ms]`);
         
      results.push([file, filenameNumber, 'AI_DETECTION', outputFileName]);
         continue; // Skip to next image
       } catch (err) {
         console.error(`error: ${err.message}`);
         results.push([file, '', 'ERROR', '']);
       }
     }

  // Write CSV
  const csvPath = path.join(inputDir, 'results.csv');
  const header = ['original_filename', 'detected_number', 'number_source', 'output_filename'];
  const csv = rowsToCSV([header, ...results]);
  fs.writeFileSync(csvPath, csv, 'utf8');

  console.log('\n=== Summary ===');
  console.log(`Processed: ${processed}`);
  console.log(`Skipped (no face): ${skippedNoFace}`);
  console.log(`CSV: ${csvPath}`);
  console.log('All done ✅');
}

// ===== SCRIPT EXECUTION =====

// Run script
const inputDir = process.argv[2];
if (!inputDir) {
  console.error('Usage: node process-images.js <image-directory>');
  process.exit(1);
}

main(inputDir).catch(err => {
  console.error(err);
  process.exit(1);
});
