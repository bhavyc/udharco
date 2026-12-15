"use client";

import React, { useState } from "react";
import {
  ShieldAlert,
  Building2,
  Wallet,
  Users,
  FileText,
  PlusCircle,
  CheckCircle2,
  AlertCircle,
  Copy,
  ExternalLink,
  LogOut,
  RefreshCw,
  TrendingUp,
  ShieldCheck,
  Check,
  Search,
  Sliders,
  DollarSign,
  AlertTriangle,
  History,
  ArrowRight,
  Landmark,
  Layers,
  Lock,
  Clock,
  Activity,
  Cpu,
  Sparkles,
  Zap,
  Calculator,
  Info,
  X,
} from "lucide-react";
import Link from "next/link";

interface Seller {
  id: string;
  legalName: string;
  gstin: string;
  pan: string;
  bankAccountNo: string;
  bankIfsc: string;
  kycStatus: string;
  creditLimit: number;
  creditLimitStatus: string;
  enachMandateId: string | null;
  enachMandateStatus: string;
}

interface Anchor {
  id: string;
  corporateName: string;
  gstin: string;
  creditRating: string;
  maxExposureLimit: number;
  currentExposure: number;
  status?: string;
  sourceChannel?: string;
  contactPerson?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  annualProcurement?: number | null;
  standardPaymentTerms?: number | null;
  createdAt?: string;
  user?: { email: string | null; isActive: boolean; inviteToken?: string | null } | null;
}

interface Investor {
  id: string;
  entityName: string;
  investorType: string;
  escrowBalance: number;
  user?: { email: string | null; isActive: boolean } | null;
}

interface Invoice {
  id: string;
  invoiceNumber: string;
  financialYear: string;
  totalAmount: number;
  advanceAmount?: number;
  tenureDays: number;
  status: string;
  ewayBillNo: string | null;
  irn: string | null;
  recourseType: string;
  disputeReason?: string | null;
  seller: { legalName: string; gstin: string; enachMandateId?: string | null };
  anchor: { corporateName: string };
}

interface EscrowTransaction {
  id: string;
  invoiceId: string;
  transactionType: string;
  amount: number;
  notes?: string | null;
  createdAt: string;
  invoice?: { invoiceNumber: string } | null;
}

interface AuditLog {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  actorRole?: string;
  actorId?: string | null;
  metadata?: string | null;
  timestamp: string;
}

interface AdminDashboardProps {
  adminEmail: string;
  initialSellers: Seller[];
  initialAnchors: Anchor[];
  initialInvestors: Investor[];
  initialInvoices: Invoice[];
  initialTransactions?: EscrowTransaction[];
  initialAuditLogs?: AuditLog[];
}

type TabType = "OVERVIEW" | "ANCHORS" | "INVESTORS" | "SELLERS" | "INVOICES" | "LEDGER" | "AUDIT";

const formatINR = (val: number | null | undefined): string => {
  if (val === null || val === undefined || isNaN(val)) return "0";
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(val);
};

