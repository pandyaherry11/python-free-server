const $ = (id) => document.getElementById(id);

const els = {
  lang: $('langSelect'),
  voice: $('voiceSelect'),
  voiceMode: $('voiceMode'),
  rate: $('rate'),
  rateOut: $('rateOut'),
  pitch: $('pitch'),
  pitchOut: $('pitchOut'),
  volume: $('volume'),
  volumeOut: $('volumeOut'),
  ttsText: $('ttsText'),
  phraseChips: $('phraseChips'),
  speakBtn: $('speakBtn'),
  stopBtn: $('stopBtn'),
  downloadTtsBtn: $('downloadTtsBtn'),
  downloadLinkTts: $('downloadLinkTts'),
  downloadState: $('downloadState'),
  downloadBox: $('downloadBox'),
  ttsStatus: $('ttsStatus'),
  micBtn: $('micBtn'),
  micLabel: $('micLabel'),
  sttStatus: $('sttStatus'),
  sttText: $('sttText'),
  copyBtn: $('copyBtn'),
  sttSpeakBtn: $('sttSpeakBtn'),
  clearSttBtn: $('clearSttBtn'),
  recordBtn: $('recordBtn'),
  recordLabel: $('recordLabel'),
  recTimer: $('recTimer'),
  recStatus: $('recStatus'),
  recordingView: $('recordingView'),
  player: $('player'),
  recMeta: $('recMeta'),
  downloadLink: $('downloadLink'),
  savedList: $('savedList'),
  savedEmpty: $('savedEmpty'),
  clearSavedBtn: $('clearSavedBtn'),
};

const PHRASES = [
  'Namaste! Kaise hain aap?',
  'This is a voice test.',
  'Meeting at 10 AM sharp.',
  'Please call me back tomorrow.',
];

const synth = window.speechSynthesis || null;
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const supportsSTT = typeof SpeechRecognition !== 'undefined';

let deviceVoices = [];
let neuralVoices = [];
let neuralBackend = false;
let neuralForLang = false;
let ttsGeneration = 0;
let currentAudio = null;
let activeUrl = null;
let finishCurrentPlayback = null;
let resolvePlayback = null;
let rejectPlayback = null;
let lastDownloadUrl = null;
let lastDownloadName = null;
let currentUtterance = null;
let utteranceActive = false;
let speechGeneration = 0;
let speechStatusEl = els.ttsStatus;

let recognition = null;
let listening = false;
let shouldListen = false;
let listeningSession = 0;
let restartTimer = null;
let fatalStatus = '';
let finalTranscript = '';
let interimTranscript = '';

let mediaRecorder = null;
let mediaStream = null;
let chunks = [];
let recording = false;
let recordingStart = 0;
let timerId = null;
let currentRecordingId = null;

const objectUrls = new Map();

const DB_NAME = 'voicekit-recordings';
const DB_VERSION = 1;
const DB_STORE = 'recordings';
let dbPromise = null;

function setStatus(element, message) {
  if (element) element.textContent = message;
}

function formatClock(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** index;
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function extensionFor(type) {
  if (type.includes('webm')) return 'webm';
  if (type.includes('ogg')) return 'ogg';
  if (type.includes('mp4') || type.includes('m4a')) return 'm4a';
  if (type.includes('wav')) return 'wav';
  return 'audio';
}

function syncOutputs() {
  els.rateOut.textContent = `${Number(els.rate.value).toFixed(1)}×`;
  els.pitchOut.textContent = Number(els.pitch.value).toFixed(2);
  els.volumeOut.textContent = Number(els.volume.value).toFixed(2);
}

function renderPhrases() {
  PHRASES.forEach((phrase) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.textContent = phrase;
    chip.addEventListener('click', () => {
      els.ttsText.value = phrase;
      revokeDownload();
      setStatus(els.ttsStatus, '');
    });
    els.phraseChips.append(chip);
  });
}

function setVoiceMode(mode) {
  if (els.voiceMode) els.voiceMode.textContent = mode;
}

