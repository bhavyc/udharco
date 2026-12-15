"use client";

import React, { useState, useEffect } from "react";
import {
  ShieldCheck,
  Building2,
  Wallet,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  FileText,
  PlusCircle,
  RefreshCw,
  Coins,
  Receipt,
  XCircle,
  Sparkles,
  Layers,
  ChevronRight,
  UploadCloud,
  FileCheck,
  Paperclip,
  QrCode,
  Truck,
  Check,
  FileUp,
  UserCheck,
  Eye,
  ExternalLink,
  AlertCircle,
  Copy,
  Send,
} from "lucide-react";

interface Seller {
  id: string;
  legalName: string;
  gstin: string;
  bankAccountNo: string;
  bankIfsc: string;
  enachMandateId?: string;
  enachMandateStatus?: string;
  creditLimit?: number;
  creditLimitStatus?: string;
}

interface Anchor {
  id: string;
  corporateName: string;
  gstin: string;
  creditRating: string;
  maxExposureLimit: number;
  currentExposure: number;
  status?: string;
  standardPaymentTerms?: number;
}

interface Investor {
  id: string;
  entityName: string;
  investorType: string;
  escrowBalance: number;
  fundingModel?: string;
  bankAccountNo?: string;
  bankIfsc?: string;
}

interface EscrowTx {
  id: string;
  transactionType: string;
  amount: number;
  notes: string | null;
  createdAt: string;
}

interface SettlementRecord {
  id: string;
  totalReceived: number;
  investorPrincipalPaid: number;
  investorInterestPaid: number;
  platformFeeDeducted: number;
  sellerMarginReturned: number;
  shortfallAmount: number;
  recourseTriggered: boolean;
  settledAt: string;
}

interface Invoice {
  id: string;
  sellerId?: string;
  anchorId?: string;
  invoiceNumber: string;
  financialYear: string;
  totalAmount: number;
  tenureDays: number;
  marginHoldPct: number;
  marginHeldAmount: number;
  upfrontDisbursedAmount: number;
  platformFeePct: number;
  discountRatePa: number;
  recourseType: string;
  status: string;
  poNumber: string | null;
  ewayBillNo: string | null;
  invoiceDocumentUrl?: string | null;
  invoiceDocumentName?: string | null;
  pricingModel?: string;
  irn?: string;
  irnVerified?: boolean;
  cersaiSecurityId?: string;
  cersaiStatus?: string;
  noaSentAt?: string;
  anchorReminderCount?: number;
  lastReminderSentAt?: string;
  invoiceHash: string;
  virtualAccountNumber?: string;
  seller: Seller;
  anchor: Anchor;
  fundingBids?: Array<{
    id: string;
    fundedAmount: number;
    expectedReturn: number;
    status: string;
    fundingModel?: string;
    paymentReference?: string;
    designatedVan?: string;
    investor?: Investor;
  }>;
  escrowTransactions?: EscrowTx[];
  settlementRecord?: SettlementRecord | null;
  createdAt: string;
}

export interface CurrentUser {
  userId: string;
  role: "SELLER" | "ANCHOR" | "INVESTOR";
  entityId: string;
  email?: string;
  mobile?: string;
  entityName?: string;
}

interface Props {
  currentUser?: CurrentUser;
  initialSellers: Seller[];
  initialAnchors: Anchor[];
  initialInvestors: Investor[];
  initialInvoices: Invoice[];
}

const formatINR = (val: number | null | undefined): string => {
  if (val === null || val === undefined || isNaN(val)) return "0";
  return Math.round(val).toLocaleString("en-IN");
};

