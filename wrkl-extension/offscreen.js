/* wrkl Capture Offscreen Tab Recorder (MV3)
 * Captures the active tab directly from Chrome's compositor via chrome.tabCapture streamId
 * (immune to Wayland/Linux getDisplayMedia black screens & target-site CSP/Permissions-Policy).
 * Uses rock-solid VP8 codec (+ Opus strictly when mic track is present).
 */
let mediaRecorder = null;
let audioRecorder = null;
let activeStreams = [];
let videoChunks = [];
let audioChunks = [];
let startedAt = 0;

// Dedicated cross-page mic recorder for AI Narrated Walkthroughs
let walkMicRecorder = null;
let walkMicStream = null;
let walkMicChunks = [];
let walkMicStartedAt = 0;

function cleanupWalkMic() {
  if (walkMicStream) {
    try { walkMicStream.getTracks().forEach((t) => t.stop()); } catch {}
    walkMicStream = null;
  }
  walkMicRecorder = null;
  walkMicChunks = [];
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onloadend = () => resolve(String(r.result || ''));
    r.onerror = () => reject(new Error('Failed to read recorded blob'));
    r.readAsDataURL(blob);
  });
}

function cleanupStreams() {
  for (const s of activeStreams) {
    try { s.getTracks().forEach((t) => t.stop()); } catch {}
  }
  activeStreams = [];
}

function pickVideoMime(hasAudio) {
  const candidates = hasAudio
    ? ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm']
    : ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm'];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c)) return c;
  }
  return '';
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return;

  (async () => {
    if (msg.type === 'OFFSCREEN_START_TAB_REC') {
      try {
        if (mediaRecorder && mediaRecorder.state !== 'inactive') {
          try { mediaRecorder.stop(); } catch {}
        }
        cleanupStreams();
        videoChunks = [];
        audioChunks = [];
        audioRecorder = null;

        const tabStream = await navigator.mediaDevices.getUserMedia({
          video: {
            mandatory: {
              chromeMediaSource: 'tab',
              chromeMediaSourceId: msg.streamId,
              maxWidth: 1920,
              maxHeight: 1080,
              maxFrameRate: 30,
            },
          },
          audio: false,
        });
        activeStreams.push(tabStream);
        const tracks = [...tabStream.getVideoTracks()];

        let micActive = false;
        let micStream = null;
        if (msg.captureMic !== false) {
          try {
            micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            activeStreams.push(micStream);
            tracks.push(...micStream.getAudioTracks());
            micActive = micStream.getAudioTracks().length > 0;
          } catch {}
        }

        const combined = new MediaStream(tracks);
        const mime = pickVideoMime(micActive);
        startedAt = Date.now();
        mediaRecorder = mime
          ? new MediaRecorder(combined, { mimeType: mime, videoBitsPerSecond: 1800000 })
          : new MediaRecorder(combined);
        mediaRecorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) videoChunks.push(ev.data);
        };

        if (micActive && msg.wantSeparateAudio && micStream) {
          try {
            const aMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
            audioRecorder = new MediaRecorder(micStream, { mimeType: aMime });
            audioRecorder.ondataavailable = (ev) => {
              if (ev.data && ev.data.size > 0) audioChunks.push(ev.data);
            };
            audioRecorder.start(500);
          } catch { audioRecorder = null; }
        }

        mediaRecorder.start(400);
        return sendResponse({ ok: true, micActive, mime: mime || 'video/webm' });
      } catch (err) {
        cleanupStreams();
        return sendResponse({ ok: false, error: err?.message || 'Tab capture failed' });
      }
    }

    if (msg.type === 'OFFSCREEN_STOP_TAB_REC') {
      if (!mediaRecorder || mediaRecorder.state === 'inactive') {
        cleanupStreams();
        return sendResponse({ ok: false, error: 'No active recording' });
      }
      try {
        const videoBlob = await new Promise((resolve) => {
          mediaRecorder.onstop = () => resolve(new Blob(videoChunks, { type: 'video/webm' }));
          mediaRecorder.stop();
        });
        let audioDataUrl = null;
        if (audioRecorder && audioRecorder.state !== 'inactive') {
          const aBlob = await new Promise((resolve) => {
            audioRecorder.onstop = () => resolve(new Blob(audioChunks, { type: 'audio/webm' }));
            audioRecorder.stop();
          });
          if (aBlob.size > 200) audioDataUrl = await blobToDataUrl(aBlob);
        }
        const durationMs = Math.max(500, Date.now() - startedAt);
        cleanupStreams();
        videoChunks = [];
        audioChunks = [];
        mediaRecorder = null;
        audioRecorder = null;
        if (!videoBlob.size) return sendResponse({ ok: false, error: 'Recorded video was empty' });
        const videoDataUrl = await blobToDataUrl(videoBlob);
        return sendResponse({ ok: true, videoDataUrl, audioDataUrl, durationMs, bytes: videoBlob.size });
      } catch (err) {
        cleanupStreams();
        return sendResponse({ ok: false, error: err?.message || 'Stop recording failed' });
      }
    }

    if (msg.type === 'OFFSCREEN_START_MIC_ONLY') {
      try {
        if (walkMicRecorder && walkMicRecorder.state !== 'inactive') {
          try { walkMicRecorder.stop(); } catch {}
        }
        cleanupWalkMic();
        walkMicStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const aMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
        walkMicChunks = [];
        walkMicStartedAt = Date.now();
        walkMicRecorder = new MediaRecorder(walkMicStream, { mimeType: aMime });
        walkMicRecorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) walkMicChunks.push(ev.data);
        };
        walkMicRecorder.start(500);
        return sendResponse({ ok: true, micActive: true, mime: aMime });
      } catch (err) {
        cleanupWalkMic();
        return sendResponse({ ok: false, micActive: false, error: err?.message || 'Mic permission denied' });
      }
    }

    if (msg.type === 'OFFSCREEN_STOP_MIC_ONLY') {
      if (!walkMicRecorder || walkMicRecorder.state === 'inactive') {
        cleanupWalkMic();
        return sendResponse({ ok: true, audioDataUrl: null, durationMs: 0, bytes: 0 });
      }
      try {
        const aBlob = await new Promise((resolve) => {
          walkMicRecorder.onstop = () => resolve(new Blob(walkMicChunks, { type: 'audio/webm' }));
          walkMicRecorder.stop();
        });
        const durationMs = Math.max(0, Date.now() - walkMicStartedAt);
        cleanupWalkMic();
        if (aBlob.size < 200) return sendResponse({ ok: true, audioDataUrl: null, durationMs, bytes: aBlob.size });
        const audioDataUrl = await blobToDataUrl(aBlob);
        return sendResponse({ ok: true, audioDataUrl, durationMs, bytes: aBlob.size });
      } catch (err) {
        cleanupWalkMic();
        return sendResponse({ ok: false, error: err?.message || 'Failed to finalize mic audio' });
      }
    }
  })();

  return true;
});
