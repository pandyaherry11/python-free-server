const $ = (id) => document.getElementById(id);

const els = {
  lang: $('langSelect'),
  voice: $('voiceSelect'),
  voiceMode: $('voiceMode'),
  voiceHint: $('voiceHint'),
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
  'नमस्ते दोस्तों! कैसे हो आप सब?',
  'Namaste! Kaise hain aap?',
  'Kya baat hai! Aaj mausam kitna accha hai.',
  'Hey guys, this is a natural voice test.',
  'Meeting at 10 AM sharp.',
];

const synth = window.speechSynthesis || null;
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const supportsSTT = typeof SpeechRecognition !== 'undefined';

let deviceVoices = [];
let neuralVoices = [];
let neuralBackend = false;
let neuralLoading = null;
let manualVoicePick = null;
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
      updateVoiceHint();
    });
    els.phraseChips.append(chip);
  });
}

function setVoiceMode(mode) {
  if (els.voiceMode) els.voiceMode.textContent = mode;
}

const AUTO_VOICE = '__auto__';

const LANG_LABELS = {
  'hi-IN': 'Hindi',
  'en-US': 'English (US)',
  'en-GB': 'English (UK)',
  'en-IN': 'English (India)',
  'mr-IN': 'Marathi',
  'gu-IN': 'Gujarati',
  'pa-IN': 'Punjabi',
  'bn-IN': 'Bengali',
  'ta-IN': 'Tamil',
  'te-IN': 'Telugu',
};

const MULTILINGUAL_VOICES = [
  'en-US-AvaMultilingualNeural',
  'en-US-EmmaMultilingualNeural',
  'en-US-AndrewMultilingualNeural',
  'en-US-BrianMultilingualNeural',
];

// Curated descriptions for the most natural / human-sounding voices.
const VOICE_INFO = {
  'en-US-AvaMultilingualNeural': { name: 'Ava', tag: 'Natural Female · Hindi/English', note: 'Ava — newest natural multilingual voice. Hindi, English aur Hinglish me insaan jaisi bolti hai.' },
  'en-US-EmmaMultilingualNeural': { name: 'Emma', tag: 'Natural Female · Hindi/English', note: 'Emma — newest natural voice, warm aur expressive.' },
  'en-US-AndrewMultilingualNeural': { name: 'Andrew', tag: 'Natural Male · Hindi/English', note: 'Andrew — newest natural male voice, conversational.' },
  'en-US-BrianMultilingualNeural': { name: 'Brian', tag: 'Natural Male · Hindi/English', note: 'Brian — newest natural male voice, friendly tone.' },
  'hi-IN-SwaraNeural': { name: 'Swara', tag: 'Hindi Female (Native)', note: 'Swara — native Hindi voice (female), Devanagari text ke liye best.' },
  'hi-IN-MadhurNeural': { name: 'Madhur', tag: 'Hindi Male (Native)', note: 'Madhur — native Hindi voice (male), Devanagari text ke liye best.' },
  'en-IN-NeerjaExpressiveNeural': { name: 'Neerja Expressive', tag: 'Indian English Female (Hinglish)', note: 'Neerja Expressive — Indian English voice; Hinglish me sabse natural lagti hai.' },
  'en-IN-NeerjaNeural': { name: 'Neerja', tag: 'Indian English Female', note: 'Neerja — Indian English female voice.' },
  'en-IN-PrabhatNeural': { name: 'Prabhat', tag: 'Indian English Male', note: 'Prabhat — Indian English male voice.' },
  'en-US-AvaNeural': { name: 'Ava', tag: 'US English Female', note: 'Ava — natural US English female voice.' },
  'en-US-EmmaNeural': { name: 'Emma', tag: 'US English Female', note: 'Emma — natural US English female voice.' },
  'en-US-AndrewNeural': { name: 'Andrew', tag: 'US English Male', note: 'Andrew — natural US English male voice.' },
  'en-US-BrianNeural': { name: 'Brian', tag: 'US English Male', note: 'Brian — natural US English male voice.' },
  'en-GB-HollieNeural': { name: 'Hollie', tag: 'British English Female', note: 'Hollie — natural British English female voice.' },
  'en-GB-OliverNeural': { name: 'Oliver', tag: 'British English Male', note: 'Oliver — natural British English male voice.' },
  'en-AU-WilliamMultilingualNeural': { name: 'William', tag: 'Natural Male · Multilingual', note: 'William — natural multilingual male voice (Australian English base).' },
  'ko-KR-HyunsuMultilingualNeural': { name: 'Hyunsu', tag: 'Natural Male · Multilingual', note: 'Hyunsu — natural multilingual male voice (Korean base).' },
};

