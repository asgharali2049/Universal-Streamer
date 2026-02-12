// ============================================
// Universal Streamer - Smart Player (Advanced)
// ============================================

const STORAGE_KEY = 'universal_streamer_history';
const MAX_HISTORY = 15;

// DOM Elements
const urlInput = document.getElementById('urlInput');
const playBtn = document.getElementById('playBtn');
const videoPlayer = document.getElementById('videoPlayer');
const youtubePlayer = document.getElementById('youtubePlayer');
const pipBtn = document.getElementById('pipBtn');
const historyContainer = document.getElementById('historyContainer');
const emptyState = document.getElementById('emptyState');
const placeholder = document.getElementById('placeholder');
const loadingSpinner = document.getElementById('loadingSpinner');
const errorMessage = document.getElementById('errorMessage');
const errorText = document.getElementById('errorText');
const streamInfo = document.getElementById('streamInfo');
const clearHistoryBtn = document.getElementById('clearHistoryBtn');

// Modal Elements
const editModal = document.getElementById('editModal');
const modalOverlay = document.getElementById('modalOverlay');
const editInput = document.getElementById('editInput');
const confirmEditBtn = document.getElementById('confirmEditBtn');
const cancelEditBtn = document.getElementById('cancelEditBtn');
const closeModalBtn = document.getElementById('closeModalBtn');
const categoryBtns = document.querySelectorAll('.category-btn');
const captureThumbBtn = document.getElementById('captureThumbBtn');
const thumbPreview = document.getElementById('thumbPreview');

let hls = null;
let currentUrl = null;
let currentMode = null;
let editingUrl = null;
let selectedCategory = null;
let selectedThumbnail = null;

// ============================================
// Initialize App
// ============================================
function init() {
    setupEventListeners();
    loadHistoryFromStorage();
}

function setupEventListeners() {
    playBtn.addEventListener('click', playFromInput);
    urlInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') playFromInput();
    });

    clearHistoryBtn.addEventListener('click', confirmClearHistory);
    pipBtn.addEventListener('click', togglePictureInPicture);

    // Modal listeners
    closeModalBtn.addEventListener('click', closeEditModal);
    cancelEditBtn.addEventListener('click', closeEditModal);
    confirmEditBtn.addEventListener('click', saveEdit);
    modalOverlay.addEventListener('click', closeEditModal);

    // Category selection
    categoryBtns.forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            categoryBtns.forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            selectedCategory = btn.dataset.category;
        });
    });

    // Capture thumbnail
    captureThumbBtn.addEventListener('click', captureThumbnail);
}

// ============================================
// URL Detection & Mode Selection
// ============================================
function detectStreamMode(url) {
    // YouTube detection
    const youtubeRegex = /(?:youtube\.com\/watch\?v=|youtu\.be\/)([^&?\s]+)/;
    const youtubeMatch = url.match(youtubeRegex);

    if (youtubeMatch) {
        return { mode: 'youtube', videoId: youtubeMatch[1] };
    }

    // Direct stream detection
    if (
        url.endsWith('.m3u8') ||
        url.endsWith('.mp4') ||
        url.endsWith('.webm') ||
        url.includes('.m3u8?') ||
        url.includes('.mp4?') ||
        url.includes('.webm?')
    ) {
        return { mode: 'direct', url };
    }

    return null;
}

// ============================================
// Stream Playback
// ============================================
function playFromInput() {
    const url = urlInput.value.trim();

    if (!url) {
        showError('Please enter a URL');
        return;
    }

    if (!isValidUrl(url)) {
        showError('Invalid URL. Must start with http:// or https://');
        return;
    }

    playStream(url);
    urlInput.value = '';
}

function playStream(url) {
    const detection = detectStreamMode(url);

    if (!detection) {
        showError('Unsupported format. Use YouTube, M3U8, MP4, or WebM URLs.');
        return;
    }

    currentUrl = url;
    currentMode = detection.mode;

    showLoadingSpinner();
    hideError();
    hidePipButton();
    addToHistory(url);
    renderHistory();

    if (detection.mode === 'youtube') {
        playYoutube(detection.videoId);
    } else {
        playDirect(url);
    }
}

