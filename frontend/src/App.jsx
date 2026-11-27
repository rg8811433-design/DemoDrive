import React, { useState, useEffect } from 'react';
import { useAuth } from './context/AuthContext';
import AuthModal from './components/AuthModal';
import QuotaBar from './components/QuotaBar';
import FileUploader from './components/FileUploader';
import FileList from './components/FileList';
import api from './services/api';
import { HardDrive, LogOut, RefreshCw, Cloud, Server, ShieldCheck, Database } from 'lucide-react';

export default function App() {
  const { user, token, logout, refreshUser, loading } = useAuth();
  const [files, setFiles] = useState([]);
  const [fetchingFiles, setFetchingFiles] = useState(false);

  const fetchFiles = async () => {
    if (!token) return;
    setFetchingFiles(true);
    try {
      const response = await api.get('/api/files');
      setFiles(response.data);
    } catch (err) {
      console.error('Failed to fetch files', err);
    } finally {
      setFetchingFiles(false);
    }
  };

  useEffect(() => {
    if (token) {
      fetchFiles();
    }
  }, [token]);

  const handleUploadSuccess = (uploadData) => {
    // Refresh user profile so quota stats update immediately
    refreshUser();
    fetchFiles();
  };

  const handleDeleteSuccess = (deletedFileId) => {
    setFiles((prev) => prev.filter((f) => f.id !== deletedFileId));
    // Refresh user profile so quota is immediately reclaimed on the progress bar
    refreshUser();
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-indigo-400">
        <div className="flex flex-col items-center gap-3">
          <HardDrive className="w-10 h-10 animate-bounce" />
          <p className="text-sm font-medium text-slate-300">Loading DemoDrive Vault...</p>
        </div>
      </div>
    );
  }

  if (!token || !user) {
    return <AuthModal />;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Navigation */}
      <header className="border-b border-slate-800 bg-slate-900/60 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-600 rounded-xl text-white shadow-lg shadow-indigo-600/30">
              <HardDrive className="w-6 h-6" />
            </div>
            <div>
              <span className="font-bold text-lg text-white tracking-tight flex items-center gap-2">
                DemoDrive <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">10 MB Cloud Vault</span>
              </span>
              <p className="text-xs text-slate-400 hidden sm:block">AWS EC2 • EBS Persistent DB • S3 Versioned Vault</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right hidden sm:block">
              <span className="text-xs text-slate-400 block">Signed in as</span>
              <span className="text-xs font-semibold text-slate-200">{user.email}</span>
            </div>

            <button
              onClick={logout}
              title="Sign Out"
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Architecture Badges */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 flex items-center gap-2.5">
            <Cloud className="w-4 h-4 text-sky-400 shrink-0" />
            <div>
              <span className="text-slate-400 block text-[10px]">Object Store</span>
              <span className="font-semibold text-white">Amazon S3 Private</span>
            </div>
          </div>

          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 flex items-center gap-2.5">
            <Database className="w-4 h-4 text-indigo-400 shrink-0" />
            <div>
              <span className="text-slate-400 block text-[10px]">Block Storage</span>
              <span className="font-semibold text-white">EBS (/mnt/ebs-db)</span>
            </div>
          </div>

          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 flex items-center gap-2.5">
            <Server className="w-4 h-4 text-emerald-400 shrink-0" />
            <div>
              <span className="text-slate-400 block text-[10px]">Compute & Proxy</span>
              <span className="font-semibold text-white">EC2 & Nginx</span>
            </div>
          </div>

          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-purple-400 shrink-0" />
            <div>
              <span className="text-slate-400 block text-[10px]">Security</span>
              <span className="font-semibold text-white">IAM Role (STS)</span>
            </div>
          </div>
        </div>

        {/* Dynamic Storage Quota Bar */}
        <QuotaBar
          usedBytes={user.usedBytes}
          quotaLimitBytes={user.quotaLimitBytes || 10485760}
        />

        {/* Drag and Drop File Upload Component */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-white uppercase tracking-wider">Upload to Vault</h3>
            <span className="text-xs text-indigo-400 font-medium">Automatic Quota Gate</span>
          </div>
          <FileUploader
            onUploadSuccess={handleUploadSuccess}
            remainingBytes={user.remainingBytes}
          />
        </section>

        {/* Uploaded File Records List */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-white uppercase tracking-wider">Vault Files</h3>
            <button
              onClick={() => { refreshUser(); fetchFiles(); }}
              disabled={fetchingFiles}
              className="text-xs text-slate-400 hover:text-indigo-300 flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${fetchingFiles ? 'animate-spin' : ''}`} />
              <span>Refresh Vault</span>
            </button>
          </div>
          <FileList
            files={files}
            onDeleteSuccess={handleDeleteSuccess}
          />
        </section>
      </main>
    </div>
  );
}
