let currentPlayers = [];
let isAdmin = false;
const ADMIN_PASSWORD = "admin123";
let editIndex = null;

// Login modal logic
document.addEventListener("DOMContentLoaded", () => {
  const loginBtn = document.getElementById("loginBtn");
  const logoutBtn = document.getElementById("logoutBtn");
  const loginModal = document.getElementById("loginModal");
  const closeLoginModalBtn = document.getElementById("closeLoginModalBtn");
  const loginForm = document.getElementById("loginForm");
  const loginError = document.getElementById("loginError");

  loginBtn.onclick = () => {
    loginModal.style.display = "block";
    document.getElementById("adminPassword").focus();
    loginError.textContent = "";
    loginForm.reset();
  };

  closeLoginModalBtn.onclick = () => {
    loginModal.style.display = "none";
    loginError.textContent = "";
    loginForm.reset();
  };

  logoutBtn.onclick = () => {
    isAdmin = false;
    updateAuthUI();
  };

  window.onclick = (event) => {
    if (event.target === loginModal) {
      loginModal.style.display = "none";
      loginError.textContent = "";
      loginForm.reset();
    }
  };

  loginForm.onsubmit = function (e) {
    e.preventDefault();
    const pw = document.getElementById("adminPassword").value;
    if (pw === ADMIN_PASSWORD) {
      isAdmin = true;
      loginModal.style.display = "none";
      updateAuthUI();
    } else {
      loginError.textContent = "Incorrect password.";
    }
  };

  updateAuthUI();

  // Fetch players from backend on load
    fetch("/api/players")
    .then((res) => res.json())
    .then((data) => {
      currentPlayers = data;
      displayPlayerCards(currentPlayers);
    })
    .catch((err) => console.error("Failed to fetch players:", err));
});

function showSection(id) {
  document.querySelectorAll("main section").forEach((section) => {
    section.classList.remove("active");
  });
  document.getElementById(id).classList.add("active");
}

function updateAuthUI() {
  document.getElementById("adminControls").style.display = isAdmin
    ? "block"
    : "none";
  document.getElementById("pdfBtns").style.display = isAdmin ? "block" : "none";
  document.getElementById("loginBtn").style.display = isAdmin
    ? "none"
    : "inline-block";
  document.getElementById("logoutBtn").style.display = isAdmin
    ? "inline-block"
    : "none";
  document.body.classList.toggle("admin-mode", isAdmin);
  displayPlayerCards(currentPlayers);
}

// CSV upload
function handleCSVUpload() {
  const fileInput = document.getElementById('csvFile');
  const file = fileInput.files[0];
  
  if (!file) {
    alert('Please select a CSV file first');
    return;
  }

  const reader = new FileReader();
  reader.onload = function(e) {
    const csvText = e.target.result;
    parseCSV(csvText);
  };
  reader.readAsText(file);
}

// Progress bar helper functions
function showProgressBar(totalPlayers) {
  const progressSection = document.getElementById('uploadProgress');
  const progressFill = document.getElementById('progressFill');
  const progressText = document.getElementById('progressText');
  const currentPlayer = document.getElementById('currentPlayer');
  
  progressSection.style.display = 'block';
  progressFill.style.width = '0%';
  progressText.textContent = `0% (0 / ${totalPlayers} players processed)`;
  currentPlayer.textContent = 'Starting image processing...';
}

function updateProgress(current, total, message) {
  const progressFill = document.getElementById('progressFill');
  const progressText = document.getElementById('progressText');
  const currentPlayer = document.getElementById('currentPlayer');
  
  const percentage = total > 0 ? Math.round((current / total) * 100) : 0;
  progressFill.style.width = `${percentage}%`;
  progressText.textContent = `${percentage}% (${current} / ${total} players processed)`;
  currentPlayer.textContent = message;
}

function hideProgressBar() {
  const progressSection = document.getElementById('uploadProgress');
  progressSection.style.display = 'none';
}