function playYoutube(videoId) {
    hidePlaceholder();
    hideVideoPlayer();
    showYoutubePlayer();

    const embedUrl = `https://www.youtube.com/embed/${videoId}?autoplay=1`;
    youtubePlayer.src = embedUrl;

    youtubePlayer.addEventListener('load', hideLoadingSpinner, { once: true });
    youtubePlayer.addEventListener('error', () => {
        hideLoadingSpinner();
        showError('Failed to load YouTube video. Check the URL.');
    }, { once: true });

    // Set timeout for loading
    setTimeout(() => {
        if (!youtubePlayer.src) {
            hideLoadingSpinner();
        }
    }, 3000);

    updateStreamInfo(`YouTube: ${videoId}`);
}

function playDirect(url) {
    hidePlaceholder();
    hideYoutubePlayer();
    showVideoPlayer();

    // Determine stream type
    const isHLS = url.includes('.m3u8');
    const isMp4 = url.includes('.mp4');
    const isWebM = url.includes('.webm');

    if (isHLS) {
        playHLS(url);
    } else if (isMp4 || isWebM) {
        playHTML5Video(url);
    }
}

function playHLS(url) {
    if (!window.Hls) {
        showError('HLS.js not loaded');
        hideLoadingSpinner();
        return;
    }

    // Cleanup old HLS instance
    if (hls) {
        hls.destroy();
        hls = null;
    }

    if (Hls.isSupported()) {
        hls = new Hls({
            debug: false,
            enableWorker: true,
            lowLatencyMode: true,
        });

        hls.attachMedia(videoPlayer);

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
            hideLoadingSpinner();
            videoPlayer.play().catch(() => {
                console.info('Autoplay blocked');
            });
        });

        hls.on(Hls.Events.ERROR, (event, data) => {
            console.error('HLS Error:', data);
            if (data.fatal) {
                hideLoadingSpinner();
                showError('Failed to load M3U8 stream. Invalid URL or network error.');
            }
        });

        hls.loadSource(url);
    } else if (videoPlayer.canPlayType('application/vnd.apple.mpegurl')) {
        // Safari native HLS support
        videoPlayer.src = url;
        videoPlayer.addEventListener('canplay', hideLoadingSpinner, { once: true });
        videoPlayer.addEventListener('error', () => {
            hideLoadingSpinner();
            showError('Failed to load stream.');
        }, { once: true });
    } else {
        hideLoadingSpinner();
        showError('HLS not supported on this browser.');
    }

    updateStreamInfo(`M3U8 Stream: ${truncateUrl(url)}`);
    showPipButton();
}

function playHTML5Video(url) {
    videoPlayer.src = url;

    videoPlayer.addEventListener('canplay', hideLoadingSpinner, { once: true });
    videoPlayer.addEventListener('error', () => {
        hideLoadingSpinner();
        showError('Failed to load video. Check the file format and URL.');
    }, { once: true });

    videoPlayer.play().catch(() => {
        console.info('Autoplay blocked');
    });

    const format = url.includes('.mp4') ? 'MP4' : 'WebM';
    updateStreamInfo(`${format}: ${truncateUrl(url)}`);
    showPipButton();
}

// ============================================
// History Management
// ============================================
function addToHistory(url) {
    let history = getHistory();
    const existingIndex = history.findIndex((item) => item.url === url);

    if (existingIndex !== -1) {
        // Move to top if already exists
        history.unshift(history.splice(existingIndex, 1)[0]);
    } else {
        // Add new entry with enhanced fields
        history.unshift({
            url,
            name: extractDisplayName(url),
            category: null,
            thumbnail: null,
            isFavorite: false,
            timestamp: new Date().getTime(),
        });
    }

    // Limit history
    if (history.length > MAX_HISTORY) {
        history = history.slice(0, MAX_HISTORY);
    }

    saveHistory(history);
}

function removeFromHistory(url) {
    let history = getHistory();
    history = history.filter((item) => item.url !== url);
    saveHistory(history);
    renderHistory();
}

function clearAllHistory() {
    saveHistory([]);
    renderHistory();
}

function getHistory() {
    try {
        const stored = localStorage.getItem(STORAGE_KEY);
        return stored ? JSON.parse(stored) : [];
    } catch (e) {
        console.error('Error reading history:', e);
        return [];
    }
}

