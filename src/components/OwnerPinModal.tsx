import React, { useState } from 'react';
import { Lock, ShieldCheck, X } from 'lucide-react';
import { verifyOwnerPin } from '@/lib/crypto';
import { useAppStore } from '@/store/useAppStore';

interface OwnerPinModalProps {
  open: boolean;
  title?: string;
  description?: string;
  onSuccess: () => void;
  onClose: () => void;
}

export const OwnerPinModal: React.FC<OwnerPinModalProps> = ({
  open,
  title = 'Owner Password / PIN Required',
  description = 'Settings ya Bill Cancel karne ke liye apna Owner PIN / Password dalein.',
  onSuccess,
  onClose,
}) => {
  const shopProfile = useAppStore((s) => s.shopProfile);
  const unlockSettings = useAppStore((s) => s.unlockSettings);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setChecking(true);
    try {
      const ok = await verifyOwnerPin(pin, shopProfile.ownerPinHash, shopProfile.ownerPinSalt);
      if (!ok) {
        setError('Galat Owner PIN / Password! Dobara koshish karein.');
        setChecking(false);
        return;
      }
      unlockSettings();
      setPin('');
      setChecking(false);
      onSuccess();
    } catch {
      setError('Verification failed.');
      setChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 no-print">
      <div className="bg-white border border-[#E7DEC8] rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#FBF5E6] text-[#9E7320] flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-[#1E1B18] text-base">{title}</h3>
              <p className="text-xs text-neutral-500 mt-0.5">{description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">
              Enter Owner PIN / Password
            </label>
            <input
              type="password"
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="••••"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFD4B8] focus:border-[#A67C22] focus:outline-none text-base tracking-widest"
            />
            {error && <p className="text-xs text-red-600 mt-1.5 font-medium">{error}</p>}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-neutral-200 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={checking || !pin}
              className="px-4 py-2 rounded-xl bg-[#9E7320] hover:bg-[#825D15] disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-1.5"
            >
              <ShieldCheck className="w-4 h-4" />
              {checking ? 'Checking...' : 'Unlock'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