async function parseCSV(csvText) {
  try {
    console.log('Starting CSV parsing...');
    const lines = csvText.trim().split('\n');
    
    if (lines.length < 2) {
      alert('CSV must have at least a header row and one data row');
      return;
    }
    
    const headers = lines[0].split(',').map(h => h.trim());
    console.log('CSV Headers:', headers);
    
    const requiredFields = ['name', 'lastName', 'grade', 'position', 'division', 'weight'];
    const missingFields = requiredFields.filter(field => !headers.includes(field));
    
    if (missingFields.length > 0) {
      alert(`Missing required fields: ${missingFields.join(', ')}`);
      return;
    }
    
    const parsedPlayers = [];
    
    for (let i = 1; i < lines.length; i++) {
      const values = lines[i].split(',').map(v => v.trim());
      
      if (values.length < headers.length) {
        console.warn(`Line ${i + 1} has fewer values than headers, skipping`);
        continue;
      }
      
      const player = {};
      headers.forEach((header, index) => {
        if (index < values.length) {
          player[header] = values[index] || '';
        }
      });
      
      // Ensure required fields exist
      if (!player.name || !player.lastName) {
        console.warn(`Line ${i + 1} missing name or lastName, skipping`);
        continue;
      }
      
      // Set default division if missing
      if (!player.division) {
        player.division = 'Varsity';
      }
      
      // Convert weight to number and grade to string
      if (player.weight) {
        player.weight = parseInt(player.weight) || 0;
      }
      if (player.grade) {
        player.grade = player.grade.toString();
      }
      
      parsedPlayers.push(player);
    }
    
    if (parsedPlayers.length === 0) {
      alert('No valid players found in CSV');
      return;
    }
    
    console.log('Parsed players:', parsedPlayers);
    
    // Show progress bar
    showProgressBar(parsedPlayers.length);
    
    // Process each player's image through AI headshot pipeline
    const processedPlayers = [];
    let processedCount = 0;
    
    for (const player of parsedPlayers) {
      updateProgress(processedCount, parsedPlayers.length, `Processing ${player.name} ${player.lastName}...`);
      
      try {
        if (player.imagePath && player.imagePath.trim()) {
          console.log(`Processing image for ${player.name} ${player.lastName}: ${player.imagePath}`);
          
          // Create a FormData object to simulate file upload
          const formData = new FormData();
          
          // Fetch the image from the /images directory and convert to blob
          const imageResponse = await fetch(`/images/${player.imagePath.trim()}`);
          if (imageResponse.ok) {
            const imageBlob = await imageResponse.blob();
            
            // Create a file object from the blob
            const imageFile = new File([imageBlob], player.imagePath.trim(), { type: imageBlob.type });
            formData.append('image', imageFile);
            
            // Process through AI headshot pipeline
            const uploadResponse = await fetch('/api/upload-image', {
              method: 'POST',
              body: formData
            });
            
            if (uploadResponse.ok) {
              const uploadResult = await uploadResponse.json();
              if (uploadResult.success) {
                player.imagePath = uploadResult.imagePath;
                console.log(`✅ ${player.name} ${player.lastName}: Headshot created successfully`);
              } else {
                console.warn(`⚠️ ${player.name} ${player.lastName}: Image processing failed, keeping original path`);
              }
            } else {
              console.warn(`⚠️ ${player.name} ${player.lastName}: Image upload failed, keeping original path`);
            }
          } else {
            console.warn(`⚠️ ${player.name} ${player.lastName}: Could not fetch image, keeping original path`);
          }
        }
      } catch (error) {
        console.error(`❌ Error processing image for ${player.name} ${player.lastName}:`, error);
        // Continue with original image path
      }
      
      processedCount++;
      updateProgress(processedCount, parsedPlayers.length, `Processed ${player.name} ${player.lastName}`);
      processedPlayers.push(player);
      
      // Small delay to show progress
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    
    // Hide progress bar
    hideProgressBar();
    
    // Upload all processed players to database
    console.log('Uploading processed players to database...');
    updateProgress(0, 1, 'Uploading players to database...');
    
    const response = await fetch('/api/players/bulk', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(processedPlayers)
    });
    
    if (response.ok) {
      const result = await response.json();
      console.log('Upload successful:', result);
      
      // Show completion message in progress bar
      updateProgress(1, 1, 'Completed!');
      document.getElementById('currentPlayer').textContent = `✅ Successfully uploaded ${processedPlayers.length} players with AI-processed headshots!`;
      
      // Refresh the player display to show the new players
      displayPlayerCards(currentPlayers);
      
      // Hide progress bar after 3 seconds
      setTimeout(() => {
        hideProgressBar();
      }, 3000);
      
    } else {
      const errorData = await response.json();
      console.error('Upload error:', errorData);
      
      // Show error in progress bar
      updateProgress(0, 1, 'Error occurred');
      document.getElementById('currentPlayer').textContent = `❌ Failed to upload players: ${errorData.message || 'Unknown error'}`;
      
      // Hide progress bar after 5 seconds for errors
      setTimeout(() => {
        hideProgressBar();
      }, 5000);
    }
    
  } catch (error) {
    console.error('Error parsing CSV:', error);
    alert(`❌ Error processing CSV: ${error.message}`);
    hideProgressBar();
  }
}

