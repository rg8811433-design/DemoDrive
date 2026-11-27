import React, { useState, useRef } from 'react';
import { UploadCloud, AlertCircle, CheckCircle, File, Loader2 } from 'lucide-react';
import api from '../services/api';
import { formatBytes } from '../utils/formatters';

export default function FileUploader({ onUploadSuccess, remainingBytes = 10485760 }) {
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const inputRef = useRef(null);

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleChange = (e) => {
    e.preventDefault();
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  const processFile = async (file) => {
    setErrorMsg('');
    setSuccessMsg('');

    // Pre-check size against remaining bytes on the client
    if (file.size > remainingBytes) {
      setErrorMsg(
        `File "${file.name}" (${formatBytes(file.size)}) exceeds your remaining quota of ${formatBytes(
          remainingBytes
        )}. Upload rejected.`
      );
      return;
    }

    const formData = new FormData();
    formData.append('file', file);

    setUploading(true);
    setUploadProgress(10);

    try {
      const response = await api.post('/api/files/upload', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total) {
            const percentCompleted = Math.round((progressEvent.loaded * 90) / progressEvent.total);
            setUploadProgress(percentCompleted);
          }
        },
      });

      setUploadProgress(100);
      setSuccessMsg(`File "${file.name}" uploaded successfully to S3 vault!`);
      if (inputRef.current) inputRef.current.value = '';

      if (onUploadSuccess) {
        onUploadSuccess(response.data);
      }
    } catch (err) {
      console.error('Upload error:', err);
      const serverMsg =
        err.response?.data?.message ||
        err.response?.data?.error ||
        'Upload failed. The file may exceed quota or S3 is unreachable.';
      setErrorMsg(serverMsg);
    } finally {
      setUploading(false);
      setTimeout(() => setUploadProgress(0), 1500);
    }
  };

  return (
    <div className="w-full">
      {errorMsg && (
        <div className="mb-4 p-4 rounded-xl bg-red-950/80 border border-red-500/40 text-red-200 text-sm flex items-start gap-3 shadow-lg">
          <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
          <div className="flex-1">
            <span className="font-semibold block">Quota Exceeded / Upload Blocked</span>
            <span className="text-red-300 text-xs">{errorMsg}</span>
          </div>
        </div>
      )}

      {successMsg && (
        <div className="mb-4 p-4 rounded-xl bg-emerald-950/80 border border-emerald-500/40 text-emerald-200 text-sm flex items-start gap-3 shadow-lg">
          <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <div className="flex-1">
            <span className="font-semibold block">Upload Confirmed</span>
            <span className="text-emerald-300 text-xs">{successMsg}</span>
          </div>
        </div>
      )}

      <div
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        className={`relative border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all ${
          dragActive
            ? 'border-indigo-400 bg-indigo-950/30 scale-[1.01]'
            : 'border-slate-700 hover:border-slate-500 bg-slate-800/40 hover:bg-slate-800/70'
        } ${uploading ? 'pointer-events-none opacity-80' : ''}`}
      >
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          onChange={handleChange}
          disabled={uploading}
        />

        <div className="flex flex-col items-center justify-center gap-3">
          <div className="p-4 bg-indigo-600/10 border border-indigo-500/20 rounded-2xl text-indigo-400">
            {uploading ? (
              <Loader2 className="w-8 h-8 animate-spin text-indigo-400" />
            ) : (
              <UploadCloud className="w-8 h-8" />
            )}
          </div>

          <div>
            <p className="text-sm font-semibold text-white">
              {uploading ? 'Streaming to S3 Bucket...' : 'Click to browse or drag and drop your file here'}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Supports any document, media, or archive within your available quota ({formatBytes(remainingBytes)} free)
            </p>
          </div>

          {uploading && (
            <div className="w-full max-w-xs mt-2">
              <div className="w-full bg-slate-900 rounded-full h-2 overflow-hidden border border-slate-700">
                <div
                  className="bg-indigo-500 h-full rounded-full transition-all duration-300"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
              <span className="text-[11px] text-indigo-300 mt-1 block">Uploading {uploadProgress}%</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