function populateDeviceVoices() {
  deviceVoices = synth ? synth.getVoices() || [] : [];

  const lang = els.lang.value;
  const base = lang.split('-')[0].toLowerCase();
  const exact = deviceVoices.filter((voice) => voice.lang && voice.lang.toLowerCase() === lang.toLowerCase());
  const matchingBase = deviceVoices.filter((voice) => voice.lang && voice.lang.toLowerCase().startsWith(base));
  const pool = exact.length ? exact : matchingBase.length ? matchingBase : null;

  const previous = els.voice.value;
  els.voice.replaceChildren();

  if (!pool || !pool.length) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = 'System default voice';
    els.voice.append(option);
    els.voice.value = '';
    return;
  }

  pool.forEach((voice) => {
    const option = document.createElement('option');
    option.value = voice.voiceURI;
    option.textContent = `${voice.name} (${voice.lang})`;
    els.voice.append(option);
  });

  const selected = pool.find((voice) => voice.voiceURI === previous) || pool[0];
  els.voice.value = selected.voiceURI;
}

function populateNeuralVoices() {
  const lang = els.lang.value;
  const base = lang.split('-')[0].toLowerCase();
  const exact = neuralVoices.filter((voice) => voice.lang.toLowerCase() === lang.toLowerCase());
  const matchingBase = neuralVoices.filter((voice) => voice.lang.toLowerCase().startsWith(base));
  const pool = exact.length ? exact : matchingBase;

  const previous = els.voice.value;
  els.voice.replaceChildren();

  if (!pool.length) {
    neuralForLang = false;
    setVoiceMode('Device');
    populateDeviceVoices();
    return;
  }

  neuralForLang = true;
  setVoiceMode('Natural');

  pool.forEach((voice) => {
    const option = document.createElement('option');
    option.value = voice.voice;
    option.textContent = `${voice.name} (${voice.lang})`;
    els.voice.append(option);
  });

  const preferredByLang = {
    'hi-IN': 'hi-IN-SwaraNeural',
  };
  const preferred = pool.find((voice) => voice.voice === preferredByLang[lang]);
  const selected = pool.find((voice) => voice.voice === previous) || preferred || pool[0];
  els.voice.value = selected.voice;
}

function refreshVoices() {
  if (!neuralBackend) {
    setVoiceMode('Device');
    populateDeviceVoices();
    return;
  }

  const lang = els.lang.value;
  const base = lang.split('-')[0].toLowerCase();
  const hasNeural = neuralVoices.some(
    (voice) => voice.lang.toLowerCase() === lang.toLowerCase() || voice.lang.toLowerCase().startsWith(base),
  );

  if (!hasNeural) {
    neuralForLang = false;
    setVoiceMode('Device');
    populateDeviceVoices();
    return;
  }

  populateNeuralVoices();
}

function updateSpeechButtons() {
  els.stopBtn.disabled = !utteranceActive;
}

function rateParam() {
  const percent = Math.round((Number(els.rate.value) - 1) * 100);
  return `${percent >= 0 ? '+' : ''}${percent}%`;
}

function pitchParam() {
  const value = Math.round((Number(els.pitch.value) - 1) * 100);
  return `${value >= 0 ? '+' : ''}${value}Hz`;
}

function splitTtsChunks(text, limit = 3500) {
  if (text.length <= limit) return [text];

  const parts = text.match(/[^.!?]+[.!?]*\s?|[^.!?]+$/g) || [text];
  const chunks = [];
  let current = '';

  parts.forEach((part) => {
    if (part.length > limit) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      for (let index = 0; index < part.length; index += limit) {
        chunks.push(part.slice(index, index + limit));
      }
      return;
    }

    if ((current + part).length > limit) {
      chunks.push(current);
      current = part;
    } else {
      current += part;
    }
  });

  if (current) chunks.push(current);
  return chunks;
}

function revokeDownload() {
  if (lastDownloadUrl) {
    URL.revokeObjectURL(lastDownloadUrl);
    lastDownloadUrl = null;
  }
  lastDownloadName = null;
  if (els.downloadTtsBtn) {
    els.downloadTtsBtn.disabled = false;
    els.downloadTtsBtn.title = 'Download MP3 (pehle play/generate hoga agar ready nahi hai)';
  }
  if (els.downloadLinkTts) {
    els.downloadLinkTts.hidden = true;
    els.downloadLinkTts.removeAttribute('href');
    els.downloadLinkTts.removeAttribute('download');
  }
  if (els.downloadState) {
    els.downloadState.textContent = 'Voice ready hone par yahan download milega.';
  }
  if (els.downloadBox) {
    els.downloadBox.classList.remove('ready');
  }
}