function langBase(lang) {
  return String(lang || '').split('-')[0].toLowerCase();
}

function voicePretty(voice, gender) {
  const info = VOICE_INFO[voice];
  if (info) return info;
  const parts = String(voice || '').split('-');
  const langCode = parts.length >= 2 ? `${parts[0]}-${parts[1]}` : '';
  const short = String(voice || '').replace(/^[a-z]{2,3}-[A-Z]{2}-/, '').replace(/MultilingualNeural$|Neural$/, '');
  const langName = LANG_LABELS[langCode] || langCode || 'Neural';
  const g = gender ? ` · ${gender}` : '';
  return {
    name: short,
    tag: `${langName}${g}`.trim(),
    note: `${short} — ${langName}${gender ? ` (${gender})` : ''} neural voice.`,
  };
}

function preferredOrder(lang) {
  const nativeByBase = {
    hi: ['hi-IN-SwaraNeural', 'hi-IN-MadhurNeural'],
    mr: ['mr-IN-AarohiNeural', 'mr-IN-ManoharNeural'],
    gu: ['gu-IN-DhwaniNeural', 'gu-IN-NiranjanNeural'],
    bn: ['bn-IN-TanishaaNeural', 'bn-IN-BashkarNeural'],
    ta: ['ta-IN-PallaviNeural', 'ta-IN-ValluvarNeural'],
    te: ['te-IN-ShrutiNeural', 'te-IN-MohanNeural'],
  };
  if (lang === 'en-IN') return ['en-IN-NeerjaExpressiveNeural', 'en-IN-NeerjaNeural', 'en-IN-PrabhatNeural', ...MULTILINGUAL_VOICES];
  if (lang === 'en-US') return [...MULTILINGUAL_VOICES, 'en-US-AvaNeural', 'en-US-AndrewNeural', 'en-US-EmmaNeural', 'en-US-BrianNeural'];
  if (lang === 'en-GB') return ['en-GB-HollieNeural', 'en-GB-OliverNeural', ...MULTILINGUAL_VOICES];
  const natives = nativeByBase[langBase(lang)] || [];
  return [...natives, ...MULTILINGUAL_VOICES];
}

// Auto mode: text ke script ke hisaab se sabse natural voice chunti hai.
// - Devanagari / native script -> native neural voice (sahi pronunciation)
// - Hinglish / Roman text -> expressive Indian English voice (Neerja Expressive)
function resolveAutoVoice(text) {
  const lang = els.lang.value;
  const content = String(text || '');
  const hasDevanagari = /[\u0900-\u097F]/.test(content);
  const hasGujarati = /[\u0A80-\u0AFF]/.test(content);
  const hasBengali = /[\u0980-\u09FF]/.test(content);
  const hasTamil = /[\u0B80-\u0BFF]/.test(content);
  const hasTelugu = /[\u0C00-\u0C7F]/.test(content);
  const hasGurmukhi = /[\u0A00-\u0A7F]/.test(content);
  const available = (voice) => neuralVoices.some((item) => item.voice === voice);
  const pick = (...list) => list.find((voice) => voice && available(voice)) || null;

  if (lang === 'hi-IN') {
    if (hasDevanagari) return pick('hi-IN-SwaraNeural', 'en-US-AvaMultilingualNeural');
    return pick('en-IN-NeerjaExpressiveNeural', 'hi-IN-SwaraNeural', 'en-US-AvaMultilingualNeural');
  }
  if (lang === 'en-IN') {
    if (hasDevanagari) return pick('en-US-AvaMultilingualNeural', 'hi-IN-SwaraNeural');
    return pick('en-IN-NeerjaExpressiveNeural', 'en-IN-NeerjaNeural', 'en-US-AvaMultilingualNeural');
  }
  if (lang === 'en-US') return pick('en-US-AvaMultilingualNeural', 'en-US-AvaNeural', 'en-US-AndrewMultilingualNeural');
  if (lang === 'en-GB') {
    if (hasDevanagari) return pick('en-US-AvaMultilingualNeural', 'en-GB-HollieNeural');
    return pick('en-GB-HollieNeural', 'en-GB-OliverNeural', 'en-US-AvaMultilingualNeural');
  }
  if (lang === 'mr-IN') return hasDevanagari ? pick('mr-IN-AarohiNeural', 'hi-IN-SwaraNeural') : pick('en-IN-NeerjaExpressiveNeural', 'mr-IN-AarohiNeural');
  if (lang === 'gu-IN') return hasGujarati ? pick('gu-IN-DhwaniNeural', 'en-US-AvaMultilingualNeural') : pick('en-IN-NeerjaExpressiveNeural', 'gu-IN-DhwaniNeural');
  if (lang === 'bn-IN') return hasBengali ? pick('bn-IN-TanishaaNeural', 'en-US-AvaMultilingualNeural') : pick('en-IN-NeerjaExpressiveNeural', 'bn-IN-TanishaaNeural');
  if (lang === 'ta-IN') return hasTamil ? pick('ta-IN-PallaviNeural', 'en-US-AvaMultilingualNeural') : pick('en-IN-NeerjaExpressiveNeural', 'ta-IN-PallaviNeural');
  if (lang === 'te-IN') return hasTelugu ? pick('te-IN-ShrutiNeural', 'en-US-AvaMultilingualNeural') : pick('en-IN-NeerjaExpressiveNeural', 'te-IN-ShrutiNeural');
  if (lang === 'pa-IN') return hasGurmukhi ? pick('en-US-AvaMultilingualNeural') : pick('en-IN-NeerjaExpressiveNeural', 'en-US-AvaMultilingualNeural');
  return pick(...preferredOrder(lang), 'en-US-AvaMultilingualNeural', ...MULTILINGUAL_VOICES)
    || (neuralVoices[0] && neuralVoices[0].voice)
    || '';
}