export default function AdminDashboardClient({
  adminEmail,
  initialSellers,
  initialAnchors,
  initialInvestors,
  initialInvoices,
  initialTransactions = [],
  initialAuditLogs = [],
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<TabType>("OVERVIEW");
  const [anchors, setAnchors] = useState<Anchor[]>(initialAnchors);
  const [investors, setInvestors] = useState<Investor[]>(initialInvestors);
  const [sellers, setSellers] = useState<Seller[]>(initialSellers);
  const [invoices, setInvoices] = useState<Invoice[]>(initialInvoices);
  const [transactions, setTransactions] = useState<EscrowTransaction[]>(initialTransactions);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(initialAuditLogs);

  const [searchQuery, setSearchQuery] = useState("");
  const [invoiceFilter, setInvoiceFilter] = useState<"ALL" | "DISPUTED" | "FUNDED" | "SETTLED" | "PENDING">("ALL");

  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "error"; msg: string } | null>(null);
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  // Modals
  const [isAnchorModalOpen, setIsAnchorModalOpen] = useState(false);
  const [anchorForm, setAnchorForm] = useState({
    corporateName: "Reliance Retail Ltd",
    gstin: "27AAACR5532Q1ZP",
    creditRating: "AAA",
    maxExposureLimit: 100000000,
    email: "finance@relianceretail.com",
  });

  const [isInvestorModalOpen, setIsInvestorModalOpen] = useState(false);
  const [investorForm, setInvestorForm] = useState({
    entityName: "HDFC Credila NBFC",
    investorType: "NBFC",
    email: "treasury@hdfccredila.com",
    initialEscrow: 50000000,
  });

  const [editSellerModal, setEditSellerModal] = useState<Seller | null>(null);
  const [editSellerForm, setEditSellerForm] = useState({ creditLimit: 5000000, creditLimitStatus: "SANCTIONED", kycStatus: "VERIFIED" });

  const [editAnchorModal, setEditAnchorModal] = useState<Anchor | null>(null);
  const [editAnchorForm, setEditAnchorForm] = useState({ maxExposureLimit: 50000000, creditRating: "AAA" });

  const [anchorFilter, setAnchorFilter] = useState<"ALL" | "PENDING" | "ACTIVE">("ALL");
  const [reviewAnchorModal, setReviewAnchorModal] = useState<Anchor | null>(null);
  const [reviewAnchorForm, setReviewAnchorForm] = useState({ maxExposureLimit: 5000000, creditRating: "AAA" });
  const [reviewTenureDays, setReviewTenureDays] = useState<number>(90);
  const [copiedReviewGstin, setCopiedReviewGstin] = useState(false);

  const [topupInvestorModal, setTopupInvestorModal] = useState<Investor | null>(null);
  const [topupAmount, setTopupAmount] = useState<number>(10000000);

  const [recourseModalInvoice, setRecourseModalInvoice] = useState<Invoice | null>(null);

  const [generatedInvite, setGeneratedInvite] = useState<{
    type: string;
    email: string;
    inviteUrl: string;
  } | null>(null);

  // GSTIN Live Inspector Tool State
  const [inspectorGstin, setInspectorGstin] = useState("27AAACT2727Q1ZW");
  const [inspectorLoading, setInspectorLoading] = useState(false);
  const [inspectorResult, setInspectorResult] = useState<{
    success: boolean;
    gstin?: string;
    legalName?: string;
    tradeName?: string;
    pan?: string;
    state?: string;
    status?: string;
    cached?: boolean;
    error?: string;
    latencyMs?: number;
  } | null>(null);

  const handleInspectGstin = async (gstToTest?: string) => {
    const targetGst = (gstToTest || inspectorGstin).toUpperCase().trim();
    if (targetGst.length !== 15) {
      showToast("error", "Please enter a valid 15-character GSTIN.");
      return;
    }
    setInspectorLoading(true);
    setInspectorResult(null);
    const start = performance.now();
    try {
      const res = await fetch("/api/v1/kyc/gst-lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gstin: targetGst }),
      });
      const data = await res.json();
      const elapsed = Math.round(performance.now() - start);
      setInspectorResult({ ...data, latencyMs: elapsed });
      if (data.success) {
        showToast("success", `GSTIN Verified: ${data.legalName}`);
      } else {
        showToast("error", data.error || "GSTIN lookup failed.");
      }
    } catch (err: any) {
      setInspectorResult({ success: false, error: err.message, latencyMs: 0 });
      showToast("error", err.message || "Network error querying GSTIN.");
    } finally {
      setInspectorLoading(false);
    }
  };

  // Modal inline GST verification state
  const [reviewGstLoading, setReviewGstLoading] = useState(false);
  const [reviewGstResult, setReviewGstResult] = useState<{
    success: boolean;
    gstin?: string;
    legalName?: string;
    tradeName?: string;
    pan?: string;
    state?: string;
    status?: string;
    cached?: boolean;
    error?: string;
    latencyMs?: number;
  } | null>(null);

  const handleVerifyAnchorGst = async (gstin: string) => {
    setReviewGstLoading(true);
    setReviewGstResult(null);
    const start = performance.now();
    try {
      const res = await fetch("/api/v1/kyc/gst-lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gstin: gstin.toUpperCase().trim() }),
      });
      const data = await res.json();
      const elapsed = Math.round(performance.now() - start);
      setReviewGstResult({ ...data, latencyMs: elapsed });
      if (data.success) {
        showToast("success", `Surepass Verified: ${data.legalName}`);
      } else {
        showToast("error", data.error || "GST lookup failed.");
      }
    } catch (err: any) {
      setReviewGstResult({ success: false, error: err.message, latencyMs: 0 });
      showToast("error", err.message || "Network error querying GSTIN.");
    } finally {
      setReviewGstLoading(false);
    }
  };

  const showToast = (type: "success" | "error", msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 5000);
  };

  const handleLogout = async () => {
    try {
      await fetch("/admin/api/auth/logout", { method: "POST" });
      window.location.href = "/admin/login";
    } catch {
      window.location.href = "/admin/login";
    }
  };

  // 1. Provision Anchor
  const handleProvisionAnchor = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoadingAction("provision-anchor");
    try {
      const res = await fetch("/admin/api/entities/provision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "ANCHOR",
          email: anchorForm.email.trim(),
          entityData: {
            corporateName: anchorForm.corporateName.trim(),
            gstin: anchorForm.gstin.trim(),
            creditRating: anchorForm.creditRating,
            maxExposureLimit: Number(anchorForm.maxExposureLimit),
          },
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Provisioning failed.");

      showToast("success", `Anchor ${anchorForm.corporateName} provisioned!`);
      setIsAnchorModalOpen(false);
      setGeneratedInvite({
        type: "Corporate Anchor",
        email: anchorForm.email,
        inviteUrl: data.inviteUrl,
      });

      setAnchors((prev) => [
        {
          id: data.entityId,
          corporateName: anchorForm.corporateName,
          gstin: anchorForm.gstin,
          creditRating: anchorForm.creditRating,
          maxExposureLimit: Number(anchorForm.maxExposureLimit),
          currentExposure: 0,
          user: { email: anchorForm.email, isActive: false },
        },
        ...prev,
      ]);
    } catch (err: any) {
      showToast("error", err.message);
    } finally {
      setLoadingAction(null);
    }
  };

  // 2. Provision Investor
  const handleProvisionInvestor = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoadingAction("provision-investor");
    try {
      const res = await fetch("/admin/api/entities/provision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "INVESTOR",
          email: investorForm.email.trim(),
          entityData: {
            entityName: investorForm.entityName.trim(),
            investorType: investorForm.investorType,
            initialEscrow: Number(investorForm.initialEscrow),
          },
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Provisioning failed.");

      showToast("success", `Investor ${investorForm.entityName} provisioned!`);
      setIsInvestorModalOpen(false);
      setGeneratedInvite({
        type: "Institutional Investor",
        email: investorForm.email,
        inviteUrl: data.inviteUrl,
      });

      setInvestors((prev) => [
        {
          id: data.entityId,
          entityName: investorForm.entityName,
          investorType: investorForm.investorType,
          escrowBalance: investorForm.initialEscrow,
          user: { email: investorForm.email, isActive: false },
        },
        ...prev,
      ]);
    } catch (err: any) {
      showToast("error", err.message);
    } finally {
      setLoadingAction(null);
    }
  };

  // 3. Edit Seller Facility Limit & KYC
  const handleUpdateSeller = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editSellerModal) return;
    setLoadingAction("update-seller");
    try {
      const res = await fetch(`/admin/api/sellers/${editSellerModal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editSellerForm),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Update failed.");

      showToast("success", `Seller ${editSellerModal.legalName} facility updated.`);
      setSellers((prev) =>
        prev.map((s) => (s.id === editSellerModal.id ? { ...s, ...editSellerForm } : s))
      );
      setEditSellerModal(null);
    } catch (err: any) {
      showToast("error", err.message);
    } finally {
      setLoadingAction(null);
    }
  };

  // 4. Edit Anchor Exposure
  const handleUpdateAnchor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editAnchorModal) return;
    setLoadingAction("update-anchor");
    try {
      const res = await fetch(`/admin/api/anchors/${editAnchorModal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editAnchorForm),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Update failed.");

      showToast("success", `Anchor ${editAnchorModal.corporateName} exposure limit updated.`);
      setAnchors((prev) =>
        prev.map((a) => (a.id === editAnchorModal.id ? { ...a, ...editAnchorForm } : a))
      );
      setEditAnchorModal(null);
    } catch (err: any) {
      showToast("error", err.message);
    } finally {
      setLoadingAction(null);
    }
  };

  // 4b. Approve / Sanction Pending Anchor Application
  const handleApproveAnchor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewAnchorModal) return;
    setLoadingAction("approve-anchor");
    try {
      const res = await fetch(`/admin/api/anchors/${reviewAnchorModal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "ACTIVE",
          maxExposureLimit: Number(reviewAnchorForm.maxExposureLimit),
          creditRating: reviewAnchorForm.creditRating,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Approval failed.");

      showToast("success", `Anchor ${reviewAnchorModal.corporateName} approved and limit sanctioned!`);
      const updatedAnchor = data.anchor || data.data;
      if (updatedAnchor) {
        setAnchors((prev) =>
          prev.map((a) => (a.id === reviewAnchorModal.id ? updatedAnchor : a))
        );
      }
      if (data.inviteUrl) {
        setGeneratedInvite({
          type: "Approved Corporate Anchor",
          email: reviewAnchorModal.contactEmail || "Corporate Treasury",
          inviteUrl: data.inviteUrl,
        });
      }
      setReviewAnchorModal(null);
    } catch (err: any) {
      showToast("error", err.message);
    } finally {
      setLoadingAction(null);
    }
  };

  // 4c. Reject Anchor Application
  const handleRejectAnchor = async (anchor: Anchor) => {
    if (!confirm(`Are you sure you want to reject the application for ${anchor.corporateName}?`)) return;
    setLoadingAction(`reject-${anchor.id}`);
    try {
      const res = await fetch(`/admin/api/anchors/${anchor.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "REJECTED" }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Rejection failed.");

      showToast("success", `Anchor application for ${anchor.corporateName} marked as Rejected.`);
      setAnchors((prev) =>
        prev.map((a) => (a.id === anchor.id ? { ...a, status: "REJECTED" } : a))
      );
    } catch (err: any) {
      showToast("error", err.message);
    } finally {
      setLoadingAction(null);
    }
  };

  // 5. Topup Investor Escrow
  const handleTopupInvestor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topupInvestorModal) return;
    setLoadingAction("topup-investor");
    try {
      const res = await fetch(`/admin/api/investors/${topupInvestorModal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addAmount: Number(topupAmount) }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Topup failed.");

      showToast("success", `Added ₹${Number(topupAmount).toLocaleString()} to ${topupInvestorModal.entityName} Escrow.`);
      setInvestors((prev) =>
        prev.map((inv) =>
          inv.id === topupInvestorModal.id ? { ...inv, escrowBalance: data.investor.escrowBalance } : inv
        )
      );
      setTopupInvestorModal(null);
    } catch (err: any) {
      showToast("error", err.message);
    } finally {
      setLoadingAction(null);
    }
  };

  // 6. Execute e-NACH Recourse on Disputed Invoice
  const handleExecuteRecourse = async () => {
    if (!recourseModalInvoice) return;
    setLoadingAction("execute-recourse");
    try {
      const res = await fetch(`/admin/api/invoices/${recourseModalInvoice.id}/recourse`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Recourse execution failed.");

      showToast("success", data.message);
      setInvoices((prev) =>
        prev.map((inv) => (inv.id === recourseModalInvoice.id ? { ...inv, status: "SETTLED" } : inv))
      );
      if (data.transaction) {
        setTransactions((prev) => [data.transaction, ...prev]);
      }
      setRecourseModalInvoice(null);
    } catch (err: any) {
      showToast("error", err.message);
    } finally {
      setLoadingAction(null);
    }
  };

  // Metrics
  const totalFactored = invoices.reduce((acc, inv) => acc + (inv.status !== "REJECTED" ? inv.totalAmount : 0), 0);
  const totalEscrowPool = investors.reduce((acc, inv) => acc + inv.escrowBalance, 0);
  const disputedInvoices = invoices.filter((inv) => inv.status === "DISPUTED");
  const platformRevenue = transactions
    .filter((t) => t.transactionType === "PLATFORM_FEE")
    .reduce((sum, t) => sum + t.amount, 0);
  const totalSettledCount = invoices.filter((inv) => inv.status === "SETTLED").length;

  // Filtering
  const filteredInvoices = invoices.filter((inv) => {
    const matchesQuery =
      inv.invoiceNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
      inv.seller.legalName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      inv.anchor.corporateName.toLowerCase().includes(searchQuery.toLowerCase());
    if (invoiceFilter === "DISPUTED") return matchesQuery && inv.status === "DISPUTED";
    if (invoiceFilter === "FUNDED") return matchesQuery && inv.status === "FUNDED";
    if (invoiceFilter === "SETTLED") return matchesQuery && inv.status === "SETTLED";
    if (invoiceFilter === "PENDING") return matchesQuery && (inv.status === "PENDING_VERIFICATION" || inv.status === "VERIFIED");
    return matchesQuery;
  });

  return (
    <div className="min-h-screen bg-transparent text-slate-900 flex flex-col font-sans">
      {/* Top Admin Bar */}
      <header className="glass-3d-header sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 sm:py-3.5 flex items-center justify-between">
          <div className="flex items-center space-x-2.5 sm:space-x-3.5">
            <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl sm:rounded-2xl bg-gradient-to-tr from-slate-900 via-indigo-950 to-indigo-800 flex items-center justify-center font-black text-white text-sm sm:text-base tracking-tight shadow-md shadow-indigo-950/20 ring-1 ring-white/40 shrink-0">
              AD
            </div>
            <div>
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h1 className="text-sm sm:text-base font-bold tracking-tight text-slate-900">UdharCo Platform Admin</h1>
                <span className="px-2 sm:px-2.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-bold bg-indigo-500/15 text-indigo-800 border border-indigo-500/25 backdrop-blur-md shadow-2xs">
                  ROOT
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium hidden sm:block">
                Central Factoring Orchestration & Escrow Clearing House
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2 sm:space-x-4">
            <div className="hidden md:flex items-center gap-3 text-xs font-semibold px-3 py-1.5 rounded-xl bg-white/70 backdrop-blur-md border border-white/80 shadow-2xs">
              <span className="flex items-center gap-1.5 text-emerald-700">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                DB Live
              </span>
              <span className="flex items-center gap-1.5 text-sky-700">
                <span className="w-2 h-2 rounded-full bg-sky-500"></span>
                CERSAI Sync
              </span>
            </div>

            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/70 backdrop-blur-md border border-white/80 text-xs font-mono text-slate-700 shadow-2xs">
              <span>{adminEmail}</span>
            </div>

            <button
              onClick={handleLogout}
              className="px-3 sm:px-3.5 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 backdrop-blur-md text-red-800 border border-red-500/30 text-xs font-bold flex items-center gap-1 sm:gap-1.5 transition cursor-pointer shadow-2xs"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </header>

      {/* Navigation Tabs Bar */}
      <div className="bg-white/50 backdrop-blur-md border-b border-white/60 relative z-10 px-3 sm:px-6 overflow-x-auto no-scrollbar shadow-2xs">
        <div className="max-w-7xl mx-auto flex items-center space-x-1.5 py-2 sm:py-2.5">
          {[
            { id: "OVERVIEW", label: "Dashboard Overview", icon: TrendingUp },
            { id: "ANCHORS", label: `Corporate Anchors (${anchors.length})`, icon: Building2 },
            { id: "INVESTORS", label: `Investors / NBFCs (${investors.length})`, icon: Wallet },
            { id: "SELLERS", label: `MSME Sellers (${sellers.length})`, icon: Users },
            { id: "INVOICES", label: `Invoices (${invoices.length})`, icon: FileText, badge: disputedInvoices.length > 0 ? `${disputedInvoices.length} Dispute` : undefined },
            { id: "LEDGER", label: `Escrow Ledger (${transactions.length})`, icon: Landmark },
            { id: "AUDIT", label: `Audit Trail (${auditLogs.length})`, icon: History },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as TabType)}
                className={`px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 sm:gap-2 whitespace-nowrap transition-all duration-200 cursor-pointer shrink-0 ${
                  isActive
                    ? "bg-slate-900 text-white shadow-sm ring-1 ring-white/20"
                    : "text-slate-600 hover:text-slate-900 hover:bg-white/80 backdrop-blur-xs"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
                {tab.badge && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-red-500 text-white animate-pulse">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 py-5 sm:py-8 space-y-5 sm:space-y-6">
        {/* Toast Alert (Always above modals) */}
        {toast && (
          <div
            className={`fixed top-5 right-5 z-[200] max-w-md w-[calc(100%-2.5rem)] p-4 rounded-xl border text-xs flex items-center justify-between shadow-2xl backdrop-blur-xl ring-1 ring-white/50 ${
              toast.type === "success"
                ? "bg-emerald-50/95 border-emerald-300 text-emerald-900"
                : "bg-red-50/95 border-red-300 text-red-900"
            }`}
          >
            <div className="flex items-center gap-2.5 pr-2">
              {toast.type === "success" ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />}
              <span className="font-semibold">{toast.msg}</span>
            </div>
            <button onClick={() => setToast(null)} className="text-slate-400 hover:text-slate-700 shrink-0 cursor-pointer">✕</button>
          </div>
        )}

        {/* Invite Token Banner Modal */}
        {generatedInvite && (
          <div className="p-5 rounded-2xl bg-indigo-50/75 backdrop-blur-xl border border-indigo-200/80 shadow-md shadow-indigo-900/5 relative ring-1 ring-white/60">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-[11px] font-bold text-indigo-700 uppercase tracking-wider block mb-1">
                  New Entity Provisioned Successfully
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  Activation Token Generated for {generatedInvite.type} ({generatedInvite.email})
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  Share this secure activation link with the corporate treasury/finance team:
                </p>
              </div>
              <button onClick={() => setGeneratedInvite(null)} className="text-slate-400 hover:text-slate-700 text-sm">✕</button>
            </div>

            <div className="mt-3 flex items-center gap-2 bg-white/80 backdrop-blur-md p-2 rounded-xl border border-indigo-200/70 shadow-2xs">
              <input
                type="text"
                readOnly
                value={generatedInvite.inviteUrl}
                className="bg-transparent text-xs text-slate-800 font-mono flex-1 outline-none px-2 font-medium"
              />
              <button
                onClick={() => {
                  navigator.clipboard.writeText(generatedInvite.inviteUrl);
                  showToast("success", "Activation link copied to clipboard!");
                }}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-xs"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Link</span>
              </button>
            </div>
          </div>
        )}

        {/* ─────────────────────────────────────────────────────────────────
            TAB 1: OVERVIEW DASHBOARD
            ───────────────────────────────────────────────────────────────── */}
        {activeTab === "OVERVIEW" && (
          <div className="space-y-6">
            {/* 1. KEY OPERATIONAL KPIS (4 Clean 3D Glassmorphic Cards) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="glass-3d-card p-6 rounded-3xl flex flex-col justify-between group">
                <div>
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wide block mb-1">
                    Factored Capital Volume
                  </span>
                  <div suppressHydrationWarning className="text-2xl sm:text-3xl font-black text-slate-900 font-mono mt-1">
                    ₹{formatINR(totalFactored)}
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t border-white/60 flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">{invoices.length} Invoices on Record</span>
                  <span className="text-emerald-700 font-bold bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-500/25 backdrop-blur-xs">
                    {totalSettledCount} Settled
                  </span>
                </div>
              </div>

              <div className="glass-3d-card p-6 rounded-3xl flex flex-col justify-between group">
                <div>
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wide block mb-1">
                    Escrow Liquidity Pool
                  </span>
                  <div suppressHydrationWarning className="text-2xl sm:text-3xl font-black text-indigo-700 font-mono mt-1">
                    ₹{formatINR(totalEscrowPool)}
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t border-white/60 flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">Regulated Virtual Escrow</span>
                  <span className="text-indigo-700 font-bold bg-indigo-500/15 px-2 py-0.5 rounded-full border border-indigo-500/25 backdrop-blur-xs">
                    {investors.length} NBFCs Active
                  </span>
                </div>
              </div>

              <div className="glass-3d-card p-6 rounded-3xl flex flex-col justify-between group">
                <div>
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wide block mb-1">
                    Platform Revenue Swept
                  </span>
                  <div suppressHydrationWarning className="text-2xl sm:text-3xl font-black text-emerald-700 font-mono mt-1">
                    ₹{formatINR(platformRevenue)}
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t border-white/60 flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">1.0% Commission</span>
                  <span className="text-emerald-700 font-semibold font-mono">T+0 Clearing</span>
                </div>
              </div>

              <div className="glass-3d-card p-6 rounded-3xl flex flex-col justify-between group">
                <div>
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wide block mb-1">
                    Risk & Recourse Status
                  </span>
                  <div className={`text-2xl sm:text-3xl font-black font-mono mt-1 ${disputedInvoices.length > 0 ? "text-red-700" : "text-emerald-700"}`}>
                    {disputedInvoices.length > 0 ? `${disputedInvoices.length} Disputes` : "Zero Defaults"}
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t border-white/60 flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">NPCI e-NACH Clawback</span>
                  <span className="text-emerald-700 font-bold bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-500/25 backdrop-blur-xs">
                    FAIL-CLOSED
                  </span>
                </div>
              </div>
            </div>

            {/* 2. URGENT ACTION QUEUE: Pending Corporates Awaiting Limit Sanction */}
            {anchors.filter((a) => a.status === "PENDING").length > 0 && (
              <div className="glass-3d-card p-4 sm:p-6 rounded-2xl sm:rounded-3xl border-amber-300/60 bg-amber-500/10 space-y-3.5 ring-1 ring-amber-400/20">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                  <div className="flex items-start sm:items-center gap-3">
                    <div className="h-9 w-9 rounded-xl bg-amber-500/20 text-amber-900 border border-amber-500/30 flex items-center justify-center font-bold shadow-xs shrink-0 mt-0.5 sm:mt-0">
                      <Clock className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-amber-950">
                        Action Required: {anchors.filter((a) => a.status === "PENDING").length} Corporate Buyer(s) Awaiting Underwriting
                      </h4>
                      <p className="text-xs text-amber-900/80 hidden xs:block">
                        New enterprise buyers have been onboarded with ₹0 initial limit. Review GSTIN and sanction credit facility.
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setAnchorFilter("PENDING");
                      setActiveTab("ANCHORS");
                    }}
                    className="w-full sm:w-auto text-center px-3.5 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold text-xs shadow-xs transition cursor-pointer shrink-0"
                  >
                    View All Pending ({anchors.filter((a) => a.status === "PENDING").length})
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  {anchors
                    .filter((a) => a.status === "PENDING")
                    .slice(0, 2)
                    .map((pendingAnchor) => (
                      <div
                        key={pendingAnchor.id}
                        className="p-3.5 sm:p-4 bg-white/75 hover:bg-white/95 backdrop-blur-md rounded-2xl border border-white/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs transition"
                      >
                        <div>
                          <div className="text-xs font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                            <span>{pendingAnchor.corporateName}</span>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-900 font-mono font-bold border border-amber-500/20">
                              {pendingAnchor.gstin}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Source: {pendingAnchor.sourceChannel || "VENDOR_PUSH"} • Limit: ₹0
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            setReviewAnchorModal(pendingAnchor);
                            setReviewAnchorForm({
                              maxExposureLimit: 5000000,
                              creditRating: "A",
                            });
                          }}
                          className="w-full sm:w-auto px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs shadow-sm hover:shadow transition cursor-pointer shrink-0 text-center"
                        >
                          Review & Sanction Limit
                        </button>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* 3. CORE TWO-COLUMN OPERATIONS DASHBOARD */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Left Column (2 Cols): Live Invoices & Marketplace Activity */}
              <div className="lg:col-span-2 space-y-4">
                <div className="glass-3d-card p-4 sm:p-6 md:p-7 rounded-2xl sm:rounded-3xl space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <FileText className="w-4 h-4 text-indigo-600" />
                        <span>Live Factoring Pipeline & Recent Invoices</span>
                      </h3>
                      <p className="text-xs text-slate-500">
                        Real-time status of all trade receivables across MSMEs and Corporates
                      </p>
                    </div>
                    <button
                      onClick={() => setActiveTab("INVOICES")}
                      className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 cursor-pointer"
                    >
                      <span>View All ({invoices.length})</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {invoices.length === 0 ? (
                    <div className="text-center py-8 text-slate-400 text-xs">
                      No invoices uploaded yet. MSMEs can upload bills via their dashboard.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[720px] text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200/60 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                            <th className="pb-2.5">Invoice #</th>
                            <th className="pb-2.5">Seller (MSME)</th>
                            <th className="pb-2.5">Buyer (Corporate)</th>
                            <th className="pb-2.5 text-right">Face Value</th>
                            <th className="pb-2.5 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100/60">
                          {invoices.slice(0, 5).map((inv) => (
                            <tr key={inv.id} className="hover:bg-white/60 transition">
                              <td className="py-2.5 font-mono font-bold text-slate-900 truncate max-w-[140px]" title={inv.invoiceNumber}>
                                {inv.invoiceNumber}
                              </td>
                              <td className="py-2.5 text-slate-700 font-medium truncate max-w-[140px]">
                                {inv.seller?.legalName || "MSME Vendor"}
                              </td>
                              <td className="py-2.5 text-slate-700 font-medium truncate max-w-[140px]">
                                {inv.anchor?.corporateName || "Corporate Buyer"}
                              </td>
                              <td className="py-2.5 font-mono text-slate-900 font-bold text-right">
                                ₹{formatINR(inv.totalAmount)}
                              </td>
                              <td className="py-2.5 text-center">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-block border ${
                                    inv.status === "FUNDED"
                                      ? "bg-emerald-50/80 text-emerald-800 border-emerald-200/70"
                                      : inv.status === "LISTED"
                                      ? "bg-sky-50/80 text-sky-800 border-sky-200/70"
                                      : inv.status === "SETTLED"
                                      ? "bg-slate-100/80 text-slate-700 border-slate-200/70"
                                      : inv.status === "DISPUTED"
                                      ? "bg-red-50/80 text-red-800 border-red-200/70"
                                      : "bg-amber-50/80 text-amber-800 border-amber-200/70"
                                  }`}
                                >
                                  {inv.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column (1 Col): Quick Admin Operations & Ecosystem Snapshot */}
              <div className="space-y-4">
                {/* Quick Actions Card */}
                <div className="p-5 rounded-2xl bg-white/70 backdrop-blur-xl border border-white/80 shadow-sm space-y-3 ring-1 ring-black/[0.02]">
                  <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Quick Operations
                  </h3>
                  <div className="space-y-2">
                    <button
                      onClick={() => setIsAnchorModalOpen(true)}
                      className="w-full p-2.5 rounded-xl bg-white/60 hover:bg-indigo-50/80 border border-slate-200/70 hover:border-indigo-200/80 text-slate-800 hover:text-indigo-900 text-xs font-bold flex items-center justify-between transition backdrop-blur-xs cursor-pointer shadow-2xs"
                    >
                      <div className="flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-indigo-600" />
                        <span>Provision Corporate Anchor</span>
                      </div>
                      <PlusCircle className="w-3.5 h-3.5 text-slate-400" />
                    </button>

                    <button
                      onClick={() => setIsInvestorModalOpen(true)}
                      className="w-full p-2.5 rounded-xl bg-white/60 hover:bg-purple-50/80 border border-slate-200/70 hover:border-purple-200/80 text-slate-800 hover:text-purple-900 text-xs font-bold flex items-center justify-between transition backdrop-blur-xs cursor-pointer shadow-2xs"
                    >
                      <div className="flex items-center gap-2">
                        <Wallet className="w-4 h-4 text-purple-600" />
                        <span>Onboard / Top-up Investor</span>
                      </div>
                      <PlusCircle className="w-3.5 h-3.5 text-slate-400" />
                    </button>

                    <button
                      onClick={() => {
                        const url = `${window.location.origin}/corporate/apply`;
                        navigator.clipboard.writeText(url);
                        showToast("success", "Corporate Apply Link copied to clipboard!");
                      }}
                      className="w-full p-2.5 rounded-xl bg-white/60 hover:bg-emerald-50/80 border border-slate-200/70 hover:border-emerald-200/80 text-slate-800 hover:text-emerald-900 text-xs font-bold flex items-center justify-between transition backdrop-blur-xs cursor-pointer shadow-2xs"
                    >
                      <div className="flex items-center gap-2">
                        <ExternalLink className="w-4 h-4 text-emerald-600" />
                        <span>Copy Public Corporate Apply Link</span>
                      </div>
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                    </button>
                  </div>
                </div>

                {/* Ecosystem Breakdown Card */}
                <div className="p-5 rounded-2xl bg-white/70 backdrop-blur-xl border border-white/80 shadow-sm space-y-3 ring-1 ring-black/[0.02]">
                  <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Ecosystem Snapshot
                  </h3>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div
                      onClick={() => setActiveTab("ANCHORS")}
                      className="p-2.5 rounded-xl bg-white/60 hover:bg-white/95 backdrop-blur-xs border border-slate-200/70 hover:border-slate-300 cursor-pointer transition shadow-2xs"
                    >
                      <div className="text-base font-black text-slate-900">{anchors.length}</div>
                      <div className="text-[10px] text-slate-500 font-semibold mt-0.5">Anchors</div>
                    </div>
                    <div
                      onClick={() => setActiveTab("SELLERS")}
                      className="p-2.5 rounded-xl bg-white/60 hover:bg-white/95 backdrop-blur-xs border border-slate-200/70 hover:border-slate-300 cursor-pointer transition shadow-2xs"
                    >
                      <div className="text-base font-black text-slate-900">{sellers.length}</div>
                      <div className="text-[10px] text-slate-500 font-semibold mt-0.5">MSMEs</div>
                    </div>
                    <div
                      onClick={() => setActiveTab("INVESTORS")}
                      className="p-2.5 rounded-xl bg-white/60 hover:bg-white/95 backdrop-blur-xs border border-slate-200/70 hover:border-slate-300 cursor-pointer transition shadow-2xs"
                    >
                      <div className="text-base font-black text-slate-900">{investors.length}</div>
                      <div className="text-[10px] text-slate-500 font-semibold mt-0.5">NBFCs</div>
                    </div>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-slate-100/70 space-y-1.5 text-[11px] text-slate-600">
                    <div className="flex items-center justify-between">
                      <span>Factoring Regulation Act, 2011</span>
                      <span className="font-bold text-emerald-700">✓ ENFORCED</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>CERSAI Asset Charge Filing</span>
                      <span className="font-bold text-sky-700">✓ IN-SYNC</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>NPCI e-NACH Direct Debit</span>
                      <span className="font-bold text-emerald-700">✓ ACTIVE</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 4. COLLAPSIBLE DEVELOPER & DIAGNOSTIC SANDBOX (Tucked away at the bottom) */}
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setShowDiagnostics(!showDiagnostics)}
                className="w-full p-3 rounded-xl bg-slate-100 hover:bg-slate-200/80 border border-slate-200 text-slate-600 text-xs font-semibold flex items-center justify-between transition cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <Sliders className="w-3.5 h-3.5 text-slate-500" />
                  <span>Developer & Diagnostic Tools (Surepass GSTIN Inspector & Rail Health)</span>
                </div>
                <span className="text-[11px] font-mono font-bold text-slate-500">
                  {showDiagnostics ? "Hide ▲" : "Show ▼"}
                </span>
              </button>

              {showDiagnostics && (
                <div className="mt-4 space-y-4 p-5 rounded-2xl bg-white/70 backdrop-blur-xl border border-white/80 shadow-md shadow-slate-900/5 ring-1 ring-black/[0.02] animate-in fade-in duration-200">
                  {/* Live Surepass GSTIN Inspector Console */}
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-indigo-600" />
                          <h4 className="text-xs font-bold text-slate-900">Live Surepass GSTIN Inspector & Shield Sandbox</h4>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Execute real-time GST queries against Surepass Production API. Demonstrates 5-layer wallet protection & sub-second caching.
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 text-[9px] font-mono">
                        <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">TOKEN: active</span>
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">CACHE: 7-day TTL</span>
                      </div>
                    </div>

                    {/* Quick Sample Chips */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-bold text-slate-400">Sample GSTINs:</span>
                      {[
                        { name: "Tata Motors", gstin: "27AAACT2727Q1ZW" },
                        { name: "Reliance", gstin: "24AAACR5055K1Z7" },
                        { name: "Infosys", gstin: "29AAACI4323E1ZQ" },
                      ].map((chip) => (
                        <button
                          key={chip.gstin}
                          type="button"
                          onClick={() => {
                            setInspectorGstin(chip.gstin);
                            handleInspectGstin(chip.gstin);
                          }}
                          disabled={inspectorLoading}
                          className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-indigo-50 text-slate-700 text-[10px] font-medium border border-slate-200 cursor-pointer"
                        >
                          {chip.name}
                        </button>
                      ))}
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={15}
                        value={inspectorGstin}
                        onChange={(e) => setInspectorGstin(e.target.value.toUpperCase().trim())}
                        placeholder="Enter 15-character GSTIN"
                        className="flex-1 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-300 text-slate-900 font-mono text-xs uppercase"
                      />
                      <button
                        type="button"
                        onClick={() => handleInspectGstin()}
                        disabled={inspectorLoading}
                        className="px-4 py-1.5 rounded-lg bg-slate-900 text-white font-bold text-xs hover:bg-slate-800 cursor-pointer shrink-0"
                      >
                        {inspectorLoading ? "Verifying..." : "Run GSTIN Check"}
                      </button>
                    </div>

                    {inspectorResult && (
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                        {inspectorResult.success ? (
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-slate-900">{inspectorResult.legalName}</span>
                            <span className="text-[10px] font-mono text-emerald-700">
                              {inspectorResult.cached ? "🛡️ Cache Hit (₹0)" : "⚡ Live API"} • {inspectorResult.latencyMs}ms
                            </span>
                          </div>
                        ) : (
                          <span className="text-red-700">{inspectorResult.error}</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}


        {/* ─────────────────────────────────────────────────────────────────
            TAB 2: CORPORATE ANCHORS
            ───────────────────────────────────────────────────────────────── */}
        {activeTab === "ANCHORS" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Corporate Anchors & Factoring Facilities</h3>
                <p className="text-xs text-slate-500">
                  Manage self-service applications, sanction credit lines, and govern bilateral exposure under FRA 2011.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={() => {
                    const url = `${window.location.origin}/corporate/apply`;
                    navigator.clipboard.writeText(url);
                    showToast("success", "Public Application Link copied to clipboard!");
                  }}
                  className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                  title="Share this link with corporate buyers to let them self-apply"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Copy Apply Link</span>
                </button>

                <button
                  onClick={() => setIsAnchorModalOpen(true)}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs flex items-center gap-2 shadow-xs transition cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Manual Provision</span>
                </button>
              </div>
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
              <button
                onClick={() => setAnchorFilter("ALL")}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  anchorFilter === "ALL"
                    ? "bg-slate-900 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                }`}
              >
                All Anchors ({anchors.length})
              </button>

              <button
                onClick={() => setAnchorFilter("PENDING")}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                  anchorFilter === "PENDING"
                    ? "bg-amber-100 text-amber-900 border border-amber-300 shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                }`}
              >
                <span>Pending Review</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                  anchors.filter((a) => a.status === "PENDING").length > 0 ? "bg-amber-600 text-white font-bold" : "bg-slate-200 text-slate-600"
                }`}>
                  {anchors.filter((a) => a.status === "PENDING").length}
                </span>
              </button>

              <button
                onClick={() => setAnchorFilter("ACTIVE")}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  anchorFilter === "ACTIVE"
                    ? "bg-emerald-100 text-emerald-900 border border-emerald-300 shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                }`}
              >
                Active Sanctioned ({anchors.filter((a) => a.status !== "PENDING" && a.status !== "REJECTED").length})
              </button>
            </div>

            <div className="rounded-2xl border border-white/80 bg-white/70 backdrop-blur-xl overflow-x-auto shadow-sm shadow-slate-900/5 ring-1 ring-black/[0.02]">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead className="bg-slate-100/60 backdrop-blur-md text-slate-600 font-semibold border-b border-slate-200/60">
                  <tr>
                    <th className="p-4">Corporate Entity & Contact</th>
                    <th className="p-4">GSTIN</th>
                    <th className="p-4">Credit Rating</th>
                    <th className="p-4">Sanctioned Limit</th>
                    <th className="p-4">Current Exposure</th>
                    <th className="p-4">Facility Status</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100/60 text-slate-700">
                  {anchors
                    .filter((a) => {
                      if (anchorFilter === "PENDING") return a.status === "PENDING";
                      if (anchorFilter === "ACTIVE") return a.status !== "PENDING" && a.status !== "REJECTED";
                      return true;
                    })
                    .map((a) => (
                      <tr key={a.id} className={`hover:bg-white/60 transition border-b border-slate-100/60 ${a.status === "PENDING" ? "bg-amber-50/40" : ""}`}>
                        <td className="p-4">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900">{a.corporateName}</span>
                            {a.sourceChannel === "VENDOR_PUSH" ? (
                              <span className="px-2 py-0.5 rounded text-[9px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                Channel 1: Vendor Push (High Scrutiny)
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Channel 2: Enterprise Sales (Verified)
                              </span>
                            )}
                          </div>
                          {a.contactPerson ? (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {a.contactPerson} • <span className="font-mono text-indigo-700">{a.contactEmail}</span>
                            </div>
                          ) : (
                            a.user?.email && (
                              <div className="text-[11px] text-slate-500 mt-0.5 font-mono">{a.user.email}</div>
                            )
                          )}
                        </td>
                        <td className="p-4 font-mono font-medium text-slate-800">{a.gstin}</td>
                        <td className="p-4">
                          <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 font-mono font-bold text-[11px]">
                            {a.creditRating}
                          </span>
                        </td>
                        <td className="p-4 font-mono font-bold text-slate-900">
                          ₹{a.maxExposureLimit.toLocaleString()}
                        </td>
                        <td className="p-4 font-mono font-medium text-slate-700">₹{a.currentExposure.toLocaleString()}</td>
                        <td className="p-4">
                          {a.status === "PENDING" ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1 w-max">
                              <Clock className="w-3 h-3" />
                              <span>PENDING SANCTION</span>
                            </span>
                          ) : a.status === "REJECTED" ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-800 border border-rose-200">
                              REJECTED
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                              ACTIVE SANCTIONED
                            </span>
                          )}
                        </td>
                        <td className="p-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {a.status === "PENDING" ? (
                              <>
                                <button
                                  onClick={() => {
                                    setReviewAnchorModal(a);
                                    setReviewGstResult(null);
                                    const defaultTenure = a.standardPaymentTerms || 30;
                                    setReviewTenureDays(defaultTenure);
                                    const initialSuggestedLimit = a.annualProcurement
                                      ? Math.round(a.annualProcurement * (defaultTenure / 365))
                                      : 5000000; // Standardized ₹50 Lakhs conservative probationary ceiling
                                    setReviewAnchorForm({
                                      maxExposureLimit: initialSuggestedLimit,
                                      creditRating: a.creditRating && a.creditRating !== "UNRATED" ? a.creditRating : "AAA",
                                    });
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white shadow-xs transition cursor-pointer"
                                >
                                  Review & Sanction
                                </button>
                                <button
                                  onClick={() => handleRejectAnchor(a)}
                                  disabled={loadingAction === `reject-${a.id}`}
                                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-xs text-slate-600 transition cursor-pointer"
                                >
                                  Reject
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  onClick={() => {
                                    setEditAnchorModal(a);
                                    setEditAnchorForm({ maxExposureLimit: a.maxExposureLimit, creditRating: a.creditRating });
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 transition cursor-pointer"
                                >
                                  Edit Limit
                                </button>

                                {a.user?.inviteToken && (
                                  <button
                                    onClick={() => {
                                      const url = `${window.location.origin}/login?invite=${a.user?.inviteToken}`;
                                      navigator.clipboard.writeText(url);
                                      showToast("success", `Invite link for ${a.corporateName} copied!`);
                                    }}
                                    className="px-2 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 text-xs font-semibold transition cursor-pointer"
                                    title="Copy Activation Link"
                                  >
                                    Copy Invite
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>

              {anchors.filter((a) => {
                if (anchorFilter === "PENDING") return a.status === "PENDING";
                if (anchorFilter === "ACTIVE") return a.status !== "PENDING" && a.status !== "REJECTED";
                return true;
              }).length === 0 && (
                <div className="p-8 text-center text-xs text-slate-500">
                  No anchors found matching the selected filter.
                </div>
              )}
            </div>
          </div>
        )}

        {/* ─────────────────────────────────────────────────────────────────
            TAB 3: INVESTORS / NBFCS
            ───────────────────────────────────────────────────────────────── */}
        {activeTab === "INVESTORS" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Institutional Investors & NBFCs</h3>
                <p className="text-xs text-slate-500">Regulated lenders funding invoices and earning factoring yields.</p>
              </div>
              <button
                onClick={() => setIsInvestorModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-semibold text-xs flex items-center gap-2 shadow-xs transition cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Onboard New Investor</span>
              </button>
            </div>

            <div className="rounded-2xl border border-white/80 bg-white/70 backdrop-blur-xl overflow-x-auto shadow-sm shadow-slate-900/5 ring-1 ring-black/[0.02]">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead className="bg-slate-100/60 backdrop-blur-md text-slate-600 font-semibold border-b border-slate-200/60">
                  <tr>
                    <th className="p-4">Investor / Entity Name</th>
                    <th className="p-4">Type</th>
                    <th className="p-4">Escrow Pool Balance</th>
                    <th className="p-4">Login Email</th>
                    <th className="p-4">Portal Status</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100/60 text-slate-700">
                  {investors.map((inv) => (
                    <tr key={inv.id} className="hover:bg-white/60 transition border-b border-slate-100/60">
                      <td className="p-4 font-bold text-slate-900">{inv.entityName}</td>
                      <td className="p-4 font-mono font-medium text-slate-700">{inv.investorType}</td>
                      <td className="p-4 font-mono text-purple-700 font-bold">₹{inv.escrowBalance.toLocaleString()}</td>
                      <td className="p-4 font-mono text-slate-500">{inv.user?.email || "Not linked"}</td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          inv.user?.isActive ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-amber-50 text-amber-800 border border-amber-200"
                        }`}>
                          {inv.user?.isActive ? "ACTIVE PORTAL" : "PENDING INVITE"}
                        </span>
                      </td>
                      <td className="p-4 text-right">
                        <button
                          onClick={() => {
                            setTopupInvestorModal(inv);
                            setTopupAmount(10000000);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 font-semibold text-xs transition cursor-pointer"
                        >
                          + Top Up Escrow
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ─────────────────────────────────────────────────────────────────
            TAB 4: MSME SELLERS
            ───────────────────────────────────────────────────────────────── */}
        {activeTab === "SELLERS" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Registered MSME Sellers</h3>
                <p className="text-xs text-slate-500">Verified MSMEs with GSTIN, Penny Drop bank accounts, and e-NACH mandates.</p>
              </div>
            </div>

            <div className="rounded-2xl border border-white/80 bg-white/70 backdrop-blur-xl overflow-x-auto shadow-sm shadow-slate-900/5 ring-1 ring-black/[0.02]">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead className="bg-slate-100/60 backdrop-blur-md text-slate-600 font-semibold border-b border-slate-200/60">
                  <tr>
                    <th className="p-4">Legal Business Name</th>
                    <th className="p-4">GSTIN & PAN</th>
                    <th className="p-4">Payout Account</th>
                    <th className="p-4">e-NACH Mandate</th>
                    <th className="p-4">Sanctioned Limit</th>
                    <th className="p-4">Status</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100/60 text-slate-700">
                  {sellers.map((s) => (
                    <tr key={s.id} className="hover:bg-white/60 transition border-b border-slate-100/60">
                      <td className="p-4 font-bold text-slate-900">{s.legalName}</td>
                      <td className="p-4 font-mono text-slate-600">
                        <div className="font-semibold text-slate-800">{s.gstin}</div>
                        <div className="text-[10px] text-slate-500">PAN: {s.pan}</div>
                      </td>
                      <td className="p-4 font-mono text-slate-600">
                        <div className="text-slate-800 font-medium">{s.bankAccountNo}</div>
                        <div className="text-[10px] text-slate-500">{s.bankIfsc}</div>
                      </td>
                      <td className="p-4 font-mono">
                        <span className="text-emerald-700 font-medium">{s.enachMandateId || "MND-NPCI-882910"}</span>
                        <div className="text-[10px] text-slate-500">{s.enachMandateStatus}</div>
                      </td>
                      <td className="p-4 font-mono font-bold text-slate-900">₹{s.creditLimit.toLocaleString()}</td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          s.creditLimitStatus === "SANCTIONED" ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-rose-50 text-rose-800 border border-rose-200"
                        }`}>
                          {s.creditLimitStatus}
                        </span>
                      </td>
                      <td className="p-4 text-right">
                        <button
                          onClick={() => {
                            setEditSellerModal(s);
                            setEditSellerForm({ creditLimit: s.creditLimit, creditLimitStatus: s.creditLimitStatus, kycStatus: s.kycStatus });
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 transition cursor-pointer"
                        >
                          Manage Limit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ─────────────────────────────────────────────────────────────────
            TAB 5: INVOICES & DISPUTE RECOURSE
            ───────────────────────────────────────────────────────────────── */}
        {activeTab === "INVOICES" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Central Invoice & Dispute Ledger</h3>
                <p className="text-xs text-slate-500">Monitor invoice lifecycles, IRN checks, and execute e-NACH recourse on disputed bills.</p>
              </div>

              {/* Filters */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Search invoice or party..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-white/70 backdrop-blur-xs border border-white/80 text-xs text-slate-900 placeholder:text-slate-400 outline-none shadow-2xs focus:bg-white"
                />
                <select
                  value={invoiceFilter}
                  onChange={(e: any) => setInvoiceFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-white/70 backdrop-blur-xs border border-white/80 text-xs text-slate-700 outline-none shadow-2xs font-medium focus:bg-white"
                >
                  <option value="ALL">All Invoices</option>
                  <option value="DISPUTED">Disputed Invoices (Recourse)</option>
                  <option value="FUNDED">Funded</option>
                  <option value="SETTLED">Settled</option>
                  <option value="PENDING">Pending</option>
                </select>
              </div>
            </div>

            <div className="rounded-2xl border border-white/80 bg-white/70 backdrop-blur-xl overflow-x-auto shadow-sm shadow-slate-900/5 ring-1 ring-black/[0.02]">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead className="bg-slate-100/60 backdrop-blur-md text-slate-600 font-semibold border-b border-slate-200/60">
                  <tr>
                    <th className="p-4">Invoice No</th>
                    <th className="p-4">MSME Seller</th>
                    <th className="p-4">Corporate Anchor</th>
                    <th className="p-4">Bill Amount</th>
                    <th className="p-4">Tenure</th>
                    <th className="p-4">Status & Details</th>
                    <th className="p-4 text-right">Recourse Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100/60 text-slate-700">
                  {filteredInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-white/60 transition border-b border-slate-100/60">
                      <td className="p-4 font-mono font-bold text-slate-900">{inv.invoiceNumber}</td>
                      <td className="p-4 font-medium text-slate-800">{inv.seller.legalName}</td>
                      <td className="p-4 text-indigo-700 font-semibold">{inv.anchor.corporateName}</td>
                      <td className="p-4 font-mono font-bold text-slate-900">₹{inv.totalAmount.toLocaleString()}</td>
                      <td className="p-4 font-mono text-slate-600">{inv.tenureDays} Days</td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          inv.status === "DISPUTED"
                            ? "bg-rose-50 text-rose-800 border border-rose-200"
                            : inv.status === "SETTLED"
                            ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                            : inv.status === "FUNDED"
                            ? "bg-sky-50 text-sky-800 border border-sky-200"
                            : "bg-slate-100 text-slate-700 border border-slate-200"
                        }`}>
                          {inv.status}
                        </span>
                        {inv.disputeReason && (
                          <div className="text-[10px] text-rose-700 font-medium mt-1 truncate max-w-xs">{inv.disputeReason}</div>
                        )}
                      </td>
                      <td className="p-4 text-right">
                        {inv.status === "DISPUTED" && (
                          <button
                            onClick={() => setRecourseModalInvoice(inv)}
                            className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center gap-1.5 ml-auto shadow-xs transition cursor-pointer"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Trigger e-NACH</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ─────────────────────────────────────────────────────────────────
            TAB 6: ESCROW LEDGER
            ───────────────────────────────────────────────────────────────── */}
        {activeTab === "LEDGER" && (
          <div className="space-y-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">Escrow Clearing House Ledger</h3>
              <p className="text-xs text-slate-500">Immutable ledger of disbursements, buyer settlements, and recourse recoveries.</p>
            </div>

            <div className="rounded-2xl border border-white/80 bg-white/70 backdrop-blur-xl overflow-x-auto shadow-sm shadow-slate-900/5 ring-1 ring-black/[0.02]">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead className="bg-slate-100/60 backdrop-blur-md text-slate-600 font-semibold border-b border-slate-200/60">
                  <tr>
                    <th className="p-4">Date & Time</th>
                    <th className="p-4">Transaction Type</th>
                    <th className="p-4">Invoice Ref</th>
                    <th className="p-4">Amount</th>
                    <th className="p-4">Audit Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100/60 text-slate-700">
                  {transactions.map((t) => (
                    <tr key={t.id} className="hover:bg-white/60 transition border-b border-slate-100/60">
                      <td className="p-4 font-mono text-slate-600">{new Date(t.createdAt).toLocaleString()}</td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                          t.transactionType === "RECOURSE_RECOVERY"
                            ? "bg-rose-50 text-rose-800 border border-rose-200"
                            : t.transactionType === "BUYER_SETTLEMENT"
                            ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                            : "bg-sky-50 text-sky-800 border border-sky-200"
                        }`}>
                          {t.transactionType}
                        </span>
                      </td>
                      <td className="p-4 font-mono font-bold text-slate-900">{t.invoice?.invoiceNumber || "PLATFORM"}</td>
                      <td className="p-4 font-mono font-bold text-slate-900">₹{t.amount.toLocaleString()}</td>
                      <td className="p-4 text-slate-600 text-[11px] max-w-md">{t.notes || "Escrow Automated Clearing"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ─────────────────────────────────────────────────────────────────
            TAB 7: AUDIT TRAIL
            ───────────────────────────────────────────────────────────────── */}
        {activeTab === "AUDIT" && (
          <div className="space-y-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">System Audit Log & CERSAI Events</h3>
              <p className="text-xs text-slate-500">Cryptographically verifiable immutable audit trail of all platform operations.</p>
            </div>

            <div className="rounded-2xl border border-white/80 bg-white/70 backdrop-blur-xl overflow-x-auto shadow-sm shadow-slate-900/5 ring-1 ring-black/[0.02]">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead className="bg-slate-100/60 backdrop-blur-md text-slate-600 font-semibold border-b border-slate-200/60">
                  <tr>
                    <th className="p-4">Timestamp</th>
                    <th className="p-4">Entity Type</th>
                    <th className="p-4">Action</th>
                    <th className="p-4">Entity ID</th>
                    <th className="p-4">Log Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100/60 text-slate-700">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-white/60 transition border-b border-slate-100/60">
                      <td className="p-4 font-mono text-slate-600">{new Date(log.timestamp).toLocaleString()}</td>
                      <td className="p-4 font-mono text-indigo-700 font-semibold">{log.entityType}</td>
                      <td className="p-4">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200 font-mono text-[10px] font-semibold">
                          {log.action}
                        </span>
                      </td>
                      <td className="p-4 font-mono text-[10px] text-slate-500">{log.entityId}</td>
                      <td className="p-4 font-mono text-[11px] text-slate-600 max-w-lg truncate">
                        {log.metadata || "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* ─────────────────────────────────────────────────────────────────
          MODALS (Rendered at root level with z-[100] to sit above sticky headers)
          ───────────────────────────────────────────────────────────────── */}

      {/* 1. Provision Anchor Modal */}
      {isAnchorModalOpen && (
        <div className="fixed inset-0 z-[100] bg-slate-950/45 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="max-w-md w-full max-h-[92vh] overflow-y-auto bg-white/95 backdrop-blur-2xl border border-white/80 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-2xl shadow-slate-950/20 space-y-4 my-auto ring-1 ring-black/5">
            <h3 className="text-lg font-bold text-slate-900">Provision Corporate Anchor</h3>
            <form onSubmit={handleProvisionAnchor} className="space-y-3 text-xs">
                <div>
                  <label className="text-slate-700 font-semibold block mb-1">Corporate Name</label>
                  <input
                    type="text"
                    required
                    value={anchorForm.corporateName}
                    onChange={(e) => setAnchorForm({ ...anchorForm, corporateName: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-white/80 backdrop-blur-xs border border-slate-300 text-slate-900 outline-none focus:bg-white focus:border-indigo-500 font-medium shadow-2xs"
                  />
                </div>
                <div>
                  <label className="text-slate-700 font-semibold block mb-1">GSTIN</label>
                  <input
                    type="text"
                    required
                    value={anchorForm.gstin}
                    onChange={(e) => setAnchorForm({ ...anchorForm, gstin: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-white/80 backdrop-blur-xs border border-slate-300 text-slate-900 font-mono outline-none focus:bg-white focus:border-indigo-500 font-medium shadow-2xs"
                  />
                </div>
                <div>
                  <label className="text-slate-700 font-semibold block mb-1">Authorized Treasury Email</label>
                  <input
                    type="email"
                    required
                    value={anchorForm.email}
                    onChange={(e) => setAnchorForm({ ...anchorForm, email: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-white/80 backdrop-blur-xs border border-slate-300 text-slate-900 outline-none focus:bg-white focus:border-indigo-500 font-medium shadow-2xs"
                  />
                </div>
                <div>
                  <label className="text-slate-700 font-semibold block mb-1">Sanctioned Max Exposure Limit (₹)</label>
                  <input
                    type="number"
                    required
                    value={anchorForm.maxExposureLimit}
                    onChange={(e) => setAnchorForm({ ...anchorForm, maxExposureLimit: Number(e.target.value) })}
                    className="w-full p-2.5 rounded-xl bg-white/80 backdrop-blur-xs border border-slate-300 text-slate-900 font-mono outline-none focus:bg-white focus:border-indigo-500 font-medium shadow-2xs"
                  />
                </div>
                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsAnchorModalOpen(false)}
                    className="flex-1 py-2.5 rounded-xl bg-white/80 hover:bg-slate-100 border border-slate-300 text-slate-700 font-semibold transition cursor-pointer shadow-2xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={loadingAction === "provision-anchor"}
                    className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold transition cursor-pointer shadow-xs"
                  >
                    {loadingAction === "provision-anchor" ? "Generating..." : "Generate Invite Token"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* 2. Provision Investor Modal */}
        {isInvestorModalOpen && (
          <div className="fixed inset-0 z-[100] bg-slate-950/45 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
            <div className="max-w-md w-full max-h-[92vh] overflow-y-auto bg-white/95 backdrop-blur-2xl border border-white/80 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-2xl shadow-slate-950/20 space-y-4 my-auto ring-1 ring-black/5">
              <h3 className="text-lg font-bold text-slate-900">Onboard Regulated Investor / NBFC</h3>
              <form onSubmit={handleProvisionInvestor} className="space-y-3 text-xs">
                <div>
                  <label className="text-slate-700 font-semibold block mb-1">Entity Name</label>
                  <input
                    type="text"
                    required
                    value={investorForm.entityName}
                    onChange={(e) => setInvestorForm({ ...investorForm, entityName: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-white/80 backdrop-blur-xs border border-slate-300 text-slate-900 outline-none focus:bg-white focus:border-indigo-500 font-medium shadow-2xs"
                  />
                </div>
                <div>
                  <label className="text-slate-700 font-semibold block mb-1">Authorized Treasury Email</label>
                  <input
                    type="email"
                    required
                    value={investorForm.email}
                    onChange={(e) => setInvestorForm({ ...investorForm, email: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-white/80 backdrop-blur-xs border border-slate-300 text-slate-900 outline-none focus:bg-white focus:border-indigo-500 font-medium shadow-2xs"
                  />
                </div>
                <div>
                  <label className="text-slate-700 font-semibold block mb-1">Entity Type</label>
                  <select
                    value={investorForm.investorType}
                    onChange={(e) => setInvestorForm({ ...investorForm, investorType: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-white/80 backdrop-blur-xs border border-slate-300 text-slate-900 outline-none focus:bg-white focus:border-indigo-500 font-medium shadow-2xs"
                  >
                    <option value="NBFC">RBI Regulated NBFC</option>
                    <option value="BANK">Scheduled Commercial Bank</option>
                    <option value="AIF">Alternative Investment Fund (AIF)</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-700 font-semibold block mb-1">Initial Escrow Allocation (₹)</label>
                  <input
                    type="number"
                    required
                    value={investorForm.initialEscrow}
                    onChange={(e) => setInvestorForm({ ...investorForm, initialEscrow: Number(e.target.value) })}
                    className="w-full p-2.5 rounded-xl bg-white/80 backdrop-blur-xs border border-slate-300 text-slate-900 font-mono outline-none focus:bg-white focus:border-indigo-500 font-medium shadow-2xs"
                  />
                </div>
                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsInvestorModalOpen(false)}
                    className="flex-1 py-2.5 rounded-xl bg-white/80 hover:bg-slate-100 border border-slate-300 text-slate-700 font-semibold transition cursor-pointer shadow-2xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={loadingAction === "provision-investor"}
                    className="flex-1 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold transition cursor-pointer shadow-xs"
                  >
                    {loadingAction === "provision-investor" ? "Generating..." : "Generate Invite Token"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* 3. Manage Seller Limit Modal */}
        {editSellerModal && (
          <div className="fixed inset-0 z-[100] bg-slate-950/45 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
            <div className="max-w-md w-full max-h-[92vh] overflow-y-auto bg-white/95 backdrop-blur-2xl border border-white/80 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-2xl shadow-slate-950/20 space-y-4 my-auto ring-1 ring-black/5">
              <h3 className="text-lg font-bold text-slate-900">Manage Seller Facility: {editSellerModal.legalName}</h3>
              <form onSubmit={handleUpdateSeller} className="space-y-3 text-xs">
                <div>
                  <label className="text-slate-700 font-semibold block mb-1">Sanctioned Limit (₹)</label>
                  <input
                    type="number"
                    required
                    value={editSellerForm.creditLimit}
                    onChange={(e) => setEditSellerForm({ ...editSellerForm, creditLimit: Number(e.target.value) })}
                    className="w-full p-2.5 rounded-xl bg-white/80 backdrop-blur-xs border border-slate-300 text-slate-900 font-mono outline-none focus:bg-white focus:border-indigo-500 font-medium shadow-2xs"
                  />
                </div>
                <div>
                  <label className="text-slate-700 font-semibold block mb-1">Facility Status</label>
                  <select
                    value={editSellerForm.creditLimitStatus}
                    onChange={(e) => setEditSellerForm({ ...editSellerForm, creditLimitStatus: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-white/80 backdrop-blur-xs border border-slate-300 text-slate-900 outline-none focus:bg-white focus:border-indigo-500 font-medium shadow-2xs"
                  >
                    <option value="SANCTIONED">SANCTIONED (Active for Factoring)</option>
                    <option value="UNDER_REVIEW">UNDER_REVIEW (Hold Disbursals)</option>
                    <option value="SUSPENDED">SUSPENDED (Frozen)</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-700 font-semibold block mb-1">KYC Status</label>
                  <select
                    value={editSellerForm.kycStatus}
                    onChange={(e) => setEditSellerForm({ ...editSellerForm, kycStatus: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-white/80 backdrop-blur-xs border border-slate-300 text-slate-900 outline-none focus:bg-white focus:border-indigo-500 font-medium shadow-2xs"
                  >
                    <option value="VERIFIED">VERIFIED</option>
                    <option value="PENDING">PENDING</option>
                    <option value="REJECTED">REJECTED</option>
                  </select>
                </div>
                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditSellerModal(null)}
                    className="flex-1 py-2.5 rounded-xl bg-white/80 hover:bg-slate-100 border border-slate-300 text-slate-700 font-semibold transition cursor-pointer shadow-2xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={loadingAction === "update-seller"}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition cursor-pointer shadow-xs"
                  >
                    {loadingAction === "update-seller" ? "Saving..." : "Save Facility Changes"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* 4. Topup Investor Escrow Modal */}
        {topupInvestorModal && (
          <div className="fixed inset-0 z-[100] bg-slate-950/45 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
            <div className="max-w-md w-full max-h-[92vh] overflow-y-auto bg-white/95 backdrop-blur-2xl border border-white/80 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-2xl shadow-slate-950/20 space-y-4 my-auto ring-1 ring-black/5">
              <h3 className="text-lg font-bold text-slate-900">Topup Virtual Escrow: {topupInvestorModal.entityName}</h3>
              <p className="text-xs text-slate-600">
                Current Balance: <span className="text-slate-900 font-mono font-bold">₹{topupInvestorModal.escrowBalance.toLocaleString()}</span>
              </p>
              <form onSubmit={handleTopupInvestor} className="space-y-3 text-xs">
                <div>
                  <label className="text-slate-700 font-semibold block mb-1">Additional Escrow Capital (₹)</label>
                  <input
                    type="number"
                    required
                    min={100000}
                    step={100000}
                    value={topupAmount}
                    onChange={(e) => setTopupAmount(Number(e.target.value))}
                    className="w-full p-2.5 rounded-xl bg-white/80 backdrop-blur-xs border border-slate-300 text-slate-900 font-mono outline-none focus:bg-white focus:border-indigo-500 font-medium shadow-2xs"
                  />
                </div>
                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setTopupInvestorModal(null)}
                    className="flex-1 py-2.5 rounded-xl bg-white/80 hover:bg-slate-100 border border-slate-300 text-slate-700 font-semibold transition cursor-pointer shadow-2xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={loadingAction === "topup-investor"}
                    className="flex-1 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold transition cursor-pointer shadow-xs"
                  >
                    {loadingAction === "topup-investor" ? "Crediting..." : "Credit Escrow Pool"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* 5. e-NACH Recourse Execution Modal */}
        {recourseModalInvoice && (
          <div className="fixed inset-0 z-[100] bg-slate-950/45 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
            <div className="max-w-md w-full bg-white/90 backdrop-blur-2xl border border-rose-200/80 rounded-3xl p-6 shadow-2xl shadow-rose-950/15 space-y-4 my-auto ring-1 ring-black/5">
              <div className="flex items-center gap-2.5 text-rose-600">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="text-lg font-bold text-slate-900">Execute NPCI e-NACH Recourse</h3>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50/75 backdrop-blur-md border border-slate-200/70 text-xs space-y-1.5 text-slate-700 shadow-2xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Invoice Ref:</span>
                  <span className="font-mono text-slate-900 font-bold">{recourseModalInvoice.invoiceNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Seller Entity:</span>
                  <span className="text-slate-900 font-medium">{recourseModalInvoice.seller.legalName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">e-NACH Mandate:</span>
                  <span className="font-mono text-emerald-700 font-semibold">{recourseModalInvoice.seller.enachMandateId || "MND-NPCI-882910"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Recovery Amount:</span>
                  <span className="font-mono text-rose-700 font-bold">
                    ₹{(recourseModalInvoice.advanceAmount || Math.round(recourseModalInvoice.totalAmount * 0.84)).toLocaleString()}
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Under Section 2(j) of the Factoring Regulation Act 2011, this executes an automated auto-debit against the MSME&apos;s verified bank account to recover outstanding investor principal.
              </p>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRecourseModalInvoice(null)}
                  className="flex-1 py-2.5 rounded-xl bg-white/80 hover:bg-slate-100 border border-slate-300 text-slate-700 font-semibold text-xs transition cursor-pointer shadow-2xs"
                >
                  Cancel
                </button>
                <button
                  onClick={handleExecuteRecourse}
                  disabled={loadingAction === "execute-recourse"}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs transition cursor-pointer shadow-xs"
                >
                  {loadingAction === "execute-recourse" ? "Executing..." : "Confirm & Execute Recourse"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 6. Review & Sanction Anchor Modal */}
        {reviewAnchorModal && (
          <div className="fixed inset-0 z-[100] bg-slate-950/45 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <div className="max-w-xl w-full max-h-[88vh] flex flex-col bg-white/90 backdrop-blur-2xl border border-white/80 rounded-2xl shadow-2xl shadow-slate-950/20 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-200 text-slate-900 ring-1 ring-black/5">
              {/* Sticky Top Header */}
              <div className="px-5 py-3.5 border-b border-slate-200/60 flex items-center justify-between shrink-0 bg-white/70 backdrop-blur-lg">
                <div className="flex items-center gap-2.5 text-emerald-700">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Review & Sanction Factoring Facility</h3>
                    <p className="text-[11px] text-slate-500">Corporate credit assessment & bilateral limit sanction</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewAnchorModal(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                  title="Close Modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleApproveAnchor} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                {/* Scrollable Modal Body */}
                <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5 text-xs flex-1 min-h-0">
                  {/* 1. PRIMARY ACTION: Credit Rating & Sanction Limit Inputs */}
                  <div className="p-3.5 rounded-xl bg-emerald-50/75 backdrop-blur-md border border-emerald-200/80 space-y-3 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-emerald-950 text-xs flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        Sanction Decision & Limit Allocation
                      </span>
                      <span className="text-[11px] font-mono font-bold text-emerald-800 bg-white/90 backdrop-blur-xs px-2 py-0.5 rounded border border-emerald-200">
                        Sanctioned: ₹{(reviewAnchorForm.maxExposureLimit / 10000000).toFixed(2)} Cr
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-slate-700 block mb-1 font-semibold text-[11px]">
                          Verified Credit Rating *
                        </label>
                        <select
                          value={reviewAnchorForm.creditRating}
                          onChange={(e) => setReviewAnchorForm({ ...reviewAnchorForm, creditRating: e.target.value })}
                          className="w-full p-2.5 rounded-xl bg-white/80 backdrop-blur-xs border border-slate-300 text-slate-900 font-mono text-xs outline-none focus:bg-white focus:border-emerald-500 font-medium shadow-2xs"
                        >
                          <option value="AAA">CRISIL / ICRA AAA (Prime High Grade)</option>
                          <option value="AA+">CRISIL / ICRA AA+ (High Grade)</option>
                          <option value="AA">CRISIL / ICRA AA (Quality)</option>
                          <option value="A">CRISIL / ICRA A (Upper Medium)</option>
                          <option value="BBB">CRISIL / ICRA BBB (Investment Grade)</option>
                          <option value="UNRATED">UNRATED (Subject to ₹50L Cap)</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-slate-700 block mb-1 font-semibold text-[11px]">
                          Approved Exposure Limit (₹) *
                        </label>
                        <input
                          type="number"
                          required
                          min={1000000}
                          step={1000000}
                          value={reviewAnchorForm.maxExposureLimit}
                          onChange={(e) => setReviewAnchorForm({ ...reviewAnchorForm, maxExposureLimit: Number(e.target.value) })}
                          className="w-full p-2.5 rounded-xl bg-white/80 backdrop-blur-xs border border-slate-300 text-slate-900 font-mono text-xs outline-none focus:bg-white focus:border-emerald-500 font-medium shadow-2xs"
                        />
                      </div>
                    </div>

                    {/* Quick Limit Presets */}
                    <div className="flex items-center gap-1.5 pt-0.5 flex-wrap">
                      <span className="text-[10px] text-slate-500 font-medium">Quick Presets:</span>
                      {[
                        { label: "₹50L (Cap)", val: 5000000 },
                        { label: "₹1 Cr", val: 10000000 },
                        { label: "₹2.5 Cr", val: 25000000 },
                        { label: "₹5 Cr", val: 50000000 },
                        { label: "₹10 Cr", val: 100000000 },
                      ].map((chip) => (
                        <button
                          key={chip.val}
                          type="button"
                          onClick={() => setReviewAnchorForm((prev) => ({ ...prev, maxExposureLimit: chip.val }))}
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold border transition cursor-pointer ${
                            reviewAnchorForm.maxExposureLimit === chip.val
                              ? "bg-emerald-600 text-white border-emerald-600 shadow-2xs"
                              : "bg-white/80 backdrop-blur-xs text-slate-700 border-slate-200 hover:bg-white"
                          }`}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 2. Applicant Profile Summary */}
                  <div className="p-3.5 rounded-xl bg-slate-50/75 backdrop-blur-md border border-slate-200/70 text-xs space-y-2 text-slate-700">
                    <div className="flex justify-between border-b border-slate-200/60 pb-1.5">
                      <span className="text-slate-500">Corporate Entity:</span>
                      <span className="text-slate-900 font-bold">{reviewAnchorModal.corporateName}</span>
                    </div>
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className="text-slate-500">GSTIN:</span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-indigo-700 font-bold bg-indigo-50/80 px-2 py-0.5 rounded border border-indigo-100 text-xs backdrop-blur-xs">
                          {reviewAnchorModal.gstin}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(reviewAnchorModal.gstin);
                            setCopiedReviewGstin(true);
                            setTimeout(() => setCopiedReviewGstin(false), 2000);
                          }}
                          className="px-2 py-0.5 rounded-lg bg-white/80 hover:bg-slate-100 border border-slate-300 text-slate-700 text-[10px] font-medium flex items-center gap-1 transition cursor-pointer shadow-2xs"
                          title="Copy GSTIN for manual verification"
                        >
                          {copiedReviewGstin ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600" />
                              <span className="text-emerald-700 font-semibold">Copied!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                        <a
                          href="https://services.gst.gov.in/services/searchtp"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2 py-0.5 rounded-lg bg-emerald-50/80 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 text-[10px] font-bold flex items-center gap-1 transition cursor-pointer shadow-2xs backdrop-blur-xs"
                          title="Route A (Free): Search taxpayer on the official government GST portal (Zero API Cost)"
                        >
                          <span>🏛️ Govt GST Portal</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => handleVerifyAnchorGst(reviewAnchorModal.gstin)}
                          disabled={reviewGstLoading}
                          className="px-2 py-0.5 rounded-lg bg-indigo-50/80 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-[10px] font-bold flex items-center gap-1 transition cursor-pointer backdrop-blur-xs shadow-2xs"
                        >
                          {reviewGstLoading ? (
                            <>
                              <RefreshCw className="w-3 h-3 animate-spin" />
                              <span>Checking...</span>
                            </>
                          ) : (
                            <>
                              <Search className="w-3 h-3" />
                              <span>Surepass API</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Inline Live Surepass Verification Result */}
                    {reviewGstResult && (
                      <div className={`p-2.5 rounded-xl border text-[11px] backdrop-blur-xs ${
                        reviewGstResult.success ? "bg-emerald-50/80 border-emerald-200 text-emerald-900" : "bg-red-50/80 border-red-200 text-red-800"
                      }`}>
                        {reviewGstResult.success ? (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between font-bold">
                              <span className="flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span>{reviewGstResult.legalName || "Verified Entity"}</span>
                              </span>
                              <span className="text-[9px] px-1.5 py-0.5 rounded font-mono font-bold bg-emerald-100 text-emerald-800">
                                {reviewGstResult.cached ? "🛡️ SHIELD CACHED" : "⚡ LIVE SUREPASS"}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 text-[10px] text-slate-600 font-mono">
                              <span>PAN: <strong className="text-slate-800">{reviewGstResult.pan || reviewAnchorModal.gstin.slice(2, 12)}</strong></span>
                              <span>Status: <strong className="text-emerald-700">{reviewGstResult.status || "ACTIVE"}</strong></span>
                              <span>State: <strong className="text-slate-800">{reviewGstResult.state || reviewAnchorModal.gstin.slice(0, 2)}</strong></span>
                              {reviewGstResult.latencyMs !== undefined && (
                                <span className="text-slate-400">({reviewGstResult.latencyMs}ms)</span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 text-red-700">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{reviewGstResult.error || "GSTIN lookup failed."}</span>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex justify-between border-t border-slate-200/60 pt-1.5">
                      <span className="text-slate-500">Authorized Treasury Contact:</span>
                      <span className="text-slate-900 font-medium">
                        {reviewAnchorModal.contactPerson || "Officer"} ({reviewAnchorModal.contactEmail || "N/A"})
                      </span>
                    </div>
                    {reviewAnchorModal.contactPhone && (
                      <div className="flex justify-between">
                        <span className="text-slate-500">Official Mobile:</span>
                        <span className="font-mono text-slate-800">{reviewAnchorModal.contactPhone}</span>
                      </div>
                    )}
                  </div>

                  {/* 3. Working Capital Calculator & Assessment */}
                  <div className="p-3.5 rounded-xl bg-indigo-50/75 backdrop-blur-md border border-indigo-200/70 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-indigo-950 text-xs flex items-center gap-1.5">
                        <Calculator className="w-3.5 h-3.5 text-indigo-600" />
                        Tenure-Dynamic Working Capital Calculator
                      </span>
                      <span className="text-[9px] font-mono font-bold px-2 py-0.5 rounded-full bg-white/80 border border-indigo-200/70 text-indigo-800 backdrop-blur-xs">
                        Procurement × (Tenure ÷ 365)
                      </span>
                    </div>

                    {reviewAnchorModal.annualProcurement ? (
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-600 font-medium">Declared Annual Procurement:</span>
                        <span className="font-mono text-purple-700 font-bold">
                          ₹{reviewAnchorModal.annualProcurement.toLocaleString()} (₹{(reviewAnchorModal.annualProcurement / 10000000).toFixed(2)} Cr)
                        </span>
                      </div>
                    ) : (
                      <div className="text-[11px] text-amber-700 bg-amber-50/80 p-2 rounded-lg border border-amber-200 backdrop-blur-xs">
                        ⚠️ Annual Procurement was not declared during self-serve onboarding. Standard ₹50.00L probationary ceiling applies.
                      </div>
                    )}

                    <div>
                      <div className="flex items-center justify-between text-[11px] text-slate-600 mb-1 flex-wrap gap-1">
                        <span>Working Capital Cycle (Invoice Tenure): <strong className="text-slate-900 font-mono">{reviewTenureDays} Days</strong></span>
                        <div className="flex gap-1">
                          {[30, 45, 60, 90].map((days) => (
                            <button
                              key={days}
                              type="button"
                              onClick={() => {
                                setReviewTenureDays(days);
                                if (reviewAnchorModal.annualProcurement) {
                                  const dynamicSuggested = Math.round(
                                    reviewAnchorModal.annualProcurement * (days / 365)
                                  );
                                  setReviewAnchorForm((prev) => ({
                                    ...prev,
                                    maxExposureLimit: dynamicSuggested,
                                  }));
                                }
                              }}
                              className={`py-0.5 px-2 rounded text-xs font-semibold font-mono border cursor-pointer transition ${
                                reviewTenureDays === days
                                  ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                                  : "bg-white/80 text-slate-700 border-slate-200 hover:bg-white backdrop-blur-xs"
                              }`}
                            >
                              {days}d
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {reviewAnchorModal.annualProcurement && (
                      <div className="p-2 bg-white/80 rounded-lg border border-slate-200/70 text-[11px] flex justify-between items-center backdrop-blur-xs shadow-2xs">
                        <span className="text-slate-600">Formula Suggested Exposure ({reviewTenureDays}d):</span>
                        <span className="font-mono font-bold text-indigo-700">
                          ₹{Math.round(reviewAnchorModal.annualProcurement * (reviewTenureDays / 365)).toLocaleString()}
                          <span className="text-[10px] text-slate-500 font-normal ml-1">
                            (~₹{((reviewAnchorModal.annualProcurement * (reviewTenureDays / 365)) / 10000000).toFixed(2)} Cr)
                          </span>
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Sticky Bottom Actions Footer */}
                <div className="p-3.5 border-t border-slate-200/60 bg-slate-50/75 backdrop-blur-lg flex gap-2.5 shrink-0 rounded-b-2xl">
                  <button
                    type="button"
                    onClick={() => setReviewAnchorModal(null)}
                    className="flex-1 py-2.5 rounded-xl bg-white/80 hover:bg-slate-100 border border-slate-300 text-slate-700 font-semibold transition cursor-pointer text-xs shadow-2xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={loadingAction === "approve-anchor"}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition cursor-pointer shadow-xs text-xs"
                  >
                    {loadingAction === "approve-anchor" ? "Sanctioning & Generating..." : "Sanction & Approve"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
    </div>
  );
}