async function downloadSpeech() {
  if (!lastDownloadUrl) {
    await speakText(els.ttsText.value, els.ttsStatus);
    if (!lastDownloadUrl) {
      setStatus(els.ttsStatus, 'Download ke liye natural neural voice use ho rahi ho to hi MP3 banega. "Speak" dabakar dekho.');
      return;
    }
  }

  const name = lastDownloadName || `voice-${Date.now()}.mp3`;

  try {
    const response = await fetch(lastDownloadUrl);
    const blob = await response.blob();
    const file = new File([blob], name, { type: 'audio/mpeg' });

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({
        files: [file],
        title: 'VoiceKit MP3',
        text: 'Aapki voice MP3',
      });
      setStatus(els.ttsStatus, 'MP3 share/save ready.');
      return;
    }
  } catch (error) {
    // If share was cancelled or not supported, fall back to direct download.
    if (error && error.name === 'AbortError') {
      setStatus(els.ttsStatus, 'Share cancel ho gaya.');
      return;
    }
  }

  const link = document.createElement('a');
  link.href = lastDownloadUrl;
  link.download = name;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  setStatus(els.ttsStatus, 'Download shuru ho gaya. Agar phone me na ho to Share/Save option use karo.');
}

function stopAudio() {
  ttsGeneration += 1;

  if (finishCurrentPlayback) {
    const finish = finishCurrentPlayback;
    finishCurrentPlayback = null;
    finish(new Error('Stopped.'));
  }

  if (currentAudio) {
    currentAudio.pause();
    currentAudio.onended = null;
    currentAudio.onerror = null;
    currentAudio.src = '';
    currentAudio = null;
  }

  if (activeUrl) {
    URL.revokeObjectURL(activeUrl);
    activeUrl = null;
  }
}

function playAudioChunk(url) {
  return new Promise((resolve, reject) => {
    resolvePlayback = resolve;
    rejectPlayback = reject;

    const finish = (error) => {
      if (resolvePlayback === null) return;
      const doneResolve = resolvePlayback;
      const doneReject = rejectPlayback;
      resolvePlayback = null;
      rejectPlayback = null;
      finishCurrentPlayback = null;
      if (error) doneReject(error);
      else doneResolve();
    };

    finishCurrentPlayback = finish;

    const audio = new Audio(url);
    currentAudio = audio;
    audio.volume = Number(els.volume.value);
    audio.onended = () => finish();
    audio.onerror = () => finish(new Error('Playback failed.'));
    audio.play().catch((error) => finish(error));
  });
}

async function synthesizeChunk(text, voice, rate, pitch) {
  let lastError = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice, rate, pitch }),
      });

      if (!response.ok) {
        let message = 'Neural voice request failed.';
        try {
          const data = await response.json();
          if (data.error) message = data.error;
        } catch (error) {
          message = 'Neural voice request failed.';
        }
        const error = new Error(message);
        error.retryable = response.status >= 500 || response.status === 429;
        throw error;
      }

      const blob = await response.blob();
      return { url: URL.createObjectURL(blob), blob };
    } catch (error) {
      lastError = error;
      if (attempt === 0 && error.retryable) {
        await new Promise((resolve) => window.setTimeout(resolve, 700));
        continue;
      }
      throw error;
    }
  }

  throw lastError;
}