function refreshDeviceVoices() {
  deviceVoices = synth ? synth.getVoices() || [] : [];
}

function devicePool() {
  if (!synth || !deviceVoices.length) return [];
  const lang = els.lang.value;
  const base = langBase(lang);
  const norm = (value) => String(value || '').toLowerCase().replace(/_/g, '-');
  const exact = deviceVoices.filter((voice) => norm(voice.lang) === norm(lang));
  const matchingBase = deviceVoices.filter((voice) => norm(voice.lang).startsWith(base));
  return exact.length ? exact : matchingBase;
}

function deviceOptions() {
  return devicePool().map((voice) => ({
    value: voice.voiceURI,
    text: `${voice.name} — Device (${voice.lang})`,
    kind: 'device',
  }));
}

function addVoiceGroup(label, items) {
  if (!items.length) return;
  const group = document.createElement('optgroup');
  group.label = label;
  items.forEach((item) => {
    const option = document.createElement('option');
    option.value = item.value;
    option.textContent = item.text;
    option.dataset.kind = item.kind;
    group.append(option);
  });
  els.voice.append(group);
}

function selectedVoiceOption() {
  const option = els.voice.selectedOptions && els.voice.selectedOptions[0];
  if (!option) return null;
  return {
    value: option.value,
    kind: option.dataset.kind || 'neural',
    label: option.textContent,
  };
}

function updateVoiceHint() {
  if (!els.voiceHint) return;
  const choice = selectedVoiceOption();
  if (!choice || choice.kind === 'none' || !choice.value) {
    els.voiceHint.textContent = '';
    return;
  }
  if (choice.kind === 'auto') {
    const picked = resolveAutoVoice(els.ttsText.value || 'Namaste! Kaise hain aap?');
    const info = picked ? voicePretty(picked) : null;
    els.voiceHint.textContent = info
      ? `Auto: abhi ${info.name} (${info.tag}) — text ke hisaab se best natural voice.`
      : 'Auto: text ke hisaab se best natural voice chunti hai.';
    setVoiceMode(neuralBackend ? 'Natural' : 'Device');
    return;
  }
  if (choice.kind === 'device') {
    els.voiceHint.textContent = 'Device voice — browser ka offline voice, robotic lag sakti hai.';
    setVoiceMode('Device');
    return;
  }
  const info = voicePretty(choice.value);
  els.voiceHint.textContent = info.note || '';
  setVoiceMode('Natural');
}