function saveHistory(history) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    } catch (e) {
        console.error('Error saving history:', e);
    }
}

function loadHistoryFromStorage() {
    renderHistory();
}

function renderHistory() {
    const history = getHistory();
    historyContainer.innerHTML = '';

    if (history.length === 0) {
        emptyState.classList.remove('hidden');
        return;
    }

    emptyState.classList.add('hidden');

    // Sort: favorites first, then by timestamp
    const sorted = [...history].sort((a, b) => {
        if (a.isFavorite === b.isFavorite) {
            return b.timestamp - a.timestamp;
        }
        return a.isFavorite ? -1 : 1;
    });

    sorted.forEach((item) => {
        const card = createHistoryCard(item);
        historyContainer.appendChild(card);
    });
}

function createHistoryCard(item) {
    const card = document.createElement('div');
    card.className = 'history-card';

    if (item.url === currentUrl) {
        card.classList.add('active');
    }

    const titleDisplay = item.name || extractDisplayName(item.url);
    const categoryBadge = item.category ? `<span class="category-badge ${item.category}">${getCategoryEmoji(item.category)} ${item.category.charAt(0).toUpperCase() + item.category.slice(1)}</span>` : '';
    const starIcon = item.isFavorite ? '⭐' : '☆';
    const thumbnailHtml = item.thumbnail ? `<img src="${item.thumbnail}" alt="thumbnail" class="history-thumbnail">` : '';

    card.innerHTML = `
        ${thumbnailHtml}
        <div class="history-card-header">
            <div style="flex: 1; min-width: 0;">
                <div class="history-card-title" title="${item.name || item.url}">${escapeHtml(titleDisplay)}</div>
                ${categoryBadge}
            </div>
            <button class="favorite-btn ${item.isFavorite ? 'active' : ''}" title="Favorite">${starIcon}</button>
        </div>
        <div class="history-card-url" title="${item.url}">${escapeHtml(truncateUrl(item.url))}</div>
        <div class="history-card-actions">
            <button class="icon-btn edit-btn" title="Edit">✏️</button>
            <button class="icon-btn play-btn-mini" title="Play">▶</button>
            <button class="icon-btn delete-btn" title="Delete">✕</button>
        </div>
    `;

    const editBtn = card.querySelector('.edit-btn');
    const playBtn = card.querySelector('.play-btn-mini');
    const deleteBtn = card.querySelector('.delete-btn');
    const favoriteBtn = card.querySelector('.favorite-btn');

    editBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openEditModal(item.url);
    });

    playBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        playStream(item.url);
    });

    deleteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        removeFromHistory(item.url);
    });

    favoriteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFavorite(item.url);
    });

    card.addEventListener('click', () => {
        playStream(item.url);
    });

    return card;
}

// ============================================
// Modal & Edit Functionality
// ============================================
function openEditModal(url) {
    editingUrl = url;
    selectedCategory = null;
    selectedThumbnail = null;

    const history = getHistory();
    const item = history.find((h) => h.url === url);

    // Reset form
    editInput.value = item?.name || extractDisplayName(url);
    categoryBtns.forEach((btn) => btn.classList.remove('active'));
    thumbPreview.innerHTML = '';

    // Set category
    if (item?.category) {
        selectedCategory = item.category;
        const btn = document.querySelector(`.category-btn[data-category="${item.category}"]`);
        if (btn) btn.classList.add('active');
    }

    // Set thumbnail preview
    if (item?.thumbnail) {
        selectedThumbnail = item.thumbnail;
        thumbPreview.innerHTML = `<img src="${item.thumbnail}" alt="thumbnail">`;
    }

    editInput.select();
    editModal.classList.remove('hidden');
    modalOverlay.classList.remove('hidden');
}

function closeEditModal() {
    editModal.classList.add('hidden');
    modalOverlay.classList.add('hidden');
    editingUrl = null;
    selectedCategory = null;
    selectedThumbnail = null;
}

function saveEdit() {
    if (!editingUrl) return;

    const newName = editInput.value.trim();
    if (!newName) {
        showError('Name cannot be empty');
        return;
    }

    let history = getHistory();
    const item = history.find((h) => h.url === editingUrl);
    if (item) {
        item.name = newName;
        item.category = selectedCategory;
        item.thumbnail = selectedThumbnail;
        saveHistory(history);
        renderHistory();
    }

    closeEditModal();
}