async function speakNeural(text, target, generation) {
  revokeDownload();
  const chunks = splitTtsChunks(text);
  const rate = rateParam();
  const pitch = pitchParam();
  const chunkBlobs = [];
  let lastUrl = null;

  try {
    for (let index = 0; index < chunks.length; index += 1) {
      if (generation !== ttsGeneration) return;

      setStatus(target, index === 0 ? 'Generating natural voice…' : 'Preparing next line…');
      const result = await synthesizeChunk(chunks[index], els.voice.value, rate, pitch);
      lastUrl = result.url;
      chunkBlobs.push(result.blob);

      if (generation !== ttsGeneration) {
        URL.revokeObjectURL(lastUrl);
        return;
      }

      activeUrl = lastUrl;
      await playAudioChunk(lastUrl);

      if (generation !== ttsGeneration) {
        URL.revokeObjectURL(lastUrl);
        return;
      }

      URL.revokeObjectURL(lastUrl);
      activeUrl = null;
      lastUrl = null;
    }

    const downloadBlob = new Blob(chunkBlobs, { type: 'audio/mpeg' });
    lastDownloadUrl = URL.createObjectURL(downloadBlob);
    const voiceSlug = els.voice.value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    lastDownloadName = `${voiceSlug || 'voice'}-${Date.now()}.mp3`;
    utteranceActive = false;
    updateSpeechButtons();
    els.downloadTtsBtn.disabled = false;
    if (els.downloadLinkTts) {
      els.downloadLinkTts.href = lastDownloadUrl;
      els.downloadLinkTts.download = lastDownloadName;
      els.downloadLinkTts.hidden = false;
      els.downloadLinkTts.textContent = `MP3 Ready: ${lastDownloadName}`;
    }
    if (els.downloadState) {
      els.downloadState.textContent = 'MP3 ready hai. Download / Save dabao.';
    }
    if (els.downloadBox) {
      els.downloadBox.classList.add('ready');
    }
    setStatus(target, 'Finished. MP3 ready hai — download ho raha hai...');
    // Auto-download when ready (user asked). If browser blocks it, manual button/link is ready.
    try {
      const a = document.createElement('a');
      a.href = lastDownloadUrl;
      a.download = lastDownloadName;
      a.rel = 'noopener';
      document.body.append(a);
      a.click();
      a.remove();
    } catch (_) {}
    setStatus(target, 'Finished. MP3 ready. Download / Save button use karo.');
  } catch (error) {
    if (generation !== ttsGeneration) return;
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    activeUrl = null;
    if (currentAudio) {
      currentAudio.pause();
      currentAudio.onended = null;
      currentAudio.onerror = null;
      currentAudio.src = '';
      currentAudio = null;
    }
    throw error;
  }
}

function speakDevice(text, target) {
  revokeDownload();
  if (!synth) {
    setStatus(target, 'Speech synthesis is not supported in this browser. Try Chrome, Edge, or Safari.');
    return;
  }

  revokeDownload();

  speechGeneration += 1;
  const generation = speechGeneration;

  if (synth.speaking || synth.pending) synth.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  const selectedVoice = els.voice.value
    ? deviceVoices.find((voice) => voice.voiceURI === els.voice.value)
    : null;
  if (selectedVoice) utterance.voice = selectedVoice;
  utterance.lang = els.lang.value;
  utterance.rate = Number(els.rate.value);
  utterance.pitch = Number(els.pitch.value);
  utterance.volume = Number(els.volume.value);

  currentUtterance = utterance;
  utteranceActive = true;
  speechStatusEl = target;
  els.stopBtn.disabled = false;
  setStatus(target, 'Speaking…');

  utterance.onend = () => {
    if (generation !== speechGeneration) return;
    currentUtterance = null;
    utteranceActive = false;
    updateSpeechButtons();
    setStatus(target, 'Finished.');
  };

  utterance.onerror = (event) => {
    if (generation !== speechGeneration) return;
    currentUtterance = null;
    utteranceActive = false;
    updateSpeechButtons();
    if (event.error === 'interrupted' || event.error === 'canceled') {
      setStatus(target, 'Stopped.');
      return;
    }
    setStatus(target, `Speech error: ${event.error}`);
  };

  try {
    synth.speak(utterance);
  } catch (error) {
    if (generation !== speechGeneration) return;
    currentUtterance = null;
    utteranceActive = false;
    updateSpeechButtons();
    setStatus(target, 'Could not start speech.');
  }
}