function refreshVoices() {
  refreshDeviceVoices();
  const previous = els.voice.value;
  const lang = els.lang.value;
  els.voice.replaceChildren();

  if (!neuralBackend || !neuralVoices.length) {
    const devs = deviceOptions();
    if (devs.length) addVoiceGroup('🎙️ Device voices (offline fallback)', devs);
    else addVoiceGroup('', [{ value: '', text: 'No voice available', kind: 'none' }]);
    const keep = manualVoicePick || previous;
    if (keep && [...els.voice.options].some((option) => option.value === keep)) els.voice.value = keep;
    else if (els.voice.options.length) els.voice.selectedIndex = 0;
    updateVoiceHint();
    return;
  }

  const order = preferredOrder(lang);
  const byVoice = new Map(neuralVoices.map((voice) => [voice.voice, voice]));
  const natural = [];
  order.forEach((id) => {
    const voice = byVoice.get(id);
    if (!voice) return;
    const info = voicePretty(voice.voice, voice.gender);
    natural.push({ value: voice.voice, text: `${info.name} — ${info.tag}`, kind: 'neural' });
    byVoice.delete(id);
  });

  const sameLang = [...byVoice.values()].filter((voice) => String(voice.lang || '').toLowerCase() === lang.toLowerCase());
  sameLang.forEach((voice) => byVoice.delete(voice.voice));
  const more = sameLang.map((voice) => {
    const info = voicePretty(voice.voice, voice.gender);
    return { value: voice.voice, text: `${info.name} — ${info.tag}`, kind: 'neural' };
  });

  const otherMulti = [...byVoice.values()]
    .filter((voice) => /multilingual/i.test(voice.voice))
    .map((voice) => {
      const langLabel = LANG_LABELS[voice.lang] || voice.lang || '';
      const info = voicePretty(voice.voice, voice.gender);
      return { value: voice.voice, text: `${info.name} — Multilingual (${langLabel})`, kind: 'neural' };
    });

  const autoItem = { value: AUTO_VOICE, text: '✨ Auto — Best Natural (recommended)', kind: 'auto' };
  addVoiceGroup('⭐ Natural — insaan jaisi voice', [autoItem, ...natural]);
  addVoiceGroup(`${LANG_LABELS[lang] || lang} — more voices`, more);
  addVoiceGroup('🌐 Multilingual — kisi bhi bhasha me', otherMulti);
  addVoiceGroup('🎙️ Device voices (offline fallback)', deviceOptions());

  const has = (value) => [...els.voice.options].some((option) => option.value === value);
  if (manualVoicePick && has(manualVoicePick)) els.voice.value = manualVoicePick;
  else if (has(AUTO_VOICE)) els.voice.value = AUTO_VOICE;
  else if (previous && has(previous)) els.voice.value = previous;
  else els.voice.selectedIndex = 0;
  updateVoiceHint();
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
  const retryDelays = [350, 800, 1500];

  for (let attempt = 0; attempt < 3; attempt += 1) {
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
        error.voiceMismatch = /may not be able to speak this text/i.test(message);
        throw error;
      }

      const type = response.headers.get('content-type') || '';
      const blob = await response.blob();
      if (!blob.size || !type.toLowerCase().includes('audio')) {
        let message = 'Neural voice response me audio nahi tha.';
        try {
          const data = JSON.parse(await blob.text());
          if (data && data.error) message = data.error;
        } catch (error) {
          // keep the default message
        }
        const error = new Error(message);
        error.retryable = true;
        error.voiceMismatch = /may not be able to speak this text/i.test(message);
        throw error;
      }

      return { url: URL.createObjectURL(blob), blob };
    } catch (error) {
      lastError = error;
      const retryable = error.retryable || error instanceof TypeError;
      if (attempt < retryDelays.length && retryable) {
        await new Promise((resolve) => window.setTimeout(resolve, retryDelays[attempt]));
        continue;
      }
      throw error;
    }
  }

  throw lastError;
}

