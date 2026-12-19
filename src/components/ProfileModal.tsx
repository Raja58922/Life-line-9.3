import { useState, useEffect } from 'react';
import { X, User } from 'lucide-react';
import type { UserProfile } from '../types';

interface ProfileModalProps {
  open: boolean;
  profile: UserProfile;
  onSave: (profile: UserProfile) => void;
  onClose: () => void;
}

export function ProfileModal({ open, profile, onSave, onClose }: ProfileModalProps) {
  const [name, setName] = useState(profile.name);
  const [email, setEmail] = useState(profile.email);

  useEffect(() => {
    if (open) {
      setName(profile.name);
      setEmail(profile.email);
    }
  }, [open, profile.name, profile.email]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      name: name.trim(),
      email: email.trim(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#02060f]/82 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-[#94c8e6]/22 bg-[#0b1324] p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-cyan-400/14 text-cyan-300 flex items-center justify-center">
              <User className="w-4 h-4" />
            </span>
            <div>
              <h2 id="profile-modal-title" className="font-display font-semibold text-base text-white">
                Your Profile
              </h2>
              <p className="text-xs text-[#8ba5c2]">Saved locally on this device to personalize replies.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile dialog"
            className="w-9 h-9 rounded-lg hover:bg-white/[0.08] text-[#8ba5c2] hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="profile-name" className="block text-xs font-medium text-[#9eb6cf] mb-1.5">
              Display name
            </label>
            <input
              id="profile-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Zeeshan"
              className="w-full h-11 px-3.5 rounded-xl bg-[#060c18] border border-[#94c8e6]/18 text-sm text-white placeholder:text-[#6f88a6] focus:outline-none focus:border-cyan-400/60"
            />
          </div>

          <div>
            <label htmlFor="profile-email" className="block text-xs font-medium text-[#9eb6cf] mb-1.5">
              Email (optional)
            </label>
            <input
              id="profile-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full h-11 px-3.5 rounded-xl bg-[#060c18] border border-[#94c8e6]/18 text-sm text-white placeholder:text-[#6f88a6] focus:outline-none focus:border-cyan-400/60"
            />
          </div>

          <div className="flex gap-2.5 pt-2">
            <button
              type="submit"
              className="flex-1 h-11 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#031018] text-sm font-semibold transition-colors"
            >
              Save profile
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-11 px-4 rounded-xl border border-[#94c8e6]/18 text-sm text-[#dcebfb] hover:bg-white/[0.06] transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