// Add/Edit Modal
document.addEventListener("DOMContentLoaded", () => {
  const addPlayerBtn = document.getElementById("addPlayerBtn");
  const modal = document.getElementById("addPlayerModal");
  const closeModalBtn = document.getElementById("closeModalBtn");
  const addPlayerForm = document.getElementById("addPlayerForm");
  const imageInput = document.getElementById("playerImage");
  const imagePreview = document.getElementById("imagePreview");
  const previewImg = document.getElementById("previewImg");

  // Handle image file selection and preview
  imageInput.addEventListener("change", function(e) {
    const file = e.target.files[0];
    if (file) {
      // Show a message that this is the original photo
      const reader = new FileReader();
      reader.onload = function(e) {
        previewImg.src = e.target.result;
        imagePreview.style.display = "block";
        
        // Update the preview label to show this is the original photo
        const previewLabel = imagePreview.querySelector('small');
        if (previewLabel) {
          previewLabel.textContent = 'Preview of original photo (will be processed into headshot)';
        }
      };
      reader.readAsDataURL(file);
    } else {
      imagePreview.style.display = "none";
    }
  });

  addPlayerBtn.onclick = () => {
    if (!isAdmin) return;
    editIndex = null;
    addPlayerForm.reset();
    imagePreview.style.display = "none";
    modal.style.display = "block";
  };

  closeModalBtn.onclick = () => {
    modal.style.display = "none";
    addPlayerForm.reset();
    imagePreview.style.display = "none";
    editIndex = null;
  };

  window.onclick = (event) => {
    if (event.target === modal) {
      modal.style.display = "none";
      addPlayerForm.reset();
      imagePreview.style.display = "none";
      editIndex = null;
    }
  };

  addPlayerForm.onsubmit = async function (e) {
    e.preventDefault();

    const name = document.getElementById("playerName").value.trim();
    const lastName = document.getElementById("playerLastName").value.trim();
    const grade = document.getElementById("playerGrade").value.trim();
    const position = document.getElementById("playerPosition").value.trim();
    const weight = parseInt(
      document.getElementById("playerWeight").value.trim()
    );
    const imageFile = document.getElementById("playerImage").files[0];
    const number = document.getElementById("playerNumber")?.value.trim();
    const division = document.getElementById("playerDivision").value;

    // Handle image upload if a file was selected
    let imagePath = "";
    if (imageFile) {
      try {
        // Show processing message
        const processingMsg = document.createElement('div');
        processingMsg.id = 'processingMsg';
        processingMsg.style.cssText = 'position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); background: #333; color: white; padding: 20px; border-radius: 10px; z-index: 10000; text-align: center;';
        processingMsg.innerHTML = `
          <div style="margin-bottom: 15px;">🔄 Processing Photo...</div>
          <div style="font-size: 14px; color: #ccc;">Creating professional headshot with AI processing</div>
          <div style="margin-top: 15px; font-size: 12px; color: #aaa;">This may take a few seconds...</div>
        `;
        document.body.appendChild(processingMsg);

        const formData = new FormData();
        formData.append("image", imageFile);
        formData.append("playerName", `${name}_${lastName}`);

        const uploadResponse = await fetch("/api/upload-image", {
          method: "POST",
          body: formData,
        });

        if (!uploadResponse.ok) {
          throw new Error("Failed to upload image");
        }

        const uploadResult = await uploadResponse.json();
        imagePath = uploadResult.imagePath;
        
        console.log("Upload result:", uploadResult);
        console.log("Image path set to:", imagePath);
        
        // Remove processing message
        document.body.removeChild(processingMsg);
        
        // Show success message with headshot details
        const successMsg = document.createElement('div');
        successMsg.style.cssText = 'position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); background: #4CAF50; color: white; padding: 20px; border-radius: 10px; z-index: 10000; text-align: center; max-width: 300px;';
        successMsg.innerHTML = `
          <div style="margin-bottom: 15px;">✅ Headshot Created!</div>
          <div style="font-size: 14px; margin-bottom: 10px;">${uploadResult.message}</div>
          <div style="font-size: 12px; color: #e8f5e8;">
            Original: ${Math.round(uploadResult.originalSize / 1024)}KB<br>
            Headshot: ${Math.round(uploadResult.headshotSize / 1024)}KB<br>
            Compressed: ${uploadResult.compression}
          </div>
        `;
        document.body.appendChild(successMsg);
        
        // Auto-remove success message after 3 seconds
        setTimeout(() => {
          if (document.body.contains(successMsg)) {
            document.body.removeChild(successMsg);
          }
        }, 3000);
        
        console.log("Headshot created successfully:", uploadResult);
        
        // Update the preview to show the processed headshot
        const headshotResponse = await fetch(imagePath);
        const headshotBlob = await headshotResponse.blob();
        const headshotUrl = URL.createObjectURL(headshotBlob);
        
        // Update preview to show the processed headshot
        previewImg.src = headshotUrl;
        imagePreview.style.display = "block";
        
        // Update the preview label
        const previewLabel = imagePreview.querySelector('small');
        if (previewLabel) {
          previewLabel.textContent = 'Preview of processed headshot';
        }
        
      } catch (error) {
        // Remove processing message if it exists
        const processingMsg = document.getElementById('processingMsg');
        if (processingMsg) {
          document.body.removeChild(processingMsg);
        }
        
        console.error("Image upload error:", error);
        alert("Failed to process photo into headshot. Please try again.");
        return;
      }
    }

    const playerObj = {
      name,
      lastName,
      grade,
      position,
      weight,
      imagePath: imagePath,
      number,
      division, 
    };

    console.log("Player object to save:", playerObj);
    console.log("Image path in player object:", playerObj.imagePath);

    console.log("Submitting player:", editIndex, playerObj);

    const isEdit = editIndex !== null;
    const url = isEdit
      ? `http://localhost:5000/api/players/${currentPlayers[editIndex]._id}`
      : "http://localhost:5000/api/players";

    const method = isEdit ? "PUT" : "POST";

    try {
      if (editIndex !== null) {
        //  Edit mode — update existing player
        const playerId = currentPlayers[editIndex]?._id;

        if (!playerId || playerId.length !== 24) {
          console.error("Invalid or missing player ID for update:", playerId);
          alert("Cannot update this player — invalid ID.");
          return;
        }

        const response = await fetch(`/api/players/${playerId}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(playerObj),
          }
        );

        if (!response.ok) throw new Error("Failed to update player");

        const updatedPlayer = await response.json();
        currentPlayers[editIndex] = updatedPlayer;
      } else {
        //  Add mode — create new player
        const response = await fetch("/api/players", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(playerObj),
        });

        if (!response.ok) throw new Error("Failed to save player");

        const newPlayer = await response.json();
        currentPlayers.push(newPlayer);
      }

      displayPlayerCards(currentPlayers);
    } catch (err) {
      console.error("Error saving player:", err);
      alert("There was an error saving the player.");
    }
    modal.style.display = "none";
    addPlayerForm.reset();
    imagePreview.style.display = "none";
    editIndex = null;
  };
});

// Filtering logic
let currentDivisionFilter = "";
let filteredPlayers = []; 

function filterByDivision() {
  const filter = document.getElementById("divisionFilter").value;
  currentDivisionFilter = filter;
  if (!filter) {
    filteredPlayers = [...currentPlayers];
  } else {
    filteredPlayers = currentPlayers.filter((p) => p.division === filter);
  }
  displayPlayerCards(filteredPlayers);
}

function displayPlayerCards(players) {
    const container = document.getElementById("playerCards");
    container.innerHTML = "";

    // Only show buttons for admins
    // Only show buttons for admins (supports several flags)
    const SHOW_CONTROLS = !!(
        (typeof isAdmin !== "undefined" && isAdmin) ||
        (typeof window !== "undefined" && (window.isAdmin || window.IS_ADMIN)) ||
        (typeof localStorage !== "undefined" && localStorage.getItem("isAdmin") === "true") ||
        (document.documentElement.getAttribute("data-admin") === "true")
    );

    const WATERMARK_URL = "http://localhost:5000/public/canton_logo.png";
    const PLACEHOLDER = "http://localhost:5000/public/placeholderHeadshot.jpg";

    players.forEach((player, index) => {
        // outer wrapper = grid item; keeps controls directly under the card
        const wrapper = document.createElement("div");
        wrapper.className = "player-wrapper";

        // ----- card
        const card = document.createElement("div");
        card.className = "player-card";

        // jersey number
        const num = document.createElement("div");
        num.className = "pc-number";
        num.textContent = player.number ?? "";
        card.appendChild(num);

        // photo with watermark
        const photo = document.createElement("div");
        photo.className = "pc-photo";
        photo.style.setProperty("--pc-watermark", `url("${WATERMARK_URL}")`);
        card.appendChild(photo);

        const img = document.createElement("img");
        img.className = "pc-img";
        img.crossOrigin = "anonymous";

        let src = "";
        if (player.imagePath && player.imagePath.trim() !== "") {
            if (/^https?:\/\//i.test(player.imagePath)) {
                src = player.imagePath.trim();
            } else {
                const hasExt = /\.[a-z]{3,4}$/i.test(player.imagePath.trim());
                const fname = hasExt ? player.imagePath.trim()
                    : `${player.imagePath.trim()}.jpeg`;
                src = `http://localhost:5000/images/${fname}`;
            }
        } else {
            src = PLACEHOLDER;
        }
        img.src = src;
        img.onerror = () => { img.src = PLACEHOLDER; };
        photo.appendChild(img);

        // name bar
        const nameBar = document.createElement("div");
        nameBar.className = "pc-name";
        nameBar.textContent = `${player.name ?? ""} ${player.lastName ?? ""}`.trim();
        card.appendChild(nameBar);

        wrapper.appendChild(card);

        // ----- admin controls (only for admins)
        if (SHOW_CONTROLS) {
            const controls = document.createElement("div");
            controls.className = "player-controls";

            const mkBtn = (label, cls, handler) => {
                const b = document.createElement("button");
                b.type = "button";
                b.className = `pc-btn ${cls || ""}`;
                b.textContent = label;
                if (typeof handler === "function") b.addEventListener("click", handler);
                return b;
            };

            controls.append(
                mkBtn("Edit", "edit", () => typeof handleEditPlayer === "function" && handleEditPlayer(index)),
                mkBtn("Remove", "remove", () => typeof handleRemovePlayer === "function" && handleRemovePlayer(index)),
                mkBtn("↑ Forward", "move-up", () => typeof handleMovePlayerUp === "function" && handleMovePlayerUp(index)),
                mkBtn("↓ Backward", "move-down", () => typeof handleMovePlayerDown === "function" && handleMovePlayerDown(index)),
            );

            wrapper.appendChild(controls);
        }

        container.appendChild(wrapper);
    });

    // Calculate how many cards we need to fill the row
    const cardsPerRow = Math.floor(container.offsetWidth / (196 + 24)); // 196px card width + 24px gap
    const totalCardsNeeded = Math.ceil(players.length / cardsPerRow) * cardsPerRow;
    const blankCardsNeeded = totalCardsNeeded - players.length;

    // Add blank placeholder cards to fill the row
    for (let i = 0; i < blankCardsNeeded; i++) {
        const blankCard = createBlankCard();
        container.appendChild(blankCard);
    }
}

function createPlayerCard(player) {
    const card = document.createElement('div');
    card.className = 'player-card';

    // Only show first and last name
    const fullName = `${player.name} ${player.lastName}`;

    card.innerHTML = `
        <img src="${player.imagePath || '/images/placeholder.png'}"
             alt="${fullName}"
             class="player-image"
             onerror="this.src='/images/placeholder.png'">
        <div class="player-number">${player.number}</div>
        <h3>${player.name}</h3>
        <h4>${player.lastName}</h4>
    `;
    return card;
}

function createBlankCard() {
    const card = document.createElement('div');
    card.className = 'player-card blank-card';
    
    card.innerHTML = `
        <div class="blank-logo"></div>
    `;
    return card;
}





    function handleEditPlayer(index) {
        const player = currentPlayers[index];
        editIndex = index;

        document.getElementById("playerName").value = player.name || "";
        document.getElementById("playerLastName").value = player.lastName || "";
        document.getElementById("playerGrade").value = player.grade || "";
        document.getElementById("playerPosition").value = player.position || "";
        document.getElementById("playerWeight").value = player.weight || "";
        document.getElementById("playerNumber").value = player.number || "";
        
        // Clear file input and preview for edit mode
        document.getElementById("playerImage").value = "";
        document.getElementById("imagePreview").style.display = "none";

        document.getElementById("addPlayerModal").style.display = "block";
    }

    // Admin-only: attach edit/remove/move buttons
    if (isAdmin) {
        // Helper to handle reorder updates
        async function updatePlayerOrder() {
            await fetch("/api/players/reorder", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(currentPlayers),
            });
        }

        // Attach remove button handlers
        container.querySelectorAll(".remove-btn").forEach((btn) => {
            btn.onclick = async function () {
                const idx = parseInt(btn.getAttribute("data-idx"));
                const playerToDelete = currentPlayers[idx];

                const confirmed = confirm(`Remove player "${playerToDelete.name}"?`);
                if (!confirmed) return;

                try {
                    await fetch(`/api/players/${playerToDelete._id}`, {
                        method: "DELETE",
                    });
                    currentPlayers.splice(idx, 1);
                    displayPlayerCards(currentPlayers);
                } catch (err) {
                    console.error("Failed to delete player:", err);
                    alert("Error deleting player from backend.");
                }
            };
        });

        // Attach move-up button handlers
        container.querySelectorAll(".move-up-btn").forEach((btn) => {
            btn.onclick = async function () {
                const idx = parseInt(btn.getAttribute("data-idx"));
                if (idx > 0) {
                    [currentPlayers[idx - 1], currentPlayers[idx]] = [
                        currentPlayers[idx],
                        currentPlayers[idx - 1],
                    ];
                    displayPlayerCards(currentPlayers);
                    await updatePlayerOrder();
                }
            };
        });

        // Attach move-down button handlers
        container.querySelectorAll(".move-down-btn").forEach((btn) => {
            btn.onclick = async function () {
                const idx = parseInt(btn.getAttribute("data-idx"));
                if (idx < currentPlayers.length - 1) {
                    [currentPlayers[idx + 1], currentPlayers[idx]] = [
                        currentPlayers[idx],
                        currentPlayers[idx + 1],
                    ];
                    displayPlayerCards(currentPlayers);
                    await updatePlayerOrder();
                }
            };
        });

        // Attach edit button handler (optional, if implemented)
        container.querySelectorAll(".edit-btn").forEach((btn) => {
            btn.onclick = function () {
                const idx = parseInt(btn.getAttribute("data-idx"));
                openEditModal(currentPlayers[idx], idx); // Your existing modal logic
            };
        });
    }
    


