import React, { useState } from 'react';
import { Download, Trash2, FileText, ExternalLink, Loader2, HardDrive } from 'lucide-react';
import { formatBytes, formatDate } from '../utils/formatters';
import api from '../services/api';

export default function FileList({ files, onDeleteSuccess }) {
  const [downloadingId, setDownloadingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [statusMsg, setStatusMsg] = useState('');

  const handleDownload = async (file) => {
    setDownloadingId(file.id);
    setStatusMsg('');
    try {
      const response = await api.get(`/api/files/${file.id}/download`);
      const { presignedUrl } = response.data;

      // Trigger download using the pre-signed URL (browser will stream directly from S3)
      const link = document.createElement('a');
      link.href = presignedUrl;
      link.setAttribute('download', file.fileName);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      console.error('Download error:', err);
      setStatusMsg(`Failed to generate download URL for ${file.fileName}`);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDelete = async (file) => {
    if (!window.confirm(`Are you sure you want to delete "${file.fileName}"? This will reclaim ${formatBytes(file.sizeBytes)} of your 10 MB quota.`)) {
      return;
    }

    setDeletingId(file.id);
    setStatusMsg('');
    try {
      await api.delete(`/api/files/${file.id}`);
      if (onDeleteSuccess) {
        onDeleteSuccess(file.id);
      }
    } catch (err) {
      console.error('Delete error:', err);
      setStatusMsg(`Failed to delete ${file.fileName}. Please try again.`);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl shadow-xl overflow-hidden backdrop-blur-sm">
      <div className="p-5 border-b border-slate-700/80 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <FileText className="w-5 h-5 text-indigo-400" />
          <h3 className="font-semibold text-white text-base">Stored Vault Files ({files.length})</h3>
        </div>
        <span className="text-xs text-slate-400">Direct S3 Pre-signed URL Downloads (60s TTL)</span>
      </div>

      {statusMsg && (
        <div className="p-3 bg-red-950/70 border-b border-red-500/30 text-red-300 text-xs text-center">
          {statusMsg}
        </div>
      )}

      {files.length === 0 ? (
        <div className="p-12 text-center text-slate-400">
          <HardDrive className="w-12 h-12 mx-auto mb-3 opacity-30 text-slate-500" />
          <p className="text-sm font-medium text-slate-300">Your cloud storage vault is empty</p>
          <p className="text-xs text-slate-500 mt-1">Upload your first file above to use your 10 MB quota</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-300">
            <thead className="bg-slate-900/80 text-xs uppercase tracking-wider text-slate-400 border-b border-slate-700/80">
              <tr>
                <th className="py-3.5 px-5 font-semibold">File Name</th>
                <th className="py-3.5 px-4 font-semibold">Size</th>
                <th className="py-3.5 px-4 font-semibold hidden md:table-cell">MIME Type</th>
                <th className="py-3.5 px-4 font-semibold hidden sm:table-cell">Uploaded At</th>
                <th className="py-3.5 px-5 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/60">
              {files.map((file) => (
                <tr key={file.id} className="hover:bg-slate-700/30 transition-colors">
                  <td className="py-3.5 px-5 font-medium text-white flex items-center gap-2.5">
                    <FileText className="w-4 h-4 text-indigo-400 shrink-0" />
                    <span className="truncate max-w-[200px] sm:max-w-xs" title={file.fileName}>
                      {file.fileName}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-slate-300 font-mono text-xs whitespace-nowrap">
                    {formatBytes(file.sizeBytes)}
                  </td>
                  <td className="py-3.5 px-4 text-slate-400 text-xs hidden md:table-cell truncate max-w-[150px]">
                    {file.contentType}
                  </td>
                  <td className="py-3.5 px-4 text-slate-400 text-xs hidden sm:table-cell whitespace-nowrap">
                    {formatDate(file.uploadedAt)}
                  </td>
                  <td className="py-3.5 px-5 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => handleDownload(file)}
                        disabled={downloadingId === file.id}
                        title="Download via S3 Pre-signed URL"
                        className="p-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/40 border border-indigo-500/30 text-indigo-300 transition-colors disabled:opacity-50"
                      >
                        {downloadingId === file.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Download className="w-4 h-4" />
                        )}
                      </button>

                      <button
                        onClick={() => handleDelete(file)}
                        disabled={deletingId === file.id}
                        title="Delete file & reclaim quota"
                        className="p-1.5 rounded-lg bg-red-600/20 hover:bg-red-600/40 border border-red-500/30 text-red-300 transition-colors disabled:opacity-50"
                      >
                        {deletingId === file.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Trash2 className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
