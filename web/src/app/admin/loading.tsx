import React from "react";

export default function AdminLoading() {
  return (
    <div className="min-h-screen bg-transparent flex flex-col items-center justify-center p-4 sm:p-6 text-center relative overflow-hidden font-sans">
      <div className="glass-3d-card p-6 sm:p-8 rounded-2xl sm:rounded-3xl shadow-2xl ring-1 ring-white/80 flex flex-col items-center max-w-sm w-full">
        <div className="h-14 w-14 rounded-2xl bg-gradient-to-tr from-slate-900 via-indigo-900 to-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-500/25 font-black text-white text-2xl animate-pulse mb-4 ring-1 ring-white/40">
          UD
        </div>
        <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
          <span>Loading Operations Desk</span>
          <span className="inline-block w-2 h-2 rounded-full bg-indigo-500 animate-ping" />
        </div>
        <p className="text-xs text-slate-500 mt-1.5">
          Authenticating administrator session...
        </p>
      </div>
    </div>
  );
}
