import { MicIcon } from './Icons';

interface Props {
  supported: boolean;
  recording: boolean;
  elapsed: number;
  includeAudio: boolean;
  micAvailable: boolean;
  onToggleAudio: (v: boolean) => void;
  onStart: () => void;
  onStop: () => void;
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** REC button with live timer and an explicit "include microphone audio" switch. */
export function RecordingControls({ supported, recording, elapsed, includeAudio, micAvailable, onToggleAudio, onStart, onStop }: Props) {
  if (!supported) {
    return <div className="rec glass disabled" title="MediaRecorder is not supported in this browser">REC unavailable</div>;
  }
  return (
    <div className="rec-wrap">
      {micAvailable && !recording && (
        <label className="audio-toggle glass" title="Include your microphone audio in the recording">
          <input type="checkbox" checked={includeAudio} onChange={(e) => onToggleAudio(e.target.checked)} />
          <MicIcon size={15} />
          <span>{includeAudio ? 'Mic audio on' : 'No audio'}</span>
        </label>
      )}
      {recording ? (
        <button className="rec glass recording" onClick={onStop} aria-label="Stop recording">
          <span className="rec-dot" /> {fmt(elapsed)} <span className="rec-stop" />
          {includeAudio && micAvailable && <span className="rec-mic" title="Microphone audio is being recorded"><MicIcon size={14} /></span>}
        </button>
      ) : (
        <button className="rec glass" onClick={onStart} aria-label="Start recording">
          <span className="rec-dot idle" /> REC
          <svg width="22" height="18" viewBox="0 0 22 18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <rect x="1.5" y="3" width="13" height="12" rx="3" />
            <path d="M14.5 7.5l5-3v9l-5-3" strokeLinejoin="round" />
          </svg>
        </button>
      )}
    </div>
  );
}
