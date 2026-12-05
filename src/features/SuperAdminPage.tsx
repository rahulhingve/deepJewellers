import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  Edit3,
  History,
  KeyRound,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import type {
  AdminLogEntry,
  BillArchiveEntry,
  BillItemInput,
  BillRecord,
  RateUnit,
  ShopUserProfile,
} from '@/types/models';
import { calculateBill, formatMg, formatRupees, gramsToMg, rupeesToPaise } from '@/lib/calc';
import { computeBillHash } from '@/lib/crypto';
import {
  adminCreateShopUser,
  adminRepairBill,
  adminResetShopPassword,
  adminRestoreArchivedBill,
  adminSetUserActive,
  adminSoftDeleteBill,
  fetchAdminLogs,
  fetchBillArchive,
  fetchShopUsers,
} from '@/lib/sync/supabaseSync';
import { useAppStore } from '@/store/useAppStore';

type AdminTab = 'users' | 'bills' | 'archive' | 'logs';

interface EditItemDraft {
  id: string;
  description: string;
  netGm: string;
  rateRs: string;
  rateUnit: RateUnit;
  pcsCount: string;
}

export const SuperAdminPage: React.FC = () => {
  const authSession = useAppStore((s) => s.authSession);
  const bills = useAppStore((s) => s.bills);
  const syncNow = useAppStore((s) => s.syncNow);
  const setPreviewBillId = useAppStore((s) => s.setPreviewBillId);
  const notify = useAppStore((s) => s.notify);

  const [tab, setTab] = useState<AdminTab>('users');
  const [loading, setLoading] = useState(false);

  // Tab 1: Users
  const [users, setUsers] = useState<ShopUserProfile[]>([]);
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'shop_owner' | 'super_admin'>('shop_owner');
  const [creatingUser, setCreatingUser] = useState(false);

  // Password Reset Modal
  const [resetTarget, setResetTarget] = useState<ShopUserProfile | null>(null);
  const [resetPass, setResetPass] = useState('');
  const [resetReason, setResetReason] = useState('Shop owner requested password reset');
  const [resetBusy, setResetBusy] = useState(false);

  // Suspend / Activate Modal
  const [toggleTarget, setToggleTarget] = useState<ShopUserProfile | null>(null);
  const [toggleReason, setToggleReason] = useState('');
  const [toggleBusy, setToggleBusy] = useState(false);

  // Tab 2: Live Bills Repair & Archive Cleanup
  const [billSearch, setBillSearch] = useState('');
  const [selectedBillIds, setSelectedBillIds] = useState<string[]>([]);
  const [archiveTargets, setArchiveTargets] = useState<BillRecord[]>([]);
  const [archiveReason, setArchiveReason] = useState('');
  const [archiveBusy, setArchiveBusy] = useState(false);

  // Repair Bill Modal
  const [editBill, setEditBill] = useState<BillRecord | null>(null);
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editCustomerPhone, setEditCustomerPhone] = useState('');
  const [editCustomerAddress, setEditCustomerAddress] = useState('');
  const [editBillDate, setEditBillDate] = useState('');
  const [editOtherChargeRs, setEditOtherChargeRs] = useState('');
  const [editDiscountRs, setEditDiscountRs] = useState('');
  const [editPaidRs, setEditPaidRs] = useState('');
  const [editStatus, setEditStatus] = useState<'final' | 'cancelled'>('final');
  const [editNotes, setEditNotes] = useState('');
  const [editItems, setEditItems] = useState<EditItemDraft[]>([]);
  const [editReason, setEditReason] = useState('');
  const [editBusy, setEditBusy] = useState(false);

  // Tab 3: Archive (Kachcha Chittha)
  const [archives, setArchives] = useState<BillArchiveEntry[]>([]);
  const [archiveSearch, setArchiveSearch] = useState('');
  const [restoreTarget, setRestoreTarget] = useState<BillArchiveEntry | null>(null);
  const [restoreReason, setRestoreReason] = useState('Restored by Super Admin');
  const [restoreBusy, setRestoreBusy] = useState(false);

  // Tab 4: Audit Logs
  const [logs, setLogs] = useState<AdminLogEntry[]>([]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchShopUsers();
      setUsers(list);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load users', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  const loadArchive = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchBillArchive(150);
      setArchives(list);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load bill archive', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchAdminLogs(150);
      setLogs(list);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load admin logs', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    if (authSession?.role !== 'super_admin') return;
    if (tab === 'users') void loadUsers();
    else if (tab === 'archive') void loadArchive();
    else if (tab === 'logs') void loadLogs();
  }, [tab, authSession?.role, loadUsers, loadArchive, loadLogs]);

  const filteredBills = useMemo(() => {
    const q = billSearch.trim().toLowerCase();
    if (!q) return bills;
    return bills.filter(
      (b) =>
        b.billNo.toLowerCase().includes(q) ||
        b.customerName.toLowerCase().includes(q) ||
        b.customerPhone.includes(q) ||
        b.billDate.includes(q)
    );
  }, [bills, billSearch]);

  const filteredArchive = useMemo(() => {
    const q = archiveSearch.trim().toLowerCase();
    if (!q) return archives;
    return archives.filter((a) => {
      const snap = a.newPayload || a.oldPayload;
      return (
        a.billNo.toLowerCase().includes(q) ||
        a.eventType.toLowerCase().includes(q) ||
        a.actorEmail.toLowerCase().includes(q) ||
        (snap?.customerName || '').toLowerCase().includes(q)
      );
    });
  }, [archives, archiveSearch]);

  // Live preview of recalculated bill while Super Admin edits
  const editPreview = useMemo(() => {
    if (!editBill) return null;
    const inputs: BillItemInput[] = editBill.items.map((orig, idx) => {
      const d = editItems[idx];
      if (!d) return orig;
      const netMg = d.rateUnit === 'pcs' ? orig.netMg : gramsToMg(d.netGm);
      return {
        ...orig,
        description: d.description.trim() || orig.description,
        grossMg: orig.stoneMg > 0 ? netMg + orig.stoneMg : netMg,
        netMg,
        pcsCount: Math.max(1, parseInt(d.pcsCount || '1', 10) || 1),
        ratePaise: rupeesToPaise(d.rateRs),
        rateUnit: d.rateUnit,
      };
    });
    return calculateBill({
      items: inputs,
      oldItems: editBill.oldItems,
      billOtherChargePaise: rupeesToPaise(editOtherChargeRs),
      discountPaise: rupeesToPaise(editDiscountRs),
      gstMode: editBill.gstMode,
      billType: editBill.billType,
    });
  }, [editBill, editItems, editOtherChargeRs, editDiscountRs]);

  if (authSession?.role !== 'super_admin') {
    return (
      <div className="bg-white border border-[#E5DCC5] rounded-xl p-8 text-center space-y-2">
        <ShieldCheck className="w-8 h-8 text-[#946B1B] mx-auto" />
        <h2 className="text-base font-semibold text-[#1A1714]">Restricted Area</h2>
        <p className="text-xs text-[#736A5B]">Only Super Admin accounts can access this portal.</p>
      </div>
    );
  }

  const openRepairModal = (b: BillRecord) => {
    setEditBill(b);
    setEditCustomerName(b.customerName);
    setEditCustomerPhone(b.customerPhone);
    setEditCustomerAddress(b.customerAddress);
    setEditBillDate(b.billDate);
    setEditOtherChargeRs(b.billOtherChargePaise > 0 ? String(b.billOtherChargePaise / 100) : '');
    setEditDiscountRs(b.discountPaise > 0 ? String(b.discountPaise / 100) : '');
    setEditPaidRs(String(b.paidPaise / 100));
    setEditStatus(b.status);
    setEditNotes(b.notes);
    setEditItems(
      b.items.map((it) => ({
        id: it.id,
        description: it.description,
        netGm: formatMg(it.netMg),
        rateRs: String(Math.round(it.ratePaise / 100)),
        rateUnit: it.rateUnit,
        pcsCount: String(it.pcsCount || 1),
      }))
    );
    setEditReason('');
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername.trim() || newPassword.length < 6) {
      notify('Enter Shop ID and password (min 6 chars).', 'error');
      return;
    }
    setCreatingUser(true);
    try {
      const res = await adminCreateShopUser({
        username: newUsername.trim().toLowerCase(),
        email: newEmail.trim() || undefined,
        password: newPassword,
        displayName: newDisplayName.trim() || newUsername.trim(),
        role: newRole,
      });
      notify(`Created user @${res.username} (${res.email})`, 'success');
      setNewUsername('');
      setNewDisplayName('');
      setNewEmail('');
      setNewPassword('');
      setShowCreateUser(false);
      await loadUsers();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create user', 'error');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || resetPass.length < 6 || !resetReason.trim()) {
      notify('Enter new password (min 6 chars) and reason.', 'error');
      return;
    }
    setResetBusy(true);
    try {
      await adminResetShopPassword({
        targetUserId: resetTarget.userId,
        targetLabel: `@${resetTarget.username} (${resetTarget.email})`,
        newPassword: resetPass,
        reason: resetReason.trim(),
      });
      notify(`Password updated for @${resetTarget.username}. Share new password securely.`, 'success');
      setResetTarget(null);
      setResetPass('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Password reset failed', 'error');
    } finally {
      setResetBusy(false);
    }
  };

  const handleToggleUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!toggleTarget || !toggleReason.trim()) {
      notify('Enter a reason.', 'error');
      return;
    }
    setToggleBusy(true);
    try {
      const nextState = !toggleTarget.isActive;
      await adminSetUserActive({
        targetUserId: toggleTarget.userId,
        targetLabel: `@${toggleTarget.username} (${toggleTarget.email})`,
        isActive: nextState,
        adminEmail: authSession.email,
        reason: toggleReason.trim(),
      });
      notify(`User @${toggleTarget.username} ${nextState ? 'activated' : 'suspended'}.`, 'success');
      setToggleTarget(null);
      setToggleReason('');
      await loadUsers();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed', 'error');
    } finally {
      setToggleBusy(false);
    }
  };

  const handleSaveRepair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editBill || !editPreview) return;
    if (!editReason.trim()) {
      notify('Reason is required for audit trail.', 'error');
      return;
    }
    setEditBusy(true);
    try {
      const netPayable = Math.max(0, editPreview.netPayablePaise);
      const paidPaise =
        editBill.billType === 'estimate'
          ? 0
          : Math.min(netPayable, Math.max(0, rupeesToPaise(editPaidRs)));
      const balancePaise =
        editBill.billType === 'estimate' || editStatus === 'cancelled'
          ? 0
          : Math.max(0, netPayable - paidPaise);

      const paymentSummary =
        editBill.billType === 'estimate'
          ? editBill.paymentSummary
          : balancePaise === 0
            ? `Paid: ${formatRupees(paidPaise)}`
            : paidPaise === 0
              ? `Udhaar (Credit): ${formatRupees(balancePaise)}`
              : `Paid: ${formatRupees(paidPaise)} • Due: ${formatRupees(balancePaise)}`;

      const billHash = await computeBillHash({
        prevHash: editBill.prevHash,
        id: editBill.id,
        billNo: editBill.billNo,
        billDate: editBillDate,
        customerName: editCustomerName.trim() || editBill.customerName,
        taxablePaise: editPreview.taxablePaise,
        cgstPaise: editPreview.cgstPaise,
        sgstPaise: editPreview.sgstPaise,
        igstPaise: editPreview.igstPaise,
        invoiceTotalPaise: editPreview.invoiceTotalPaise,
        netPayablePaise: editPreview.netPayablePaise,
      });

      const updatedBill: BillRecord = {
        ...editBill,
        customerName: editCustomerName.trim() || editBill.customerName,
        customerPhone: editCustomerPhone.trim(),
        customerAddress: editCustomerAddress.trim(),
        billDate: editBillDate,
        items: editPreview.items,
        itemsSubtotalPaise: editPreview.itemsSubtotalPaise,
        billOtherChargePaise: editPreview.billOtherChargePaise,
        discountPaise: editPreview.discountPaise,
        taxablePaise: editPreview.taxablePaise,
        cgstBp: editPreview.cgstBp,
        sgstBp: editPreview.sgstBp,
        igstBp: editPreview.igstBp,
        cgstPaise: editPreview.cgstPaise,
        sgstPaise: editPreview.sgstPaise,
        igstPaise: editPreview.igstPaise,
        roundOffPaise: editPreview.roundOffPaise,
        invoiceTotalPaise: editPreview.invoiceTotalPaise,
        oldGoldTotalPaise: editPreview.oldGoldTotalPaise,
        netPayablePaise: editPreview.netPayablePaise,
        paidPaise,
        balancePaise,
        paymentSummary,
        status: editStatus,
        notes: editNotes.trim(),
        billHash,
        updatedAt: new Date().toISOString(),
        version: editBill.version + 1,
      };

      await adminRepairBill({
        beforeBill: editBill,
        updatedBill,
        adminEmail: authSession.email,
        reason: editReason.trim(),
        shopId: authSession.shopId,
      });

      await syncNow({ silent: true });
      notify(`Bill ${editBill.billNo} repaired & synced across all devices.`, 'success');
      setEditBill(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to repair bill', 'error');
    } finally {
      setEditBusy(false);
    }
  };

  const handleConfirmArchiveBills = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!archiveTargets.length || !archiveReason.trim()) {
      notify('Enter reason before archiving.', 'error');
      return;
    }
    setArchiveBusy(true);
    try {
      for (const bill of archiveTargets) {
        await adminSoftDeleteBill({
          bill,
          adminEmail: authSession.email,
          reason: archiveReason.trim(),
          shopId: authSession.shopId,
        });
      }
      await syncNow({ silent: true });
      notify(
        `${archiveTargets.length} bill(s) archived from active view. Permanent copy kept in Bill Archive.`,
        'success'
      );
      setArchiveTargets([]);
      setSelectedBillIds([]);
      setArchiveReason('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Archive failed', 'error');
    } finally {
      setArchiveBusy(false);
    }
  };

  const handleConfirmRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restoreTarget || !restoreReason.trim()) {
      notify('Enter restore reason.', 'error');
      return;
    }
    setRestoreBusy(true);
    try {
      await adminRestoreArchivedBill({
        archive: restoreTarget,
        adminEmail: authSession.email,
        reason: restoreReason.trim(),
      });
      await syncNow({ silent: true });
      notify(`Bill ${restoreTarget.billNo} restored to active shop list.`, 'success');
      setRestoreTarget(null);
      await loadArchive();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Restore failed', 'error');
    } finally {
      setRestoreBusy(false);
    }
  };

  const toggleBillSelection = (id: string) => {
    setSelectedBillIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="space-y-4">
      {/* Header + Sub-tabs */}
      <div className="bg-[#1A1612] text-[#FAF4E4] border border-[#3B301E] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#B38728]/20 border border-[#B38728]/50 text-[#E6C56F] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight">Super Admin Portal</h1>
            <p className="text-xs text-[#BFB29A]">
              {authSession.email} • All changes sync live &amp; record immutable audit logs
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => {
            if (tab === 'users') void loadUsers();
            else if (tab === 'bills') void syncNow({ silent: false });
            else if (tab === 'archive') void loadArchive();
            else void loadLogs();
          }}
          className="h-9 px-3.5 rounded-lg bg-[#2A231B] hover:bg-[#3A3024] border border-[#4D3F29] text-xs font-medium text-[#FAF4E4] inline-flex items-center justify-center gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* 4 Sub-Tabs */}
      <div className="bg-white border border-[#E5DCC5] rounded-xl p-1.5 grid grid-cols-2 sm:grid-cols-4 gap-1.5 shadow-[0_1px_2px_rgba(26,23,20,0.04)]">
        {[
          { id: 'users' as AdminTab, label: 'Shop Users', icon: Users },
          { id: 'bills' as AdminTab, label: `Live Bills (${bills.length})`, icon: Edit3 },
          { id: 'archive' as AdminTab, label: 'Bill Archive', icon: History },
          { id: 'logs' as AdminTab, label: 'Audit Logs', icon: ScrollText },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`h-9 px-3 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                tab === item.id ? 'bg-[#946B1B] text-white' : 'text-[#5C5446] hover:bg-[#FAF4E4]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* ================= TAB 1: SHOP USERS & PASSWORD RESET ================= */}
      {tab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#1A1714]">Authorized Accounts ({users.length})</h2>
            <button
              type="button"
              onClick={() => setShowCreateUser((v) => !v)}
              className="h-9 px-3.5 rounded-lg bg-[#946B1B] hover:bg-[#7A5712] text-white text-xs font-medium flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              New Shop Account
            </button>
          </div>

          {showCreateUser && (
            <form
              onSubmit={handleCreateUser}
              className="bg-white border border-[#E5DCC5] rounded-xl p-4 space-y-3 shadow-[0_1px_2px_rgba(26,23,20,0.04)]"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#1A1714]">Create Static Shop Login</h3>
                <button type="button" onClick={() => setShowCreateUser(false)} className="text-[#736A5B]">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-[#5C5446] font-medium">Static Shop ID *</span>
                  <input
                    required
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                    placeholder="deepjewellers"
                    className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#5C5446] font-medium">Display Name</span>
                  <input
                    value={newDisplayName}
                    onChange={(e) => setNewDisplayName(e.target.value)}
                    placeholder="Deep Jewellers Counter"
                    className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#5C5446] font-medium">Password (min 6 chars) *</span>
                  <input
                    type="text"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Strong password"
                    className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#5C5446] font-medium">Email (Optional)</span>
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder={newUsername ? `${newUsername}@deepjewellers.app` : 'auto@deepjewellers.app'}
                    className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#5C5446] font-medium">Role</span>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as 'shop_owner' | 'super_admin')}
                    className="w-full h-10 px-2.5 rounded-lg border border-[#DDD2B8] bg-white text-sm"
                  >
                    <option value="shop_owner">Shop Owner (Billing Only)</option>
                    <option value="super_admin">Super Admin</option>
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <p className="text-[11px] text-[#736A5B]">
                  Uses Supabase Edge Function <code>admin-users</code> (or create once in Supabase Auth Dashboard).
                </p>
                <button
                  type="submit"
                  disabled={creatingUser}
                  className="h-9 px-4 rounded-lg bg-[#946B1B] hover:bg-[#7A5712] disabled:opacity-50 text-white text-xs font-medium"
                >
                  {creatingUser ? 'Creating...' : 'Create Account'}
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-[#E5DCC5] rounded-xl divide-y divide-[#F2ECE0] overflow-hidden">
            {users.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#736A5B]">
                {loading ? 'Loading accounts...' : 'No accounts found. Run v2.0 supabase/schema.sql first.'}
              </div>
            ) : (
              users.map((u) => {
                const isSelf = u.userId === authSession.userId;
                return (
                  <div
                    key={u.userId}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-[#1A1714]">{u.displayName}</span>
                        <span className="text-xs font-mono px-2 py-0.5 rounded bg-[#FAF4E4] border border-[#E5DCC5] text-[#6B4E12]">
                          @{u.username}
                        </span>
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                            u.role === 'super_admin'
                              ? 'bg-[#1A1612] text-[#E6C56F]'
                              : 'bg-blue-50 text-blue-700 border border-blue-200'
                          }`}
                        >
                          {u.role === 'super_admin' ? 'Super Admin' : 'Shop Owner'}
                        </span>
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                            u.isActive
                              ? 'bg-emerald-50 text-[#15803D] border border-emerald-200'
                              : 'bg-red-50 text-[#B91C1C] border border-red-200'
                          }`}
                        >
                          {u.isActive ? 'Active' : 'Suspended'}
                        </span>
                      </div>
                      <div className="text-xs text-[#736A5B] truncate">
                        {u.email} • Shop: <span className="font-mono">{u.shopId}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setResetTarget(u);
                          setResetPass('');
                          setResetReason('Password reset by Super Admin');
                        }}
                        className="h-8 px-3 rounded-lg border border-[#DDD2B8] bg-[#FAF4E4] hover:bg-[#F3E5C2] text-[#5C410D] text-xs font-medium flex items-center gap-1.5"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Reset Password
                      </button>

                      {!isSelf && (
                        <button
                          type="button"
                          onClick={() => {
                            setToggleTarget(u);
                            setToggleReason('');
                          }}
                          className={`h-8 px-3 rounded-lg border text-xs font-medium flex items-center gap-1.5 ${
                            u.isActive
                              ? 'border-red-200 bg-red-50 hover:bg-red-100 text-[#B91C1C]'
                              : 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[#15803D]'
                          }`}
                        >
                          {u.isActive ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                          {u.isActive ? 'Suspend' : 'Activate'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ================= TAB 2: LIVE BILLS SUPPORT & CLEANUP ================= */}
      {tab === 'bills' && (
        <div className="space-y-3">
          <div className="bg-white border border-[#E5DCC5] rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#736A5B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={billSearch}
                onChange={(e) => setBillSearch(e.target.value)}
                placeholder="Search bill no., customer name, phone, or date..."
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#DDD2B8] text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {filteredBills.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (selectedBillIds.length === filteredBills.length) {
                      setSelectedBillIds([]);
                    } else {
                      setSelectedBillIds(filteredBills.map((b) => b.id));
                    }
                  }}
                  className="h-9 px-3 rounded-lg border border-[#DDD2B8] text-xs font-medium text-[#5C5446] hover:bg-[#FAF4E4]"
                >
                  {selectedBillIds.length === filteredBills.length ? 'Clear Selection' : 'Select All'}
                </button>
              )}

              {selectedBillIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const picked = bills.filter((b) => selectedBillIds.includes(b.id));
                    setArchiveTargets(picked);
                    setArchiveReason('Test bill cleanup');
                  }}
                  className="h-9 px-3 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-medium flex items-center gap-1.5"
                >
                  <Archive className="w-3.5 h-3.5" />
                  Archive Selected ({selectedBillIds.length})
                </button>
              )}
            </div>
          </div>

          <div className="bg-white border border-[#E5DCC5] rounded-xl divide-y divide-[#F2ECE0] overflow-hidden">
            {filteredBills.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#736A5B]">No active bills found.</div>
            ) : (
              filteredBills.map((b) => {
                const checked = selectedBillIds.includes(b.id);
                return (
                  <div
                    key={b.id}
                    className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      checked ? 'bg-[#FAF4E4]/60' : ''
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleBillSelection(b.id)}
                        className="mt-1 accent-[#946B1B] w-4 h-4 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-sm text-[#1A1714]">{b.customerName}</span>
                          <span className="text-xs font-mono text-[#736A5B]">{b.billNo}</span>
                          <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#F8F5EE] border border-[#E5DCC5] text-[#5C5446]">
                            {b.devicePlatform}
                          </span>
                          {b.status === 'cancelled' && (
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-red-50 text-[#B91C1C] font-medium">
                              Cancelled
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#736A5B] truncate mt-0.5">
                          {b.billDate} • {formatRupees(b.netPayablePaise, false)} •{' '}
                          {b.items.map((i) => i.description).join(', ')}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0 pl-6 sm:pl-0">
                      <button
                        type="button"
                        onClick={() => setPreviewBillId(b.id)}
                        className="h-8 px-2.5 rounded-lg border border-[#DDD2B8] hover:bg-[#FAF4E4] text-xs font-medium text-[#5C410D] flex items-center gap-1"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => openRepairModal(b)}
                        className="h-8 px-2.5 rounded-lg bg-[#946B1B] hover:bg-[#7A5712] text-white text-xs font-medium flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Repair
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setArchiveTargets([b]);
                          setArchiveReason('');
                        }}
                        className="h-8 px-2.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-[#B91C1C] text-xs font-medium flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Archive
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ================= TAB 3: APPEND-ONLY BILL ARCHIVE (KACHCHA CHITTHA) ================= */}
      {tab === 'archive' && (
        <div className="space-y-3">
          <div className="bg-[#FAF4E4] border border-[#E2CFA0] rounded-xl px-4 py-3 text-xs text-[#4B370D] flex items-start gap-2.5">
            <History className="w-4 h-4 text-[#946B1B] shrink-0 mt-0.5" />
            <span>
              <strong>Permanent Ledger (Kachcha Chittha):</strong> Every bill creation, edit, soft-delete, or
              database delete is automatically preserved here by Postgres triggers. Nothing is ever permanently lost.
            </span>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[#736A5B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={archiveSearch}
              onChange={(e) => setArchiveSearch(e.target.value)}
              placeholder="Filter archive by bill no., customer, event type, or actor..."
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-white border border-[#DDD2B8] text-xs"
            />
          </div>

          <div className="bg-white border border-[#E5DCC5] rounded-xl divide-y divide-[#F2ECE0] overflow-hidden">
            {filteredArchive.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#736A5B]">
                {loading ? 'Loading permanent archive...' : 'No archive snapshots recorded yet.'}
              </div>
            ) : (
              filteredArchive.map((a) => {
                const snap = a.newPayload || a.oldPayload;
                const badgeStyle =
                  a.eventType === 'INSERT'
                    ? 'bg-emerald-50 text-[#15803D] border-emerald-200'
                    : a.eventType === 'SOFT_DELETE' || a.eventType === 'HARD_DELETE'
                      ? 'bg-red-50 text-[#B91C1C] border-red-200'
                      : a.eventType === 'RESTORE'
                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                        : 'bg-[#FAF4E4] text-[#6B4E12] border-[#E5DCC5]';

                return (
                  <div
                    key={a.archiveId}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold border ${badgeStyle}`}>
                          {a.eventType}
                        </span>
                        <span className="font-mono text-xs font-semibold text-[#1A1714]">{a.billNo}</span>
                        {snap && (
                          <span className="text-xs text-[#4B4338] truncate">
                            {snap.customerName} • <strong>{formatRupees(snap.netPayablePaise, false)}</strong>
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#736A5B]">
                        {new Date(a.createdAt).toLocaleString('en-IN')} • By {a.actorEmail || 'system'}
                      </div>
                    </div>

                    {snap && (
                      <button
                        type="button"
                        onClick={() => {
                          setRestoreTarget(a);
                          setRestoreReason(`Restored snapshot #${a.archiveId}`);
                        }}
                        className="h-8 px-3 rounded-lg border border-[#DDD2B8] bg-[#FAF4E4] hover:bg-[#F3E5C2] text-[#5C410D] text-xs font-medium flex items-center gap-1.5 self-start sm:self-auto shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restore Snapshot
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ================= TAB 4: ADMIN AUDIT LOGS ================= */}
      {tab === 'logs' && (
        <div className="bg-white border border-[#E5DCC5] rounded-xl divide-y divide-[#F2ECE0] overflow-hidden">
          {logs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#736A5B]">
              {loading ? 'Loading audit logs...' : 'No Super Admin actions logged yet.'}
            </div>
          ) : (
            logs.map((log) => (
              <div key={log.id} className="p-3.5 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] px-2 py-0.5 rounded bg-[#1A1612] text-[#E6C56F] font-mono font-semibold">
                      {log.action}
                    </span>
                    <span className="text-xs font-semibold text-[#1A1714]">{log.targetLabel}</span>
                  </div>
                  <span className="text-[11px] text-[#736A5B]">
                    {new Date(log.createdAt).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="text-xs text-[#5C5446]">
                  Reason: <strong>{log.reason || '—'}</strong> • Admin: {log.adminEmail}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ================= MODAL: RESET PASSWORD ================= */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleResetPassword}
            className="bg-white rounded-2xl border border-[#E5DCC5] w-full max-w-md p-5 space-y-3.5 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1A1714]">
                Reset Password — @{resetTarget.username}
              </h3>
              <button type="button" onClick={() => setResetTarget(null)} className="text-[#736A5B]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#736A5B]">
              Set a new password for <strong>{resetTarget.email}</strong>. This action is recorded in Audit Logs.
            </p>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#5C5446]">New Password *</span>
              <input
                type="text"
                required
                minLength={6}
                value={resetPass}
                onChange={(e) => setResetPass(e.target.value)}
                placeholder="Enter new password (min 6 chars)"
                className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#5C5446]">Audit Reason *</span>
              <input
                type="text"
                required
                value={resetReason}
                onChange={(e) => setResetReason(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-xs"
              />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="h-9 px-3.5 rounded-lg border border-[#DDD2B8] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resetBusy}
                className="h-9 px-4 rounded-lg bg-[#946B1B] hover:bg-[#7A5712] text-white text-xs font-medium"
              >
                {resetBusy ? 'Updating...' : 'Save New Password'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================= MODAL: SUSPEND / ACTIVATE USER ================= */}
      {toggleTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleToggleUser}
            className="bg-white rounded-2xl border border-[#E5DCC5] w-full max-w-md p-5 space-y-3.5 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1A1714]">
                {toggleTarget.isActive ? 'Suspend' : 'Activate'} @{toggleTarget.username}
              </h3>
              <button type="button" onClick={() => setToggleTarget(null)} className="text-[#736A5B]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#5C5446]">Audit Reason *</span>
              <input
                type="text"
                required
                value={toggleReason}
                onChange={(e) => setToggleReason(e.target.value)}
                placeholder="Reason for status change"
                className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setToggleTarget(null)}
                className="h-9 px-3.5 rounded-lg border border-[#DDD2B8] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={toggleBusy}
                className={`h-9 px-4 rounded-lg text-white text-xs font-medium ${
                  toggleTarget.isActive ? 'bg-[#B91C1C]' : 'bg-[#15803D]'
                }`}
              >
                {toggleBusy ? 'Saving...' : toggleTarget.isActive ? 'Suspend Account' : 'Activate Account'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================= MODAL: ARCHIVE (SOFT-DELETE) BILLS ================= */}
      {archiveTargets.length > 0 && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmArchiveBills}
            className="bg-white rounded-2xl border border-[#E5DCC5] w-full max-w-md p-5 space-y-3.5 shadow-xl"
          >
            <div className="flex items-center gap-2 text-[#B91C1C]">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h3 className="text-sm font-semibold">Archive {archiveTargets.length} Bill(s)</h3>
            </div>
            <p className="text-xs text-[#5C5446]">
              Selected bills will disappear immediately from Windows &amp; Android apps, while their full copy
              remains permanently preserved in <strong>Bill Archive</strong> for recovery anytime.
            </p>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#5C5446]">Reason (Required for Audit Log) *</span>
              <input
                type="text"
                required
                value={archiveReason}
                onChange={(e) => setArchiveReason(e.target.value)}
                placeholder="e.g. Test bill cleanup / Duplicate entry"
                className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setArchiveTargets([])}
                className="h-9 px-3.5 rounded-lg border border-[#DDD2B8] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={archiveBusy}
                className="h-9 px-4 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-medium"
              >
                {archiveBusy ? 'Archiving...' : 'Confirm Archive'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================= MODAL: REPAIR / EDIT BILL ================= */}
      {editBill && editPreview && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveRepair}
            className="bg-white rounded-2xl border border-[#E5DCC5] w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-3.5 border-b border-[#EFE8D6] flex items-center justify-between bg-[#FAF6EC]">
              <div>
                <h3 className="text-sm font-semibold text-[#1A1714]">Repair Bill — {editBill.billNo}</h3>
                <p className="text-[11px] text-[#736A5B]">
                  Before-state is auto-archived in Bill Archive before saving.
                </p>
              </div>
              <button type="button" onClick={() => setEditBill(null)} className="text-[#736A5B]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-[#5C5446]">Customer Name</span>
                  <input
                    value={editCustomerName}
                    onChange={(e) => setEditCustomerName(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#DDD2B8] text-sm"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#5C5446]">Mobile</span>
                  <input
                    value={editCustomerPhone}
                    onChange={(e) => setEditCustomerPhone(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#DDD2B8] text-sm tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#5C5446]">Address</span>
                  <input
                    value={editCustomerAddress}
                    onChange={(e) => setEditCustomerAddress(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#DDD2B8] text-sm"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="font-medium text-[#5C5446]">Bill Date</span>
                    <input
                      type="date"
                      value={editBillDate}
                      onChange={(e) => setEditBillDate(e.target.value)}
                      className="w-full h-9 px-2 rounded-lg border border-[#DDD2B8] text-xs"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-[#5C5446]">Status</span>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as 'final' | 'cancelled')}
                      className="w-full h-9 px-2 rounded-lg border border-[#DDD2B8] bg-white text-xs"
                    >
                      <option value="final">Final</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </label>
                </div>
              </div>

              {/* Line Items */}
              <div className="space-y-2">
                <div className="font-semibold text-[#1A1714]">Items</div>
                {editItems.map((it, idx) => (
                  <div
                    key={it.id}
                    className="p-2.5 rounded-lg bg-[#F8F5EE] border border-[#E5DCC5] grid grid-cols-2 sm:grid-cols-12 gap-2"
                  >
                    <input
                      value={it.description}
                      onChange={(e) =>
                        setEditItems((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x))
                        )
                      }
                      className="col-span-2 sm:col-span-5 h-9 px-2.5 rounded-lg border border-[#DDD2B8] bg-white text-xs"
                    />
                    {it.rateUnit === 'pcs' ? (
                      <input
                        type="number"
                        value={it.pcsCount}
                        onChange={(e) =>
                          setEditItems((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, pcsCount: e.target.value } : x))
                          )
                        }
                        placeholder="Qty"
                        className="sm:col-span-2 h-9 px-2 rounded-lg border border-[#DDD2B8] bg-white text-xs tabular-nums"
                      />
                    ) : (
                      <input
                        type="number"
                        step="0.001"
                        value={it.netGm}
                        onChange={(e) =>
                          setEditItems((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, netGm: e.target.value } : x))
                          )
                        }
                        placeholder="Net gm"
                        className="sm:col-span-2 h-9 px-2 rounded-lg border border-[#DDD2B8] bg-white text-xs tabular-nums"
                      />
                    )}
                    <input
                      type="number"
                      value={it.rateRs}
                      onChange={(e) =>
                        setEditItems((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, rateRs: e.target.value } : x))
                        )
                      }
                      placeholder="Rate ₹"
                      className="sm:col-span-3 h-9 px-2 rounded-lg border border-[#DDD2B8] bg-white text-xs tabular-nums"
                    />
                    <select
                      value={it.rateUnit}
                      onChange={(e) =>
                        setEditItems((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, rateUnit: e.target.value as RateUnit } : x))
                        )
                      }
                      className="col-span-2 sm:col-span-2 h-9 px-1.5 rounded-lg border border-[#DDD2B8] bg-white text-xs"
                    >
                      <option value="10gm">/10g</option>
                      <option value="1gm">/1g</option>
                      <option value="1kg">/1kg</option>
                      <option value="pcs">/pcs</option>
                    </select>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <label className="space-y-1">
                  <span className="font-medium text-[#5C5446]">Making / Other (₹)</span>
                  <input
                    type="number"
                    value={editOtherChargeRs}
                    onChange={(e) => setEditOtherChargeRs(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-[#DDD2B8] text-xs tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#5C5446]">Discount (₹)</span>
                  <input
                    type="number"
                    value={editDiscountRs}
                    onChange={(e) => setEditDiscountRs(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-[#DDD2B8] text-xs tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#5C5446]">Paid Amount (₹)</span>
                  <input
                    type="number"
                    value={editPaidRs}
                    onChange={(e) => setEditPaidRs(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-[#DDD2B8] text-xs tabular-nums"
                  />
                </label>
              </div>

              <div className="rounded-lg bg-[#FAF4E4] border border-[#E2CFA0] p-3 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Recalculated Taxable: <strong>{formatRupees(editPreview.taxablePaise)}</strong> • GST:{' '}
                  <strong>{formatRupees(editPreview.cgstPaise + editPreview.sgstPaise + editPreview.igstPaise)}</strong>
                </span>
                <span className="text-sm font-bold text-[#6B4E12] tabular-nums">
                  Net Payable: {formatRupees(editPreview.netPayablePaise, false)}
                </span>
              </div>

              <label className="block space-y-1">
                <span className="font-medium text-[#5C5446]">Bill Notes</span>
                <input
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-[#DDD2B8] text-xs"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-[#991B1B]">Mandatory Audit Reason for Repair *</span>
                <input
                  required
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="e.g. Fixed gold weight typo on customer request"
                  className="w-full h-10 px-3 rounded-lg border border-[#D4BC82] bg-[#FFFDF7] text-sm"
                />
              </label>
            </div>

            <div className="px-5 py-3 border-t border-[#EFE8D6] flex justify-end gap-2 bg-[#FAF6EC]">
              <button
                type="button"
                onClick={() => setEditBill(null)}
                className="h-9 px-3.5 rounded-lg border border-[#DDD2B8] bg-white text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editBusy}
                className="h-9 px-4 rounded-lg bg-[#946B1B] hover:bg-[#7A5712] text-white text-xs font-medium flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                {editBusy ? 'Saving...' : 'Save Repair & Sync'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================= MODAL: RESTORE ARCHIVED BILL ================= */}
      {restoreTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmRestore}
            className="bg-white rounded-2xl border border-[#E5DCC5] w-full max-w-md p-5 space-y-3.5 shadow-xl"
          >
            <h3 className="text-sm font-semibold text-[#1A1714]">Restore {restoreTarget.billNo}</h3>
            <p className="text-xs text-[#5C5446]">
              This restores snapshot #{restoreTarget.archiveId} back into the active bills list across all devices.
            </p>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#5C5446]">Audit Reason *</span>
              <input
                type="text"
                required
                value={restoreReason}
                onChange={(e) => setRestoreReason(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRestoreTarget(null)}
                className="h-9 px-3.5 rounded-lg border border-[#DDD2B8] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={restoreBusy}
                className="h-9 px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-medium"
              >
                {restoreBusy ? 'Restoring...' : 'Restore to Active'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