function openEditModal(idx) {
  editIndex = idx;
  const player = currentPlayers[idx];
  document.getElementById("playerNumber").value = player.number || "";
  document.getElementById("playerName").value = player.name || "";
  document.getElementById("playerGrade").value = player.grade || "";
  document.getElementById("playerPosition").value = player.position || "";
  document.getElementById("playerWeight").value = player.weight || "";
  
  // Clear file input and preview for edit mode
  document.getElementById("playerImage").value = "";
  document.getElementById("imagePreview").style.display = "none";
  
  document.getElementById("addPlayerModal").style.display = "block";
}

// Sorting
function sortPlayers() {
  const field = document.getElementById("sortField").value;
  const order = document.getElementById("sortOrder").value;

  if (!field) return;

  // Sort only the filteredPlayers list
  let listToSort = filteredPlayers.length
    ? filteredPlayers
    : [...currentPlayers];

  listToSort.sort((a, b) => {
    let aValue = a[field] || "";
    let bValue = b[field] || "";

    // For number and grade, sort numerically if possible
    if (
      (field === "number" || field === "grade") &&
      !isNaN(aValue) &&
      !isNaN(bValue)
    ) {
      aValue = Number(aValue);
      bValue = Number(bValue);
      return order === "asc" ? aValue - bValue : bValue - aValue;
    } else {
      // String sort for name/lastName
      return order === "asc"
        ? aValue.toString().localeCompare(bValue.toString())
        : bValue.toString().localeCompare(aValue.toString());
    }
  });

  displayPlayerCards(listToSort);
}

