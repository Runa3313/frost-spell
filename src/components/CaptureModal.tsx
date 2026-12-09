import { useState } from 'react';
import { saveFile } from '../utils/host';
import { CloseIcon, DownloadIcon, RefreshIcon } from './Icons';

interface Props {
  kind: 'video' | 'image';
  url: string;
  blob: Blob;
  filename: string;
  note?: string;
  onClose: () => void;
  onRetry: () => void;
}

/** Preview of a recording or screenshot with a local download. */
export function CaptureModal({ kind, url, blob, filename, note, onClose, onRetry }: Props) {
  const [msg, setMsg] = useState('');
  const save = async () => {
    const r = await saveFile(blob, filename);
    setMsg(r === 'saved' ? 'Saved ✨' : r === 'declined' ? '' : 'Saving is not available here. Long-press or right-click the preview to save it.');
  };
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="capture glass fade-up" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Your magic moment">
        <div className="settings-head">
          <h3>{kind === 'video' ? 'Your magic, recorded ✨' : 'Magic moment captured ✨'}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <CloseIcon size={18} />
          </button>
        </div>
        <div className="capture-media">
          {kind === 'video' ? <video src={url} controls autoPlay loop playsInline /> : <img src={url} alt="Frost Spell screenshot" />}
        </div>
        {note && <p className="hint">{note}</p>}
        {msg && <p className="hint">{msg}</p>}
        <div className="row gap center">
          <button className="btn btn-primary" onClick={save}>
            <DownloadIcon size={18} /> Save {kind === 'video' ? 'video' : 'image'}
          </button>
          <button className="btn btn-ghost" onClick={onRetry}>
            <RefreshIcon size={18} /> {kind === 'video' ? 'Record again' : 'Back to magic'}
          </button>
        </div>
      </div>
    </div>
  );
}
