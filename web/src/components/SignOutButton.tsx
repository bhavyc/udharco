"use client";

import React, { useState } from "react";
import { LogOut } from "lucide-react";

export default function SignOutButton() {
  const [loading, setLoading] = useState(false);

  const handleSignOut = async () => {
    setLoading(true);
    try {
      await fetch("/api/v1/auth/logout", { method: "POST" });
    } catch {
      // Redirect to /login even if request fails so user exits workspace cleanly
    } finally {
      window.location.href = "/login";
    }
  };

  return (
    <button
      type="button"
      onClick={handleSignOut}
      disabled={loading}
      className="px-2.5 sm:px-3 py-1.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-700 shadow-2xs hover:shadow-xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
      title="Sign Out"
    >
      <LogOut className="w-3.5 h-3.5 text-red-600" />
      <span className="hidden sm:inline">{loading ? "Signing out..." : "Sign Out"}</span>
    </button>
  );
}