// PDF Functions
function showError(message) {
  let errorBox = document.getElementById("pdfError");
  if (!errorBox) {
    errorBox = document.createElement("div");
    errorBox.id = "pdfError";
    errorBox.style.color = "red";
    errorBox.style.marginTop = "1em";
    document.getElementById("pdfContent").before(errorBox);
  }
  errorBox.textContent = message;
}


async function getImageAsDataURL(imagePath) {
    try {
        const response = await fetch(imagePath);
        if (!response.ok) throw new Error("Image fetch failed");

        const blob = await response.blob();
        return await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    } catch (err) {
        console.error("getImageAsDataURL failed:", err);
        return "images/default.png"; // fallback if fetch fails
    }
}



// One-page roster PDF (5 cols) with clean cards + photo-only watermark
async function generateRosterPDF() {
    const roster = document.getElementById("roster");
    if (!roster) { alert("Roster section not found."); return; }

    // ---------- knobs ----------
    const TITLE = `Canton High Football Team 2025 — ${(document.querySelector('#divisionFilter option:checked')?.text || 'All Divisions').trim()
        }`;

    const COLS = 5;
    const GAP = 14;            // gap between cards
    const PAD_X = 0;            // horizontal page padding inside PDF
    const PAD_Y = 16;           // vertical page padding
    const HEADER_H = 56;        // header height

    // Letter portrait → CSS px for html2canvas
    const PT_TO_PX = 96 / 72;
    const PAGE_W_PX = 612 * PT_TO_PX; // ≈816
    const usableW = PAGE_W_PX - PAD_X * 2;

    // Card size that exactly fills width
    const CARD_W = (usableW - (COLS - 1) * GAP) / COLS;
    const CARD_H = CARD_W * 1.50; // comfortable aspect

    // Fast but decent
    const H2C_SCALE = 1.35;
    const IMG_WAIT = 1200;
    const H2C_IMG_TIMEOUT = 1200;

    // ---------- assets ----------
    async function resolveAssetURL(arr) {
        for (const url of arr) {
            const ok = await new Promise(res => {
                const i = new Image();
                i.crossOrigin = "anonymous";
                i.onload = () => res(true);
                i.onerror = () => res(false);
                i.src = url + (url.includes("?") ? "" : `?v=${Date.now()}`);
            });
            if (ok) return url;
        }
        return null;
    }

    const logoURL = await resolveAssetURL([
        "/public/canton_logo.png", "canton_logo.png", "/canton_logo.png"
    ]);
    const placeholderURL = await resolveAssetURL([
        "/public/placeholderHeadshot.jpg", "placeholderHeadshot.jpg", "/placeholderHeadshot.jpg"
    ]) || "data:image/gif;base64,R0lGODlhAQABAAAAACw=";

    const sameOrigin = (src) => {
        try { return new URL(src, location.origin).origin === location.origin; }
        catch { return true; }
    };

    // ---------- live cards → HTML ----------
    const liveCards = Array.from(roster.querySelectorAll(".player-card"));
    const total = liveCards.length;
    const rows = Math.max(1, Math.ceil(total / COLS));
    const blanks = rows * COLS - total;

    function cardToHTML(node) {
        const num = (node.querySelector(".player-number")?.textContent || "").trim();
        const name = (node.querySelector("h3")?.textContent || "").trim();
        const imgEl = node.querySelector("img");

        let src = imgEl?.getAttribute("src") || "";
        if (!src || !sameOrigin(src)) src = placeholderURL;

        return `
      <div class="pcard">
        <div class="pc-number">${num}</div>
        <div class="pc-photo">
          <img src="${src}" crossorigin="anonymous" alt="${name}">
        </div>
        <div class="pc-name">${name}</div>
      </div>
    `;
    }

    const cardsHTML = liveCards.map(cardToHTML).join("");
    const blanksHTML = Array.from({ length: blanks }).map(() => `
    <div class="pcard blank">
      <div class="pc-number"></div>
      <div class="pc-photo">
        <img src="${placeholderURL}" crossorigin="anonymous" alt="">
      </div>
      <div class="pc-name">&nbsp;</div>
    </div>
  `).join("");

    // ---------- offscreen doc ----------
    const off = document.createElement("div");
    off.style.position = "fixed";
    off.style.left = "-10000px";
    off.style.top = "0";
    off.style.zIndex = "-1";
    document.body.appendChild(off);

    const GRID_W = COLS * CARD_W + (COLS - 1) * GAP + PAD_X * 2;
    const GRID_H = HEADER_H + rows * CARD_H + (rows - 1) * GAP + PAD_Y;

    off.innerHTML = `
  <style>
    #pdf-root {
      box-sizing: border-box;
      width: ${GRID_W}px;
      padding: ${PAD_Y / 2}px ${PAD_X / 2}px;
      font-family: system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif;
      background: #fff;
      color: #111;
    }

    /* Header */
    .pdf-header {
      display: flex;
      align-items: center;
      gap: 10px;
      height: ${HEADER_H}px;
      margin-bottom: 8px;
    }
    .pdf-logo { height: 38px; }
    .pdf-title {
      font-size: 20px;
      font-weight: 800;
      color: #c00;
      line-height: 1;
    }

    /* Grid */
    .grid {
      display: grid;
      grid-template-columns: repeat(${COLS}, ${CARD_W}px);
      gap: ${GAP}px;
      justify-content: start;
    }

   /* Card */
/* Card */
.pcard {
  position: relative;
  width: ${CARD_W}px;
  height: ${CARD_H}px;
  border: 3px solid #c00;
  border-radius: 16px;
  overflow: hidden;
  background: #fff;
  box-shadow: 0 2px 0 rgba(204,0,0,.15);
  display: flex;
  flex-direction: column;
}

/* Number — stays top-left */
.pc-number {
  position: absolute;
  top: 8px; left: 10px;
  font-weight: 900;
  font-size: 24px;
  color: #fff;
  text-shadow:
    0 0 5px rgba(204,0,0,.9),
    0 0 12px rgba(204,0,0,.6),
    1px 1px 0 rgba(0,0,0,.4);
  z-index: 3;
  pointer-events: none;
}

/* Photo area (flex-grow: 1 so it fills space) */
.pc-photo {
  flex: 1;
  position: relative;
  width: 100%;
  overflow: hidden;
  background: #eee;
}
.pc-photo img {
  width: 100%; height: 100%;
  object-fit: cover;
  display: block;
}
${logoURL ? `
.pc-photo::after {
  content:"";
  position:absolute; inset:0;
  background-image:url("${logoURL}");
  background-repeat:no-repeat;
  background-position:center 85%;
  background-size: 65%;
  opacity:.08;
  pointer-events:none;
}` : ""}

/* Name band — now a fixed strip at the bottom */
.pc-name {
  height: 34px;
  font-weight: 800;
  font-size: 14px;
  letter-spacing: .2px;
  display:flex;
  align-items:center;
  justify-content:center;
  color:#fff;
  text-shadow: 0 1px 0 rgba(0,0,0,.6);
  background: linear-gradient(
    to bottom,
    rgba(30,30,30,.1) 0%,
    rgba(30,30,30,.65) 60%,
    rgba(30,30,30,.85) 100%
  );
}



    .blank .pc-name { color: transparent; text-shadow:none; }
  </style>

  <div id="pdf-root">
    <div class="pdf-header">
      ${logoURL ? `<img class="pdf-logo" src="${logoURL}" crossorigin="anonymous" alt="">` : ``}
      <div class="pdf-title">${TITLE}</div>
    </div>

    <div class="grid">
      ${cardsHTML}${blanksHTML}
    </div>
  </div>
  `;

    const root = off.querySelector("#pdf-root");

    // ---------- bounded wait for images ----------
    async function waitForImages(el, timeout = IMG_WAIT) {
        const imgs = Array.from(el.querySelectorAll("img"));
        if (!imgs.length) return;
        await Promise.race([
            new Promise(res => {
                let done = 0;
                const tick = () => (++done >= imgs.length) && res();
                imgs.forEach(i => (i.complete ? tick() : i.addEventListener("load", tick, { once: true })));
                imgs.forEach(i => i.addEventListener("error", tick, { once: true }));
            }),
            new Promise(res => setTimeout(res, timeout))
        ]);
    }
    await waitForImages(root);

    // Let layout settle
    await new Promise(r => requestAnimationFrame(r));

    // ---------- capture ----------
    if (!window.html2canvas) { alert("html2canvas is not available."); off.remove(); return; }
    const canvas = await html2canvas(root, {
        backgroundColor: "#ffffff",
        useCORS: true,
        allowTaint: true,
        scale: H2C_SCALE,
        imageTimeout: H2C_IMG_TIMEOUT,
        logging: false,
        removeContainer: true,
        scrollY: 0,
        width: Math.ceil(root.scrollWidth || GRID_W),
        height: Math.ceil(root.scrollHeight || GRID_H)
    });

    if (!canvas || canvas.width <= 0 || canvas.height <= 0) {
        alert("PDF render failed: canvas has invalid size.");
        off.remove(); return;
    }

    // ---------- add to PDF with small bleed ----------
    const JPDF = (window.jspdf && window.jspdf.jsPDF) ? window.jspdf.jsPDF : window.jsPDF;
    if (!JPDF) { alert("jsPDF is not available (load jspdf.umd.min.js before script.js)"); off.remove(); return; }

    const pdf = new JPDF({ orientation: "portrait", unit: "pt", format: "letter" });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();

    const ptPerPx = 72 / 96;
    const imgWpt = canvas.width * ptPerPx;
    const imgHpt = canvas.height * ptPerPx;

    // cover + tiny bleed to kill viewer gutters
    const BLEED = 3;
    const scale = Math.max(pageW / imgWpt, pageH / imgHpt);
    let drawW = imgWpt * scale, drawH = imgHpt * scale;
    let dx = (pageW - drawW) / 2 - BLEED;
    let dy = (pageH - drawH) / 2 - BLEED;
    drawW += BLEED * 2; drawH += BLEED * 2;

    pdf.addImage(canvas.toDataURL("image/jpeg", 0.9), "JPEG", dx, dy, drawW, drawH);

    const blobUrl = pdf.output("bloburl");
    const win = window.open(blobUrl, "_blank");
    if (!win) alert("Popup blocked. Please allow popups to preview the PDF.");

    off.remove();
}







