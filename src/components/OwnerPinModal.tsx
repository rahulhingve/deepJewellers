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
  title = 'Owner PIN Required',
  description = 'Enter your Owner PIN to continue.',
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
        setError('Incorrect PIN. Please try again.');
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
      <div className="bg-white border border-[#E5DCC5] rounded-xl max-w-sm w-full p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#FAF4E4] text-[#946B1B] flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-semibold text-[#1A1714] text-sm">{title}</h3>
              <p className="text-xs text-[#736A5B] mt-0.5">{description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#F8F5EE] text-[#736A5B]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-[#5C5446] mb-1">Owner PIN</label>
            <input
              type="password"
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="••••"
              className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] focus:border-[#946B1B] focus:outline-none text-sm tracking-widest"
            />
            {error && <p className="text-xs text-[#B91C1C] mt-1.5 font-medium">{error}</p>}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-lg border border-[#DDD2B8] text-xs font-medium text-[#5C5446] hover:bg-[#F8F5EE]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={checking || !pin}
              className="h-9 px-4 rounded-lg bg-[#946B1B] hover:bg-[#7A5712] disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5"
            >
              <ShieldCheck className="w-4 h-4" />
              {checking ? 'Verifying...' : 'Unlock'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