async function speakText(text, statusElement) {
  const target = statusElement || els.ttsStatus;
  const clean = text.trim();

  if (!clean) {
    setStatus(target, 'Type some text first.');
    return;
  }

  stopAudio();
  revokeDownload();

  if (synth && (synth.speaking || synth.pending)) synth.cancel();
  speechGeneration += 1;

  if (neuralBackend && neuralForLang) {
    const generation = ++ttsGeneration;
    utteranceActive = true;
    speechStatusEl = target;
    els.stopBtn.disabled = false;
    setStatus(target, 'Generating natural voice…');

    try {
      await speakNeural(clean, target, generation);
      return;
    } catch (error) {
      if (generation !== ttsGeneration) return;
      stopAudio();
      neuralForLang = false;
      setVoiceMode('Device');
      populateDeviceVoices();
      setStatus(target, 'Neural voice unavailable. Using device voice.');
    }
  }

  utteranceActive = true;
  speechStatusEl = target;
  els.stopBtn.disabled = false;
  speakDevice(clean, target);
}

function stopSpeech() {
  speechGeneration += 1;
  ttsGeneration += 1;
  utteranceActive = false;
  currentUtterance = null;
  stopAudio();
  revokeDownload();
  updateSpeechButtons();
  if (synth && (synth.speaking || synth.pending)) synth.cancel();
  setStatus(speechStatusEl, 'Stopped.');
}

function renderTranscript() {
  const text = `${finalTranscript}${interimTranscript ? ` ${interimTranscript}` : ''}`.trim();
  els.sttText.value = text;
  els.sttText.scrollTop = els.sttText.scrollHeight;
}

function setMicUI(active) {
  els.micBtn.setAttribute('aria-pressed', String(active));
  els.micLabel.textContent = active ? 'Stop listening' : 'Start listening';
}

function startListening() {
  if (!supportsSTT) return;

  const session = ++listeningSession;
  window.clearTimeout(restartTimer);
  restartTimer = null;
  fatalStatus = '';

  finalTranscript = els.sttText.value.trim() ? `${els.sttText.value.trim()} ` : '';
  interimTranscript = '';

  const rec = new SpeechRecognition();
  recognition = rec;
  rec.lang = els.lang.value;
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;

  rec.onstart = () => {
    if (session !== listeningSession) return;
    listening = true;
    shouldListen = true;
    setMicUI(true);
    setStatus(els.sttStatus, 'Listening… speak now.');
  };

  rec.onresult = (event) => {
    if (session !== listeningSession) return;
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      if (result.isFinal) finalTranscript += `${result[0].transcript.trim()} `;
      else interim += result[0].transcript;
    }
    interimTranscript = interim.trim();
    renderTranscript();
  };

  rec.onerror = (event) => {
    if (session !== listeningSession) return;
    if (event.error === 'aborted') return;

    if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
      shouldListen = false;
      listening = false;
      setMicUI(false);
      fatalStatus = 'Microphone access was blocked. Allow it in your browser settings and try again.';
      setStatus(els.sttStatus, fatalStatus);
      return;
    }

    if (event.error === 'audio-capture') {
      shouldListen = false;
      listening = false;
      setMicUI(false);
      fatalStatus = 'No microphone was found.';
      setStatus(els.sttStatus, fatalStatus);
      return;
    }

    if (event.error === 'language-not-supported') {
      shouldListen = false;
      listening = false;
      setMicUI(false);
      fatalStatus = 'This language is not supported for speech recognition in this browser. Choose another language.';
      setStatus(els.sttStatus, fatalStatus);
      return;
    }

    if (event.error === 'network') {
      shouldListen = false;
      listening = false;
      setMicUI(false);
      fatalStatus = 'Speech recognition needs a network connection. Check your internet and try again.';
      setStatus(els.sttStatus, fatalStatus);
      return;
    }

    if (event.error === 'no-speech') {
      shouldListen = false;
      listening = false;
      setMicUI(false);
      fatalStatus = 'No speech detected. Tap the mic and try again.';
      setStatus(els.sttStatus, fatalStatus);
      return;
    }

    setStatus(els.sttStatus, `Recognition error: ${event.error}`);
  };

  rec.onend = () => {
    if (session !== listeningSession) return;
    listening = false;

    if (!shouldListen) {
      setMicUI(false);
      setStatus(els.sttStatus, fatalStatus || 'Stopped.');
      fatalStatus = '';
      return;
    }

    setMicUI(false);
    restartTimer = window.setTimeout(() => {
      restartTimer = null;
      if (session !== listeningSession || !shouldListen) return;
      try {
        rec.start();
        listening = true;
        setMicUI(true);
        setStatus(els.sttStatus, 'Listening… speak now.');
      } catch (error) {
        shouldListen = false;
        setMicUI(false);
        setStatus(els.sttStatus, 'Could not continue listening. Tap the mic to try again.');
      }
    }, 400);
  };

  try {
    rec.start();
  } catch (error) {
    shouldListen = false;
    setMicUI(false);
    setStatus(els.sttStatus, 'Could not start listening. Try again.');
  }
}