// Build the League Roster PDF from data (not from the card DOM)
async function downloadLeagueRoster() {
    // ---------- helpers ----------
    const pick = (obj, ...keys) => {
        for (const k of keys) {
            if (obj && obj[k] != null && obj[k] !== "") return obj[k];
        }
        return "";
    };

    const splitFirstLast = (name) => {
        const n = (name || "").trim().replace(/\s+/g, " ");
        if (!n) return { first: "", last: "" };
        const parts = n.split(" ");
        if (parts.length === 1) return { first: parts[0], last: "" };
        return { first: parts[0], last: parts.slice(1).join(" ") };
    };

    async function resolveAssetURL(list) {
        for (const url of list) {
            const ok = await new Promise(res => {
                const img = new Image();
                img.crossOrigin = "anonymous";
                img.onload = () => res(true);
                img.onerror = () => res(false);
                img.src = url + (url.includes("?") ? "" : `?v=${Date.now()}`);
            });
            if (ok) return url;
        }
        return null;
    }

    async function fetchPlayersFallback() {
        const endpoints = [
            "/api/players",
            "/players.json",
            "/data/players.json",
        ];
        for (const url of endpoints) {
            try {
                const r = await fetch(url, { credentials: "same-origin" });
                if (!r.ok) continue;
                const data = await r.json();
                if (Array.isArray(data) && data.length) return data;
            } catch (_) { }
        }
        return [];
    }

    // ---------- get data (prefer in-memory, then fetch) ----------
    let players =
        (Array.isArray(window.playersData) && window.playersData.length && window.playersData) ||
        (Array.isArray(window.allPlayers) && window.allPlayers.length && window.allPlayers) ||
        (Array.isArray(window.players) && window.players.length && window.players) ||
        await fetchPlayersFallback();

    if (!Array.isArray(players) || players.length === 0) {
        alert("No players found for the League Roster PDF.");
        return;
    }

    // ---------- normalize fields ----------
    const norm = players.map(p => {
        const number = pick(p, "number", "num", "jersey", "jerseyNumber", "no", "id");
        const name = pick(p, "name", "fullName", "playerName");
        const first = pick(p, "firstName", "first", "fname") || splitFirstLast(name).first;
        const last = pick(p, "lastName", "last", "lname") || splitFirstLast(name).last;
        const grade = (pick(p, "grade", "classYear", "yr") + "").trim();
        // Ensure we're using the *position* field (not division)
        const position = pick(p, "position", "pos", "role");
        const division = pick(p, "division", "div", "team", "squad"); // used for filter
        return { number: (number + "").trim(), first, last, grade, position, division };
    });

    // ---------- apply division filter ----------
    const sel = document.querySelector('#divisionFilter, select[name="divisionFilter"], select[data-role="division-filter"]');
    const divisionFilter = (sel && sel.value) ? sel.value.trim() : "All Divisions";
    const divisionLabel = (/^\s*all\s*divisions\s*$/i.test(divisionFilter) ? "All Divisions" : divisionFilter);

    const rows = norm
        .filter(p => divisionLabel === "All Divisions" || (p.division || "").toLowerCase() === divisionLabel.toLowerCase())
        .sort((a, b) => {
            // Sort by number (numeric), then last, first
            const an = parseInt(a.number, 10), bn = parseInt(b.number, 10);
            if (!isNaN(an) && !isNaN(bn) && an !== bn) return an - bn;
            return (a.last || "").localeCompare(b.last || "") || (a.first || "").localeCompare(b.first || "");
        });

    if (!rows.length) {
        alert(`No players match division: ${divisionLabel}.`);
        return;
    }

    // ---------- resolve logos ----------
    const teamLogoURL = await resolveAssetURL(["/public/canton_logo.png", "canton_logo.png", "/canton_logo.png"]);
    const leagueLogoURL = await resolveAssetURL(["/public/leagueImage.png", "leagueImage.png", "/leagueImage.png"]);

    // ---------- build offscreen doc ----------
    const PT_TO_PX = 96 / 72;
    const PAGE_W_PX = 612 * PT_TO_PX;   // Letter portrait width ≈ 816px
    const PAGE_H_PX = 792 * PT_TO_PX;   // height ≈ 1056px
    const INNER_PAD = 24;
    const ROOT_W = PAGE_W_PX - INNER_PAD * 2;
    const TITLE = `Team Roster - ${divisionLabel}`;

    const bodyHTML = rows.map(p => `
    <tr>
      <td class="num">${p.number}</td>
      <td class="first">${p.first}</td>
      <td class="last">${p.last}</td>
      <td class="grade">${p.grade}</td>
      <td class="pos">${p.position}</td>
    </tr>
  `).join("");

    const off = document.createElement("div");
    off.style.position = "fixed";
    off.style.left = "-10000px";
    off.style.top = "0";
    off.style.zIndex = "-1";
    document.body.appendChild(off);

    off.innerHTML = `
    <style>
      #league-root {
        box-sizing: border-box;
        width: ${ROOT_W}px;
        padding: ${INNER_PAD}px;
        font-family: Arial, Helvetica, sans-serif;
        background: #fff;
        color: #111;
      }
      .header {
        display: grid;
        grid-template-columns: 120px 1fr 120px;
        align-items: center;
        gap: 8px;
        margin-bottom: 10px;
      }
      .header .title {
        text-align: center;
        font-size: 22px;
        font-weight: 700;
        color: #CC0022;
        line-height: 1.1;
      }
      .logo { max-height: 80px; border: none; }

      table {
        width: 100%;
        border-collapse: collapse;
        table-layout: fixed;
        font-size: 11px;
      }
      thead th {
        background: #efefef;
        border: 1px solid #bbb;
        padding: 6px 8px;
        color: #333;
      }
      tbody td {
        border: 1px solid #bbb;
        padding: 6px 8px;
        vertical-align: middle;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      th.num,  td.num  { width: 11%; text-align: left; }
      th.first,td.first{ width: 27%; text-align: left; }
      th.last, td.last { width: 27%; text-align: left; }
      th.grade,td.grade{ width: 12%; text-align: center; }
      th.pos,  td.pos  { width: 23%; text-align: center; }

      .footer {
        margin-top: 12px;
        font-size: 10px;
        color: #333;
        line-height: 1.35;
        text-align: center;
      }
    </style>

    <div id="league-root">
      <div class="header">
        ${teamLogoURL ? `<img class="logo" src="${teamLogoURL}"   crossorigin="anonymous" alt="Team Logo">` : `<span></span>`}
        <div class="title">${TITLE}</div>
        ${leagueLogoURL ? `<img class="logo" src="${leagueLogoURL}" crossorigin="anonymous" alt="League Logo">` : `<span></span>`}
      </div>

      <table>
        <thead>
          <tr>
            <th class="num">Number</th>
            <th class="first">First Name</th>
            <th class="last">Last Name</th>
            <th class="grade">Grade</th>
            <th class="pos">Position</th>
          </tr>
        </thead>
        <tbody>
          ${bodyHTML}
        </tbody>
      </table>

      <div class="footer">
        <div><strong>Head Coach:</strong> John Placeholder</div>
        <div><strong>Trainer:</strong> Taylor Physio &nbsp;&nbsp; <strong>Mascot:</strong> Raptors &nbsp;&nbsp; <strong>Colors:</strong> Blue/White</div>
        <div style="margin-top:4px;">
          <strong>KLAA Spectator Expectations:</strong>
          “No Names &amp; No Numbers” — Please cheer for your <strong>TEAM</strong> and not against your opponent or officials.
        </div>
      </div>
    </div>
  `;

    const root = off.querySelector("#league-root");

    // bounded image wait (logos)
    async function waitForImages(el, timeout = 1200) {
        const imgs = Array.from(el.querySelectorAll("img"));
        if (!imgs.length) return;
        await Promise.race([
            new Promise(res => {
                let done = 0;
                const tick = () => (++done >= imgs.length) && res();
                imgs.forEach(i => (i.complete ? tick() : i.addEventListener("load", tick, { once: true })));
                imgs.forEach(i => i.addEventListener("error", tick, { once: true }));
            }),
            new Promise(res => setTimeout(res, timeout))
        ]);
    }
    await waitForImages(root);
    await new Promise(r => requestAnimationFrame(r));

    // snapshot & pdf
    if (!window.html2canvas) { alert("html2canvas is not available."); off.remove(); return; }
    const canvas = await html2canvas(root, {
        backgroundColor: "#ffffff",
        useCORS: true,
        allowTaint: true,
        scale: 1.35,
        imageTimeout: 1200,
        logging: false
    });

    if (!canvas || canvas.width <= 0 || canvas.height <= 0) {
        alert("PDF render failed: canvas has invalid size.");
        off.remove(); return;
    }

    const JPDF = (window.jspdf && window.jspdf.jsPDF) ? window.jspdf.jsPDF : window.jsPDF;
    if (!JPDF) { alert("jsPDF is not available (load jspdf.umd.min.js before script.js)"); off.remove(); return; }

    const pdf = new JPDF({ orientation: "portrait", unit: "pt", format: "letter" });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const ptPerPx = 72 / 96;
    const imgWpt = canvas.width * ptPerPx;
    const imgHpt = canvas.height * ptPerPx;

    const MARGIN = 12;
    const availW = pageW - MARGIN * 2;
    const availH = pageH - MARGIN * 2;

    const scaleContain = Math.min(availW / imgWpt, availH / imgHpt);
    const drawW = imgWpt * scaleContain;
    const drawH = imgHpt * scaleContain;
    const dx = (pageW - drawW) / 2;
    const dy = (pageH - drawH) / 2;

    pdf.addImage(canvas.toDataURL("image/jpeg", 0.9), "JPEG", dx, dy, drawW, drawH);

    const url = pdf.output("bloburl");
    const win = window.open(url, "_blank");
    if (!win) alert("Popup blocked. Please allow popups to preview the PDF.");

    off.remove();
}