async function speakNeural(text, target, generation, voiceId, auto) {
  revokeDownload();
  const chunks = splitTtsChunks(text);
  const rate = rateParam();
  const pitch = pitchParam();
  const voice = voiceId || els.voice.value;
  const pretty = voicePretty(voice);
  const chunkBlobs = [];
  let lastUrl = null;

  try {
    for (let index = 0; index < chunks.length; index += 1) {
      if (generation !== ttsGeneration) return;

      setStatus(
        target,
        index === 0
          ? (auto ? `Natural voice (${pretty.name}) generate ho rahi hai…` : 'Natural voice generate ho rahi hai…')
          : 'Agli line generate ho rahi hai…',
      );
      const result = await synthesizeChunk(chunks[index], voice, rate, pitch);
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
    const voiceSlug = voice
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
  const selectedVoice = (els.voice.value
    ? deviceVoices.find((voice) => voice.voiceURI === els.voice.value)
    : null) || devicePool()[0] || null;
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
  const runToken = ++speechGeneration;

  utteranceActive = true;
  speechStatusEl = target;
  els.stopBtn.disabled = false;

  // Render free server neend se uthta hai - pehli baar natural voices load hone me time lag sakta hai.
  // Isliye pehle wait karo, phir hi decide karo ki neural voice use karni hai ya device fallback.
  if (!neuralBackend) {
    setStatus(target, 'Natural voice load ho rahi hai… thoda ruko.');
    const ok = await loadNeuralVoices();
    if (runToken !== speechGeneration) return;
    if (ok) refreshVoices();
  }
  if (runToken !== speechGeneration) return;

  const choice = selectedVoiceOption();
  const wantsDevice = (choice && choice.kind === 'device') || !neuralBackend || !neuralVoices.length;

  if (!wantsDevice) {
    const auto = !!(choice && choice.kind === 'auto') || !choice;
    let voiceId = auto ? resolveAutoVoice(clean) : choice.value;
    if (!voiceId) voiceId = resolveAutoVoice(clean) || (neuralVoices[0] && neuralVoices[0].voice);
    if (voiceId && !neuralVoices.some((voice) => voice.voice === voiceId)) {
      voiceId = resolveAutoVoice(clean) || voiceId;
    }

    const generation = ++ttsGeneration;
    try {
      await speakNeural(clean, target, generation, voiceId, auto);
      return;
    } catch (error) {
      if (generation !== ttsGeneration) return;

      // Agar chuni hui voice is script ko bol hi nahi sakti (jaise Neerja + Devanagari),
      // to Auto wali natural voice se ek baar retry karo.
      if (error && error.voiceMismatch && !auto) {
        const fallbackVoice = resolveAutoVoice(clean);
        if (fallbackVoice && fallbackVoice !== voiceId) {
          const retryGeneration = ++ttsGeneration;
          setStatus(target, `Ye voice is text ko nahi bol sakti — ${voicePretty(fallbackVoice).name} se try kar rahe hain…`);
          try {
            await speakNeural(clean, target, retryGeneration, fallbackVoice, true);
            return;
          } catch (retryError) {
            if (retryGeneration !== ttsGeneration) return;
            error = retryError;
          }
        }
      }

      stopAudio();
      revokeDownload();
      utteranceActive = false;
      updateSpeechButtons();
      const message = error && error.message ? error.message : 'Voice service se audio nahi mila.';
      setStatus(target, `Voice nahi bani — ${message} Dobara Speak dabao ya doosri voice chuno.`);
      return;
    }
  }

  if (!synth) {
    utteranceActive = false;
    updateSpeechButtons();
    setStatus(target, 'Speech synthesis is not supported in this browser. Try Chrome, Edge, or Safari.');
    return;
  }

  if (!neuralBackend) {
    setStatus(target, 'Natural voice server se load nahi hui — device voice use kar rahe hain.');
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

async function loadNeuralVoices() {
  if (neuralBackend && neuralVoices.length) return true;
  if (neuralLoading) return neuralLoading;

  neuralLoading = (async () => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const controller = new AbortController();
        // Render free server cold start me 30-50 sec le sakta hai, isliye 45 sec timeout.
        const timeout = window.setTimeout(() => controller.abort(), 45000);
        const response = await fetch('/api/voices', { signal: controller.signal, cache: 'no-store' });
        window.clearTimeout(timeout);
        if (!response.ok) throw new Error('Voice service unavailable');
        const list = await response.json();
        if (!Array.isArray(list) || !list.length) throw new Error('No neural voices');
        neuralVoices = list;
        neuralBackend = true;
        return true;
      } catch (error) {
        if (attempt === 0) await new Promise((resolve) => window.setTimeout(resolve, 1000));
      }
    }
    neuralVoices = [];
    neuralBackend = false;
    return false;
  })();

  const ok = await neuralLoading;
  neuralLoading = null;
  return ok;
}

async function probeNeural() {
  const ok = await loadNeuralVoices();
  refreshVoices();

  if (!ok && !synth) {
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
els.ttsText.addEventListener('input', () => {
  revokeDownload();
  updateVoiceHint();
});
els.voice.addEventListener('change', () => {
  manualVoicePick = els.voice.value;
  revokeDownload();
  updateVoiceHint();
});

els.lang.addEventListener('change', () => {
  manualVoicePick = null;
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