function toggleListening() {
  if (!supportsSTT) {
    setStatus(els.sttStatus, 'Speech recognition is not supported. Use Chrome or Edge on desktop.');
    return;
  }

  if (listening) {
    shouldListen = false;
    window.clearTimeout(restartTimer);
    restartTimer = null;
    try {
      recognition.stop();
    } catch (error) {
      setMicUI(false);
      setStatus(els.sttStatus, 'Stopped.');
    }
    return;
  }

  startListening();
}

async function copyTranscript() {
  const text = els.sttText.value.trim();
  if (!text) {
    setStatus(els.sttStatus, 'Nothing to copy yet.');
    return;
  }

  try {
    await navigator.clipboard.writeText(text);
    setStatus(els.sttStatus, 'Copied to clipboard.');
  } catch (error) {
    els.sttText.select();
    document.execCommand('copy');
    setStatus(els.sttStatus, 'Copied to clipboard.');
  }
}

function openDB() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      dbPromise = null;
      reject(new Error('IndexedDB unavailable'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DB_STORE)) {
        db.createObjectStore(DB_STORE, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
    request.onblocked = () => reject(new Error('IndexedDB blocked'));
  });

  return dbPromise;
}

function saveRecord(record) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).add(record);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

function deleteRecord(id) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).delete(id);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

function clearRecords() {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).clear();
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

function listRecordings() {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readonly');
    const request = tx.objectStore(DB_STORE).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}

function createObjectUrl(record) {
  if (objectUrls.has(record.id)) return objectUrls.get(record.id);
  const url = URL.createObjectURL(record.blob);
  objectUrls.set(record.id, url);
  return url;
}

function revokeObjectUrl(id) {
  const url = objectUrls.get(id);
  if (!url) return;
  URL.revokeObjectURL(url);
  objectUrls.delete(id);
}

async function refreshSaved() {
  let records = [];
  try {
    records = await listRecordings();
  } catch (error) {
    els.savedEmpty.textContent = 'Saved recordings are unavailable in this browser.';
    els.savedEmpty.hidden = false;
    els.clearSavedBtn.disabled = true;
    return;
  }

  records.sort((a, b) => b.createdAt - a.createdAt);
  const keep = new Set(records.map((record) => record.id));
  if (currentRecordingId) keep.add(currentRecordingId);
  objectUrls.forEach((url, id) => {
    if (!keep.has(id)) revokeObjectUrl(id);
  });
  els.savedList.replaceChildren();
  els.savedEmpty.hidden = records.length > 0;
  els.clearSavedBtn.disabled = records.length === 0;

  records.forEach((record) => {
    const item = document.createElement('li');
    item.className = 'saved-item';

    const top = document.createElement('div');
    top.className = 'saved-item-top';

    const meta = document.createElement('div');
    meta.className = 'saved-meta';
    const date = new Date(record.createdAt).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    meta.textContent = `${date} · ${formatBytes(record.blob.size)} · ${formatClock(record.duration)}`;

    const actions = document.createElement('div');
    actions.className = 'saved-actions';

    const download = document.createElement('a');
    download.className = 'btn tiny ghost';
    download.href = createObjectUrl(record);
    download.download = `voice-note-${record.id}.${extensionFor(record.type)}`;
    download.textContent = 'Download';

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn tiny ghost';
    remove.textContent = 'Delete';
    remove.setAttribute('aria-label', `Delete recording from ${date}`);
    remove.addEventListener('click', () => deleteSavedItem(record.id, item));

    actions.append(download, remove);
    top.append(meta, actions);

    const audio = document.createElement('audio');
    audio.controls = true;
    audio.preload = 'none';
    audio.src = createObjectUrl(record);

    item.append(top, audio);
    els.savedList.append(item);
  });
}