export default function DashboardClient({
  currentUser,
  initialSellers,
  initialAnchors,
  initialInvestors,
  initialInvoices,
}: Props) {
  const [invoices, setInvoices] = useState<Invoice[]>(initialInvoices);
  const [sellers] = useState<Seller[]>(initialSellers);
  const [anchors, setAnchors] = useState<Anchor[]>(initialAnchors);
  const [investors, setInvestors] = useState<Investor[]>(initialInvestors);

  const [filter, setFilter] = useState<string>("ALL");
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [notification, setNotification] = useState<{ type: "success" | "error" | "info"; msg: string } | null>(null);

  // Upload Modal State
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isLateBreakdownOpen, setIsLateBreakdownOpen] = useState(false);
  const [showLateLearnMore, setShowLateLearnMore] = useState(false);
  const [estimateData, setEstimateData] = useState<{
    discountRatePa: number;
    tenureDays: number;
    scenarios: {
      onTime: { days: number; interest: number; marginBack: number; diff: number };
      late15: { days: number; interest: number; marginBack: number; diff: number };
      late30: { days: number; interest: number; marginBack: number; diff: number };
    };
  } | null>(null);
  const [auditEstimateData, setAuditEstimateData] = useState<{
    discountRatePa: number;
    scenarios: { onTime: { days: number; marginBack: number } };
  } | null>(null);
  const [attachedFile, setAttachedFile] = useState<{
    name: string;
    size: string;
    dataUrl?: string;
  } | null>(null);

  const [uploadForm, setUploadForm] = useState({
    invoiceNumber: "",
    sellerId: currentUser?.role === "SELLER" ? currentUser.entityId : initialSellers[0]?.id || "",
    anchorId: initialAnchors[0]?.id || "",
    totalAmount: 0,
    tenureDays: 90,
    poNumber: "",
    ewayBillNo: "",
    irn: "",
    pricingModel: "NET_DISBURSED",
    recourseType: "RECOURSE",
    financialYear: "",
  });

  // State for Inline Vendor-Push Corporate Onboarding
  const [buyerMode, setBuyerMode] = useState<"EXISTING" | "NEW">("EXISTING");
  const [newBuyerForm, setNewBuyerForm] = useState({
    gstin: "",
    corporateName: "",
    contactEmail: "",
    contactPerson: "",
    contactPhone: "",
    standardPaymentTerms: 30,
  });
  const [isVerifyingGst, setIsVerifyingGst] = useState(false);
  const [newBuyerNoticeModal, setNewBuyerNoticeModal] = useState<{
    noticeUrl: string;
    buyerName: string;
    buyerEmail: string;
    invoiceNumber: string;
    amount: number;
  } | null>(null);

  const handleVerifyNewBuyerGst = async () => {
    const clean = newBuyerForm.gstin.trim().toUpperCase();
    if (clean.length !== 15) {
      showToast("error", "Please enter a valid 15-character GSTIN.");
      return;
    }
    setIsVerifyingGst(true);
    try {
      const res = await fetch("/api/v1/kyc/gst-lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gstin: clean }),
      });
      const data = await res.json();
      if (data.success && data.data?.legalName) {
        setNewBuyerForm((prev) => ({
          ...prev,
          corporateName: data.data.legalName,
        }));
        showToast("success", `GST Verified: ${data.data.legalName}`);
      } else {
        showToast("error", data.error || "GSTIN lookup failed.");
      }
    } catch (e: any) {
      showToast("error", e.message);
    } finally {
      setIsVerifyingGst(false);
    }
  };

  const [isVerifyingIrn, setIsVerifyingIrn] = useState(false);
  const [irnVerifyStatus, setIrnVerifyStatus] = useState<"IDLE" | "VERIFIED" | "INVALID" | "EXEMPT">("IDLE");

  const handleVerifyIrnLive = async (irnValue?: string) => {
    const targetIrn = (irnValue !== undefined ? irnValue : uploadForm.irn).trim();
    if (!targetIrn) {
      setIrnVerifyStatus("EXEMPT");
      return;
    }
    if (targetIrn.length !== 64) {
      setIrnVerifyStatus("INVALID");
      return;
    }
    setIsVerifyingIrn(true);
    try {
      const buyerGstin = buyerMode === "NEW"
        ? newBuyerForm.gstin.trim().toUpperCase()
        : anchors.find((a) => a.id === uploadForm.anchorId)?.gstin;
      const res = await fetch("/api/v1/invoices/verify-irn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          irn: targetIrn,
          invoiceAmount: uploadForm.totalAmount,
          buyerGstin,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success && data.verification?.isValid) {
        setIrnVerifyStatus("VERIFIED");
        showToast("success", data.message || "e-Invoice IRN verified with Government IRP.");
      } else {
        setIrnVerifyStatus("INVALID");
        showToast("error", data.message || data.error || "IRN verification failed.");
      }
    } catch (err: any) {
      setIrnVerifyStatus("INVALID");
      showToast("error", "Failed to connect to IRP verification gateway.");
    } finally {
      setIsVerifyingIrn(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const sizeStr = file.size > 1024 * 1024 ? `${(file.size / (1024 * 1024)).toFixed(1)} MB` : `${Math.round(file.size / 1024)} KB`;
      const reader = new FileReader();
      reader.onload = () => {
        setAttachedFile({
          name: file.name,
          size: sizeStr,
          dataUrl: reader.result as string,
        });
      };
      reader.readAsDataURL(file);
    }
  };

  // Settle Modal State
  const [settleInvoice, setSettleInvoice] = useState<Invoice | null>(null);
  const [repaymentType, setRepaymentType] = useState<"FULL" | "PARTIAL" | "DEFAULT">("FULL");
  const [partialAmount, setPartialAmount] = useState<number>(0);

  // Phase 4: Seller Offer Review & Aadhaar e-Sign Modal State
  const [esignInvoice, setEsignInvoice] = useState<Invoice | null>(null);
  const [aadhaarOtp, setAadhaarOtp] = useState<string>("");
  const [isAgreedTerms, setIsAgreedTerms] = useState<boolean>(false);

  // Phase 5: Investor Invoice-by-Invoice Direct Funding (Zero-Pool Risk) Modal State
  const [directFundInvoice, setDirectFundInvoice] = useState<Invoice | null>(null);
  const [isPerInvoiceAgreed, setIsPerInvoiceAgreed] = useState<boolean>(true);

  // Audit Modal State
  const [auditInvoice, setAuditInvoice] = useState<Invoice | null>(null);

  useEffect(() => {
    if (!isUploadOpen || !uploadForm.totalAmount || uploadForm.totalAmount <= 0) {
      setEstimateData(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/v1/invoices/estimate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            totalAmount: uploadForm.totalAmount,
            anchorId: uploadForm.anchorId,
            tenureDays: uploadForm.tenureDays || 60,
          }),
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          if (data.success) setEstimateData(data);
        }
      } catch {
        // Ignore aborted fetches
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isUploadOpen, uploadForm.totalAmount, uploadForm.anchorId, uploadForm.tenureDays]);

  useEffect(() => {
    if (!auditInvoice || (auditInvoice.status !== "LISTED" && auditInvoice.status !== "FUNDED")) {
      setAuditEstimateData(null);
      return;
    }
    const controller = new AbortController();
    fetch("/api/v1/invoices/estimate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        totalAmount: auditInvoice.totalAmount,
        anchorId: auditInvoice.anchorId,
        tenureDays: auditInvoice.tenureDays || 60,
      }),
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success) setAuditEstimateData(data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [auditInvoice]);

  const refreshInvoices = async () => {
    try {
      const res = await fetch("/api/v1/invoices");
      const data = await res.json();
      if (data.data) {
        setInvoices(data.data);
      }
    } catch (e) {
      console.error("Refresh failed:", e);
    }
  };

  const showToast = (type: "success" | "error" | "info", msg: string) => {
    setNotification({ type, msg });
    setTimeout(() => setNotification(null), 6000);
  };

  // 1. Submit Invoice
  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadForm.totalAmount || uploadForm.totalAmount <= 0) {
      showToast("error", "Please enter a valid invoice bill amount.");
      return;
    }
    if (isUploadAmountExceeded) {
      showToast("error", `Invoice amount exceeds maximum allowed credit line of ₹${formatINR(effectiveMaxLimit)}.`);
      return;
    }
    if (!attachedFile) {
      showToast("error", "Please upload a Tax Invoice document (PDF/Image) as proof.");
      return;
    }
    if (uploadForm.irn && uploadForm.irn.trim().length > 0 && uploadForm.irn.trim().length !== 64) {
      showToast("error", "IRN must be a valid 64-character hexadecimal hash, or leave it blank if exempt (turnover < ₹5 Cr).");
      return;
    }

    setLoadingAction("upload");
    try {
      const payload: any = {
        ...uploadForm,
        invoiceDocumentName: attachedFile.name,
        invoiceDocumentUrl: attachedFile.dataUrl || `local-upload://${attachedFile.name}`,
      };

      if (buyerMode === "NEW") {
        if (!newBuyerForm.gstin.trim() || !newBuyerForm.corporateName.trim() || !newBuyerForm.contactEmail.trim()) {
          showToast("error", "Buyer GSTIN, Corporate Legal Name, and Treasury Email are required.");
          setLoadingAction(null);
          return;
        }
        payload.newBuyer = {
          ...newBuyerForm,
          gstin: newBuyerForm.gstin.trim().toUpperCase(),
        };
        delete payload.anchorId;
      }

      const res = await fetch("/api/v1/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", data.message || data.error || "Invoice submission failed.");
      } else {
        showToast("success", `Invoice #${uploadForm.invoiceNumber} uploaded with IRN shield.`);
        setIsUploadOpen(false);

        if (data.isNewBuyer && data.noticeUrl) {
          setNewBuyerNoticeModal({
            noticeUrl: data.noticeUrl,
            buyerName: newBuyerForm.corporateName || "Corporate Buyer",
            buyerEmail: newBuyerForm.contactEmail,
            invoiceNumber: uploadForm.invoiceNumber,
            amount: uploadForm.totalAmount,
          });
        }

        setUploadForm((prev) => ({
          ...prev,
          invoiceNumber: "",
          irn: "",
          totalAmount: 0,
          poNumber: "",
          ewayBillNo: "",
        }));
        setNewBuyerForm({
          gstin: "",
          corporateName: "",
          contactEmail: "",
          contactPerson: "",
          contactPhone: "",
          standardPaymentTerms: 30,
        });
        setBuyerMode("EXISTING");
        await refreshInvoices();
      }
    } catch (err: any) {
      showToast("error", err.message);
    } finally {
      setLoadingAction(null);
    }
  };

  // 2. Step 1: Verify & Generate NOA
  const handleVerify = async (inv: Invoice) => {
    setLoadingAction(`verify-${inv.id}`);
    try {
      const res = await fetch(`/api/v1/invoices/${inv.id}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adminNotes: "GST and E-Way bill verified via government API." }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", data.error || "Verification failed.");
      } else {
        showToast("success", `Invoice #${inv.invoiceNumber} verified! Notice of Assignment (NOA) issued to Anchor.`);
        await refreshInvoices();
      }
    } catch (err: any) {
      showToast("error", err.message);
    } finally {
      setLoadingAction(null);
    }
  };

  // 3. Step 2: Anchor Approve NOA
  const handleAnchorConfirm = async (inv: Invoice) => {
    setLoadingAction(`anchor-${inv.id}`);
    try {
      const res = await fetch(`/api/v1/invoices/${inv.id}/anchor-confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmedBy: "Authorized Supply Chain Officer" }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", data.message || data.error || "Anchor confirmation failed.");
      } else {
        showToast("success", `Anchor accepted NOA! Exposure allocated & Invoice listed for investor funding.`);
        await refreshInvoices();
      }
    } catch (err: any) {
      showToast("error", err.message);
    } finally {
      setLoadingAction(null);
    }
  };

  // 4. Step 3: Investor Commit Funding (Per-Transaction Pull Model)
  const handleFund = async (inv: Invoice) => {
    setLoadingAction(`fund-${inv.id}`);
    try {
      const investorId = investors[0]?.id;
      const res = await fetch(`/api/v1/invoices/${inv.id}/fund`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          investorId,
          fundingModel: "PER_INVOICE_PULL",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", data.message || data.error || "Funding commitment failed.");
      } else {
        showToast("success", `Funding commitment recorded! Invoice is now Awaiting Bank Remittance into dedicated VAN.`);
        setDirectFundInvoice(null);
        await refreshInvoices();
      }
    } catch (err: any) {
      showToast("error", err.message);
    } finally {
      setLoadingAction(null);
    }
  };

  // 5. Step 4: Settle Waterfall
  const handleSettleSubmit = async () => {
    if (!settleInvoice) return;
    setLoadingAction(`settle-${settleInvoice.id}`);
    try {
      const repaymentAmount =
        repaymentType === "FULL"
          ? settleInvoice.totalAmount
          : repaymentType === "PARTIAL"
          ? partialAmount
          : 0;

      const res = await fetch(`/api/v1/invoices/${settleInvoice.id}/settle`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repaymentAmount,
          isDefault: repaymentType === "DEFAULT",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", data.error || "Settlement failed.");
      } else {
        showToast(
          "success",
          `Waterfall executed! Investor paid: ${data.waterfallSummary.investorPayout.totalCredited}. ${data.waterfallSummary.notes}`
        );
        setSettleInvoice(null);
        await refreshInvoices();
      }
    } catch (err: any) {
      showToast("error", err.message);
    } finally {
      setLoadingAction(null);
    }
  };

  const filteredInvoices = invoices.filter((inv) => {
    if (filter === "ALL") return true;
    return inv.status === filter;
  });

  const totalEscrow = investors.reduce((sum, inv) => sum + inv.escrowBalance, 0);
  const totalVolume = invoices.reduce((sum, inv) => sum + inv.totalAmount, 0);
  const activeExposure = anchors.reduce((sum, a) => sum + a.currentExposure, 0);

  // Tenant-isolated calculations for role-specific dashboard metrics
  const sellerInvoices = invoices.filter(
    (i) => !currentUser?.entityId || currentUser.role !== "SELLER" || (i.sellerId || i.seller?.id) === currentUser.entityId
  );
  const totalAdvancesDisbursed = sellerInvoices
    .filter((i) => i.status === "FUNDED" || i.status === "SETTLED")
    .reduce((sum, i) => sum + (i.upfrontDisbursedAmount || i.totalAmount * 0.84), 0);
  const totalMarginHeld = sellerInvoices
    .filter((i) => i.status === "FUNDED")
    .reduce((sum, i) => sum + (i.marginHeldAmount || i.totalAmount * 0.15), 0);
  const sellerTotalVolume = sellerInvoices.reduce((sum, i) => sum + i.totalAmount, 0);

  // Dynamic Upload Limit Calculations
  const selectedUploadSeller = sellers.find((s) => s.id === (currentUser?.role === "SELLER" ? currentUser.entityId : uploadForm.sellerId)) || sellers[0];
  const selectedUploadAnchor = anchors.find((a) => a.id === uploadForm.anchorId) || anchors[0];

  const sellerLimit = selectedUploadSeller?.creditLimit && selectedUploadSeller.creditLimit > 0
    ? selectedUploadSeller.creditLimit
    : 5000000;

  const sellerActiveExposure = sellerInvoices
    .filter((i) => i.status !== "SETTLED" && i.status !== "REJECTED" && i.status !== "DISPUTED")
    .reduce((sum, i) => sum + i.totalAmount, 0);
  const sellerHeadroom = Math.max(0, sellerLimit - sellerActiveExposure);

  const readyForFundingCount = invoices.filter(
    (i) => i.status === "LISTED" || i.status === "ANCHOR_CONFIRMED"
  ).length;
  const totalFundedByInvestor = invoices
    .filter((i) => i.status === "FUNDED" || i.status === "SETTLED")
    .reduce((sum, i) => sum + (i.upfrontDisbursedAmount || i.totalAmount * 0.84), 0);

  const anchorExposureAvailable = selectedUploadAnchor?.maxExposureLimit && selectedUploadAnchor.maxExposureLimit > 0
    ? Math.max(0, selectedUploadAnchor.maxExposureLimit - (selectedUploadAnchor.currentExposure || 0))
    : 5000000;

  const effectiveMaxLimit = buyerMode === "NEW"
    ? sellerLimit
    : Math.min(sellerLimit, anchorExposureAvailable > 0 ? anchorExposureAvailable : sellerLimit);
  const isUploadAmountExceeded = uploadForm.totalAmount > effectiveMaxLimit;

  return (
    <div className="space-y-8 font-sans">
      {/* Toast Notification */}
      {notification && (
        <div
          className={`fixed bottom-6 right-6 z-50 max-w-md p-4 rounded-xl shadow-xl border flex items-start gap-3 transition-all animate-in slide-in-from-bottom duration-300 ${
            notification.type === "success"
              ? "bg-white text-emerald-900 border-emerald-300 shadow-emerald-500/10"
              : notification.type === "error"
              ? "bg-white text-red-900 border-red-300 shadow-red-500/10"
              : "bg-white text-sky-900 border-sky-300 shadow-sky-500/10"
          }`}
        >
          {notification.type === "success" ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : notification.type === "error" ? (
            <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />
          )}
          <div className="text-xs leading-relaxed font-semibold">{notification.msg}</div>
        </div>
      )}

      {/* Executive Treasury Header & Quick Action Hub */}
      <section className="bg-white border border-slate-200/90 rounded-2xl sm:rounded-3xl p-4 sm:p-7 shadow-xs space-y-5 sm:space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-5 pb-4 sm:pb-5 border-b border-slate-100">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold uppercase tracking-wider bg-slate-900 text-white shadow-xs">
                Treasury Portal
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                RBI Regulated Escrow Network
              </span>
            </div>
            <h2 className="text-lg sm:text-2xl font-black text-slate-900 tracking-tight">
              B2B Working Capital & Factoring Exchange
            </h2>
            <p className="text-xs text-slate-500 font-medium max-w-2xl hidden sm:block">
              Unlock up to 84% immediate cash advances against corporate-approved receivables. Automated settlement waterfall powered by virtual escrow.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 shrink-0">
            {(!currentUser || currentUser.role === "SELLER") && (
              <button
                type="button"
                onClick={() => setIsUploadOpen(true)}
                className="w-full sm:w-auto justify-center inline-flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-md shadow-slate-900/15 hover:shadow-lg transition-all duration-200 cursor-pointer ring-1 ring-white/10"
              >
                <PlusCircle className="w-4 h-4 text-emerald-400" />
                <span>+ Upload Invoice for Advance</span>
              </button>
            )}
            <button
              type="button"
              onClick={refreshInvoices}
              className="p-2.5 rounded-xl border border-slate-200 hover:border-slate-300 bg-slate-50 hover:bg-white text-slate-700 shadow-2xs transition cursor-pointer"
              title="Refresh ledger data"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 3-Stage Clearing Pipeline */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-2 hover:bg-white hover:border-emerald-300 transition-all duration-200 group">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 font-mono">Stage 01</span>
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded-md">Instant Validation</span>
            </div>
            <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <div className="h-6 w-6 rounded-lg bg-emerald-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                1
              </div>
              <span>Upload GST Tax Invoice</span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed font-medium">
              MSME uploads invoice. System auto-verifies NIC IRN, duplicate checks, and allocates unique Virtual Escrow Account (VAN).
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-2 hover:bg-white hover:border-sky-300 transition-all duration-200 group">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 font-mono">Stage 02</span>
              <span className="text-[10px] font-bold text-sky-700 bg-sky-100/70 px-2 py-0.5 rounded-md">Notice of Assignment</span>
            </div>
            <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <div className="h-6 w-6 rounded-lg bg-sky-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                2
              </div>
              <span>Corporate Delivery Acknowledgment</span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed font-medium">
              Digital NOA issued to Corporate Treasury via WhatsApp/Email. Buyer confirms commercial delivery of goods or services.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-2 hover:bg-white hover:border-purple-300 transition-all duration-200 group">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 font-mono">Stage 03</span>
              <span className="text-[10px] font-bold text-purple-700 bg-purple-100/70 px-2 py-0.5 rounded-md">Same-Day Payout</span>
            </div>
            <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <div className="h-6 w-6 rounded-lg bg-purple-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                3
              </div>
              <span>84% Advance in Bank + CERSAI</span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed font-medium">
              Institutional Funder deposits 84% upfront liquidity into MSME Current Account. Security interest registered on central CERSAI registry.
            </p>
          </div>
        </div>
      </section>

      {/* Top Metrics Row - STRICTLY ROLE-BASED TENANT ISOLATION */}
      {currentUser?.role === "SELLER" ? (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
          {/* Card 1: Sanctioned Working Capital Limit */}
          <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl shadow-xs hover:shadow-md transition-all">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Sanctioned Credit Limit</span>
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
                <ShieldCheck className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl sm:text-3xl font-black text-slate-900 mt-3 font-mono tracking-tight">
              ₹{formatINR(sellerLimit)}
            </div>
            <div className="text-xs text-emerald-700 font-bold mt-1 flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
              Headroom: ₹{formatINR(sellerHeadroom)}
            </div>
          </div>

          {/* Card 2: Advances Disbursed to Bank Current Account */}
          <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl shadow-xs hover:shadow-md transition-all">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Cash Advances Disbursed (84%)</span>
              <div className="p-2.5 rounded-xl bg-sky-50 text-sky-700 border border-sky-200">
                <Wallet className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl sm:text-3xl font-black text-slate-900 mt-3 font-mono tracking-tight">
              ₹{formatINR(totalAdvancesDisbursed)}
            </div>
            <div className="text-xs text-slate-500 mt-1 font-medium flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              Credited to Bank Current A/c
            </div>
          </div>

          {/* Card 3: 15% Margin in Escrow */}
          <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl shadow-xs hover:shadow-md transition-all">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Margin in Escrow (15%)</span>
              <div className="p-2.5 rounded-xl bg-amber-50 text-amber-700 border border-amber-200">
                <Layers className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl sm:text-3xl font-black text-amber-800 mt-3 font-mono tracking-tight">
              ₹{formatINR(totalMarginHeld)}
            </div>
            <div className="text-xs text-amber-700 font-medium mt-1">
              Releases on Buyer Settlement
            </div>
          </div>

          {/* Card 4: My Total Factored Invoices */}
          <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl shadow-xs hover:shadow-md transition-all">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">My Factored Volume</span>
              <div className="p-2.5 rounded-xl bg-purple-50 text-purple-700 border border-purple-200">
                <Coins className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl sm:text-3xl font-black text-slate-900 mt-3 font-mono tracking-tight">
              ₹{formatINR(sellerTotalVolume)}
            </div>
            <div className="text-xs text-emerald-700 mt-1 font-bold flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              {sellerInvoices.length} Registered Invoices
            </div>
          </div>
        </section>
      ) : currentUser?.role === "ANCHOR" ? (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
          {(() => {
            const currentAnchor = anchors.find((a) => a.id === currentUser.entityId) || anchors[0];
            const cap = currentAnchor?.maxExposureLimit || 0;
            const used = currentAnchor?.currentExposure || 0;
            const headroom = Math.max(0, cap - used);
            const utilPct = cap > 0 ? ((used / cap) * 100).toFixed(1) : "0.0";
            const pendingCount = invoices.filter((i) => i.status === "VERIFIED").length;

            return (
              <>
                <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl shadow-xs hover:shadow-md transition-all">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Approved Facility Line</span>
                    <div className="p-2.5 rounded-xl bg-sky-50 text-sky-700 border border-sky-200">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-2xl sm:text-3xl font-black text-slate-900 mt-3 font-mono tracking-tight">
                    {cap >= 10000000 ? `₹${(cap / 10000000).toFixed(2)} Cr` : `₹${(cap / 100000).toFixed(1)} Lakh`}
                  </div>
                  <div className="text-xs text-slate-500 mt-1 font-medium">Sanctioned Treasury Cap</div>
                </div>

                <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl shadow-xs hover:shadow-md transition-all">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Facility Utilized</span>
                    <div className="p-2.5 rounded-xl bg-amber-50 text-amber-700 border border-amber-200">
                      <Layers className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-2xl sm:text-3xl font-black text-slate-900 mt-3 font-mono tracking-tight">
                    {used >= 10000000 ? `₹${(used / 10000000).toFixed(2)} Cr` : `₹${(used / 100000).toFixed(1)} Lakh`}
                  </div>
                  <div className="text-xs text-amber-700 font-bold mt-1 flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-500"></span>
                    {utilPct}% Pool Utilization
                  </div>
                </div>

                <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl shadow-xs hover:shadow-md transition-all">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Available Headroom</span>
                    <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <Wallet className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-2xl sm:text-3xl font-black text-emerald-700 mt-3 font-mono tracking-tight">
                    {headroom >= 10000000 ? `₹${(headroom / 10000000).toFixed(2)} Cr` : `₹${(headroom / 100000).toFixed(1)} Lakh`}
                  </div>
                  <div className="text-xs text-emerald-700 font-bold mt-1 flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    Open for Supplier Invoices
                  </div>
                </div>

                <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl shadow-xs hover:shadow-md transition-all">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Awaiting Confirmation</span>
                    <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200">
                      <FileText className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-2xl sm:text-3xl font-black text-indigo-700 mt-3 font-mono tracking-tight">
                    {pendingCount}
                  </div>
                  <div className="text-xs text-slate-500 mt-1 font-medium">Invoices Ready for Approval</div>
                </div>
              </>
            );
          })()}
        </section>
      ) : currentUser?.role === "INVESTOR" ? (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
          {/* Investor View */}
          <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl shadow-xs hover:shadow-md transition-all">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Funding Architecture</span>
              <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200">
                <ShieldCheck className="w-4 h-4" />
              </div>
            </div>
            <div className="text-xl sm:text-2xl font-black text-indigo-700 mt-3 tracking-tight">
              Per-Transaction Pull
            </div>
            <div className="text-xs text-emerald-700 font-bold mt-1 flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              Zero-Pool Risk • Direct-to-VAN Rails
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl shadow-xs hover:shadow-md transition-all">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Capital Deployed</span>
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
                <Coins className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl sm:text-3xl font-black text-slate-900 mt-3 font-mono tracking-tight">
              ₹{(totalFundedByInvestor / 10000000).toFixed(2)} Cr
            </div>
            <div className="text-xs text-emerald-700 mt-1 font-medium">Active Advances in Circulation</div>
          </div>

          <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl shadow-xs hover:shadow-md transition-all">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Net Annualized Return</span>
              <div className="p-2.5 rounded-xl bg-purple-50 text-purple-700 border border-purple-200">
                <Sparkles className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl sm:text-3xl font-black text-purple-700 mt-3 font-mono tracking-tight">
              11.0% - 14.0%
            </div>
            <div className="text-xs text-slate-500 mt-1 font-medium">Priority #1 Senior Debt</div>
          </div>

          <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl shadow-xs hover:shadow-md transition-all">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Ready for Funding</span>
              <div className="p-2.5 rounded-xl bg-sky-50 text-sky-700 border border-sky-200">
                <FileText className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl sm:text-3xl font-black text-sky-700 mt-3 font-mono tracking-tight">
              {readyForFundingCount}
            </div>
            <div className="text-xs text-sky-700 font-medium mt-1">Confirmed Invoices Awaiting Capital</div>
          </div>
        </section>
      ) : null}

      {/* Main Table Section */}
      <section className="glass-3d-card p-6 md:p-8 rounded-3xl space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/60 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
              </span>
              Live Invoice Discounting Ledger
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Review invoices, approve supplier deliveries, or disburse cash advances in real-time.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={async () => {
                setLoadingAction("reminders");
                try {
                  const res = await fetch("/api/v1/invoices/process-anchor-reminders", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ simulatedDaysElapsed: 3 }),
                  });
                  const data = await res.json();
                  showToast("info", `Anchor Engine: ${data.message} ${data.actions?.[0]?.message || ""}`);
                  await refreshInvoices();
                } catch (e: any) {
                  showToast("error", e.message);
                } finally {
                  setLoadingAction(null);
                }
              }}
              disabled={loadingAction === "reminders"}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/60 hover:bg-white/90 text-slate-700 text-xs font-semibold border border-white/80 backdrop-blur-xs shadow-2xs transition cursor-pointer"
              title="Auto-triggers follow-up reminders or timeout handling"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingAction === "reminders" ? "animate-spin" : ""}`} />
              Auto Follow-up Engine
            </button>
            {(!currentUser || currentUser.role === "SELLER") && (
              <button
                onClick={() => setIsUploadOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs tracking-wide shadow-md shadow-emerald-600/20 hover:shadow-lg transition cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                Upload New Invoice
              </button>
            )}
            <button
              onClick={refreshInvoices}
              className="p-2 rounded-xl bg-white/60 hover:bg-white/90 text-slate-600 hover:text-slate-900 border border-white/80 backdrop-blur-xs shadow-2xs transition cursor-pointer"
              title="Refresh ledger"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-2 text-xs no-scrollbar">
          {["ALL", "UPLOADED", "VERIFIED", "LISTED", "AWAITING_REMITTANCE", "FUNDED", "SETTLED"].map((f) => {
            const count = invoices.filter((i) => (f === "ALL" ? true : i.status === f)).length;
            const labelMap: Record<string, string> = {
              ALL: "All Invoices",
              UPLOADED: "New Uploads",
              VERIFIED: "Awaiting Buyer Approval",
              LISTED: "Ready for Funding",
              AWAITING_REMITTANCE: "Awaiting Bank Remittance",
              FUNDED: "Cash Disbursed",
              SETTLED: "Fully Settled",
            };
            return (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 sm:px-3.5 py-1.5 rounded-xl font-bold transition-all duration-200 cursor-pointer text-xs flex items-center gap-1.5 shrink-0 ${
                  filter === f
                    ? "bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white shadow-md shadow-slate-900/20 ring-1 ring-white/20"
                    : "bg-white/70 hover:bg-white/95 text-slate-600 hover:text-slate-900 border border-white/80 backdrop-blur-md shadow-2xs hover:shadow-xs"
                }`}
              >
                <span>{labelMap[f] || f}</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                  filter === f ? "bg-white/20 text-white" : "bg-slate-200/70 text-slate-600 font-mono"
                }`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Invoices Table */}
        <div className="sm:hidden text-[10px] text-slate-400 text-right pr-2 pb-1">← Scroll table horizontally →</div>
        <div className="overflow-x-auto rounded-2xl border border-white/80 bg-white/75 backdrop-blur-md shadow-xs ring-1 ring-black/5 -mx-1 sm:mx-0">
          <table className="w-full min-w-[760px] text-left text-sm text-slate-700">
            <thead className="bg-white/90 backdrop-blur-md text-[11px] uppercase font-black text-slate-600 border-b border-slate-200/80 tracking-wider">
              <tr>
                <th className="py-3 px-4">Invoice #</th>
                {currentUser?.role !== "SELLER" && <th className="py-3 px-4">Seller MSME</th>}
                <th className="py-3 px-4">Buyer Entity</th>
                <th className="py-3 px-4">Bill Amount</th>
                <th className="py-3 px-4">Upfront 84% Cash</th>
                <th className="py-3 px-4">Escrow Margin 15%</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-center">Action Required</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white font-sans text-xs">
              {filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={currentUser?.role === "SELLER" ? 7 : 8} className="py-12 text-center text-slate-500 font-medium">
                    No invoices found for filter &quot;{filter}&quot;
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/80 transition duration-150">
                    <td className="py-3.5 px-4 font-bold text-slate-900 font-mono">
                      <div className="flex items-center gap-1.5">
                        <span>{inv.invoiceNumber}</span>
                        <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-sans font-semibold">
                          {inv.recourseType === "RECOURSE" ? "REC" : "NON-REC"}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-normal mt-0.5">PO: {inv.poNumber || "N/A"}</div>
                    </td>
                    {currentUser?.role !== "SELLER" && (
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-800">{inv.seller.legalName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">{inv.seller.gstin}</div>
                      </td>
                    )}
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-sky-800">{inv.anchor.corporateName}</div>
                      <div className="text-[11px] text-sky-600 font-medium">Rating: {inv.anchor.creditRating}</div>
                    </td>
                    <td suppressHydrationWarning className="py-3.5 px-4 font-bold text-slate-900 font-mono">
                      ₹{formatINR(inv.totalAmount)}
                    </td>
                    <td suppressHydrationWarning className="py-3.5 px-4 font-bold text-emerald-700 font-mono">
                      ₹{formatINR(inv.upfrontDisbursedAmount)}
                    </td>
                    <td suppressHydrationWarning className="py-3.5 px-4 font-semibold text-amber-700 font-mono">
                      ₹{formatINR(inv.marginHeldAmount)}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-full border ${
                          inv.status === "SETTLED"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : inv.status === "FUNDED"
                            ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                            : inv.status === "LISTED"
                            ? "bg-purple-50 text-purple-700 border-purple-200"
                            : inv.status === "VERIFIED"
                            ? "bg-sky-50 text-sky-700 border-sky-200"
                            : inv.status === "DEFAULTED"
                            ? "bg-red-50 text-red-700 border-red-200"
                            : inv.status === "AWAITING_REMITTANCE"
                            ? "bg-amber-50 text-amber-800 border-amber-300 font-bold"
                            : "bg-amber-50 text-amber-700 border-amber-200"
                        }`}
                      >
                        {inv.status === "SETTLED"
                          ? "✓ Settled & Complete"
                          : inv.status === "FUNDED"
                          ? "Cash Disbursed"
                          : inv.status === "AWAITING_REMITTANCE"
                          ? "⏳ Awaiting Bank Remittance"
                          : inv.status === "LISTED"
                          ? "Ready for Bank"
                          : inv.status === "VERIFIED"
                          ? "Awaiting Buyer"
                          : inv.status === "UPLOADED"
                          ? "Uploaded (Pending)"
                          : inv.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      {/* Step 1: UPLOADED ➔ Verify */}
                      {inv.status === "UPLOADED" && (
                        currentUser?.role === "SELLER" ? (
                          <span className="text-xs text-slate-500 font-medium">
                            Pending Verification
                          </span>
                        ) : (
                          <button
                            disabled={loadingAction === `verify-${inv.id}`}
                            onClick={() => handleVerify(inv)}
                            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition cursor-pointer flex items-center gap-1.5 mx-auto"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Verify & Issue NOA
                          </button>
                        )
                      )}

                      {/* Step 2: VERIFIED ➔ Anchor Confirm */}
                      {inv.status === "VERIFIED" && (
                        currentUser?.role === "ANCHOR" ? (
                          <div className="flex items-center gap-1.5 justify-center">
                            <button
                              disabled={loadingAction === `anchor-${inv.id}`}
                              onClick={() => handleAnchorConfirm(inv)}
                              className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs shadow-xs transition cursor-pointer flex items-center gap-1"
                            >
                              <Building2 className="w-3.5 h-3.5" />
                              Approve Delivery
                            </button>
                            <button
                              disabled={loadingAction === `anchor-${inv.id}`}
                              onClick={async () => {
                                setLoadingAction(`anchor-${inv.id}`);
                                try {
                                  const res = await fetch(`/api/v1/invoices/${inv.id}/anchor-reject`, { method: "POST" });
                                  const d = await res.json();
                                  if (!res.ok) throw new Error(d.error || "Rejection failed");
                                  showToast("info", "Invoice rejected by Anchor.");
                                  await refreshInvoices();
                                } catch (e: any) {
                                  showToast("error", e.message);
                                } finally {
                                  setLoadingAction(null);
                                }
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs border border-red-200 transition cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs font-semibold text-sky-700">
                            Waiting for Buyer
                          </span>
                        )
                      )}

                      {/* Step 3: LISTED ➔ Investor Fund or Seller Review */}
                      {inv.status === "LISTED" && (
                        currentUser?.role === "INVESTOR" ? (
                          <button
                            disabled={loadingAction === `fund-${inv.id}`}
                            onClick={() => {
                              setDirectFundInvoice(inv);
                              setIsPerInvoiceAgreed(true);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition cursor-pointer flex items-center gap-1.5 mx-auto"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Commit Allocation
                          </button>
                        ) : currentUser?.role === "SELLER" ? (
                          <button
                            disabled={loadingAction === `fund-${inv.id}`}
                            onClick={() => {
                              setEsignInvoice(inv);
                              setAadhaarOtp("682910");
                              setIsAgreedTerms(true);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition cursor-pointer flex items-center gap-1.5 mx-auto"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            Accept & e-Sign Cash Offer
                          </button>
                        ) : (
                          <span className="text-xs font-semibold text-purple-700">
                            Ready for Funding
                          </span>
                        )
                      )}

                      {/* Step 3.5: AWAITING_REMITTANCE ➔ Bank Remittance Pending */}
                      {inv.status === "AWAITING_REMITTANCE" && (
                        <div className="flex flex-col items-center gap-1.5 justify-center">
                          <span className="text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-300 flex items-center gap-1">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                            VAN: {inv.virtualAccountNumber || `UDHAR-INV-${inv.id.slice(0, 6).toUpperCase()}`}
                          </span>
                          <button
                            disabled={loadingAction === `webhook-${inv.id}`}
                            onClick={async () => {
                              setLoadingAction(`webhook-${inv.id}`);
                              try {
                                const utr = `ICIC${Math.floor(100000000 + Math.random() * 900000000)}`;
                                const res = await fetch("/api/v1/webhooks/escrow", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({
                                    event: "INWARD_REMITTANCE_CONFIRMED",
                                    provider: "ICICI_ESCROW",
                                    virtualAccountNumber: inv.virtualAccountNumber || `UDHAR-INV-${inv.id.slice(0, 8).toUpperCase()}`,
                                    amount: inv.upfrontDisbursedAmount || Math.round(inv.totalAmount * 0.84),
                                    utr,
                                    idempotencyKey: `HOOK-${Date.now()}`,
                                  }),
                                });
                                const data = await res.json();
                                if (!res.ok) throw new Error(data.message || data.error || "Webhook failed");
                                showToast("success", `Bank Webhook Verified (UTR: ${utr})! ₹${formatINR(inv.upfrontDisbursedAmount)} disbursed to MSME.`);
                                await refreshInvoices();
                              } catch (e: any) {
                                showToast("error", e.message);
                              } finally {
                                setLoadingAction(null);
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] shadow-xs transition cursor-pointer flex items-center gap-1"
                            title="Simulate bank core webhook confirming genuine inward credit to VAN"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Simulate Bank Webhook Credit
                          </button>
                        </div>
                      )}

                      {/* Step 4: FUNDED ➔ Settle Waterfall */}
                      {inv.status === "FUNDED" && (
                        currentUser?.role === "SELLER" ? (
                          <span className="text-xs font-bold text-emerald-700 flex items-center justify-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            Cash Disbursed ✓
                          </span>
                        ) : (
                          <button
                            onClick={() => {
                              setSettleInvoice(inv);
                              setPartialAmount(Math.round(inv.totalAmount * 0.6));
                            }}
                            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition cursor-pointer flex items-center gap-1.5 mx-auto"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            Waterfall Settle
                          </button>
                        )
                      )}

                      {/* Step 5: SETTLED / DEFAULTED ➔ Audit Details */}
                      {(inv.status === "SETTLED" || inv.status === "DEFAULTED") && (
                        <button
                          onClick={() => setAuditInvoice(inv)}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs border border-slate-200 transition cursor-pointer flex items-center gap-1.5 mx-auto"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View Audit
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>


      {/* 3 Main Role-Tailored Operational Cards (Strict Multi-Tenant Isolation) */}
      {(() => {
        const activeSeller =
          (currentUser?.role === "SELLER" && currentUser.entityId
            ? sellers.find((s) => s.id === currentUser.entityId)
            : null) || sellers[0];

        const activeAnchor =
          (currentUser?.role === "ANCHOR" && currentUser.entityId
            ? anchors.find((a) => a.id === currentUser.entityId)
            : null) || anchors[0];

        const activeInvestor =
          (currentUser?.role === "INVESTOR" && currentUser.entityId
            ? investors.find((i) => i.id === currentUser.entityId)
            : null) || investors[0];

        if (currentUser?.role === "SELLER") {
          return (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-600"></span>
                  MSME Verified Compliance & Payout Profile
                </h2>
                <span className="text-xs text-slate-500 font-medium">Factoring Regulation Act 2011 Compliance</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {/* Card 1: Verified Payout Bank Account */}
                <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl space-y-4 shadow-xs hover:shadow-md transition-all">
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-emerald-50 text-emerald-800 border border-emerald-200">
                      Payout Current Account
                    </span>
                    <span className="text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> NPCI Verified
                    </span>
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 tracking-tight">
                      {activeSeller?.legalName || "Registered MSME Vendor"}
                    </h3>
                    <p className="text-xs text-slate-500 font-mono mt-0.5">
                      GSTIN: {activeSeller?.gstin || "Verified"}
                    </p>
                  </div>
                  <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-2.5">
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Bank Account:</span>
                      <span className="font-mono text-slate-900 font-bold">
                        {activeSeller?.bankAccountNo
                          ? `•••• •••• ${activeSeller.bankAccountNo.slice(-4)}`
                          : "•••• 5678"}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">IFSC Code:</span>
                      <span className="font-mono text-slate-800 font-semibold">{activeSeller?.bankIfsc || "HDFC0001234"}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Disbursal Route:</span>
                      <span className="text-emerald-700 font-bold">Direct RTGS / IMPS (T+0)</span>
                    </div>
                  </div>
                </div>

                {/* Card 2: Legal Guarantee & e-NACH Mandate */}
                <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl space-y-4 shadow-xs hover:shadow-md transition-all">
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-sky-50 text-sky-800 border border-sky-200">
                      Legal Standing & Mandate
                    </span>
                    <span className="text-xs font-bold text-sky-800 bg-sky-50 px-2.5 py-0.5 rounded-full border border-sky-200">
                      Sec 138 NI Act
                    </span>
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 tracking-tight">e-NACH Digital Mandate</h3>
                    <p className="text-xs text-slate-500 font-mono mt-0.5">
                      Mandate ID: {activeSeller?.enachMandateId || "MND-NPCI-882910"}
                    </p>
                  </div>
                  <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-2.5">
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Sanctioned Facility:</span>
                      <span className="font-black text-slate-900 font-mono">₹{formatINR(sellerLimit)}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Recourse Status:</span>
                      <span className="font-bold text-sky-700">Commercial Dispute Recourse</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Mandate Health:</span>
                      <span className="text-emerald-700 font-bold flex items-center gap-1">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500"></span> Active & Linked
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card 3: Institutional Factoring Facility */}
                <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl space-y-4 shadow-xs hover:shadow-md transition-all">
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-purple-50 text-purple-800 border border-purple-200">
                      Factoring Facility
                    </span>
                    <span className="text-xs font-bold text-purple-800 bg-purple-50 px-2.5 py-0.5 rounded-full border border-purple-200">
                      RBI Regulated
                    </span>
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 tracking-tight">Institutional Capital Network</h3>
                    <p className="text-xs text-slate-500 font-medium mt-0.5 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
                      Regulated Factoring NBFC / Bank Partners
                    </p>
                  </div>
                  <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-2.5">
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Upfront Advance:</span>
                      <span className="font-black text-emerald-700 font-mono">84% Gross Bill Value</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Escrow Reserve:</span>
                      <span className="text-amber-700 font-bold">15% (Released on Buyer Pay)</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Platform Charge:</span>
                      <span className="text-slate-800 font-medium">1.0% Flat Factoring Fee</span>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          );
        }

        if (currentUser?.role === "ANCHOR") {
          return (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-sky-600"></span>
                  Corporate Buyer Facility & Procurement Line
                </h2>
                <span className="text-xs text-slate-500 font-medium">Authorized Credit Line & Settlement Details</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl space-y-4 shadow-xs hover:shadow-md transition-all">
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-sky-50 text-sky-800 border border-sky-200">
                      Corporate Facility Line
                    </span>
                    <span className="text-xs font-bold text-sky-800 bg-sky-50 px-2.5 py-0.5 rounded-full border border-sky-200">
                      Rating: {activeAnchor?.creditRating || "AAA"}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 tracking-tight">{activeAnchor?.corporateName || "Corporate Buyer"}</h3>
                    <p className="text-xs text-slate-500 font-mono mt-0.5">GSTIN: {activeAnchor?.gstin || "Verified"}</p>
                  </div>
                  <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-2.5">
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Sanctioned Limit:</span>
                      <span className="font-black text-slate-900 font-mono">
                        ₹{activeAnchor ? (activeAnchor.maxExposureLimit / 10000000).toFixed(1) : "5.0"} Cr
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Available Headroom:</span>
                      <span className="font-bold text-emerald-700 font-mono">
                        ₹{(anchorExposureAvailable / 100000).toFixed(1)} Lakhs
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl space-y-4 shadow-xs hover:shadow-md transition-all">
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-emerald-50 text-emerald-800 border border-emerald-200">
                      Active Suppliers
                    </span>
                    <span className="text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                      {new Set(invoices.map((i) => i.sellerId || i.seller?.id).filter(Boolean)).size} Approved Suppliers
                    </span>
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 tracking-tight">Procurement Network</h3>
                    <p className="text-xs text-slate-500 font-medium mt-0.5">Suppliers submitting discounted invoices</p>
                  </div>
                  <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-2.5">
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Standard Terms:</span>
                      <span className="font-bold text-slate-900">{activeAnchor?.standardPaymentTerms || 60} Days</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Approval Channel:</span>
                      <span className="text-slate-800 font-medium">Digital Portal & WhatsApp OTP</span>
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl space-y-4 shadow-xs hover:shadow-md transition-all">
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-indigo-50 text-indigo-800 border border-indigo-200">
                      Settlement Route
                    </span>
                    <span className="text-xs font-bold text-indigo-800 bg-indigo-50 px-2.5 py-0.5 rounded-full border border-indigo-200">
                      Nodal Escrow
                    </span>
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 tracking-tight">Direct Escrow Routing</h3>
                    <p className="text-xs text-slate-500 font-medium mt-0.5">Automated waterfall clearing on invoice maturity</p>
                  </div>
                  <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-2.5">
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Virtual Escrow:</span>
                      <span className="font-mono text-slate-800 font-bold">Assigned per Invoice</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Compliance:</span>
                      <span className="text-emerald-700 font-bold">RBI Nodal Direct Credit</span>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          );
        }

        if (currentUser?.role === "INVESTOR") {
          return (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-purple-600"></span>
                  Institutional Treasury & Escrow Facility
                </h2>
                <span className="text-xs text-slate-500 font-medium">Priority #1 Senior Debt Capital Deployment</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl space-y-4 shadow-xs hover:shadow-md transition-all">
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-indigo-50 text-indigo-800 border border-indigo-200">
                      Escrow Liquidity
                    </span>
                    <span className="text-xs font-bold text-indigo-800 bg-indigo-50 px-2.5 py-0.5 rounded-full border border-indigo-200">
                      RBI Nodal Account
                    </span>
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 tracking-tight">{activeInvestor?.entityName || "Institutional Capital Provider"}</h3>
                    <p className="text-xs text-slate-500 font-medium mt-0.5">Designated Virtual Escrow Account</p>
                  </div>
                  <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-2.5">
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Available Escrow:</span>
                      <span className="font-black text-indigo-700 font-mono text-sm">
                        ₹{activeInvestor ? (activeInvestor.escrowBalance / 10000000).toFixed(2) : "2.50"} Cr
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Payout Mechanism:</span>
                      <span className="text-slate-800 font-medium">Direct Escrow Split</span>
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl space-y-4 shadow-xs hover:shadow-md transition-all">
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-purple-50 text-purple-800 border border-purple-200">
                      Yield & Seniority
                    </span>
                    <span className="text-xs font-bold text-purple-800 bg-purple-50 px-2.5 py-0.5 rounded-full border border-purple-200">
                      11% - 14% p.a.
                    </span>
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 tracking-tight">Priority #1 Senior Debt</h3>
                    <p className="text-xs text-slate-500 font-medium mt-0.5">First-charge on corporate debtor receivables</p>
                  </div>
                  <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-2.5">
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Asset Class:</span>
                      <span className="font-bold text-slate-900">Factored Invoice Receivables</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Legal Recourse:</span>
                      <span className="font-bold text-purple-700">Section 138 NI Act Mandate</span>
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl space-y-4 shadow-xs hover:shadow-md transition-all">
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-emerald-50 text-emerald-800 border border-emerald-200">
                      Statutory Protection
                    </span>
                    <span className="text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                      Factoring Act 2011
                    </span>
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 tracking-tight">CERSAI Registered</h3>
                    <p className="text-xs text-slate-500 font-medium mt-0.5">Central Registry of Securitisation & Asset Reconstruction</p>
                  </div>
                  <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-2.5">
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Registration:</span>
                      <span className="font-bold text-emerald-700">100% CERSAI Filing</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Debtor Notification:</span>
                      <span className="text-slate-800 font-medium">Digital NOA Dispatched</span>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          );
        }

        return (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-indigo-600"></span>
                Fintech Ecosystem Participants
              </h2>
              <span className="text-xs text-slate-500 font-medium">Factoring Regulation Act 2011 Architecture</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* Player 1: MSME Seller */}
              <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl space-y-4 shadow-xs hover:shadow-md transition-all">
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-amber-50 text-amber-800 border border-amber-200">
                    1. MSME Vendor
                  </span>
                  <span className="text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                    Verified Seller
                  </span>
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 tracking-tight">{activeSeller?.legalName || "Registered MSME"}</h3>
                  <p className="text-xs text-slate-500 font-mono mt-0.5">GSTIN: {activeSeller?.gstin || "Pending"}</p>
                </div>
                <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-2.5">
                  <div className="flex justify-between items-center">
                    <span className="font-medium text-slate-500">Disbursement Rule:</span>
                    <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">84% upfront cash</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="font-medium text-slate-500">Margin Release:</span>
                    <span className="font-bold text-amber-700">15% in Escrow</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="font-medium text-slate-500">Verified Account:</span>
                    <span className="font-mono text-slate-800 font-semibold">{activeSeller?.bankAccountNo || "Verified"}</span>
                  </div>
                </div>
              </div>

              {/* Player 2: Corporate Anchor */}
              <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl space-y-4 shadow-xs hover:shadow-md transition-all">
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-sky-50 text-sky-800 border border-sky-200">
                    2. Corporate Buyer
                  </span>
                  <span className="text-xs font-bold text-sky-800 bg-sky-50 px-2.5 py-0.5 rounded-full border border-sky-200">
                    Rating: {activeAnchor?.creditRating || "AAA"}
                  </span>
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 tracking-tight">{activeAnchor?.corporateName || "Approved Corporate Buyer"}</h3>
                  <p className="text-xs text-slate-500 font-mono mt-0.5">GSTIN: {activeAnchor?.gstin || "Verified"}</p>
                </div>
                <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-2.5">
                  <div className="flex justify-between items-center">
                    <span className="font-medium text-slate-500">Sanctioned Limit:</span>
                    <span className="font-black text-slate-900 font-mono">
                      ₹{activeAnchor ? (activeAnchor.maxExposureLimit / 10000000).toFixed(1) : "5.0"} Cr
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="font-medium text-slate-500">Active Exposure:</span>
                    <span className="font-bold text-sky-700 font-mono">
                      ₹{activeAnchor ? (activeAnchor.currentExposure / 100000).toFixed(1) : "0.0"} Lakhs
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="font-medium text-slate-500">Approval Mode:</span>
                    <span className="text-slate-800 font-medium">Official Portal / WhatsApp</span>
                  </div>
                </div>
              </div>

              {/* Player 3: Regulated NBFC / Bank Partner */}
              <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl space-y-4 shadow-xs hover:shadow-md transition-all">
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-purple-50 text-purple-800 border border-purple-200">
                    3. NBFC / Bank Partner
                  </span>
                  <span className="text-xs font-bold text-purple-800 bg-purple-50 px-2.5 py-0.5 rounded-full border border-purple-200">
                    11% - 14% p.a.
                  </span>
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 tracking-tight">
                    {activeInvestor?.entityName || "Regulated NBFC / Bank Partner"}
                  </h3>
                  <p className="text-xs text-slate-500 font-medium mt-0.5 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
                    RBI-Compliant Nodal Escrow Account
                  </p>
                </div>
                <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-2.5">
                  <div className="flex justify-between items-center">
                    <span className="font-medium text-slate-500">Seniority:</span>
                    <span className="text-slate-900 font-black">Priority #1 (Senior Debt)</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="font-medium text-slate-500">Regulatory Framework:</span>
                    <span className="text-slate-800 font-medium">Factoring Act 2011</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="font-medium text-slate-500">Payout Method:</span>
                    <span className="text-slate-800 font-medium">Direct Escrow Split</span>
                  </div>
                </div>
              </div>
            </div>
          </section>
        );
      })()}

      {/* MODAL 1: Upload Invoice Modal */}
      {/* MODAL 1: Upload New Invoice with Inline Vendor-Push Buyer */}
      {isUploadOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/40 backdrop-blur-md">
          <div className="glass-3d-modal rounded-3xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden text-slate-900 animate-in fade-in zoom-in-95 ring-1 ring-white/80">
            {/* Pinned Header */}
            <div className="p-3.5 sm:p-5 border-b border-white/60 flex items-center justify-between shrink-0 bg-white/75 backdrop-blur-xl">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 pr-2">
                <div className="p-2 sm:p-2.5 rounded-xl bg-gradient-to-tr from-emerald-500/20 to-teal-500/15 text-emerald-700 border border-emerald-500/30 shadow-2xs shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">Upload Invoice for Instant Discounting</h3>
                  <p className="text-[10px] sm:text-[11px] text-slate-500 line-clamp-1 sm:line-clamp-none">
                    Get 84% instant advance against GST e-invoices with automatic buyer notice
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsUploadOpen(false)}
                className="text-slate-400 hover:text-slate-700 text-sm font-bold p-1.5 rounded-xl hover:bg-white/80 border border-transparent hover:border-white/80 transition cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            {/* Scrollable Form Body */}
            <form onSubmit={handleUploadSubmit} className="flex flex-col flex-1 overflow-hidden">
              <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-3.5 sm:space-y-4 custom-scrollbar text-slate-900">
                {/* 1. SELLER IDENTITY (Compact Responsive) */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white/60 backdrop-blur-md p-3 rounded-2xl border border-white/80 shadow-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-xs shadow-xs shrink-0">
                      {(currentUser?.entityName || selectedUploadSeller?.legalName || "M")[0].toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Logged-in MSME Seller</span>
                      </div>
                      <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                        <span className="truncate">{currentUser?.entityName || selectedUploadSeller?.legalName || "MSME Supplier"}</span>
                        <span className="text-[9px] font-mono text-emerald-800 bg-emerald-500/15 border border-emerald-500/20 px-1.5 py-0.5 rounded font-bold whitespace-nowrap shrink-0">
                          {selectedUploadSeller?.gstin || "Verified GSTIN"}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[9px] font-bold">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-800 border border-emerald-500/30 whitespace-nowrap">KYC VERIFIED</span>
                    <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-800 border border-sky-500/30 whitespace-nowrap">e-NACH ACTIVE</span>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-800 border border-indigo-500/30 font-mono whitespace-nowrap">CAP: ₹{formatINR(sellerLimit)}</span>
                  </div>
                </div>

                {/* 2. CORPORATE BUYER SECTION (Segmented Pre-Approved vs New) */}
                <div className="p-3.5 sm:p-4 rounded-2xl bg-white/60 backdrop-blur-md border border-white/80 space-y-2.5 shadow-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Corporate Buyer (Debtor Entity) *</span>
                    </label>

                    {/* Segmented Switcher */}
                    <div className="flex items-center bg-slate-200/60 p-0.5 rounded-xl text-[10px] font-bold backdrop-blur-xs border border-white/60 self-start sm:self-auto">
                      <button
                        type="button"
                        onClick={() => setBuyerMode("EXISTING")}
                        className={`px-2.5 py-1 rounded-lg transition cursor-pointer whitespace-nowrap ${
                          buyerMode === "EXISTING"
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Pre-Approved ({anchors.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setBuyerMode("NEW")}
                        className={`px-2.5 py-1 rounded-lg transition cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                          buyerMode === "NEW"
                            ? "bg-emerald-600 text-white shadow-xs"
                            : "text-emerald-800 hover:text-emerald-950"
                        }`}
                      >
                        <Sparkles className="w-2.5 h-2.5" />
                        <span>+ Add New Buyer</span>
                      </button>
                    </div>
                  </div>

                  {buyerMode === "EXISTING" ? (
                    <select
                      value={uploadForm.anchorId}
                      onChange={(e) => setUploadForm({ ...uploadForm, anchorId: e.target.value })}
                      className="w-full bg-white/80 border border-slate-300/80 rounded-xl px-3 py-2 text-xs text-slate-900 focus:bg-white focus:border-emerald-500 outline-none shadow-2xs font-medium"
                    >
                      {anchors.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.corporateName} ({a.creditRating}) {a.maxExposureLimit <= 0 ? "• Limit ₹0 (Underwriting Pending)" : `• Limit: ₹${(a.maxExposureLimit / 10000000).toFixed(1)} Cr`}
                        </option>
                      ))}
                    </select>
                  ) : (
                    /* Clean, unified 2x2 grid for New Buyer */
                    <div className="space-y-2.5 pt-0.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {/* GSTIN */}
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[10px] font-bold text-slate-600">Buyer GSTIN *</label>
                            <button
                              type="button"
                              onClick={handleVerifyNewBuyerGst}
                              disabled={isVerifyingGst}
                              className="text-[10px] font-bold text-emerald-700 hover:text-emerald-800 flex items-center gap-0.5 cursor-pointer disabled:opacity-50"
                            >
                              <Sparkles className="w-2.5 h-2.5" />
                              <span>{isVerifyingGst ? "Fetching..." : "Auto-Fetch Name"}</span>
                            </button>
                          </div>
                          <input
                            type="text"
                            required
                            maxLength={15}
                            placeholder="Buyer GSTIN"
                            value={newBuyerForm.gstin}
                            onChange={(e) => setNewBuyerForm({ ...newBuyerForm, gstin: e.target.value.toUpperCase() })}
                            className="w-full bg-white/80 border border-slate-300/80 rounded-xl px-2.5 py-1.5 text-xs font-mono uppercase text-slate-900 focus:bg-white focus:border-emerald-500 outline-none shadow-2xs"
                          />
                        </div>

                        {/* Legal Name */}
                        <div>
                          <label className="text-[10px] font-bold text-slate-600 block mb-1">Corporate Legal Name *</label>
                          <input
                            type="text"
                            required
                            placeholder="Corporate Legal Name"
                            value={newBuyerForm.corporateName}
                            onChange={(e) => setNewBuyerForm({ ...newBuyerForm, corporateName: e.target.value })}
                            className="w-full bg-white/80 border border-slate-300/80 rounded-xl px-2.5 py-1.5 text-xs text-slate-900 focus:bg-white focus:border-emerald-500 outline-none shadow-2xs"
                          />
                        </div>

                        {/* Treasury Email */}
                        <div>
                          <label className="text-[10px] font-bold text-slate-600 block mb-1">
                            Accounts / Treasury Email * <span className="font-normal text-slate-400">(Notice Destination)</span>
                          </label>
                          <input
                            type="email"
                            required
                            placeholder="Accounts / Treasury Email"
                            value={newBuyerForm.contactEmail}
                            onChange={(e) => setNewBuyerForm({ ...newBuyerForm, contactEmail: e.target.value })}
                            className="w-full bg-white/80 border border-slate-300/80 rounded-xl px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:bg-white focus:border-emerald-500 outline-none shadow-2xs"
                          />
                        </div>

                        {/* Officer & Phone */}
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-[10px] font-bold text-slate-600 block mb-1">Contact Person</label>
                            <input
                              type="text"
                              placeholder="Contact Person"
                              value={newBuyerForm.contactPerson}
                              onChange={(e) => setNewBuyerForm({ ...newBuyerForm, contactPerson: e.target.value })}
                              className="w-full bg-white/80 border border-slate-300/80 rounded-xl px-2 py-1.5 text-xs text-slate-900 focus:bg-white focus:border-emerald-500 outline-none shadow-2xs"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-bold text-slate-600 block mb-1">Phone (WhatsApp)</label>
                            <input
                              type="tel"
                              maxLength={10}
                              placeholder="Phone (WhatsApp)"
                              value={newBuyerForm.contactPhone}
                              onChange={(e) => setNewBuyerForm({ ...newBuyerForm, contactPhone: e.target.value.replace(/\D/g, "") })}
                              className="w-full bg-white/80 border border-slate-300/80 rounded-xl px-2 py-1.5 text-xs font-mono text-slate-900 focus:bg-white focus:border-emerald-500 outline-none shadow-2xs"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="text-[10px] text-slate-500 flex items-center gap-1.5 pt-0.5 bg-emerald-50/60 p-2 rounded-xl border border-emerald-200/60">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>Notice of Assignment will be issued on upload. Initial limit capped at ₹50L pending Admin underwriting.</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. ATTACH INVOICE DOCUMENT / IMAGE PROOF (Prominent Dropzone) */}
                <div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-0.5 sm:gap-2 mb-1.5">
                    <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <UploadCloud className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Upload Tax Invoice Copy (PDF / PNG / JPG) *</span>
                    </label>
                    <span className="text-[10px] text-slate-400 font-mono shrink-0">Max 15MB • Factoring Act 2011</span>
                  </div>

                  <input
                    id="invoice-document-file"
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg"
                    onChange={handleFileChange}
                    className="hidden"
                  />

                  {attachedFile ? (
                    <div className="flex items-center justify-between p-2.5 sm:p-3 rounded-xl bg-emerald-50 border border-emerald-200 gap-2">
                      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                        {attachedFile.dataUrl?.startsWith("data:image/") ? (
                          <img
                            src={attachedFile.dataUrl}
                            alt="Invoice preview"
                            className="w-10 h-10 sm:w-12 sm:h-12 object-cover rounded-lg border border-emerald-300 shadow-xs shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold shrink-0">
                            <FileCheck className="w-5 h-5 sm:w-6 sm:h-6" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                            <span className="truncate max-w-[130px] xs:max-w-[180px] sm:max-w-xs">{attachedFile.name}</span>
                            <span className="text-[10px] font-mono text-emerald-700 font-semibold shrink-0">({attachedFile.size})</span>
                          </div>
                          <div className="text-[10px] text-emerald-700 font-medium mt-0.5 flex items-center gap-1 truncate">
                            <Check className="w-3 h-3 shrink-0" />
                            <span className="truncate">Document ready for legal verification</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                        <label
                          htmlFor="invoice-document-file"
                          className="px-2 sm:px-2.5 py-1 rounded-lg bg-white hover:bg-slate-50 text-[11px] text-slate-700 border border-slate-300 font-semibold transition cursor-pointer"
                        >
                          Change
                        </label>
                        <button
                          type="button"
                          onClick={() => setAttachedFile(null)}
                          className="text-slate-400 hover:text-red-600 text-sm font-bold p-1 cursor-pointer"
                          title="Remove file"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label
                      htmlFor="invoice-document-file"
                      className="flex flex-col items-center justify-center py-3 sm:py-3.5 px-3 sm:px-4 rounded-xl border-2 border-dashed border-emerald-300 hover:border-emerald-500 bg-emerald-50/30 hover:bg-emerald-50/60 transition cursor-pointer text-center group"
                    >
                      <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mb-1 group-hover:scale-105 transition">
                        <UploadCloud className="w-4 h-4 sm:w-5 sm:h-5" />
                      </div>
                      <div className="text-xs font-bold text-slate-800 group-hover:text-emerald-900">
                        Click to Upload or Drag & Drop Tax Invoice
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        Supports PDF, PNG, JPG (Digitally signed GST tax invoice copy)
                      </div>
                    </label>
                  )}
                </div>

                {/* 4. INVOICE NUMBER & VALUE (Compact 2-col) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Invoice Number *</label>
                    <input
                      type="text"
                      required
                      value={uploadForm.invoiceNumber}
                      onChange={(e) => setUploadForm({ ...uploadForm, invoiceNumber: e.target.value })}
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-900 font-mono focus:border-emerald-500 outline-none"
                      placeholder="Invoice Number"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between items-center mb-1 flex-wrap gap-1">
                      <label className="text-xs font-bold text-slate-700">Total Bill Value (₹) *</label>
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap ${
                        isUploadAmountExceeded
                          ? "text-red-700 bg-red-50 border-red-200"
                          : "text-emerald-700 bg-emerald-50 border-emerald-200"
                      }`}>
                        {isUploadAmountExceeded
                          ? `Exceeds Cap: ₹${formatINR(effectiveMaxLimit)}`
                          : `Cap: ₹${formatINR(effectiveMaxLimit)}`}
                      </span>
                    </div>
                    <input
                      type="number"
                      required
                      min={10000}
                      max={effectiveMaxLimit}
                      step={10000}
                      value={uploadForm.totalAmount || ""}
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, "");
                        if (val.length <= 10) {
                          setUploadForm({ ...uploadForm, totalAmount: val ? Number(val) : 0 });
                        }
                      }}
                      placeholder={`Total Bill Value (₹) - Max ₹${formatINR(effectiveMaxLimit)}`}
                      className={`w-full bg-white border rounded-lg px-3 py-1.5 text-xs text-slate-900 font-mono outline-none transition ${
                        isUploadAmountExceeded
                          ? "border-red-500 focus:border-red-500 ring-2 ring-red-100 text-red-900"
                          : "border-slate-300 focus:border-emerald-500"
                      }`}
                    />
                  </div>
                </div>

                {/* 5. e-INVOICE IRN (Optional for Small MSMEs < ₹5 Cr) */}
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <QrCode className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>Govt e-Invoice IRN</span>
                      </label>
                      <span className="text-[10px] font-normal text-slate-500 bg-slate-200/70 px-1.5 py-0.5 rounded whitespace-nowrap">
                        Optional &lt; ₹5 Cr
                      </span>
                    </div>
                    {uploadForm.irn.trim().length === 64 && (
                      <button
                        type="button"
                        onClick={() => handleVerifyIrnLive()}
                        disabled={isVerifyingIrn}
                        className="text-[11px] text-emerald-700 hover:text-emerald-800 font-bold cursor-pointer disabled:opacity-50 flex items-center gap-1 shrink-0"
                      >
                        {isVerifyingIrn ? "Verifying..." : "🔍 Verify with IRP"}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type="text"
                      value={uploadForm.irn}
                      onChange={(e) => {
                        const val = e.target.value.trim().toLowerCase();
                        setUploadForm({ ...uploadForm, irn: val });
                        if (val.length === 64) {
                          handleVerifyIrnLive(val);
                        } else if (val.length === 0) {
                          setIrnVerifyStatus("IDLE");
                        } else {
                          setIrnVerifyStatus("INVALID");
                        }
                      }}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-900 font-mono focus:border-emerald-500 outline-none pr-8"
                      placeholder="Optional: Paste 64-char IRN or leave empty if turnover < ₹5 Cr"
                    />
                    <div className="absolute right-2.5 top-2">
                      {uploadForm.irn.length === 64 && irnVerifyStatus === "VERIFIED" ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      ) : uploadForm.irn.length > 0 && uploadForm.irn.length !== 64 ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                      ) : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-500 font-mono">
                    {uploadForm.irn.trim().length === 0 ? (
                      <span className="text-slate-500 font-sans">
                        Small MSME Exemption active. Delivery will be confirmed via Corporate NOA.
                      </span>
                    ) : uploadForm.irn.trim().length === 64 ? (
                      <span className="text-emerald-700 font-sans font-medium flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                        <span>{irnVerifyStatus === "VERIFIED" ? "Verified Active with Government IRP" : "64-char hash ready for IRP check"}</span>
                      </span>
                    ) : (
                      <span className="text-amber-600 font-sans">
                        {uploadForm.irn.length}/64 characters (paste full 64-char IRN or clear field)
                      </span>
                    )}
                    <span className="text-slate-400">NIC / Surepass GSP</span>
                  </div>
                </div>

                {/* 6. PO & TENURE (Compact 2-col) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Purchase Order (PO) <span className="text-slate-400 font-normal">(Optional)</span>
                    </label>
                    <input
                      type="text"
                      value={uploadForm.poNumber}
                      onChange={(e) => setUploadForm({ ...uploadForm, poNumber: e.target.value })}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 font-mono focus:border-emerald-500 outline-none"
                      placeholder="Purchase Order (PO) Number"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Payment Tenure</label>
                    <select
                      value={uploadForm.tenureDays}
                      onChange={(e) => setUploadForm({ ...uploadForm, tenureDays: Number(e.target.value) })}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-500 outline-none cursor-pointer"
                    >
                      <option value={30}>30 Days Credit Period</option>
                      <option value={60}>60 Days Credit Period</option>
                      <option value={90}>90 Days Credit Period</option>
                      <option value={120}>120 Days Credit Period</option>
                    </select>
                  </div>
                </div>

                {/* 7. CASH ADVANCE BREAKDOWN (Compact Strip) */}
                <div className="p-3 sm:p-3.5 rounded-2xl bg-gradient-to-br from-emerald-500/15 via-teal-500/10 to-transparent border border-emerald-500/30 backdrop-blur-md text-xs shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold text-slate-800 mb-2">
                    <span className="flex items-center gap-1.5 text-slate-900">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Cash Advance Breakdown:</span>
                    </span>
                    <span className="text-emerald-800 font-mono bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-500/20 whitespace-nowrap">11.0% p.a. Benchmark</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5 font-mono text-center">
                    <div className="bg-white/80 backdrop-blur-xs p-1.5 sm:p-2 rounded-xl border border-white/90 shadow-2xs">
                      <div className="text-[8px] sm:text-[9px] text-slate-500 font-sans uppercase font-bold truncate">84% Upfront Cash</div>
                      <div className="font-bold text-emerald-800 text-[11px] xs:text-xs sm:text-sm mt-0.5 truncate">₹{formatINR(Math.round(uploadForm.totalAmount * 0.84))}</div>
                    </div>
                    <div className="bg-white/80 backdrop-blur-xs p-1.5 sm:p-2 rounded-xl border border-white/90 shadow-2xs">
                      <div className="text-[8px] sm:text-[9px] text-slate-500 font-sans uppercase font-bold truncate">15% Escrow Reserve</div>
                      <div className="font-bold text-amber-800 text-[11px] xs:text-xs sm:text-sm mt-0.5 truncate">₹{formatINR(Math.round(uploadForm.totalAmount * 0.15))}</div>
                    </div>
                    <div className="bg-white/80 backdrop-blur-xs p-1.5 sm:p-2 rounded-xl border border-white/90 shadow-2xs">
                      <div className="text-[8px] sm:text-[9px] text-slate-500 font-sans uppercase font-bold truncate">1% Platform Fee</div>
                      <div className="font-bold text-slate-700 text-[11px] xs:text-xs sm:text-sm mt-0.5 truncate">₹{formatINR(Math.round(uploadForm.totalAmount * 0.01))}</div>
                    </div>
                  </div>
                </div>

                {/* 8. RECOURSE DISCLAIMER */}
                <div className="flex items-start gap-2 p-2.5 rounded-xl bg-white/50 backdrop-blur-xs border border-white/80 text-slate-500 text-[10px]">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-slate-700">With-Recourse Factoring: </strong>
                    Agar Buyer due date par payment nahi karta, toh baki paisa aapke 15% margin aur e-NACH mandate se recover hoga (RBI Factoring Act, 2011).
                  </div>
                </div>

                {/* 9. LATE-PAYMENT TRANSPARENCY DISCLOSURE */}
                <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-2.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setIsLateBreakdownOpen(!isLateBreakdownOpen)}
                    className="w-full flex items-center justify-between font-bold text-amber-900 cursor-pointer"
                  >
                    <span>What if Buyer pays late?</span>
                    <span className="text-[10px] text-amber-700">{isLateBreakdownOpen ? "▲ Hide" : "▼ View Impact"}</span>
                  </button>
                  {isLateBreakdownOpen && (
                    <div className="mt-2.5 space-y-2 border-t border-amber-200/70 pt-2">
                      {estimateData ? (
                        <div className="space-y-1.5 font-mono text-[10.5px]">
                          <div className="font-sans text-[10px] italic text-amber-800/90 pb-0.5">
                            Illustrative estimate only — actual settlement depends on exact buyer payment date.
                          </div>
                          <div className="flex justify-between text-emerald-800">
                            <span>If paid on time (Day {estimateData.scenarios.onTime.days}):</span>
                            <span className="font-bold">You receive ₹{formatINR(estimateData.scenarios.onTime.marginBack)} margin back</span>
                          </div>
                          <div className="flex justify-between text-amber-800">
                            <span>If paid 15 days late (Day {estimateData.scenarios.late15.days}):</span>
                            <span className="font-bold">You receive ₹{formatINR(estimateData.scenarios.late15.marginBack)} (₹{formatINR(estimateData.scenarios.late15.diff)} less)</span>
                          </div>
                          <div className="flex justify-between text-rose-800">
                            <span>If paid 30 days late (Day {estimateData.scenarios.late30.days}):</span>
                            <span className="font-bold">You receive ₹{formatINR(estimateData.scenarios.late30.marginBack)} (₹{formatINR(estimateData.scenarios.late30.diff)} less)</span>
                          </div>
                        </div>
                      ) : (
                        <div className="text-slate-500 text-[10px]">Enter an invoice amount above to preview late-payment margin impact.</div>
                      )}
                      <p className="text-[10px] text-slate-600 leading-relaxed pt-1">
                        Late payment interest is adjusted from your escrow margin, not charged separately. This is standard With-Recourse factoring practice.{" "}
                        <button
                          type="button"
                          onClick={() => setShowLateLearnMore(!showLateLearnMore)}
                          className="text-indigo-700 font-bold underline cursor-pointer"
                        >
                          Learn more
                        </button>
                      </p>
                      {showLateLearnMore && (
                        <div className="p-2 rounded-lg bg-white/90 border border-amber-200 text-[10px] text-slate-700 leading-relaxed">
                          NBFC ka paisa jitne zyada din block rehta hai, utne din ka interest ({estimateData ? `${estimateData.discountRatePa}% p.a.` : "applicable % p.a."}) banta hai. Kyunki corporate buyer sirf invoice face value pay karta hai, extra days ka interest aapke 15% escrow margin se adjust hota hai.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Pinned Footer Actions */}
              <div className="p-3 sm:p-4 border-t border-white/60 flex items-center justify-between shrink-0 bg-white/70 backdrop-blur-xl gap-2">
                <button
                  type="button"
                  onClick={() => setIsUploadOpen(false)}
                  className="px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl bg-white/80 border border-white/90 hover:bg-white text-slate-700 text-xs font-bold shadow-2xs transition cursor-pointer shrink-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loadingAction === "upload" || isUploadAmountExceeded || !uploadForm.totalAmount || uploadForm.totalAmount <= 0}
                  className={`flex-1 sm:flex-initial px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-xl text-white text-xs font-bold transition flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer ${
                    isUploadAmountExceeded || !uploadForm.totalAmount || uploadForm.totalAmount <= 0
                      ? "bg-slate-300 text-slate-500 cursor-not-allowed shadow-none"
                      : "bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-md shadow-emerald-600/25 hover:shadow-lg hover:shadow-emerald-600/35"
                  }`}
                >
                  {loadingAction === "upload" ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span>Validating & Uploading...</span>
                    </>
                  ) : isUploadAmountExceeded ? (
                    <>
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>Exceeds Limit (Max ₹{formatINR(effectiveMaxLimit)})</span>
                    </>
                  ) : (
                    <>
                      <FileUp className="w-3.5 h-3.5 shrink-0" />
                      <span className="inline sm:hidden">Upload & Issue Notice</span>
                      <span className="hidden sm:inline">Upload & Issue Notice of Assignment</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Phase 4 Seller Offer Review & Aadhaar e-Sign Modal */}
      {esignInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5 shadow-2xl text-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2 min-w-0 pr-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">Review Factoring Offer & e-Sign</h3>
                  <p className="text-[10px] sm:text-[11px] text-slate-500 line-clamp-1 sm:line-clamp-none">Buyer approved • e-Sign agreement to disburse cash immediately</p>
                </div>
              </div>
              <button
                onClick={() => setEsignInvoice(null)}
                className="text-slate-400 hover:text-slate-700 text-lg font-bold shrink-0"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              {/* Calculated Offer Breakdown */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-600">Invoice Number:</span>
                  <span className="font-mono text-slate-900 font-bold">{esignInvoice.invoiceNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Corporate Buyer:</span>
                  <span className="font-semibold text-sky-800">{esignInvoice.anchor.corporateName} (Rating: {esignInvoice.anchor.creditRating})</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Invoice Face Value:</span>
                  <span suppressHydrationWarning className="font-mono text-slate-900 font-bold">₹{formatINR(esignInvoice.totalAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Due in:</span>
                  <span className="font-mono text-slate-700">{esignInvoice.tenureDays} Days</span>
                </div>
                <div className="border-t border-slate-200 pt-2 space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Escrow Margin Retained (15%):</span>
                    <span suppressHydrationWarning className="font-mono text-amber-700 font-bold">₹{formatINR(esignInvoice.marginHeldAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Platform Listing Fee (1%):</span>
                    <span suppressHydrationWarning className="font-mono text-slate-700 font-bold">₹{formatINR(esignInvoice.totalAmount * 0.01)}</span>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t border-slate-200">
                    <span className="text-emerald-800 font-black text-sm">NET CASH ADVANCE (84%):</span>
                    <span suppressHydrationWarning className="font-mono text-emerald-700 font-black text-base">₹{formatINR(esignInvoice.upfrontDisbursedAmount)}</span>
                  </div>
                </div>
              </div>

              {/* Aadhaar e-Sign Box */}
              <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-blue-600" /> Aadhaar Digital Signature
                  </span>
                  <span className="text-[10px] bg-blue-100 text-blue-800 px-2 py-0.5 rounded font-semibold">
                    UIDAI Certified
                  </span>
                </div>
                <div className="text-[11px] text-slate-700">
                  Aadhaar Linked: <span className="font-mono font-bold text-slate-900">XXXX-XXXX-8921</span> (Authorized Signatory: <span className="font-bold text-slate-900">{esignInvoice.seller.legalName}</span>)
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={aadhaarOtp}
                    onChange={(e) => setAadhaarOtp(e.target.value)}
                    placeholder="Enter 6-digit OTP"
                    className="flex-1 bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 font-mono focus:border-blue-500 outline-none"
                    maxLength={6}
                  />
                  <button
                    type="button"
                    onClick={() => setAadhaarOtp("682910")}
                    className="px-3 py-2 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs rounded-lg font-semibold transition cursor-pointer"
                  >
                    Autofill
                  </button>
                </div>
              </div>

              {/* Legal Undertaking Checkbox */}
              <label className="flex items-start gap-2 text-[11px] text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAgreedTerms}
                  onChange={(e) => setIsAgreedTerms(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-0 mt-0.5"
                />
                <span>
                  I hereby irrevocably assign receivables under Invoice #{esignInvoice.invoiceNumber} to the Escrow Trustee pursuant to the Factoring Regulation Act, 2011.
                </span>
              </label>

              {/* Submit & Disburse Button */}
              <button
                disabled={!isAgreedTerms || !aadhaarOtp || loadingAction === `fund-${esignInvoice.id}`}
                onClick={async () => {
                  const target = esignInvoice;
                  setEsignInvoice(null);
                  await handleFund(target);
                }}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs uppercase tracking-wider shadow-sm hover:shadow disabled:opacity-50 transition cursor-pointer flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4" />
                Sign & Disburse ₹{formatINR(esignInvoice.upfrontDisbursedAmount)} Cash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Invoice-by-Invoice Direct Funding (Zero Pool Risk) Modal */}
      {directFundInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5 shadow-2xl text-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2 min-w-0 pr-2">
                <ShieldCheck className="w-5 h-5 text-indigo-600 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                    Invoice-by-Invoice Direct Funding
                  </h3>
                  <p className="text-[10px] sm:text-[11px] text-slate-500 line-clamp-1 sm:line-clamp-none">
                    Per-Transaction Pull Model • Zero Pre-Funded Escrow Pool Risk
                  </p>
                </div>
              </div>
              <button
                onClick={() => setDirectFundInvoice(null)}
                className="text-slate-400 hover:text-slate-700 text-lg font-bold shrink-0 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Architecture Banner */}
            <div className="p-3.5 rounded-xl bg-indigo-50/80 border border-indigo-200 text-xs text-indigo-900 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-indigo-800">
                <span className="h-2 w-2 rounded-full bg-indigo-600 animate-pulse"></span>
                RBI Non-Pooling Compliant Architecture
              </div>
              <p className="text-[11px] leading-relaxed text-indigo-700">
                Capital is never pre-pooled or mixed. Your NBFC banking rails transfer the exact advance directly into the designated Virtual Escrow Account (VAN) for this verified invoice only.
              </p>
            </div>

            <div className="space-y-3">
              {/* Transaction Summary Grid */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-600">Invoice Number:</span>
                  <span className="font-mono text-slate-900 font-bold">{directFundInvoice.invoiceNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Corporate Debtor:</span>
                  <span className="font-semibold text-sky-800">
                    {directFundInvoice.anchor.corporateName} (Rating: {directFundInvoice.anchor.creditRating})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">MSME Supplier:</span>
                  <span className="font-semibold text-slate-900">{directFundInvoice.seller.legalName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Gross Invoice Face Value:</span>
                  <span className="font-mono text-slate-900 font-bold">₹{formatINR(directFundInvoice.totalAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Credit Tenure:</span>
                  <span className="font-mono text-slate-700">{directFundInvoice.tenureDays} Days</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2">
                  <span className="text-slate-600">Required Direct Remittance (84%):</span>
                  <span className="font-mono text-indigo-700 font-black text-sm">
                    ₹{formatINR(directFundInvoice.upfrontDisbursedAmount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Expected Maturity Return (Senior Debt):</span>
                  <span className="font-mono text-emerald-700 font-bold">
                    ₹{formatINR(
                      directFundInvoice.upfrontDisbursedAmount *
                        (1 + (directFundInvoice.discountRatePa / 100) * (directFundInvoice.tenureDays / 365))
                    )}{" "}
                    ({directFundInvoice.discountRatePa}% p.a.)
                  </span>
                </div>
              </div>

              {/* Designated VAN & Banking Rail details */}
              <div className="p-3.5 rounded-xl bg-slate-900 text-white text-xs space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Designated Escrow VAN:</span>
                  <span className="font-mono text-amber-400 font-bold">
                    {directFundInvoice.virtualAccountNumber || `UDHAR-INV-${directFundInvoice.id.slice(0, 8).toUpperCase()}`}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Escrow Trustee:</span>
                  <span className="font-medium text-slate-200">ICICI Escrow / UdharCo Nodal</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Remittance Amount:</span>
                  <span className="font-mono text-emerald-400 font-black">
                    ₹{formatINR(directFundInvoice.upfrontDisbursedAmount)}
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-400 leading-relaxed">
                  <strong className="text-amber-400">Security Rule:</strong> No money is disbursed on this click. Clicking &quot;Commit Funding Allocation&quot; sets the invoice to <span className="font-mono text-slate-200">AWAITING_REMITTANCE</span>. Once your core banking webhook confirms actual inward credit into this VAN, the system will automatically disburse ₹{formatINR(directFundInvoice.upfrontDisbursedAmount)} to the MSME.
                </div>
              </div>

              {/* Compliance covenant */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={isPerInvoiceAgreed}
                  onChange={(e) => setIsPerInvoiceAgreed(e.target.checked)}
                  className="mt-0.5 rounded-sm text-indigo-600 focus:ring-indigo-500"
                />
                <span className="text-slate-600 leading-relaxed">
                  I confirm this Per-Transaction Funding allocation. Funds will be directly remitted to the designated invoice VAN for disbursement to MSME pursuant to the Factoring Regulation Act, 2011.
                </span>
              </label>

              <button
                disabled={!isPerInvoiceAgreed || loadingAction === `fund-${directFundInvoice.id}`}
                onClick={async () => {
                  const target = directFundInvoice;
                  await handleFund(target);
                }}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold text-sm shadow-md transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                Commit Funding Allocation (VAN Assigned)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Waterfall Settlement Simulation Modal */}
      {settleInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5 shadow-2xl text-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2">
                <Receipt className="w-5 h-5 text-indigo-600" />
                <h3 className="text-base font-bold text-slate-900">Execute Escrow Waterfall Settlement</h3>
              </div>
              <button
                onClick={() => setSettleInvoice(null)}
                className="text-slate-400 hover:text-slate-700 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-600">Invoice:</span>
                  <span className="font-mono text-slate-900 font-bold">{settleInvoice.invoiceNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Buyer Entity:</span>
                  <span className="font-semibold text-sky-800">{settleInvoice.anchor.corporateName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Invoice Value:</span>
                  <span suppressHydrationWarning className="font-mono text-slate-900 font-bold">₹{formatINR(settleInvoice.totalAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Recourse:</span>
                  <span className="font-semibold text-amber-800">{settleInvoice.recourseType}</span>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-2">Simulate Buyer Repayment Scenario:</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setRepaymentType("FULL")}
                    className={`p-3 rounded-xl border text-xs font-bold transition text-left cursor-pointer ${
                      repaymentType === "FULL"
                        ? "bg-emerald-50 border-emerald-500 text-emerald-800"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <div>100% Repay</div>
                    <div className="text-[10px] font-normal mt-0.5 text-slate-500">On-time payment</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRepaymentType("PARTIAL")}
                    className={`p-3 rounded-xl border text-xs font-bold transition text-left cursor-pointer ${
                      repaymentType === "PARTIAL"
                        ? "bg-amber-50 border-amber-500 text-amber-800"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <div>Partial Repay</div>
                    <div className="text-[10px] font-normal mt-0.5 text-slate-500">Disputed Shortfall</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRepaymentType("DEFAULT")}
                    className={`p-3 rounded-xl border text-xs font-bold transition text-left cursor-pointer ${
                      repaymentType === "DEFAULT"
                        ? "bg-red-50 border-red-500 text-red-800"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <div>Full Default</div>
                    <div className="text-[10px] font-normal mt-0.5 text-slate-500">0 Repayment</div>
                  </button>
                </div>
              </div>

              {repaymentType === "PARTIAL" && (
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Repayment Amount Received from Buyer (₹)
                  </label>
                  <input
                    type="number"
                    value={partialAmount}
                    onChange={(e) => setPartialAmount(Number(e.target.value))}
                    max={settleInvoice.totalAmount}
                    step={50000}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 font-mono focus:border-amber-500 outline-none"
                  />
                  <p suppressHydrationWarning className="text-[11px] text-amber-700 mt-1">
                    Shortfall of ₹{formatINR(settleInvoice.totalAmount - partialAmount)} will trigger e-NACH recourse against MSME seller.
                  </p>
                </div>
              )}

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] space-y-1 text-slate-600">
                <div className="font-bold text-slate-800">Escrow Distribution Waterfall:</div>
                <div>1. <b>Priority #1:</b> Investor Principal & Accrued Yield returned to Escrow</div>
                <div>2. <b>Priority #2:</b> Platform Commission fee collected</div>
                <div>3. <b>Residual:</b> Balance 15% Margin released to MSME bank account</div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSettleInvoice(null)}
                  className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSettleSubmit}
                  disabled={loadingAction?.startsWith("settle-")}
                  className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition cursor-pointer flex items-center gap-1.5"
                >
                  {loadingAction?.startsWith("settle-") ? "Distributing..." : "Execute Settlement"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Audit Trail Modal */}
      {auditInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl max-w-xl w-full max-h-[92vh] overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5 shadow-2xl text-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-emerald-600" />
                <h3 className="text-base font-bold text-slate-900">Invoice Escrow Audit Trail</h3>
              </div>
              <button
                onClick={() => setAuditInvoice(null)}
                className="text-slate-400 hover:text-slate-700 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-600">Invoice:</span>
                  <span className="font-mono text-slate-900 font-bold">{auditInvoice.invoiceNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Seller MSME:</span>
                  <span className="text-slate-800 font-semibold">{auditInvoice.seller.legalName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Buyer Entity:</span>
                  <span className="text-sky-800 font-semibold">{auditInvoice.anchor.corporateName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Face Value:</span>
                  <span suppressHydrationWarning className="font-mono text-slate-900 font-bold">
                    ₹{formatINR(auditInvoice.totalAmount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Current Status:</span>
                  <span className="font-bold text-emerald-700">{auditInvoice.status}</span>
                </div>
                {(auditInvoice.status === "LISTED" || auditInvoice.status === "FUNDED") && auditEstimateData && (
                  <div className="flex justify-between pt-1 border-t border-slate-200 text-amber-800">
                    <span>Expected margin release:</span>
                    <span className="font-mono font-bold">
                      ₹{formatINR(auditEstimateData.scenarios.onTime.marginBack)} (if Buyer pays on Due Date: Day {auditEstimateData.scenarios.onTime.days})
                    </span>
                  </div>
                )}
                <div className="flex justify-between pt-1 border-t border-slate-200">
                  <span className="text-slate-600">Attached Proof:</span>
                  <span className="font-semibold text-emerald-700 flex items-center gap-1">
                    <FileCheck className="w-3.5 h-3.5" />
                    <span>{auditInvoice.invoiceDocumentName || "INV_Verified_Proof.pdf"}</span>
                  </span>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-2">Escrow Transactions:</h4>
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {auditInvoice.escrowTransactions && auditInvoice.escrowTransactions.length > 0 ? (
                    auditInvoice.escrowTransactions.map((tx, idx) => (
                      <div
                        key={tx.id || idx}
                        className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold px-2 py-0.5 rounded text-[10px] bg-slate-200 text-slate-800">
                            {tx.transactionType}
                          </span>
                          <span suppressHydrationWarning className="font-bold text-slate-900">₹{formatINR(tx.amount)}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1">{tx.notes}</p>
                      </div>
                    ))
                  ) : (
                    <div className="text-xs text-slate-500 py-3 text-center">
                      No escrow transactions recorded yet.
                    </div>
                  )}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setAuditInvoice(null)}
                  className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* NEW BUYER NOTICE OF ASSIGNMENT DISPATCHED MODAL */}
      {newBuyerNoticeModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full max-h-[92vh] overflow-y-auto border border-slate-200 shadow-2xl p-4 sm:p-6 space-y-4 sm:space-y-5 animate-in fade-in zoom-in-95">
            <div className="flex items-start gap-3.5">
              <div className="p-3 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200 shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                  Digital Notice Generated
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  Notice of Assignment Dispatched!
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Tax Invoice <strong>#{newBuyerNoticeModal.invoiceNumber}</strong> (<strong>₹{formatINR(newBuyerNoticeModal.amount)}</strong>) has been uploaded. An official Digital Notice has been issued for <strong>{newBuyerNoticeModal.buyerName}</strong> ({newBuyerNoticeModal.buyerEmail}).
                </p>
              </div>
            </div>

            {/* Link Box */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                <span>Direct Verification Link:</span>
                <button
                  type="button"
                  onClick={() => {
                    const fullUrl = `${window.location.origin}${newBuyerNoticeModal.noticeUrl}`;
                    navigator.clipboard.writeText(fullUrl);
                    showToast("success", "Notice link copied to clipboard!");
                  }}
                  className="text-[11px] text-emerald-700 hover:text-emerald-800 font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  <span>Copy Link</span>
                </button>
              </div>
              <div className="p-2 rounded-lg bg-white border border-slate-200 font-mono text-[11px] text-slate-600 truncate select-all">
                {typeof window !== "undefined" ? window.location.origin : ""}{newBuyerNoticeModal.noticeUrl}
              </div>
            </div>

            {/* WhatsApp Pre-written Notice */}
            <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200/80 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-1 font-bold text-emerald-950">
                <span>WhatsApp Notice Message for Buyer:</span>
                <button
                  type="button"
                  onClick={() => {
                    const fullUrl = `${window.location.origin}${newBuyerNoticeModal.noticeUrl}`;
                    const text = `Namaste ${newBuyerNoticeModal.buyerName} Accounts Team,\nYour vendor has submitted Tax Invoice #${newBuyerNoticeModal.invoiceNumber} (Value: ₹${formatINR(newBuyerNoticeModal.amount)}) for supply-chain early settlement on Udharco.\nPlease review goods receipt & verify delivery here:\n${fullUrl}`;
                    navigator.clipboard.writeText(text);
                    showToast("success", "WhatsApp notice message copied to clipboard!");
                  }}
                  className="text-[11px] text-emerald-700 hover:text-emerald-800 font-bold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Copy className="w-3 h-3" />
                  <span>Copy Message</span>
                </button>
              </div>
              <p className="text-[11px] text-slate-600 italic bg-white/80 p-2.5 rounded-lg border border-emerald-200/50 leading-relaxed font-sans">
                "Namaste {newBuyerNoticeModal.buyerName} Accounts Team, your vendor has submitted Tax Invoice #{newBuyerNoticeModal.invoiceNumber} for early settlement on Udharco. Please review goods receipt & verify delivery here: [Link]"
              </p>
            </div>

            {/* Governance Info */}
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <strong>Next Step (Fail-Closed Governance):</strong> Once the Corporate Buyer confirms receipt of goods, Udharco Admin will review their GST credentials using the Procurement Reality Meter (capped at ₹50 Lakhs) to open investor funding.
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-2 sm:gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setNewBuyerNoticeModal(null)}
                className="w-full sm:w-auto px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer text-center"
              >
                Done
              </button>
              <a
                href={newBuyerNoticeModal.noticeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
              >
                <span>View Digital Notice</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

