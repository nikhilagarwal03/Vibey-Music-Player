(async function () {
    'use strict'; // Enforce stricter parsing and error handling
    let songs = []; // Initialize as an empty array

    try {
        // Fetch the JSON data
        const response = await fetch('songs.json'); // Or the path to your JSON file
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        songs = await response.json(); // Parse the JSON data into the songs array

        // --- Application State ---
        let state = {
            currentSongIndex: 0,
            originalOrderIndices: songs.map((_, index) => index),
            displayOrderIndices: [], // Holds current order (original, shuffled, or sorted)
            isShuffleMode: localStorage.getItem("isShuffleMode") === "true",
            repeatMode: localStorage.getItem("repeatMode") || "none", // 'none', 'all', 'one'
            currentVolume: 1,
            isDraggingProgress: false,
            songData: songs.map((song, index) => ({
                ...song,
                originalIndex: index,
                isFavorite: false, // Will be loaded from localStorage
                playCount: 0,     // Will be loaded from localStorage
                lastPlayed: null  // Will be loaded from localStorage
            })),
            playlists: {}, // Loaded from localStorage: { playlistName: [originalIndex1, originalIndex2, ...] }
            currentPlaylist: null, // Name of the active playlist, or null for "All Songs"
            songIndexToAdd: null // Temporary storage for adding song to playlist via modal
        };

        // --- DOM Elements ---
        const dom = {
            audioPlayer: document.getElementById("audio-player"),
            playBtn: document.getElementById("play"),
            playIcon: document.getElementById("play")?.querySelector('i'),
            nextBtn: document.getElementById("next"),
            prevBtn: document.getElementById("prev"),
            songTitle: document.getElementById("song-title"),
            cover: document.getElementById("cover"),
            progressContainer: document.getElementById("progress-bar"),
            progress: document.getElementById("progress"),
            progressThumb: document.getElementById("progress-thumb"),
            currentTimeEl: document.getElementById("current-time"),
            durationEl: document.getElementById("duration"),
            volumeBtn: document.getElementById("volume"),
            volumeIcon: document.getElementById("volume")?.querySelector('i'),
            volumeControl: document.getElementById("volume-control"),
            mainPlaylistContainer: document.getElementById("playlist"),
            mainPlaylistTitle: document.getElementById("main-playlist-title"),
            showAllSongsBtn: document.getElementById("show-all-songs-btn"),
            favoritesListContainer: document.getElementById("favorites-list"),
            favoriteMainBtn: document.getElementById("favorite-main"),
            favoriteMainIcon: document.getElementById("favorite-main")?.querySelector('i'),
            shuffleBtn: document.getElementById('shuffle'),
            repeatBtn: document.getElementById('repeat'),
            themeToggle: document.getElementById('theme-toggle'),
            searchInput: document.getElementById('search-input'),
            sortSelect: document.getElementById('sort-select'),
            body: document.body,
            // Playlist DOM elements
            userPlaylistsContainer: document.getElementById('user-playlists-list'),
            newPlaylistNameInput: document.getElementById('new-playlist-name'),
            createPlaylistBtn: document.getElementById('create-playlist-btn'),
            // Modal elements
            addToPlaylistModal: document.getElementById('add-to-playlist-modal'),
            modalCloseBtn: document.querySelector('.close-modal-btn'),
            modalSongTitle: document.getElementById('modal-song-title'),
            modalPlaylistSelection: document.getElementById('modal-playlist-selection'),
            modalNewPlaylistNameInput: document.getElementById('modal-new-playlist-name'),
            modalCreatePlaylistBtn: document.getElementById('modal-create-playlist-btn')
        };

        // --- Utility Functions ---

        // 1. Song timing Function(in main player)
        function formatTime(seconds) {
            if (isNaN(seconds) || seconds < 0) return "0:00";
            const min = Math.floor(seconds / 60);
            const sec = Math.floor(seconds % 60);
            return `${min}:${sec.toString().padStart(2, '0')}`;
        }

        // 2. Shuffle song list(considering it as an array)
        function shuffleArray(array) {
            // Fisher-Yates shuffle for better randomness
            let currentIndex = array.length, randomIndex;
            const newArray = [...array]; // Clone array
            while (currentIndex !== 0) {
                randomIndex = Math.floor(Math.random() * currentIndex);
                currentIndex--;
                [newArray[currentIndex], newArray[randomIndex]] = [
                    newArray[randomIndex], newArray[currentIndex]];
            }
            return newArray;
        }

        // 3. Creating a clamp function(for progress and other things)
        function clamp(value, min, max) {
            return Math.min(Math.max(value, min), max);
        }

        // 4. function that saves changes in localStorage 
        function saveToLocalStorage(key, value) {
            try {
                localStorage.setItem(key, JSON.stringify(value));
            } catch (e) {
                console.error(`Failed to save ${key} to localStorage:`, e);
            }
        }

        // 5. function to load changed things from localStorage 
        function loadFromLocalStorage(key, defaultValue) {
            try {
                const item = localStorage.getItem(key);
                return item ? JSON.parse(item) : defaultValue;
            } catch (e) {
                console.error(`Failed to load ${key} from localStorage:`, e);
                localStorage.removeItem(key); // Clear corrupted item
                return defaultValue;
            }
        }

        // 6. Function to load Songs using "loadFromLocalStorage" function 
        function loadPlaylists() {
            state.playlists = loadFromLocalStorage('userPlaylists', {});
            // Basic validation
            if (typeof state.playlists !== 'object' || state.playlists === null) {
                state.playlists = {};
                saveToLocalStorage('userPlaylists', state.playlists);
            }
            // Ensure all playlist values are arrays
            for (const name in state.playlists) {
                if (!Array.isArray(state.playlists[name])) {
                    state.playlists[name] = [];
                }
            }
        }

        // 7. Function to save playlist using "saveTOLocalStorage" function 
        function savePlaylists() {
            saveToLocalStorage('userPlaylists', state.playlists);
        }

        // 8. Function to Render(changes and modifications) UserPlaylist 
        function renderUserPlaylists() {
            if (!dom.userPlaylistsContainer) return;
            let listHTML = '';
            const playlistNames = Object.keys(state.playlists).sort(); // Sort names alphabetically
            playlistNames.forEach(name => {
                const songCount = state.playlists[name].length;
                const isActive = name === state.currentPlaylist;
                listHTML += `
                    <li class="user-playlist-item ${isActive ? 'active' : ''}" data-playlist-name="${name}">
                        <span class="user-playlist-name">${name} (${songCount})</span>
                        <div class="user-playlist-controls">
                             <button class="play-playlist-btn small-btn" data-playlist-name="${name}" aria-label="Play playlist ${name}">
                                 <i class="fas fa-play"></i>
                             </button>
                             <button class="delete-playlist-btn small-btn" data-playlist-name="${name}" aria-label="Delete playlist ${name}">
                                 <i class="fas fa-trash-alt"></i>
                             </button>
                             </div>
                    </li>
                `;
            });
            dom.userPlaylistsContainer.innerHTML = listHTML || '<li class="empty-list-msg">No playlists created.</li>';
        }

        // 9. Function to createPlaylist and Rendering in savePlaylists & renderUserPlaylists
        function createPlaylist(name, songIndexToAdd = null) {
            name = name.trim();
            if (!name) {
                alert("Playlist name cannot be empty.");
                return false;
            }
            if (state.playlists[name]) {
                alert(`Playlist "${name}" already exists.`);
                return false;
            }
            state.playlists[name] = [];
            if (songIndexToAdd !== null && state.songData[songIndexToAdd]) {
                state.playlists[name].push(songIndexToAdd);
            }
            savePlaylists();
            renderUserPlaylists();
            return true;
        }

        // 10. Function to updateDisplayOrder in a playlist 
        function updateDisplayOrder() {
            let baseOrder = [];
            let baseIndices;

            if (state.currentPlaylist && state.playlists[state.currentPlaylist]) {
                // Use indices from the current playlist
                baseIndices = [...state.playlists[state.currentPlaylist]];
                // Apply sorting *within* the playlist if needed (add sort logic here if desired for playlists)

            } else {
                // Use the original order indices (which might be sorted)
                baseIndices = [...state.originalOrderIndices];
                console.log("All Songs - Original Indices:", JSON.stringify(state.originalOrderIndices)); // Log original
                console.log("All Songs - Initial baseIndices:", JSON.stringify(baseIndices)); // Log the copy
            }

            // --- Apply Filtering (Search) ---
            const query = dom.searchInput?.value.trim().toLowerCase();
            if (query) {
                baseIndices = baseIndices.filter(index => {
                    const song = state.songData[index];
                    // Ensure song exists before accessing properties
                    return song && song.title.toLowerCase().includes(query);
                    // Add || (song.artist && song.artist.toLowerCase().includes(query)) if needed
                });
            }
            // Let's allow shuffling within playlists and "All Songs" view
            if (state.isShuffleMode) {
                let currentActualIndex = state.currentSongIndex; // Original index
                // Check if the current song is part of the baseIndices before shuffling
                if (baseIndices.includes(currentActualIndex)) {
                    baseIndices = shuffleArray(baseIndices.filter(i => i !== currentActualIndex));
                    baseIndices.unshift(currentActualIndex); // Keep current song first in shuffle
                } else {
                    // If current song isn't in the filtered/playlist view, just shuffle everything
                    baseIndices = shuffleArray(baseIndices);
                }
            }
            console.log("All Songs - Final displayOrderIndices:", JSON.stringify(baseIndices)); // Log before assignment
            state.displayOrderIndices = baseIndices; // This is the final order for rendering/playback
        }

        // 11. syncActiveListItem function to keep changes up to date 
        function syncActiveListItem(activeIndex) {
            // Update main playlist view
            dom.mainPlaylistContainer.querySelectorAll('.playlist-item').forEach(item => {
                item.classList.remove('active');
                if (parseInt(item.dataset.index, 10) === activeIndex) {
                    item.classList.add('active');
                }
            });
            // Update favorites list view
            dom.favoritesListContainer.querySelectorAll('.playlist-item').forEach(item => {
                item.classList.remove('active');
                if (parseInt(item.dataset.index, 10) === activeIndex) {
                    item.classList.add('active');
                }
            });
        }

        // 12. Function to createSongListItem 
        function createSongListItemHTML(songIndex, isActive) {
            const song = state.songData[songIndex];
            if (!song) return '';

            const activeClass = isActive ? 'active' : '';
            const favClass = song.isFavorite ? 'favorite' : '';
            const favIconClass = song.isFavorite ? 'fas' : 'far';

            // Include data-index attribute (always originalIndex)
            return `
            <li class="playlist-item ${activeClass}" data-index="${songIndex}">
                <span class="playlist-title">${song.title}</span>
                <div class="song-item-controls">
                   <button class="add-playlist-btn" aria-label="Add to playlist" data-index="${songIndex}">
                       <i class="fas fa-plus"></i>
                   </button>
                   <button class="favorite-btn ${favClass}" aria-label="Toggle favorite" data-index="${songIndex}">
                       <i class="${favIconClass} fa-heart"></i>
                   </button>
                   ${state.currentPlaylist ?
                    `<button class="remove-playlist-btn" aria-label="Remove from playlist" data-index="${songIndex}" data-playlist="${state.currentPlaylist}">
                          <i class="fas fa-minus"></i>
                      </button>`
                    : ''
                }
                </div>
            </li>
        `;
        }

        // 13. renderplaylist function using "createSongListItemHTML" function 
        function renderPlaylist() {
            console.log("Rendering playlist with indices:", JSON.stringify(state.displayOrderIndices)); // Log indices being rendered
            if (!dom.mainPlaylistContainer) return;
            let listHTML = '';
            // Use displayOrderIndices which holds the correct set of song indices
            state.displayOrderIndices.forEach(index => {
                listHTML += createSongListItemHTML(index, index === state.currentSongIndex);
            });

            dom.mainPlaylistContainer.innerHTML = listHTML || '<li class="empty-list-msg">No songs in this view.</li>';
            syncActiveListItem(state.currentSongIndex); // Highlight correctly
        }

        // 14. Function to addSongToPlaylist and rendering updateDisplayOrder and renderPlaylist Functions
        function addSongToPlaylist(playlistName, songIndex) {
            if (!state.playlists[playlistName] || !state.songData[songIndex]) {
                console.error("Invalid playlist name or song index for add.");
                return;
            }
            if (!state.playlists[playlistName].includes(songIndex)) {
                state.playlists[playlistName].push(songIndex);
                savePlaylists();
                // Optional: Refresh if viewing this playlist
                if (state.currentPlaylist === playlistName) {
                    updateDisplayOrder(); // Re-filter/sort might be needed
                    renderPlaylist(); // Update main view
                }
                alert(`Song added to "${playlistName}".`);
            } else {
                alert("Song already in this playlist.");
            }
        }

        // 15. Function to removeSongFromPlaylist and rendering updateDisplayOrder and renderPlaylist Functions
        function removeSongFromPlaylist(playlistName, songIndex) {
            if (!state.playlists[playlistName] || !state.songData[songIndex]) {
                console.error("Invalid playlist name or song index for remove.");
                return;
            }
            const indexInPlaylist = state.playlists[playlistName].indexOf(songIndex);
            if (indexInPlaylist > -1) {
                state.playlists[playlistName].splice(indexInPlaylist, 1);
                savePlaylists();
                // If removing from the currently active playlist, refresh the view
                if (state.currentPlaylist === playlistName) {
                    updateDisplayOrder(); // Recalculate display order for the playlist
                    renderPlaylist(); // Re-render the main playlist view
                }
                alert(`Song removed from "${playlistName}".`);
            }
        }

        // 16. Function to loadPlayStats useful for filtering and sorting Songs
        function loadPlayStats() {
            const stats = loadFromLocalStorage('songStats', {}); // Load saved stats, default to empty object
            state.songData.forEach((song, index) => { // Iterate through each song in the current state
                if (stats[index]) { // Check if stats exist for this song's index
                    // If stats exist, load them, ensuring playCount is an integer
                    song.playCount = parseInt(stats[index].playCount) || 0;
                    song.lastPlayed = stats[index].lastPlayed || null;
                } else {
                    // If no saved stats for this song, initialize them
                    song.playCount = 0;
                    song.lastPlayed = null;
                }
            });
        }

        // 17. Function to updateAndSavePlayStats for implementing loadPlayStats 
        function updateAndSavePlayStats(index) {
            const song = state.songData[index];
            if (!song) return;

            song.playCount = (song.playCount || 0) + 1;
            song.lastPlayed = new Date().toISOString();

            // Save only the stats part to localStorage
            const statsToSave = state.songData.reduce((acc, s, i) => {
                acc[i] = { playCount: s.playCount, lastPlayed: s.lastPlayed };
                return acc;
            }, {});
            saveToLocalStorage('songStats', statsToSave);
        }

        // 18. Function to updatePlayButtonIcon in Player 
        function updatePlayButtonIcon() {
            if (!dom.playIcon) return;
            const isPaused = dom.audioPlayer.paused;
            dom.playIcon.classList.toggle('fa-play', isPaused);
            dom.playIcon.classList.toggle('fa-pause', !isPaused);
        }

        // 19. Function to updateVolumeIcon in Player 
        function updateVolumeIcon() {
            if (!dom.volumeIcon) return;
            const volume = dom.audioPlayer.volume;
            const muted = dom.audioPlayer.muted;
            dom.volumeIcon.classList.remove('fa-volume-up', 'fa-volume-down', 'fa-volume-off');
            if (muted || volume === 0) {
                dom.volumeIcon.classList.add('fa-volume-off');
            } else if (volume >= 0.5) { // Threshold adjusted for clarity
                dom.volumeIcon.classList.add('fa-volume-up');
            } else {
                dom.volumeIcon.classList.add('fa-volume-down');
            }
        }

        // 20. Function to updateProgress in Player
        function updateProgress() {
            if (state.isDraggingProgress || !dom.audioPlayer) return; // Don't update if dragging

            const { currentTime, duration } = dom.audioPlayer;
            if (!duration || isNaN(duration) || duration <= 0) {
                // Handle cases where duration is not available yet
                dom.progress.style.width = '0%';
                dom.progressThumb.style.left = '-6px'; // Reset thumb
                dom.currentTimeEl.textContent = formatTime(0);
                dom.durationEl.textContent = formatTime(0);
                return;
            }

            const progressPercent = clamp((currentTime / duration) * 100, 0, 100);
            dom.progress.style.width = `${progressPercent}%`;
            // Calculate thumb position relative to progress bar width
            const thumbPosition = (progressPercent / 100) * dom.progressContainer.offsetWidth;
            dom.progressThumb.style.left = `calc(${progressPercent}% - 6px)`; // Adjust for thumb width


            dom.currentTimeEl.textContent = formatTime(currentTime);
            // Update duration only once when it becomes available
            if (dom.durationEl.textContent === '0:00' || dom.durationEl.textContent !== formatTime(duration)) {
                dom.durationEl.textContent = formatTime(duration);
            }
        }

        // 21. Function to updateRepeatButtonUI in Player
        function updateRepeatButtonUI() {
            if (!dom.repeatBtn) return;
            dom.repeatBtn.classList.remove('repeat-all', 'repeat-one', 'active'); // Clear previous states, use 'active' for general indication
            dom.repeatBtn.innerHTML = '<i class="fas fa-redo-alt"></i>'; // Default icon

            if (state.repeatMode === 'all') {
                dom.repeatBtn.classList.add('repeat-all', 'active');
                dom.repeatBtn.innerHTML = '<i class="fas fa-redo"></i>'; // Changed icon for 'all'
            } else if (state.repeatMode === 'one') {
                dom.repeatBtn.classList.add('repeat-one', 'active');
                dom.repeatBtn.innerHTML = '<i class="fas fa-redo"></i><span class="repeat-indicator">1</span>';
            }
        }

        // 22. Function to updateShuffleButtonUI in Player
        function updateShuffleButtonUI() {
            if (!dom.shuffleBtn) return;
            dom.shuffleBtn.classList.toggle('active', state.isShuffleMode);
        }

        // 23. Function to updatePlaylistTitleAndButton in Player
        function updatePlaylistTitleAndButton() {
            if (state.currentPlaylist) {
                dom.mainPlaylistTitle.textContent = `Playlist: ${state.currentPlaylist}`;
                dom.showAllSongsBtn.style.display = 'inline-block';
            } else {
                dom.mainPlaylistTitle.textContent = 'All Songs';
                dom.showAllSongsBtn.style.display = 'none';
            }
        }

        // 24. Function to updateMainFavoriteButton in Player
        function updateMainFavoriteButton() {
            if (!dom.favoriteMainBtn || !dom.favoriteMainIcon) return;
            if (state.currentSongIndex === null || state.currentSongIndex < 0 || state.currentSongIndex >= state.songData.length) {
                dom.favoriteMainIcon.classList.add('far');
                dom.favoriteMainIcon.classList.remove('fas');
                dom.favoriteMainBtn.classList.remove('favorite');
                return;
            }
            const currentSongData = state.songData[state.currentSongIndex];
            if (!currentSongData) return; // Should not happen if index is valid

            const isFav = currentSongData.isFavorite;
            dom.favoriteMainIcon.classList.toggle('far', !isFav);
            dom.favoriteMainIcon.classList.toggle('fas', isFav);
            dom.favoriteMainBtn.classList.toggle('favorite', isFav);
        }

        // 25. renderFavoritesList function using "createSongListItemHTML" function  
        function renderFavoritesList() {
            if (!dom.favoritesListContainer) return;
            let favoritesHTML = '';
            // Iterate through all songData, check isFavorite
            state.songData.forEach((song) => {
                if (song.isFavorite) {
                    // Use createSongListItemHTML, passing the originalIndex
                    favoritesHTML += createSongListItemHTML(song.originalIndex, song.originalIndex === state.currentSongIndex);
                }
            });
            dom.favoritesListContainer.innerHTML = favoritesHTML || '<li class="empty-list-msg">No favorites yet.</li>';
        }

        // 26. Function to loadFavorites in a playlist 
        function loadFavorites() {
            const favoriteIndices = loadFromLocalStorage('favorites', []);
            if (!Array.isArray(favoriteIndices)) {
                console.error("Corrupted favorites data in localStorage.");
                saveToLocalStorage('favorites', []); // Reset
                return;
            }
            // Reset all first
            state.songData.forEach(song => song.isFavorite = false);
            // Apply saved favorites
            favoriteIndices.forEach(index => {
                if (typeof index === 'number' && state.songData[index]) {
                    state.songData[index].isFavorite = true;
                }
            });
        }

        // 27. Function to saveFavorites in a playlist 
        function saveFavorites() {
            const favoriteIndices = state.songData.reduce((acc, song, index) => {
                if (song.isFavorite) acc.push(index);
                return acc;
            }, []);
            saveToLocalStorage('favorites', favoriteIndices);
        }

        // 28. Function to mark/unmark Favourite Songs and rendering into other functions 
        function toggleFavorite(index) {
            if (state.songData[index]) {
                state.songData[index].isFavorite = !state.songData[index].isFavorite;
                saveFavorites();
                renderPlaylist();
                renderFavoritesList();
                updateMainFavoriteButton();
                const listItem = dom.mainPlaylistContainer.querySelector(`.playlist-item[data-index="${index}"]`);
                if (listItem) {
                    const favBtn = listItem.querySelector('.favorite-btn');
                    const favIcon = favBtn?.querySelector('i');
                    if (favBtn && favIcon) {
                        favBtn.classList.toggle('favorite', state.songData[index].isFavorite);
                        favIcon.classList.toggle('fas', state.songData[index].isFavorite);
                        favIcon.classList.toggle('far', !state.songData[index].isFavorite);
                    }
                }
            } else {
                console.error("Invalid index for toggleFavorite:", index);
            }
        }

        // 29. Function to loadSong in the player 
        // --- Core Player Logic ---
        function loadSong(originalIndex, shouldPlay = false) {
            // Validate originalIndex against songData length
            if (originalIndex === null || originalIndex < 0 || originalIndex >= state.songData.length || isNaN(originalIndex)) {
                console.error("Invalid index for loadSong:", originalIndex);
                // Stop loading if index is invalid, perhaps pause playback
                dom.audioPlayer?.pause();
                state.currentSongIndex = null; // Indicate no song is loaded
                // Clear UI elements
                if (dom.songTitle) dom.songTitle.textContent = "-";
                if (dom.cover) dom.cover.src = 'covers/default.jpg';
                dom.currentTimeEl.textContent = formatTime(0);
                dom.durationEl.textContent = formatTime(0);
                dom.progress.style.width = '0%';
                dom.progressThumb.style.left = '-6px';
                updateMainFavoriteButton(); // Update favorite icon state
                syncActiveListItem(null); // Remove active highlight
                return; // Exit the function
            }

            const song = state.songData[originalIndex];
            if (!song) {
                console.error("Song data not found for index:", originalIndex);
                return;
            }

            state.currentSongIndex = originalIndex; // Store the original index of the currently playing song

            if (dom.songTitle) dom.songTitle.textContent = song.title;
            if (dom.cover) dom.cover.src = song.cover || 'covers/default.jpg'; // Fallback cover
            if (dom.audioPlayer) {
                dom.audioPlayer.src = song.src;
                dom.audioPlayer.load(); // Important to load the new source

                // Reset time display until metadata loads
                dom.currentTimeEl.textContent = formatTime(0);
                dom.durationEl.textContent = formatTime(0);
                dom.progress.style.width = '0%';
                dom.progressThumb.style.left = '-6px';

                if (shouldPlay) {
                    const playPromise = dom.audioPlayer.play();
                    if (playPromise !== undefined) {
                        playPromise.catch(error => {
                            console.error("Audio play failed:", error);
                            updatePlayButtonIcon();
                        });
                    }
                }
                updateMainFavoriteButton();
                syncActiveListItem(originalIndex);
                updateAndSavePlayStats(originalIndex); // Track plays using originalIndex
            }
        }

        // 30. Function to Sort Songs
        function applySort(criteria) {
            let sortedIndices = songs.map((_, index) => index); // Start with 0, 1, 2...

            switch (criteria) {
                case 'title':
                    sortedIndices.sort((a, b) => state.songData[a].title.localeCompare(state.songData[b].title));
                    break;
                case 'recently':
                    sortedIndices.sort((a, b) => {
                        const dateA = state.songData[a].lastPlayed ? new Date(state.songData[a].lastPlayed) : 0;
                        const dateB = state.songData[b].lastPlayed ? new Date(state.songData[b].lastPlayed) : 0;
                        return dateB - dateA; // Descending
                    });
                    break;
                case 'most-played':
                    sortedIndices.sort((a, b) => (state.songData[b].playCount || 0) - (state.songData[a].playCount || 0));
                    break;
                case 'default':
                default:
                    // Keep original file order
                    sortedIndices = songs.map((_, index) => index);
                    break;
            }
            state.originalOrderIndices = sortedIndices; // Update the base order

            // If not viewing a specific playlist, update display order and re-render
            if (!state.currentPlaylist) {
                updateDisplayOrder();
                renderPlaylist();
            }
            // If viewing a playlist, sorting the main list doesn't immediately affect playlist view
            // unless you implement sorting within playlists separately.
        }

        // 31. Function to apply searching on sorting
        function applySearchFilter() {
            updateDisplayOrder();
            renderPlaylist();
        }

        // 32. Function that Switches view to a specific user playlist
        function showPlaylist(playlistName) {
            if (!state.playlists[playlistName]) return;
            state.currentPlaylist = playlistName;
            updatePlaylistTitleAndButton();
            updateDisplayOrder(); // Get indices for this playlist
            renderPlaylist(); // Render the main view with playlist songs
            renderUserPlaylists(); // Highlight the active playlist in the user list
            // Load first song of the playlist? Or keep current song if it's in playlist?
            if (!state.displayOrderIndices.includes(state.currentSongIndex)) {
                loadSong(state.displayOrderIndices[0] ?? null, false); // Load first song paused if current isn't in list
            }
        }

        // 33. Function that Switches view back to "All Songs"
        function showAllSongs() {
            state.currentPlaylist = null;
            // Reset search and sort? Or keep them? Let's keep them for now.
            // dom.searchInput.value = '';
            // dom.sortSelect.value = 'default';
            applySort(dom.sortSelect.value); // Re-apply sort to full list
            updatePlaylistTitleAndButton();
            updateDisplayOrder(); // Get all (sorted/shuffled/filtered) songs
            renderPlaylist();
            renderUserPlaylists(); // De-highlight active playlist
        }

        // 34. Function to deletePlaylist and Rendering in savePlaylists & renderUserPlaylists
        function deletePlaylist(name) {
            if (!state.playlists[name]) return; // Or show error
            if (confirm(`Are you sure you want to delete the playlist "${name}"?`)) {
                delete state.playlists[name];
                savePlaylists();
                renderUserPlaylists();
                // If the deleted playlist was the active one, switch back to "All Songs"
                if (state.currentPlaylist === name) {
                    showAllSongs();
                }
            }
        }

        // --- Modal Logic ---
        // 35. Function to open modal when "addSongToPlaylist" is clicked 
        function openAddToPlaylistModal(songIndex) {
            const song = state.songData[songIndex];
            if (!song) return;

            state.songIndexToAdd = songIndex; // Store the index
            dom.modalSongTitle.textContent = song.title;

            // Populate playlist options
            let modalListHTML = '';
            const playlistNames = Object.keys(state.playlists).sort();
            playlistNames.forEach(name => {
                // Check if song is already in this playlist
                const alreadyAdded = state.playlists[name].includes(songIndex);
                modalListHTML += `
                   <li>
                       <button class="modal-playlist-select-btn" data-playlist-name="${name}" ${alreadyAdded ? 'disabled' : ''}>
                           ${name} ${alreadyAdded ? '(Added)' : ''}
                       </button>
                   </li>
                `;
            });
            dom.modalPlaylistSelection.innerHTML = modalListHTML || '<li>No playlists yet. Create one!</li>';
            dom.modalNewPlaylistNameInput.value = ''; // Clear create input
            dom.addToPlaylistModal.style.display = 'block';
        }

        // 36. Function to close opened modal 
        function closeAddToPlaylistModal() {
            dom.addToPlaylistModal.style.display = 'none';
            state.songIndexToAdd = null; // Clear stored index
        }

        // 37. Function to handle and select playlist in modal 
        function handleModalPlaylistSelect(playlistName) {
            if (state.songIndexToAdd !== null) {
                addSongToPlaylist(playlistName, state.songIndexToAdd);
            }
            closeAddToPlaylistModal();
        }

        // 38. Function to create and name the playlist 
        function handleModalCreatePlaylist() {
            const newName = dom.modalNewPlaylistNameInput.value.trim();
            if (newName && state.songIndexToAdd !== null) {
                if (createPlaylist(newName, state.songIndexToAdd)) { // createPlaylist now handles adding the song
                    // Playlist created and song added
                    closeAddToPlaylistModal();
                } // Else, createPlaylist showed an alert
            } else if (!newName) {
                alert("Please enter a name for the new playlist.");
            }
        }

        // 39. Play and pause toggle 
        function playPauseToggle() {
            if (!dom.audioPlayer) return;
            if (dom.audioPlayer.paused) {
                // Attempt to play, handling potential promise rejection
                const playPromise = dom.audioPlayer.play();
                if (playPromise !== undefined) {
                    playPromise.catch(error => {
                        console.error("Audio play failed:", error);
                        updatePlayButtonIcon();
                    });
                }
            } else {
                dom.audioPlayer.pause();
            }
            // Note: 'play' and 'pause' events will trigger updatePlayButtonIcon
        }

        // 40. Function to get "Next Song Index" 
        function getNextSongIndex() {
            if (state.displayOrderIndices.length === 0) return null; // No songs in current view

            let currentIndexInDisplayOrder = state.displayOrderIndices.indexOf(state.currentSongIndex);

            // Handle case where current song isn't in the display list (e.g., after filtering/playlist change)
            // or if no song is currently loaded (currentSongIndex is null)
            if (currentIndexInDisplayOrder === -1 || state.currentSongIndex === null) {
                return state.displayOrderIndices[0]; // Start from the beginning of the current view
            }

            // Determine next index based on repeat mode
            if (state.repeatMode === 'one' && !dom.audioPlayer.paused) { // Only repeat 'one' if actually playing
                return state.currentSongIndex; // Return current song to repeat it
            }

            let nextIndexInDisplayOrder = (currentIndexInDisplayOrder + 1);

            if (nextIndexInDisplayOrder >= state.displayOrderIndices.length) {
                if (state.repeatMode === 'all' || state.currentPlaylist) { // Wrap around if repeating all or in a playlist
                    nextIndexInDisplayOrder = 0;
                } else {
                    return null; // Stop at the end if not repeating all and not in a playlist
                }
            }

            return state.displayOrderIndices[nextIndexInDisplayOrder];
        }

        // 40. Function to get "Previous Song Index"
        function getPreviousSongIndex() {
            if (state.displayOrderIndices.length === 0) return null;

            let currentIndexInDisplayOrder = state.displayOrderIndices.indexOf(state.currentSongIndex);

            // Handle edge cases like current song not found or no song loaded
            if (currentIndexInDisplayOrder === -1 || state.currentSongIndex === null) {
                return state.displayOrderIndices[0]; // Default to first song
            }

            let prevIndexInDisplayOrder = (currentIndexInDisplayOrder - 1);

            if (prevIndexInDisplayOrder < 0) {
                if (state.repeatMode === 'all' || state.currentPlaylist) { // Wrap around if repeating or in playlist
                    prevIndexInDisplayOrder = state.displayOrderIndices.length - 1;
                } else {
                    return state.displayOrderIndices[0]; // Go back to first song if not repeating/playlist
                }
            }
            return state.displayOrderIndices[prevIndexInDisplayOrder];
        }

        // 41. Function to playNext Song 
        function playNext() {
            const nextIndex = getNextSongIndex();
            if (nextIndex !== null) {
                loadSong(nextIndex, true);
            } else {
                // Optional: Stop playback or handle end of non-repeating list
                dom.audioPlayer.pause();
                loadSong(state.displayOrderIndices[0] || 0, false); // Go back to first song, paused
                console.log("End of playlist (no repeat)");
            }
        }

        // 42. Function to playPrevious song 
        function playPrevious() {
            // If more than 3 seconds into the song, restart it
            if (dom.audioPlayer.currentTime > 3) {
                dom.audioPlayer.currentTime = 0;
            } else {
                const prevIndex = getPreviousSongIndex();
                if (prevIndex !== null) {
                    loadSong(prevIndex, true); // Load and play previous
                } else {
                    // Handle beginning of list if needed (e.g., maybe stop or do nothing)
                    loadSong(state.displayOrderIndices[0] || 0, true); // Restart first song
                }
            }
        }

        // --- Feature Toggles & Modes ---
        // 43. Function for shuffle songs through main player 
        function toggleShuffleMode() {
            state.isShuffleMode = !state.isShuffleMode;
            localStorage.setItem("isShuffleMode", state.isShuffleMode); // Save preference
            updateDisplayOrder(); // Update the order used for playback and display
            renderPlaylist(); // Re-render playlist in the new order
            updateShuffleButtonUI();
        }

        // 43. Function for Repeat songs through main player 
        function toggleRepeatMode() {
            if (state.repeatMode === 'none') state.repeatMode = 'all';
            else if (state.repeatMode === 'all') state.repeatMode = 'one';
            else state.repeatMode = 'none';
            localStorage.setItem("repeatMode", state.repeatMode); // Save preference
            updateRepeatButtonUI();
        }

        // 43. Function for changing theme
        function toggleTheme() {
            const isLight = dom.themeToggle.checked;
            dom.body.classList.toggle('light-theme', isLight);
            localStorage.setItem("theme", isLight ? "light" : "dark");
        }

        // --- Event Handlers ---
        function handlePlayPauseClick() {
            playPauseToggle();
        }

        function handleNextClick() {
            playNext();
        }

        function handlePrevClick() {
            playPrevious();
        }

        function handleVolumeChange() {
            if (!dom.audioPlayer) return;
            dom.audioPlayer.volume = dom.volumeControl.value;
            dom.audioPlayer.muted = (dom.audioPlayer.volume === 0); // Unmute if volume > 0
            // Volume icon update handled by 'volumechange' event
        }

        function handleVolumeIconClick() {
            if (!dom.audioPlayer) return;
            const currentVolume = dom.audioPlayer.volume;
            if (dom.audioPlayer.muted || currentVolume === 0) {
                // Unmute: restore previous volume or default to 1
                dom.audioPlayer.volume = state.currentVolume > 0 ? state.currentVolume : 1;
                dom.audioPlayer.muted = false;
            } else {
                // Mute: store current volume before setting to 0
                state.currentVolume = currentVolume; // Store the actual current volume
                dom.audioPlayer.volume = 0; // Visually sets slider to 0
                dom.audioPlayer.muted = true; // Ensure muted state is set
            }
            dom.volumeControl.value = dom.audioPlayer.volume; // Sync slider visually
            // updateVolumeIcon(); // Called by volumechange event
        }

        function handleAudioEnded() {
            if (state.repeatMode === 'one') {
                dom.audioPlayer.currentTime = 0;
                dom.audioPlayer.play().catch(e => console.error("Repeat play failed", e));
            } else {
                playNext(); // Handles 'all' and 'none' (wraps around if 'all' or just plays next)
            }
        }

        function handleProgressClick(e) {
            if (!dom.audioPlayer || !dom.audioPlayer.duration || isNaN(dom.audioPlayer.duration)) return;

            const progressContainer = dom.progressContainer;
            const width = progressContainer.clientWidth;
            // Calculate click position relative to the progress bar element
            const clickX = e.clientX - progressContainer.getBoundingClientRect().left;
            //  const clickX = e.offsetX; // offsetX can be less reliable depending on nested elements

            if (width > 0) {
                const newTime = clamp((clickX / width) * dom.audioPlayer.duration, 0, dom.audioPlayer.duration);
                dom.audioPlayer.currentTime = newTime;
                updateProgress(); // Immediately reflect the change
            }
        }

        // --- Drag Handling for Progress Bar ---
        function handleProgressMouseDown(e) {
            if (!dom.audioPlayer || !dom.audioPlayer.duration || isNaN(dom.audioPlayer.duration)) return;
            state.isDraggingProgress = true;
            // Optional: Add a class to the body/thumb for visual feedback
            // dom.progressThumb.classList.add('dragging');
            handleProgressDrag(e); // Set initial position based on mousedown
            document.addEventListener('mousemove', handleProgressDrag);
            document.addEventListener('mouseup', handleProgressMouseUp);
        }

        function handleProgressDrag(e) {
            if (!state.isDraggingProgress || !dom.audioPlayer || !dom.audioPlayer.duration) return;

            const progressContainer = dom.progressContainer;
            const rect = progressContainer.getBoundingClientRect();
            const width = progressContainer.clientWidth;
            // Calculate position relative to the progress bar, clamped to bounds
            const clickX = clamp(e.clientX - rect.left, 0, width);


            if (width > 0) {
                const targetTime = clamp((clickX / width) * dom.audioPlayer.duration, 0, dom.audioPlayer.duration);
                // Update UI immediately for responsiveness, but set time on mouseup? Or throttled?
                // For simplicity, let's update UI immediately. Setting time constantly can be jittery.
                const progressPercent = clamp((targetTime / dom.audioPlayer.duration) * 100, 0, 100);
                dom.progress.style.width = `${progressPercent}%`;
                dom.progressThumb.style.left = `calc(${progressPercent}% - 6px)`;
                dom.currentTimeEl.textContent = formatTime(targetTime);
                // Defer setting audioPlayer.currentTime until mouseup for smoother seeking
            }
        }

        function handleProgressMouseUp(e) {
            if (!state.isDraggingProgress || !dom.audioPlayer || !dom.audioPlayer.duration) return;

            // Calculate final position and set time
            const progressContainer = dom.progressContainer;
            const rect = progressContainer.getBoundingClientRect();
            const width = progressContainer.clientWidth;
            const clickX = clamp(e.clientX - rect.left, 0, width);

            if (width > 0) {
                const finalTime = clamp((clickX / width) * dom.audioPlayer.duration, 0, dom.audioPlayer.duration);
                dom.audioPlayer.currentTime = finalTime;
            }

            state.isDraggingProgress = false;
            // Optional: Remove dragging visual feedback class
            // dom.progressThumb.classList.remove('dragging');
            document.removeEventListener('mousemove', handleProgressDrag);
            document.removeEventListener('mouseup', handleProgressMouseUp);
            updateProgress(); // Ensure UI is synced after dragging stops
        }

        function handleMainFavoriteClick() {
            if (state.currentSongIndex !== null) {
                toggleFavorite(state.currentSongIndex);
            }
        }

        function handleListClick(event) {
            const target = event.target;
            const listItem = target.closest('.playlist-item, .favorite-item');

            if (!listItem) return; // Click wasn't on a list item or its children

            const index = parseInt(listItem.dataset.index, 10);
            if (isNaN(index) || index < 0 || index >= state.songData.length) {
                console.error("Invalid index on list item:", listItem.dataset.index);
                return;
            }

            // Check if the favorite button *within* the list item was clicked
            if (target.closest('.favorite-btn')) {
                toggleFavorite(index); // Toggle favorite for the specific item clicked
            } else {
                // Click was on the list item itself, load and play the song
                if (index !== state.currentSongIndex) {
                    loadSong(index, true);
                } else {
                    // If clicking the *already active* song, toggle play/pause
                    playPauseToggle();
                }
            }
        }

        function handleCreatePlaylistClick() {
            const name = dom.newPlaylistNameInput.value;
            if (createPlaylist(name)) {
                dom.newPlaylistNameInput.value = ''; // Clear input on success
            }
        }

        function handleSongListClick(event) {
            const target = event.target;
            const listItem = target.closest('.playlist-item'); // Both main and fav list use this class now

            if (!listItem) return; // Click wasn't on a list item or its children

            const index = parseInt(listItem.dataset.index, 10); // Get originalIndex
            if (isNaN(index) || index < 0 || index >= state.songData.length) {
                console.error("Invalid original index on list item:", listItem.dataset.index);
                return;
            }

            // Check specific button clicks within the list item
            if (target.closest('.favorite-btn')) {
                toggleFavorite(index);
            } else if (target.closest('.add-playlist-btn')) {
                openAddToPlaylistModal(index);
            } else if (target.closest('.remove-playlist-btn')) {
                const playlistName = target.closest('.remove-playlist-btn').dataset.playlist;
                const songIndexToRemove = parseInt(target.closest('.remove-playlist-btn').dataset.index, 10);
                if (playlistName && !isNaN(songIndexToRemove)) {
                    removeSongFromPlaylist(playlistName, songIndexToRemove);
                }
            } else {
                // Click was on the list item itself (not a button), load and play the song
                if (index !== state.currentSongIndex) {
                    loadSong(index, true);
                } else {
                    playPauseToggle(); // Toggle play/pause if clicking the currently loaded song
                }
            }
        }

        function handleUserPlaylistListClick(event) {
            const target = event.target;
            const playlistName = target.closest('[data-playlist-name]')?.dataset.playlistName;

            if (!playlistName) return; // Click not relevant

            if (target.closest('.play-playlist-btn')) {
                showPlaylist(playlistName);
            } else if (target.closest('.delete-playlist-btn')) {
                deletePlaylist(playlistName);
            } else if (target.closest('.user-playlist-item')) {
                // Clicking the item name itself could also play it
                showPlaylist(playlistName);
            }
            // Add rename logic here if button exists
        }
        // --- Initialization ---
        function addEventListeners() {
            dom.playBtn?.addEventListener('click', handlePlayPauseClick);
            dom.nextBtn?.addEventListener('click', handleNextClick);
            dom.prevBtn?.addEventListener('click', handlePrevClick);
            dom.volumeControl?.addEventListener('input', handleVolumeChange);
            dom.volumeBtn?.addEventListener('click', handleVolumeIconClick); // Use this for mute toggle
            dom.shuffleBtn?.addEventListener('click', toggleShuffleMode);
            dom.repeatBtn?.addEventListener('click', toggleRepeatMode);
            dom.themeToggle?.addEventListener('change', toggleTheme);
            dom.sortSelect?.addEventListener('change', (e) => applySort(e.target.value));
            dom.searchInput?.addEventListener('input', (e) => applySearchFilter(e.target.value));
            dom.favoriteMainBtn?.addEventListener('click', handleMainFavoriteClick);
            dom.createPlaylistBtn?.addEventListener('click', handleCreatePlaylistClick);
            dom.showAllSongsBtn?.addEventListener('click', showAllSongs);
            dom.mainPlaylistContainer?.addEventListener('click', handleSongListClick);
            dom.favoritesListContainer?.addEventListener('click', handleSongListClick);
            dom.userPlaylistsContainer?.addEventListener('click', handleUserPlaylistListClick);
            // Progress bar interaction (click and drag)
            dom.progressContainer?.addEventListener('mousedown', handleProgressMouseDown);
            // Simple click fallback (can remove if drag handles it well)
            dom.progressContainer?.addEventListener('click', handleProgressClick);
            // Audio element events
            dom.audioPlayer?.addEventListener('timeupdate', updateProgress);
            dom.audioPlayer?.addEventListener('loadedmetadata', updateProgress); // Update duration when available
            dom.audioPlayer?.addEventListener('volumechange', updateVolumeIcon); // Update icon when volume changes programmatically or via mute
            dom.audioPlayer?.addEventListener('play', updatePlayButtonIcon);
            dom.audioPlayer?.addEventListener('pause', updatePlayButtonIcon);
            dom.audioPlayer?.addEventListener('ended', handleAudioEnded);

            // Initial volume sync
            if (dom.audioPlayer && dom.volumeControl) {
                dom.volumeControl.value = dom.audioPlayer.volume;
            }

            // Modal listeners
            dom.modalCloseBtn?.addEventListener('click', closeAddToPlaylistModal);
            dom.addToPlaylistModal?.addEventListener('click', (e) => { // Close if clicking outside content
                if (e.target === dom.addToPlaylistModal) {
                    closeAddToPlaylistModal();
                }
            });
            dom.modalPlaylistSelection?.addEventListener('click', (e) => {
                const button = e.target.closest('.modal-playlist-select-btn');
                if (button && !button.disabled) {
                    handleModalPlaylistSelect(button.dataset.playlistName);
                }
            });
            dom.modalCreatePlaylistBtn?.addEventListener('click', handleModalCreatePlaylist);
        }

        function initializePlayer() {
            // 1. Load persisted data
            loadPlayStats();
            loadFavorites();
            loadPlaylists();

            // Load theme preference
            if (localStorage.getItem("theme") === "light") {
                dom.body?.classList.add("light-theme");
                if (dom.themeToggle) dom.themeToggle.checked = true;
            }

            // 2. Set initial state based on loaded data
            state.currentSongIndex = null;
            state.currentPlaylist = null;

            // 3. Determine initial display order (shuffle/sort)
            applySort('default');
            updateDisplayOrder();

            // 4. Set initial UI states for buttons
            updateShuffleButtonUI();
            updateRepeatButtonUI();
            updateVolumeIcon();
            updatePlaylistTitleAndButton();

            // 5. Load the first song (without auto-playing)
            const initialSongIndex = state.displayOrderIndices[0] ?? null; // Handle empty list
            loadSong(initialSongIndex, false);

            // 6. Render initial lists
            renderPlaylist();
            renderFavoritesList();
            renderUserPlaylists();

            // 7. Attach event listeners
            addEventListeners();

            console.log("Music Player Initialized with data from JSON");
        }

        // --- Start the application ---
        initializePlayer();

    } catch (error) {
        console.error("Could not load or parse songs.json:", error);
        document.body.innerHTML = '<p style="color:red; text-align:center; margin-top: 50px;">Error initializing player. Could not load song data.</p>';
    }

})(); // End  