async function deleteSavedItem(id, item) {
  try {
    await deleteRecord(id);
  } catch (error) {
    setStatus(els.recStatus, 'Could not delete that recording.');
    return;
  }

  revokeObjectUrl(id);
  item.remove();

  if (id === currentRecordingId) {
    currentRecordingId = null;
    els.recordingView.hidden = true;
    els.player.removeAttribute('src');
    els.player.load();
    els.downloadLink.removeAttribute('href');
  }

  if (!els.savedList.children.length) {
    els.savedEmpty.hidden = false;
    els.clearSavedBtn.disabled = true;
  }
}

async function clearAllSaved() {
  if (!els.savedList.children.length) return;
  if (!window.confirm('Delete all saved recordings? This cannot be undone.')) return;

  try {
    await clearRecords();
  } catch (error) {
    setStatus(els.recStatus, 'Could not clear recordings.');
    return;
  }

  objectUrls.forEach((url) => URL.revokeObjectURL(url));
  objectUrls.clear();
  els.savedList.replaceChildren();
  els.savedEmpty.hidden = false;
  els.clearSavedBtn.disabled = true;
  els.recordingView.hidden = true;
  els.player.removeAttribute('src');
  els.player.load();
  els.downloadLink.removeAttribute('href');
  currentRecordingId = null;
  setStatus(els.recStatus, 'All recordings cleared.');
}

function pickMimeType() {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || '';
}

function updateRecordingTimer() {
  const seconds = Math.max(0, Math.floor((Date.now() - recordingStart) / 1000));
  els.recTimer.textContent = formatClock(seconds);
}

function stopTracks() {
  if (mediaStream) {
    mediaStream.getTracks().forEach((track) => track.stop());
    mediaStream = null;
  }
}

function resetRecordingUI() {
  window.clearInterval(timerId);
  timerId = null;
  recording = false;
  els.recordBtn.setAttribute('aria-pressed', 'false');
  els.recordLabel.textContent = 'Record';
  els.recTimer.textContent = '00:00';
  stopTracks();
}

async function startRecording() {
  if (recording) return;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setStatus(els.recStatus, 'Microphone is not available. Use a secure connection and a supported browser.');
    return;
  }

  if (typeof MediaRecorder === 'undefined') {
    setStatus(els.recStatus, 'Audio recording is not supported in this browser.');
    return;
  }

  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    mediaStream = null;
    setStatus(els.recStatus, 'Microphone permission was denied or unavailable.');
    return;
  }

  const mimeType = pickMimeType();

  try {
    mediaRecorder = mimeType ? new MediaRecorder(mediaStream, { mimeType }) : new MediaRecorder(mediaStream);
  } catch (error) {
    stopTracks();
    mediaRecorder = null;
    setStatus(els.recStatus, 'Could not start the recorder.');
    return;
  }

  chunks = [];

  mediaRecorder.addEventListener('dataavailable', (event) => {
    if (event.data && event.data.size > 0) chunks.push(event.data);
  });

  mediaRecorder.addEventListener('stop', handleRecordingStop);

  mediaRecorder.addEventListener('error', () => {
    setStatus(els.recStatus, 'Recorder encountered an error.');
    resetRecordingUI();
    chunks = [];
    mediaRecorder = null;
  });

  recording = true;
  recordingStart = Date.now();
  els.recordBtn.setAttribute('aria-pressed', 'true');
  els.recordLabel.textContent = 'Stop recording';
  els.recTimer.textContent = '00:00';
  setStatus(els.recStatus, 'Recording…');
  timerId = window.setInterval(updateRecordingTimer, 250);

  try {
    mediaRecorder.start();
  } catch (error) {
    resetRecordingUI();
    chunks = [];
    mediaRecorder = null;
    setStatus(els.recStatus, 'Could not start recording.');
  }
}

function stopRecording() {
  if (!mediaRecorder || mediaRecorder.state === 'inactive') return;
  setStatus(els.recStatus, 'Finishing…');
  mediaRecorder.stop();
}