function toggleFavorite(url) {
    let history = getHistory();
    const item = history.find((h) => h.url === url);
    if (item) {
        item.isFavorite = !item.isFavorite;
        saveHistory(history);
        renderHistory();
    }
}

function captureThumbnail() {
    if (videoPlayer.classList.contains('hidden') || !videoPlayer.src) {
        showError('No video playing. Load a video first to capture thumbnail.');
        return;
    }

    try {
        const canvas = document.createElement('canvas');
        canvas.width = videoPlayer.videoWidth || 320;
        canvas.height = videoPlayer.videoHeight || 180;
        const ctx = canvas.getContext('2d');

        if (ctx) {
            ctx.drawImage(videoPlayer, 0, 0, canvas.width, canvas.height);
            selectedThumbnail = canvas.toDataURL('image/jpeg', 0.7);

            thumbPreview.innerHTML = `<img src="${selectedThumbnail}" alt="captured thumbnail">`;
        }
    } catch (e) {
        console.error('Thumbnail capture error:', e);
        showError('Could not capture thumbnail from this video.');
    }
}

function confirmClearHistory() {
    if (confirm('Are you sure you want to clear all history?')) {
        clearAllHistory();
    }
}

// ============================================
// Picture-in-Picture
// ============================================
function showPipButton() {
    if (document.pictureInPictureEnabled) {
        pipBtn.classList.remove('hidden');
    }
}

function hidePipButton() {
    pipBtn.classList.add('hidden');
}

async function togglePictureInPicture() {
    try {
        if (document.pictureInPictureElement) {
            await document.exitPictureInPicture();
        } else {
            await videoPlayer.requestPictureInPicture();
        }
    } catch (error) {
        console.error('PiP error:', error);
        showError('Picture-in-Picture not available for this video.');
    }
}

// ============================================
// UI State Management
// ============================================
function showYoutubePlayer() {
    youtubePlayer.classList.remove('hidden');
}

function hideYoutubePlayer() {
    youtubePlayer.classList.add('hidden');
    youtubePlayer.src = '';
}

function showVideoPlayer() {
    videoPlayer.classList.remove('hidden');
}

function hideVideoPlayer() {
    videoPlayer.classList.add('hidden');
    videoPlayer.src = '';
}

function hidePlaceholder() {
    placeholder.classList.add('hidden');
}

function showPlaceholder() {
    placeholder.classList.remove('hidden');
}

function showLoadingSpinner() {
    loadingSpinner.classList.remove('hidden');
}

function hideLoadingSpinner() {
    loadingSpinner.classList.add('hidden');
}

function showError(message) {
    errorText.textContent = message;
    errorMessage.classList.remove('hidden');
}

function hideError() {
    errorMessage.classList.add('hidden');
}

function updateStreamInfo(info) {
    streamInfo.textContent = info;
}

// ============================================
// Utility Functions
// ============================================
function isValidUrl(url) {
    try {
        const urlObj = new URL(url);
        return urlObj.protocol === 'http:' || urlObj.protocol === 'https:';
    } catch {
        return false;
    }
}

function extractDisplayName(url) {
    try {
        // YouTube
        if (url.includes('youtube.com') || url.includes('youtu.be')) {
            return 'YouTube Video';
        }

        // Extract filename
        const pathname = new URL(url).pathname;
        const filename = pathname.split('/').pop();

        if (filename) {
            return decodeURIComponent(filename.split('?')[0]);
        }

        return url;
    } catch {
        return url;
    }
}

function truncateUrl(url, maxLength = 40) {
    if (url.length <= maxLength) return url;
    return url.substring(0, maxLength) + '...';
}

function escapeHtml(text) {
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;',
    };
    return text.replace(/[&<>"']/g, (m) => map[m]);
}

function getCategoryEmoji(category) {
    const emojis = {
        movie: '🎬',
        live: '🔴',
        sport: '⚽',
    };
    return emojis[category] || '📺';
}

// ============================================
// Start App
// ============================================
document.addEventListener('DOMContentLoaded', init);