function handleRecordingStop() {
  window.clearInterval(timerId);
  timerId = null;
  recording = false;
  els.recordBtn.setAttribute('aria-pressed', 'false');
  els.recordLabel.textContent = 'Record';
  els.recTimer.textContent = '00:00';
  stopTracks();

  const type = mediaRecorder && mediaRecorder.mimeType ? mediaRecorder.mimeType : 'audio/webm';
  const blob = new Blob(chunks, { type });
  const duration = Math.max(0, Math.round((Date.now() - recordingStart) / 1000));
  chunks = [];
  mediaRecorder = null;

  if (!blob.size) {
    setStatus(els.recStatus, 'No audio was captured. Try again.');
    return;
  }

  const record = {
    id: typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    blob,
    type,
    createdAt: Date.now(),
    duration,
  };

  currentRecordingId = record.id;
  els.recordingView.hidden = false;

  const url = createObjectUrl(record);
  els.player.src = url;
  els.downloadLink.href = url;
  els.downloadLink.download = `voice-note-${record.id}.${extensionFor(type)}`;
  els.recMeta.textContent = `${formatClock(duration)} · ${formatBytes(blob.size)} · ${new Date(record.createdAt).toLocaleString()}`;
  els.player.load();

  saveRecord(record)
    .then(() => setStatus(els.recStatus, `Saved ${formatClock(duration)} recording.`))
    .catch((error) => {
      console.error(error);
      setStatus(els.recStatus, 'This browser could not store the recording. It will play here only.');
    })
    .then(() => refreshSaved());
}

async function probeNeural() {
  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    const response = await fetch('/api/voices', { signal: controller.signal, cache: 'no-store' });
    window.clearTimeout(timeout);
    if (!response.ok) throw new Error('Voice service unavailable');
    neuralVoices = await response.json();
    neuralBackend = true;
  } catch (error) {
    neuralBackend = false;
    neuralVoices = [];
  }

  refreshVoices();

  if (!synth && !neuralBackend) {
    setStatus(els.ttsStatus, 'Speech synthesis is not supported in this browser. Try Chrome, Edge, or Safari.');
  }
}

function init() {
  renderPhrases();
  syncOutputs();
  refreshVoices();
  probeNeural();

  if (synth) {
    if ('onvoiceschanged' in synth) synth.addEventListener('voiceschanged', refreshVoices);
    window.setTimeout(refreshVoices, 250);
    window.setTimeout(refreshVoices, 900);
  }

  if (!supportsSTT) {
    els.micBtn.disabled = true;
    els.micLabel.textContent = 'Not supported';
    setStatus(els.sttStatus, 'Speech recognition needs Chrome or Edge, or a supported mobile browser.');
  }

  refreshSaved().catch(() => {
    els.savedEmpty.textContent = 'Saved recordings are unavailable in this browser.';
    els.savedEmpty.hidden = false;
    els.clearSavedBtn.disabled = true;
  });
}

els.speakBtn.addEventListener('click', () => speakText(els.ttsText.value, els.ttsStatus));
els.stopBtn.addEventListener('click', stopSpeech);
els.ttsText.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault();
    speakText(els.ttsText.value, els.ttsStatus);
  }
});

els.rate.addEventListener('input', () => {
  syncOutputs();
  revokeDownload();
});
els.pitch.addEventListener('input', () => {
  syncOutputs();
  revokeDownload();
});
els.volume.addEventListener('input', syncOutputs);
els.ttsText.addEventListener('input', revokeDownload);
els.voice.addEventListener('change', revokeDownload);

els.lang.addEventListener('change', () => {
  revokeDownload();
  refreshVoices();
  if (listening) {
    shouldListen = false;
    window.clearTimeout(restartTimer);
    restartTimer = null;
    try {
      if (recognition) recognition.stop();
    } catch (error) {
      setMicUI(false);
    }
  }
});

els.micBtn.addEventListener('click', toggleListening);
els.downloadTtsBtn.addEventListener('click', downloadSpeech);
els.copyBtn.addEventListener('click', copyTranscript);
els.sttSpeakBtn.addEventListener('click', () => speakText(els.sttText.value, els.sttStatus));
els.clearSttBtn.addEventListener('click', () => {
  finalTranscript = '';
  interimTranscript = '';
  els.sttText.value = '';
  setStatus(els.sttStatus, 'Cleared.');
});

els.recordBtn.addEventListener('click', () => {
  if (recording) stopRecording();
  else startRecording();
});

els.clearSavedBtn.addEventListener('click', clearAllSaved);

init();